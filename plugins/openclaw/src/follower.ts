import { randomUUID } from "node:crypto";

import { MailboxEventStreamError, type MailboxEvent, type SamvaClient } from "samva";

import { BindingError, isTransient, verifyBinding } from "./binding";
import type { MailboxConfig } from "./config";
import type { PostNotice } from "./notices";
import { describeFailure, isIdentifier } from "./safe";
import { backoffMillis, sleep } from "./wait";

/** Where the plugin stands in one mailbox's event stream. One durable record per mailbox. */
export interface Position {
  /** Resume after this. Null until the stream has confirmed a position. */
  readonly cursor: string | null;
  /** Recently announced messages, so a repeated event adds no second notice. */
  readonly announced: ReadonlyArray<string>;
  /** Set when Samva no longer retains the events after `cursor`, until an operator resumes. */
  readonly gapSince?: string;
}

export interface PositionStore {
  lookup(mailboxId: string): Promise<Position | undefined>;
  register(mailboxId: string, position: Position): Promise<void>;
}

export type FollowState =
  | { readonly phase: "idle" | "starting" | "live" | "reconnecting" | "gap" }
  | { readonly phase: "stopped"; readonly reason: string };

export type ResumeResult =
  | { readonly kind: "already-running" | "pending" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "resumed" }
  | {
      readonly kind: "resumed-after-gap";
      readonly unreadThreads: ReadonlyArray<string>;
      readonly more: boolean;
    };

export interface FollowerOptions {
  readonly client: SamvaClient;
  readonly config: MailboxConfig;
  readonly store: PositionStore;
  readonly postNotice: PostNotice;
  readonly log: { info(line: string): void; warn(line: string): void };
  readonly onFailure?: ((error: Error) => void) | undefined;
  readonly onRecovered?: (() => void) | undefined;
}

const ANNOUNCED_LIMIT = 200;
const PROGRESS_SAVE_MILLIS = 60_000;
const RESUME_WAIT_MILLIS = 15_000;
const EMPTY: Position = { cursor: null, announced: [] };

interface Arrival {
  readonly messageId: string;
  readonly threadId: string;
}

/** Undefined for events that need no notice. Throws when an event is not this mailbox's. */
export const readArrival = (event: MailboxEvent, mailboxId: string): Arrival | undefined => {
  if (event.data.mailboxId !== mailboxId) {
    throw new BindingError("The stream delivered an event for another mailbox.");
  }
  if (event.type !== "mailbox.message.received") return undefined;
  const message = event.data.message as Partial<Record<"id" | "threadId", unknown>> | undefined;
  const messageId = message?.id;
  const threadId = message?.threadId;
  if (!isIdentifier(messageId, "msg") || !isIdentifier(threadId)) {
    throw new BindingError("A received event carried no usable message ID.");
  }
  return { messageId, threadId };
};

/** The saved cursor cannot be resumed: it left retention, or this stream never issued it. */
const isLostPosition = (error: unknown): boolean =>
  error instanceof MailboxEventStreamError &&
  (error._tag === "CursorExpiredError" ||
    (error._tag === "ValidationError" && error.fields?.cursor !== undefined));

/**
 * Follows one mailbox's event stream and announces each arrival.
 *
 * The cursor is saved only after the notice is in the session, so a crash repeats the event and
 * the notice key makes the repeat harmless. An expired cursor stops the follower: mail may have
 * arrived unannounced, and only an operator can say it has been looked at.
 */
export class MailboxFollower {
  readonly #options: FollowerOptions;
  #state: FollowState = { phase: "idle" };
  #listeners = new Set<() => void>();
  #running: { readonly controller: AbortController; readonly done: Promise<void> } | undefined;
  #position: Position = EMPTY;
  #writes: Promise<void> = Promise.resolve();

  constructor(options: FollowerOptions) {
    this.#options = options;
  }

  get state(): FollowState {
    return this.#state;
  }

  start(): void {
    this.#start(false);
  }

  async stop(): Promise<void> {
    const running = this.#running;
    running?.controller.abort();
    await running?.done;
    this.#setState({ phase: "idle" });
  }

  /** Start again after a stop. After a gap this accepts it, going live from now. */
  async resume(): Promise<ResumeResult> {
    const { phase } = this.#state;
    if (phase === "starting" || phase === "live" || phase === "reconnecting") {
      return { kind: "already-running" };
    }
    // A stopped follower can still be trying to post its notice.
    await this.stop();
    const { client, config, store } = this.#options;
    const afterGap = (await store.lookup(config.mailboxId))?.gapSince !== undefined;
    this.#start(afterGap);
    const state = await this.#settled(RESUME_WAIT_MILLIS);
    if (state.phase === "stopped") return { kind: "failed", reason: state.reason };
    if (state.phase === "gap") return { kind: "failed", reason: "The saved position expired." };
    if (state.phase !== "live") return { kind: "pending" };
    if (!afterGap) return { kind: "resumed" };
    // Read after going live, so nothing can arrive between the two unseen.
    const unread = await client.mailboxes.listThreads.page({
      id: config.mailboxId,
      folder: "inbox",
      unread: true,
      limit: 20,
    });
    return {
      kind: "resumed-after-gap",
      unreadThreads: unread.items.map(({ id }) => id).filter((id) => isIdentifier(id)),
      more: unread.nextCursor !== null,
    };
  }

  #start(acceptGap: boolean): void {
    if (this.#running !== undefined) return;
    const controller = new AbortController();
    this.#setState({ phase: "starting" });
    const done = this.#run(controller.signal, acceptGap).finally(() => {
      this.#running = undefined;
    });
    this.#running = { controller, done };
  }

  async #run(signal: AbortSignal, acceptGap: boolean): Promise<void> {
    const { config, store, log, onRecovered } = this.#options;
    try {
      const saved = (await store.lookup(config.mailboxId)) ?? EMPTY;
      this.#position = acceptGap ? { ...EMPTY, announced: saved.announced } : saved;
      if (this.#position.gapSince !== undefined) return await this.#stopAtGap(signal);
      while (!signal.aborted) {
        await this.#verify(signal);
        onRecovered?.();
        await this.#follow(signal);
        // The server closed the stream normally. Pause so a repeated close cannot spin.
        await sleep(1_000, signal);
      }
    } catch (error) {
      if (signal.aborted) return;
      try {
        if (isLostPosition(error)) {
          await this.#save({ ...this.#position, gapSince: new Date().toISOString() });
          await this.#stopAtGap(signal);
        } else {
          await this.#stopWith(error, signal);
        }
      } catch (cause) {
        if (!signal.aborted) log.warn(`could not report a stop: ${describeFailure(cause)}`);
      }
    }
  }

  async #verify(signal: AbortSignal): Promise<void> {
    const { client, config, log } = this.#options;
    for (let attempt = 0; ; attempt += 1) {
      try {
        await verifyBinding(client, config, signal);
        return;
      } catch (error) {
        if (signal.aborted || !isTransient(error)) throw error;
        log.warn(`could not check the key yet: ${describeFailure(error)}`);
        await sleep(backoffMillis(attempt), signal);
      }
    }
  }

  async #follow(signal: AbortSignal): Promise<void> {
    const { client, config, log } = this.#options;
    let handling = false;
    /**
     * A quiet mailbox's last event ages out of retention, so the position the server confirms
     * between events is saved too. While an event is in hand the stream still points before it.
     */
    const saveProgress = async (): Promise<void> => {
      const { cursor } = stream;
      if (handling || cursor === undefined || cursor === this.#position.cursor) return;
      await this.#save({ cursor, announced: this.#position.announced });
    };
    const saveProgressQuietly = () =>
      void saveProgress().catch((error: unknown) => {
        log.warn(`could not save the stream position: ${describeFailure(error)}`);
      });
    const stream = client.mailboxes.events({
      cursor: this.#position.cursor ?? undefined,
      mailboxIds: [config.mailboxId],
      signal,
      ...(config.testOrigin === undefined ? {} : { eventsUrl: config.testOrigin }),
      onLive: () => {
        // The stream records the live position just after this callback returns.
        queueMicrotask(() => {
          saveProgressQuietly();
          this.#setState({ phase: "live" });
        });
      },
      onReconnect: ({ error }) => {
        this.#setState({ phase: "reconnecting" });
        log.info(`reconnecting: ${describeFailure(error)}`);
      },
    });
    const timer = setInterval(saveProgressQuietly, PROGRESS_SAVE_MILLIS);
    try {
      for await (const event of stream) {
        handling = true;
        await this.#handle(event, signal);
        handling = false;
      }
    } finally {
      clearInterval(timer);
      await saveProgress().catch(() => undefined);
    }
  }

  async #handle(event: MailboxEvent, signal: AbortSignal): Promise<void> {
    const { config, postNotice } = this.#options;
    const arrival = readArrival(event, config.mailboxId);
    let { announced } = this.#position;
    if (arrival !== undefined && !announced.includes(arrival.messageId)) {
      const { messageId, threadId } = arrival;
      await postNotice(
        {
          key: `samva:${config.mailboxId}:${messageId}`,
          type: "new-mail",
          text: `New message in Samva: ${messageId} (${threadId}). Read it in Samva Mail. To answer: /samva reply ${messageId} <text>`,
          data: { mailboxId: config.mailboxId, messageId, threadId },
        },
        signal,
      );
      announced = [...announced, messageId].slice(-ANNOUNCED_LIMIT);
    }
    await this.#save({ cursor: event.cursor, announced });
  }

  async #stopAtGap(signal: AbortSignal): Promise<void> {
    const { config, postNotice, onFailure } = this.#options;
    const since = this.#position.gapSince ?? "";
    this.#setState({ phase: "gap" });
    onFailure?.(new Error("Samva mailbox events expired before they were read."));
    await postNotice(
      {
        key: `samva:${config.mailboxId}:gap:${since}`,
        type: "mail-gap",
        text: "Samva no longer holds the events after this plugin's last position, so some mail may have arrived without a notice. Notices are paused. Check the mailbox in Samva Mail, then run /samva resume.",
        data: { mailboxId: config.mailboxId },
      },
      signal,
    );
  }

  async #stopWith(error: unknown, signal: AbortSignal): Promise<void> {
    const { config, postNotice, log, onFailure } = this.#options;
    const reason = error instanceof BindingError ? error.message : `${describeFailure(error)}.`;
    this.#setState({ phase: "stopped", reason });
    log.warn(`stopped: ${reason}`);
    onFailure?.(new Error(`Samva mailbox stopped: ${reason}`));
    await postNotice(
      {
        key: `samva:${config.mailboxId}:stopped:${randomUUID()}`,
        type: "stopped",
        text: `Samva mailbox notices stopped: ${reason} Fix the cause, then run /samva resume.`,
        data: { mailboxId: config.mailboxId },
      },
      signal,
    );
  }

  /** Writes land in call order; a failed one does not block the next. */
  #save(position: Position): Promise<void> {
    const { config, store } = this.#options;
    this.#position = position;
    const write = this.#writes.then(() => store.register(config.mailboxId, position));
    this.#writes = write.catch(() => undefined);
    return write;
  }

  #setState(state: FollowState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  /** The state once it is live or has ended, or whatever it is when time runs out. */
  #settled(millis: number): Promise<FollowState> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.#listeners.delete(check);
        resolve(this.#state);
      };
      const check = () => {
        if (this.#state.phase !== "starting" && this.#state.phase !== "reconnecting") done();
      };
      const timer = setTimeout(done, millis);
      this.#listeners.add(check);
      check();
    });
  }
}
