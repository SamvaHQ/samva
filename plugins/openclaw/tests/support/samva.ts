import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { SamvaClient } from "samva";
import { WebSocketServer, type WebSocket } from "ws";

import { SYNTHETIC_API_KEY } from "../../src/config";

type Mailboxes = SamvaClient["mailboxes"];
type Whoami = Awaited<ReturnType<SamvaClient["whoami"]["get"]>>;
type Message = Extract<Awaited<ReturnType<Mailboxes["getMessage"]>>, { channel: "email" }>;
type Thread = Awaited<ReturnType<Mailboxes["getThread"]>>;
type Receipt = Awaited<ReturnType<Mailboxes["reply"]>>;

export const ORGANIZATION_ID = "org_synthetic";
export const MAILBOX_ID = "mbx_support";
export const SENDER = "ada@example.com";
/** Text a leak check can search for. It must never leave the fixture. */
export const PRIVATE_TEXT = "private-mail-content";

/** An ID in Samva's format. The SDK checks it when it reads an error body. */
const syntheticId = (prefix: string, name: string | number): string =>
  `${prefix}_${String(name)
    .replace(/[ilou]/g, "x")
    .padStart(16, "0")}`;
export const messageId = (name: string): string => syntheticId("msg", name);
export const threadId = (name: string): string => syntheticId("thread", name);
export const actionId = (number: number): string => syntheticId("mbxact", number);

const AT = "2026-12-01T00:00:00.000Z";

/** How the next reply is decided. The last two answer nothing useful to the caller. */
export type Policy = "none" | "hold" | "refuse" | "accept-then-drop" | "drop";

interface StoredEvent {
  readonly cursor: number;
  readonly type: string;
  readonly data: Record<string, unknown>;
}

interface StoredAction {
  readonly id: string;
  readonly key: string;
  readonly body: string;
  receipt: Receipt;
  resolution: { outcome: "approved" | "denied" | "cancelled" } | null;
}

export interface SyntheticMail {
  readonly message: Message;
  readonly thread: Thread;
  readonly rawHeaders: string;
}

export const syntheticMail = (
  name: string,
  overrides: {
    message?: Partial<Message>;
    thread?: Partial<Thread>;
    rawHeaders?: string;
  } = {},
): SyntheticMail => {
  return {
    message: {
      id: messageId(name),
      threadId: threadId(name),
      conversationId: syntheticId("conv", name),
      direction: "inbound",
      channel: "email",
      from: { address: SENDER, displayName: PRIVATE_TEXT },
      occurredAt: AT,
      recipients: [{ kind: "to", address: "support@example.com" }],
      replyTo: [],
      subject: PRIVATE_TEXT,
      text: PRIVATE_TEXT,
      headers: { messageId: `<${name}@example.com>`, inReplyTo: null, references: [] },
      authentication: null,
      attachments: [],
      ...overrides.message,
    } as Message,
    thread: {
      id: threadId(name),
      channel: "email",
      folder: "inbox",
      subject: PRIVATE_TEXT,
      read: false,
      ...overrides.thread,
    } as Thread,
    rawHeaders: overrides.rawHeaders ?? `From: ${SENDER}\r\nSubject: ${PRIVATE_TEXT}`,
  };
};

/**
 * The part of Samva this plugin uses, on loopback: identity, one mailbox, its mail, its event
 * stream and replies with idempotency keys and a send policy.
 */
export class SyntheticSamva {
  whoami: Whoami = {
    organization: {
      id: ORGANIZATION_ID,
      slug: "synthetic",
      name: "Synthetic",
      hostedAddresses: [{ address: "synthetic@samva.email", available: false, sendable: true }],
    },
    credential: {
      type: "apiKey",
      id: "key_synthetic",
      name: "openclaw",
      start: null,
      access: {
        mode: "restricted",
        resources: {},
        mailboxes: { permissions: ["read", "send"], mailboxIds: [MAILBOX_ID] },
      },
    },
  };
  kind: "shared" | "personal" = "shared";
  policy: Policy = "none";
  /** Answers every reply with this status before recording anything. */
  rejectReplies: number | undefined;
  /** Cursors below this have left retention. */
  oldestCursor = 0;
  readonly mail = new Map<string, SyntheticMail>();
  readonly actions = new Map<string, StoredAction>();
  /** Reply requests that reached the server, including repeats of one key. */
  replyRequests = 0;
  /** Cursors the plugin connected with, in order. */
  readonly connections: Array<string | null> = [];
  /** `METHOD path` of every API request. */
  readonly requests: string[] = [];

  readonly #events: StoredEvent[] = [];
  readonly #sockets = new Set<WebSocket>();
  readonly #webSockets = new WebSocketServer({ noServer: true });
  readonly #server = createServer((request, response) => {
    this.#answer(request, response).catch(() => response.destroy());
  });
  origin = "";

  async listen(): Promise<this> {
    this.#server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url ?? "/", this.origin);
      const refusal = this.#refuseStream(request, url);
      if (refusal !== undefined) {
        socket.end(`HTTP/1.1 ${refusal.status} Refused\r\nConnection: close\r\n\r\n`);
        return;
      }
      this.#webSockets.handleUpgrade(request, socket, head, (client) => {
        const cursor = url.searchParams.get("cursor");
        this.connections.push(cursor);
        this.#sockets.add(client);
        client.on("close", () => this.#sockets.delete(client));
        client.on("message", (data) => {
          if (String(data).includes("ping")) client.send(JSON.stringify({ kind: "pong" }));
        });
        const from = cursor === null ? this.#latest : Number(cursor);
        for (const event of this.#events) if (event.cursor > from) this.#deliver(client, event);
        client.send(JSON.stringify({ kind: "live", cursor: String(this.#latest) }));
      });
    });
    await new Promise<void>((resolve) => {
      this.#server.listen(0, "127.0.0.1", resolve);
    });
    this.origin = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }

  async close(): Promise<void> {
    for (const socket of this.#sockets) socket.terminate();
    this.#webSockets.close();
    this.#server.closeAllConnections();
    await new Promise((resolve) => {
      this.#server.close(resolve);
    });
  }

  get streams(): number {
    return this.#sockets.size;
  }

  get #latest(): number {
    return this.#events.at(-1)?.cursor ?? 100;
  }

  /** Store mail and publish its arrival. */
  receive(mail: SyntheticMail, mailboxId = MAILBOX_ID): SyntheticMail {
    this.mail.set(mail.message.id, mail);
    this.publish("mailbox.message.received", {
      mailboxId,
      message: { ...mail.message },
      thread: { ...mail.thread },
    });
    return mail;
  }

  publish(type: string, data: Record<string, unknown>): void {
    const event = { cursor: this.#latest + 1, type, data };
    this.#events.push(event);
    for (const socket of this.#sockets) this.#deliver(socket, event);
  }

  /** Deliver the newest event again under its own cursor, as at-least-once delivery may. */
  repeatLast(): void {
    const event = this.#events.at(-1);
    if (event !== undefined) for (const socket of this.#sockets) this.#deliver(socket, event);
  }

  disconnect(closeCode: number): void {
    for (const socket of this.#sockets) socket.close(closeCode);
  }

  /** Decide a held reply the way a person in Samva Mail would. */
  resolve(id: string, outcome: "approved" | "denied"): void {
    const action = [...this.actions.values()].find((candidate) => candidate.id === id);
    if (action === undefined) throw new Error("No such action.");
    action.resolution = { outcome };
    action.receipt = { ...action.receipt, state: outcome === "approved" ? "accepted" : "notSent" };
  }

  #deliver(socket: WebSocket, { cursor, type, data }: StoredEvent): void {
    socket.send(
      JSON.stringify({
        kind: "event",
        cursor: String(cursor),
        id: `whevt_${cursor}`,
        event: { type, timestamp: AT, data },
      }),
    );
  }

  #refuseStream(request: IncomingMessage, url: URL) {
    if (!this.#authorized(request)) return { status: 401, body: { _tag: "UnauthorizedError" } };
    const cursor = url.searchParams.get("cursor");
    if (url.searchParams.get("mailboxId") !== MAILBOX_ID) {
      return { status: 404, body: { _tag: "ResourceNotFoundError" } };
    }
    if (cursor === null) return undefined;
    if (!/^\d+$/.test(cursor)) {
      const fields = { cursor: ["Unknown cursor"] };
      return { status: 422, body: { _tag: "ValidationError", message: "Invalid", fields } };
    }
    return Number(cursor) < this.oldestCursor
      ? { status: 410, body: { _tag: "CursorExpiredError", message: "Expired" } }
      : undefined;
  }

  #authorized(request: IncomingMessage): boolean {
    return (
      request.headers["x-api-key"] === SYNTHETIC_API_KEY ||
      request.headers.authorization === `Bearer ${SYNTHETIC_API_KEY}`
    );
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", this.origin);
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const { pathname } = url;
    this.requests.push(`${request.method} ${pathname}`);

    const raw = /^\/raw\/(\w+)$/.exec(pathname)?.[1];
    if (raw !== undefined) {
      const mail = this.mail.get(raw);
      // A presigned download must not be handed the API key.
      if (mail === undefined || this.#authorized(request)) return send(403, {});
      response.end(`${mail.rawHeaders}\r\n\r\n${PRIVATE_TEXT}`);
      return;
    }
    if (!this.#authorized(request)) {
      return send(401, { _tag: "UnauthorizedError", message: PRIVATE_TEXT });
    }
    if (pathname === "/v1/mailboxes/events") {
      const refusal = this.#refuseStream(request, url);
      return send(refusal?.status ?? 426, refusal?.body ?? { _tag: "UpgradeRequiredError" });
    }
    if (pathname === "/v1/whoami") return send(200, this.whoami);

    const mailbox = `/v1/mailboxes/${MAILBOX_ID}`;
    const missing = {
      _tag: "ResourceNotFoundError",
      message: PRIVATE_TEXT,
      resource: "message",
      id: "missing",
    };
    if (pathname === mailbox) {
      return send(200, {
        id: MAILBOX_ID,
        kind: this.kind,
        endpoints: [
          { id: syntheticId("mbxe", 1), channel: "email", address: "support@example.com" },
        ],
      });
    }
    const [collection, id = "", verb] = pathname.startsWith(`${mailbox}/`)
      ? pathname.slice(mailbox.length + 1).split("/")
      : [];
    if (collection === "threads") {
      const threads = [...this.mail.values()].map(({ thread }) => thread);
      if (id === "") return send(200, { items: threads, nextCursor: null });
      const thread = threads.find((candidate) => candidate.id === id);
      return thread === undefined ? send(404, missing) : send(200, thread);
    }
    if (collection === "actions") {
      const action = [...this.actions.values()].find((candidate) => candidate.id === id);
      if (action === undefined) return send(404, missing);
      const { receipt, resolution } = action;
      return send(200, { id, type: "reply", state: receipt.state, resolution, send: receipt });
    }
    const mail = collection === "messages" ? this.mail.get(id) : undefined;
    if (mail === undefined) return send(404, missing);
    if (verb === undefined) return send(200, mail.message);
    if (verb === "raw") {
      return send(200, { url: `${this.origin}/raw/${id}`, expiresAt: "2099-01-01T00:00:00.000Z" });
    }
    if (verb === "reply" && request.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const { credential } = this.whoami;
      const actor = credential.type === "apiKey" ? credential.id : credential.user.id;
      // Samva scopes keys to the caller, so the same key from another caller is a new send.
      const key = `${actor}:${String(request.headers["idempotency-key"])}`;
      return this.#reply(key, Buffer.concat(chunks).toString("utf8"), mail, send, response);
    }
    send(404, missing);
  }

  #reply(
    key: string,
    body: string,
    mail: SyntheticMail,
    send: (status: number, body: unknown) => void,
    response: ServerResponse,
  ): void {
    this.replyRequests += 1;
    if (this.rejectReplies !== undefined) {
      return send(this.rejectReplies, { _tag: "ForbiddenError", message: PRIVATE_TEXT });
    }
    if (this.policy === "drop") return void response.destroy();
    const known = this.actions.get(key);
    if (known !== undefined && known.body !== body) {
      const conflict = { _tag: "MailboxSendConflictError", message: PRIVATE_TEXT };
      return send(409, { ...conflict, resource: "action", id: known.id, receipt: known.receipt });
    }
    const action = known ?? this.#record(key, body, mail);
    if (known === undefined && this.policy === "accept-then-drop") return void response.destroy();
    if (action.receipt.decision?.outcome === "refuse") {
      const refused = { _tag: "MailboxSendRefusedError", message: PRIVATE_TEXT };
      return send(403, { ...refused, receipt: action.receipt });
    }
    send(202, action.receipt);
  }

  #record(key: string, body: string, mail: SyntheticMail): StoredAction {
    const id = actionId(this.actions.size + 1);
    const outcomes = { hold: "hold", refuse: "refuse" } as const;
    const outcome =
      this.policy === "hold" || this.policy === "refuse" ? outcomes[this.policy] : null;
    const states = { hold: "approvalRequired", refuse: "notSent" } as const;
    const receipt = {
      actionId: id,
      draftId: null,
      messageId: outcome === null ? messageId(`sent${this.actions.size + 1}`) : null,
      threadId: mail.thread.id,
      state: outcome === null ? "queued" : states[outcome],
      acceptedAt: null,
      waitReason: null,
      reviewExpectedAt: null,
      skippedRecipients: [],
      executeUntil: null,
      retryAt: null,
      problem: outcome === "refuse" ? { code: "policy_refused", message: PRIVATE_TEXT } : null,
      retryEligible: false,
      decision:
        outcome === null
          ? null
          : {
              id: syntheticId("pdec", 1),
              reviewRound: 1,
              requirement: outcome === "hold" ? "person" : "never",
              decider: "rule",
              outcome,
              reason: PRIVATE_TEXT,
              scopes: [{ kind: "apiKey", id: "key_synthetic" }],
            },
      createdAt: AT,
      updatedAt: AT,
    } satisfies Receipt;
    const action: StoredAction = { id, key, body, receipt, resolution: null };
    this.actions.set(key, action);
    return action;
  }
}
