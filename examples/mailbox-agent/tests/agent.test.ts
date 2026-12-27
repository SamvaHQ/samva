import { strict as assert } from "node:assert";

import { createClient, MailboxEventStreamError, WhatsAppServiceWindowClosedError } from "samva";
import type { MailboxEvent, MailboxEventStreamOptions, MailboxSendReceipt } from "samva";
import { test, vi } from "vitest";

import { handleEvent, runMailboxAgent } from "../src/agent";
import type { CursorStore } from "../src/agent";

const received = (id: string, overrides: Record<string, unknown> = {}): MailboxEvent => ({
  cursor: `cursor-${id}`,
  id,
  type: "mailbox.message.received",
  timestamp: "2026-10-10T12:00:00.000Z",
  data: {
    mailboxId: "mbx_01",
    message: {
      id: `msg_${id}`,
      from: { address: "ada@example.com" },
      subject: "Invoice question",
      text: "Where is my invoice?",
      ...overrides,
    },
  },
});

const memoryStore = (initial?: string) => {
  let cursor = initial;
  const saved: string[] = [];
  const store: CursorStore = {
    load: async () => cursor,
    save: async (next) => {
      cursor = next;
      saved.push(next);
    },
    clear: async () => {
      cursor = undefined;
    },
  };
  return { store, saved, current: () => cursor };
};

type Stream = (options: MailboxEventStreamOptions) => AsyncIterable<MailboxEvent>;

const of = (...events: MailboxEvent[]): Stream =>
  async function* () {
    yield* events;
  };

const failing = (tag: "CursorExpiredError" | "UnauthorizedError"): Stream =>
  async function* () {
    yield* [] as MailboxEvent[];
    throw new MailboxEventStreamError({ _tag: tag, message: tag });
  };

const sendReceipt = (
  state: MailboxSendReceipt["state"] = "approvalRequired",
): MailboxSendReceipt => ({
  actionId: "mbxact_01",
  state,
  messageId: state === "accepted" || state === "completed" ? "msg_reply" : null,
  acceptedAt: state === "accepted" || state === "completed" ? "2026-10-13T12:00:00.000Z" : null,
  draftId: null,
  threadId: "thr_01",
  executeUntil: state === "approvalRequired" ? null : "2026-10-13T12:15:00.000Z",
  retryAt: null,
  problem: null,
  retryEligible: false,
  decision: null,
  waitReason: null,
  reviewExpectedAt: null,
  skippedRecipients: [],
  createdAt: "2026-10-13T12:00:00.000Z",
  updatedAt: "2026-10-13T12:00:00.000Z",
});

const threadPage = {
  items: [
    {
      id: "thr_01",
      channel: "email",
      endpointId: null,
      subject: "Invoice question",
      preview: "Where is my invoice?",
      from: null,
      messageCount: 1,
      hasAttachments: false,
      hasDraft: false,
      folder: "inbox",
      priority: "normal",
      labels: [],
      read: false,
      starred: false,
      snoozedUntil: null,
      doneAt: null,
      closedAt: null,
      closedBy: null,
      lastActivityAt: "2026-10-10T12:00:00.000Z",
    },
  ],
  nextCursor: "more-unread",
};

/**
 * The agent talks to the real client, so the test asserts the HTTP requests it builds.
 * Only the event stream is replaced: it opens a WebSocket the test cannot serve.
 */
const createHarness = (streams: ReadonlyArray<Stream>) => {
  const replies: Request[] = [];
  const threadQueries: URLSearchParams[] = [];
  const connects: MailboxEventStreamOptions[] = [];
  let next = 0;

  const client = createClient({
    apiKey: "samva_sk_test_mailbox_agent",
    baseUrl: "https://api.samva.test",
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (
          request.method === "POST" &&
          /^\/v1\/mailboxes\/mbx_01\/messages\/[^/]+\/reply$/.test(url.pathname)
        ) {
          replies.push(request);
          return Response.json(sendReceipt(), { status: 200 });
        }
        if (request.method === "GET" && url.pathname === "/v1/mailboxes/mbx_01/threads") {
          threadQueries.push(url.searchParams);
          return Response.json(threadPage);
        }
        throw new Error(`Unexpected request: ${request.method} ${url}`);
      },
      { preconnect: () => {} },
    ),
  });

  const events = client.mailboxes.events;
  vi.spyOn(client.mailboxes, "events").mockImplementation((options = {}) => {
    connects.push(options);
    const stream = streams[next++];
    assert.ok(stream, "unexpected extra connection");
    const connection = events(options);
    vi.spyOn(connection, Symbol.asyncIterator).mockImplementation(() =>
      stream(options)[Symbol.asyncIterator](),
    );
    return connection;
  });

  return { client, replies, connects, threadQueries };
};

test("replies in approval mode and saves the cursor after handling", async () => {
  const { client, replies } = createHarness([of(received("evt_1"))]);
  const { store, saved } = memoryStore();
  const lines: string[] = [];

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: (line) => lines.push(line) });

  assert.equal(replies.length, 1);
  const reply = replies[0];
  assert.ok(reply);
  assert.equal(reply.headers.get("idempotency-key"), "reply:evt_1");
  assert.equal(new URL(reply.url).pathname, "/v1/mailboxes/mbx_01/messages/msg_evt_1/reply");
  assert.deepEqual(await reply.json(), {
    text: 'Thanks for writing about "Invoice question". A person will follow up shortly.',
  });
  assert.deepEqual(saved, ["cursor-evt_1"]);
  assert.match(lines[0] ?? "", /approvalRequired, action mbxact_01/);
});

test("resumes from the stored cursor and scopes the stream to one mailbox", async () => {
  const { client, connects } = createHarness([of()]);
  const { store } = memoryStore("cursor-old");

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} });

  assert.equal(connects[0]?.cursor, "cursor-old");
  assert.deepEqual(connects[0]?.mailboxIds, ["mbx_01"]);
});

test("does not save the cursor when the reply fails", async () => {
  const { client } = createHarness([of(received("evt_1"))]);
  vi.spyOn(client.mailboxes, "reply").mockRejectedValue(new Error("boom"));
  const { store, saved } = memoryStore();

  await assert.rejects(runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} }));
  assert.deepEqual(saved, []);
});

test.each([
  ["automated sender", { from: { address: "no-reply@example.com" } }],
  ["SMS", { channel: "sms" }],
  ["unknown channel", { channel: "other" }],
] as const)("skips %s without replying", async (_, message) => {
  const { client, replies } = createHarness([of(received("evt_1", message))]);
  const { store, saved } = memoryStore();

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} });

  assert.equal(replies.length, 0);
  assert.deepEqual(saved, ["cursor-evt_1"]);
});

test("keeps a malformed email at the current cursor for investigation", async () => {
  const { client, replies } = createHarness([
    of(received("evt_1", { channel: "email", from: null })),
  ]);
  const { store, saved } = memoryStore();
  await assert.rejects(
    runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} }),
    /Malformed/,
  );
  assert.deepEqual(saved, []);
  assert.equal(replies.length, 0);
});

const whatsapp = (id: string): MailboxEvent =>
  received(id, {
    channel: "whatsapp",
    from: { address: "+16175559876" },
    subject: null,
    text: "Has my order shipped?",
  });

test("answers a WhatsApp message through the same call, naming the channel", async () => {
  const { client, replies } = createHarness([of(whatsapp("evt_1"))]);
  const { store, saved } = memoryStore();

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} });

  assert.equal(replies.length, 1);
  assert.deepEqual(await replies[0]?.json(), {
    channel: "whatsapp",
    text: "Thanks for your message. A person will follow up shortly.",
  });
  assert.deepEqual(saved, ["cursor-evt_1"]);
});

test("skips a WhatsApp reply when the service window has closed", async () => {
  const { client } = createHarness([of(whatsapp("evt_1"))]);
  vi.spyOn(client.mailboxes, "reply").mockRejectedValue(
    new WhatsAppServiceWindowClosedError({
      closedAt: "2026-10-16T09:12:00.000Z",
      message: "The 24-hour service window closed.",
    }),
  );
  const { store, saved } = memoryStore();
  const lines: string[] = [];

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: (line) => lines.push(line) });

  assert.match(lines[0] ?? "", /service window closed at 2026-10-16T09:12:00.000Z/);
  assert.deepEqual(saved, ["cursor-evt_1"]);
});

test("samples one page of unread threads and restarts without the expired cursor", async () => {
  const { client, connects, replies, threadQueries } = createHarness([
    failing("CursorExpiredError"),
    of(received("evt_9")),
  ]);
  const { store, current } = memoryStore("cursor-stale");
  const lines: string[] = [];

  await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: (line) => lines.push(line) });

  assert.equal(connects[0]?.cursor, "cursor-stale");
  assert.equal(connects[1]?.cursor, undefined);
  assert.equal(replies.length, 1);
  assert.equal(threadQueries.length, 1);
  assert.deepEqual(Object.fromEntries(threadQueries[0] ?? []), { unread: "true", limit: "20" });
  assert.equal(current(), "cursor-evt_9");
  assert.ok(lines.some((line) => line.includes("Review at least 1 unread thread.")));
});

test("rethrows other stream errors", async () => {
  const { client } = createHarness([failing("UnauthorizedError")]);
  const { store } = memoryStore();

  await assert.rejects(runMailboxAgent(client, { mailboxId: "mbx_01", store, log: () => {} }));
});

test.each(["queued", "accepted", "completed", "notSent", "uncertain"] as const)(
  "logs a %s receipt without claiming recipient delivery",
  async (state) => {
    const { client } = createHarness([]);
    vi.spyOn(client.mailboxes, "reply").mockResolvedValue(sendReceipt(state));
    const lines: string[] = [];

    await handleEvent(client, received("evt_1"), (line) => lines.push(line));

    assert.deepEqual(lines, [`reply to msg_evt_1: ${state}, action mbxact_01`]);
  },
);

test("replays a lost reply response with the same key and body", async () => {
  const replies: Request[] = [];
  let attempt = 0;
  const client = createClient({
    apiKey: "samva_sk_test_mailbox_agent",
    baseUrl: "https://api.samva.test",
    maxRetries: 0,
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        attempt += 1;
        replies.push(request);
        if (attempt === 1) throw new TypeError("response lost");
        return Response.json(sendReceipt());
      },
      { preconnect: () => {} },
    ),
  });
  const event = received("evt_1");

  await assert.rejects(handleEvent(client, event, () => {}));
  await handleEvent(client, event, () => {});

  assert.equal(replies.length, 2);
  const [first, second] = replies;
  assert.ok(first && second);
  assert.equal(first.headers.get("idempotency-key"), second.headers.get("idempotency-key"));
  assert.equal(first.headers.get("idempotency-key"), "reply:evt_1");
  assert.deepEqual(await first.text(), await second.text());
});

test.each(["mailbox.message.delivered", "mailbox.message.read", "mailbox.message.failed"] as const)(
  "advances the cursor for %s without replying",
  async (type) => {
    const event: MailboxEvent = { ...received("evt_delivery"), type };
    const { client, replies } = createHarness([of(event)]);
    const { store, saved } = memoryStore();
    const lines: string[] = [];

    await runMailboxAgent(client, { mailboxId: "mbx_01", store, log: (line) => lines.push(line) });

    assert.deepEqual(replies, []);
    assert.deepEqual(saved, ["cursor-evt_delivery"]);
    assert.deepEqual(lines, []);
  },
);
