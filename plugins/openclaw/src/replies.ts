import { createHash } from "node:crypto";

import {
  MailboxSendConflictError,
  MailboxSendRefusedError,
  SamvaApiError,
  type SamvaClient,
} from "samva";

import { type Binding, BindingError, verifyBinding } from "./binding";
import type { MailboxConfig } from "./config";
import { IneligibleError, loadEligibleOriginal } from "./eligibility";
import { statusOf } from "./safe";

type Mailboxes = SamvaClient["mailboxes"];
export type Receipt = Awaited<ReturnType<Mailboxes["reply"]>>;

/**
 * One reply per original, recorded before the request leaves. Without an `actionId` the outcome is
 * unknown: the request was sent, or was about to be, and no answer was recorded.
 */
export interface ReplyRecord {
  readonly digest: string;
  /** The API key the request was made with. Samva matches repeats only within one key. */
  readonly credentialId: string;
  readonly requestedAt: number;
  readonly actionId?: string;
}

export interface ReplyStore {
  lookup(messageId: string): Promise<ReplyRecord | undefined>;
  registerIfAbsent(messageId: string, record: ReplyRecord): Promise<boolean>;
  register(messageId: string, record: ReplyRecord): Promise<void>;
  delete(messageId: string): Promise<boolean>;
}

export type Resolution = "approved" | "denied" | "cancelled";

/** Whether an unresolved request may be made again, or why that could send a second reply. */
export type Repeat = "allowed" | "too-old" | "key-changed" | "ineligible";

export type ReplyOutcome =
  /** Samva holds an action for this original. `earlier`: this command did not create it. */
  | {
      readonly kind: "recorded";
      readonly receipt: Receipt;
      readonly resolution?: Resolution | undefined;
      readonly earlier: boolean;
    }
  /** Samva refused this request before recording an action, and no earlier one is in doubt. */
  | { readonly kind: "rejected"; readonly error: unknown }
  /** Samva may or may not have accepted a reply. */
  | { readonly kind: "unknown"; readonly error?: unknown; readonly repeat: Repeat }
  /** An action exists for this original, but its state could not be read. */
  | { readonly kind: "unreadable"; readonly actionId: string; readonly error: unknown }
  /** An unresolved reply with other text exists, so this text was not sent. */
  | { readonly kind: "different-text" }
  | { readonly kind: "none" };

export interface ReplyOptions {
  readonly client: SamvaClient;
  readonly config: MailboxConfig;
  readonly store: ReplyStore;
  readonly now?: () => number;
}

/** Samva keeps a finished action's key for at least 24 hours. After that a repeat could send. */
const KEY_SAFE_MILLIS = 23 * 60 * 60 * 1_000;

/**
 * Statuses the API answers with before it records a send, when the body is one it defines. 409 is
 * absent: it can mean an earlier request with this key exists.
 */
const REJECTED_STATUSES = new Set([400, 401, 402, 403, 404, 422]);

const digestOf = (text: string): string => createHash("sha256").update(text).digest("hex");

/**
 * Derived from the original alone, so a repeat finds the earlier action even if the local record
 * is gone. Samva scopes it to the API key: a repeat under another key would be a new send.
 */
const idempotencyKeyFor = (messageId: string): string => `openclaw:reply:${messageId}`;

export class Replies {
  readonly #options: ReplyOptions;

  constructor(options: ReplyOptions) {
    this.#options = options;
  }

  /** `assertAuthorized` runs right before anything is recorded or sent. */
  async reply(
    messageId: string,
    text: string,
    assertAuthorized: () => void,
  ): Promise<ReplyOutcome> {
    const { client, config, store, now = Date.now } = this.#options;
    const digest = digestOf(text);

    const existing = await store.lookup(messageId);
    if (existing?.actionId !== undefined) return this.#readAction(existing.actionId);
    if (existing !== undefined) {
      if (existing.digest !== digest) return { kind: "different-text" };
      try {
        const binding = await this.#verifyCanReply();
        const repeat = this.#repeatOf(existing, binding);
        if (repeat !== "allowed") return { kind: "unknown", repeat };
        await loadEligibleOriginal(client, config, binding, messageId);
      } catch (error) {
        // This says nothing about the earlier request, so its outcome stays unknown.
        const repeat = error instanceof IneligibleError ? "ineligible" : "allowed";
        return { kind: "unknown", error, repeat };
      }
      assertAuthorized();
      return this.#send(messageId, text, existing, true);
    }

    const binding = await this.#verifyCanReply();
    await loadEligibleOriginal(client, config, binding, messageId);
    assertAuthorized();
    const { credentialId } = binding;
    const record = { digest, credentialId, requestedAt: now() };
    if (!(await store.registerIfAbsent(messageId, record))) {
      // Another command claimed this original in the meantime.
      return (await store.lookup(messageId))?.digest === digest
        ? { kind: "unknown", repeat: "allowed" }
        : { kind: "different-text" };
    }
    return this.#send(messageId, text, record, false);
  }

  /** What became of the reply to this original. Never sends. */
  async inspect(messageId: string): Promise<ReplyOutcome> {
    const { client, config, store } = this.#options;
    const record = await store.lookup(messageId);
    if (record === undefined) return { kind: "none" };
    if (record.actionId !== undefined) return this.#readAction(record.actionId);
    try {
      const repeat = this.#repeatOf(record, await verifyBinding(client, config));
      return { kind: "unknown", repeat };
    } catch (error) {
      return { kind: "unknown", error, repeat: "allowed" };
    }
  }

  async #verifyCanReply(): Promise<Binding> {
    const { client, config } = this.#options;
    const binding = await verifyBinding(client, config);
    if (!binding.canReply) throw new BindingError("The key can only read.");
    return binding;
  }

  #repeatOf(record: ReplyRecord, { credentialId }: Binding): Repeat {
    const { now = Date.now } = this.#options;
    // A record without a key ID never matches, so it is never repeated.
    if (record.credentialId !== credentialId) return "key-changed";
    return now() - record.requestedAt > KEY_SAFE_MILLIS ? "too-old" : "allowed";
  }

  async #send(
    messageId: string,
    text: string,
    record: ReplyRecord,
    repeated: boolean,
  ): Promise<ReplyOutcome> {
    const { client, config, store } = this.#options;
    let earlier = false;
    let receipt: Receipt;
    try {
      receipt = await client.mailboxes.reply(
        { id: config.mailboxId, messageId, text },
        // A built-in retry would hide whether an earlier attempt got through.
        { idempotencyKey: idempotencyKeyFor(messageId), maxRetries: 0 },
      );
    } catch (error) {
      if (error instanceof MailboxSendRefusedError) {
        receipt = error.receipt;
      } else if (error instanceof MailboxSendConflictError) {
        // The key already belongs to a reply with other text, from a record this host lost.
        receipt = error.receipt;
        earlier = true;
      } else if (
        !repeated &&
        error instanceof SamvaApiError &&
        REJECTED_STATUSES.has(statusOf(error) ?? 0)
      ) {
        // If this delete fails the original stays claimed, which only blocks a retry with new text.
        await store.delete(messageId).catch(() => false);
        return { kind: "rejected", error };
      } else {
        return { kind: "unknown", error, repeat: "allowed" };
      }
    }
    // If this write fails the record still says "unknown", and the key still finds the action.
    await store
      .register(messageId, { ...record, actionId: receipt.actionId })
      .catch(() => undefined);
    return { kind: "recorded", receipt, earlier };
  }

  async #readAction(actionId: string): Promise<ReplyOutcome> {
    const { client, config } = this.#options;
    try {
      const action = await client.mailboxes.getAction({ id: config.mailboxId, actionId });
      if (action.type !== "reply") throw new Error("Samva returned an action that is not a reply.");
      return {
        kind: "recorded",
        receipt: action.send,
        resolution: action.resolution?.outcome,
        earlier: true,
      };
    } catch (error) {
      return { kind: "unreadable", actionId, error };
    }
  }
}
