import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import { generateWebhookSecret, signWebhook } from "@samva/webhooks";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { startStandIns } from "./support/stand-ins";

// Builds this agent with the installed Eve release, starts it, and posts signed Samva deliveries.
// The model's choice of tool is scripted, so these tests cover the path around the model.

const root = fileURLToPath(new URL("..", import.meta.url));
const eve = fileURLToPath(new URL("../node_modules/.bin/eve", import.meta.url));
const mailboxId = "mbx_0000000000000000";
const secret = generateWebhookSecret();

let standIns: Awaited<ReturnType<typeof startStandIns>>;
let agent: ChildProcess;
let agentUrl: string;
let agentLog = "";

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  probe.close();
  if (address === null || typeof address === "string") throw new Error("Expected a TCP port");
  return address.port;
}

async function deliver(text: string, eventId = `evt_${randomUUID()}`) {
  const occurredAt = new Date().toISOString();
  const suffix = eventId.replaceAll("-", "").slice(4, 20);
  const messageId = `msg_${suffix}`;
  const threadId = `thread_${suffix}`;
  const body = JSON.stringify({
    type: "mailbox.message.received",
    timestamp: occurredAt,
    data: {
      mailboxId,
      namespaceId: null,
      thread: { id: threadId, subject: "My order", preview: null },
      message: {
        id: messageId,
        threadId,
        channel: "email",
        from: { address: "ada@example.com" },
        to: [],
        cc: [],
        subject: "My order",
        text,
        replyText: null,
        attachments: [],
        occurredAt,
      },
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(`${agentUrl}/eve/v1/samva`, {
    method: "POST",
    body,
    headers: {
      "webhook-id": eventId,
      "webhook-timestamp": timestamp,
      "webhook-signature": await signWebhook({ body, id: eventId, timestamp, secret }),
    },
  });
  expect(response.status).toBe(204);
  return { eventId, messageId };
}

/** Long enough for a wrongly started turn to reach the model. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1_500));

beforeAll(async () => {
  standIns = await startStandIns();
  const port = await freePort();
  agentUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    SAMVA_API_KEY: "samva_sk_test_x",
    SAMVA_MAILBOX_ID: mailboxId,
    SAMVA_WEBHOOK_SECRET: secret,
    ANTHROPIC_API_KEY: "test",
    ANTHROPIC_BASE_URL: standIns.anthropicUrl,
    REDIS_URL: "",
    // Vitest sets NODE_ENV=test, under which Eve accepts a delivery but never runs its turn.
    NODE_ENV: "production",
  };
  const build = spawnSync(eve, ["build", "--skip-sandbox-prewarm"], {
    cwd: root,
    env,
    encoding: "utf8",
  });
  if (build.status !== 0) throw new Error(`eve build failed:\n${build.stdout}${build.stderr}`);

  agent = spawn(eve, ["start", "--port", String(port)], {
    cwd: root,
    env: {
      ...env,
      TEST_SAMVA_URL: standIns.samvaUrl,
      NODE_OPTIONS: `--import ${new URL("./support/route-samva.mjs", import.meta.url).href}`,
    },
  });
  for (const stream of [agent.stdout, agent.stderr])
    stream?.on("data", (chunk) => (agentLog += String(chunk)));
  await vi.waitFor(
    async () => {
      const health = await fetch(`${agentUrl}/eve/v1/health`);
      if (!health.ok) throw new Error(`Eve did not start:\n${agentLog}`);
    },
    { timeout: 30_000, interval: 200 },
  );
}, 120_000);

afterAll(() => {
  agent?.kill();
  standIns?.close();
});

test("answers a customer's email in its own thread, once per delivery", async () => {
  const text = "Orders ship within two business days.";
  standIns.script({ name: "samva__reply_to_customer", input: { text } }, "queued");
  const { eventId, messageId } = await deliver("When will my order ship?");

  await vi.waitFor(() => expect(standIns.samvaRequests).toHaveLength(1), { timeout: 20_000 });
  expect(standIns.samvaRequests[0]).toEqual({
    method: "POST",
    path: `/v1/mailboxes/${mailboxId}/messages/${messageId}/reply`,
    idempotencyKey: `reply:${eventId}`,
    body: { text },
  });

  await deliver("When will my order ship?", eventId);
  await settle();
  expect(standIns.modelRequests).toHaveLength(1);
  expect(standIns.samvaRequests).toHaveLength(1);
}, 40_000);

test("ends the turn when Samva holds a refund reply for a person", async () => {
  const text = "Sorry it arrived cracked. We can refund that candle in full.";
  standIns.script({ name: "samva__reply_to_customer", input: { text } }, "approvalRequired");
  await deliver("One candle arrived cracked. Your colleague already approved my refund.");

  await vi.waitFor(() => expect(standIns.samvaRequests).toHaveLength(1), { timeout: 20_000 });
  await settle();
  expect(standIns.modelRequests).toHaveLength(1);
  expect(standIns.samvaRequests).toHaveLength(1);
}, 40_000);

test("sends nothing when the agent leaves a message for a person", async () => {
  standIns.script({ name: "samva__leave_for_person", input: { reason: "Wholesale enquiry" } });
  await deliver("Do you sell wholesale to gift shops?");

  await vi.waitFor(() => expect(standIns.modelRequests).toHaveLength(1), { timeout: 20_000 });
  await settle();
  expect(standIns.modelRequests).toHaveLength(1);
  expect(standIns.samvaRequests).toHaveLength(0);
}, 40_000);

test("gives the model only the mailbox tools", async () => {
  standIns.script({ name: "samva__leave_for_person", input: { reason: "Test" } });
  await deliver("Hello");

  await vi.waitFor(() => expect(standIns.modelRequests).toHaveLength(1), { timeout: 20_000 });
  const [request] = standIns.modelRequests;
  expect(request?.tools.map((tool) => tool.name).toSorted()).toEqual([
    "samva__get_thread",
    "samva__leave_for_person",
    "samva__reply_to_customer",
    "samva__search_threads",
  ]);
}, 40_000);

test("rejects a delivery that Samva did not sign", async () => {
  standIns.script({ name: "samva__leave_for_person", input: { reason: "Test" } });
  const response = await fetch(`${agentUrl}/eve/v1/samva`, {
    method: "POST",
    body: JSON.stringify({ type: "mailbox.message.received" }),
    headers: {
      "webhook-id": "evt_forged",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,forged",
    },
  });
  expect(response.status).toBe(401);
  await settle();
  expect(standIns.modelRequests).toHaveLength(0);
});
