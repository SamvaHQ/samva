import { afterEach, beforeEach, expect, test } from "vitest";

import { Memory, startPlugin } from "./support/plugin";
import {
  actionId,
  MAILBOX_ID,
  messageId,
  PRIVATE_TEXT,
  SyntheticSamva,
  syntheticMail,
} from "./support/samva";

const ONE = messageId("one");

let samva: SyntheticSamva;
let plugin: ReturnType<typeof startPlugin>;

beforeEach(async () => {
  samva = await new SyntheticSamva().listen();
  samva.mail.set(ONE, syntheticMail("one"));
  plugin = startPlugin(samva);
});
afterEach(() => samva.close());

const onlyAction = () => [...samva.actions.values()][0];

test("replies in the thread and says it was not held when no policy applies", async () => {
  const answer = await plugin.command(`reply ${ONE} Thanks,\nwe are on it.`);
  expect(answer).toContain("can go out without review");
  expect(answer).toContain(actionId(1));
  // The request names an original and text. It has no field for a recipient.
  expect(JSON.parse(onlyAction()?.body ?? "")).toEqual({ text: "Thanks,\nwe are on it." });
});

test("reports a held reply as unsent and follows the decision", async () => {
  samva.policy = "hold";
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain(
    "Held for review. Nothing has been sent.",
  );
  expect(await plugin.command(`receipt ${ONE}`)).toContain("Held for review");
  samva.resolve(actionId(1), "denied");
  expect(await plugin.command(`receipt ${ONE}`)).toContain("Denied in review. Nothing was sent.");
  // A denial is final here: asking again cannot send.
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("Denied in review");
  expect(samva.replyRequests).toBe(1);
});

test("reports an approved reply as accepted, not delivered", async () => {
  samva.policy = "hold";
  await plugin.command(`reply ${ONE} Thanks`);
  samva.resolve(actionId(1), "approved");
  expect(await plugin.command(`receipt ${ONE}`)).toContain("does not confirm delivery");
});

test("reports a policy refusal without its reason", async () => {
  samva.policy = "refuse";
  const answer = await plugin.command(`reply ${ONE} Thanks`);
  expect(answer).toContain("Refused by policy. Nothing was sent.");
  expect(answer).not.toContain(PRIVATE_TEXT);
  expect(await plugin.command(`receipt ${ONE}`)).toContain("Refused by policy");
});

test("a rejected request leaves the original answerable", async () => {
  samva.rejectReplies = 403;
  const answer = await plugin.command(`reply ${ONE} Thanks`);
  expect(answer).toBe("Samva rejected the reply (ForbiddenError, HTTP 403). Nothing was sent.");
  samva.rejectReplies = undefined;
  expect(await plugin.command(`reply ${ONE} Other text`)).toContain("Queued");
});

test("treats a conflict without a receipt as unknown", async () => {
  samva.rejectReplies = 409;
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("The outcome is unknown");
  expect(plugin.memory.replies.has(ONE)).toBe(true);
});

test("finds a reply whose answer was lost, without sending again", async () => {
  samva.policy = "accept-then-drop";
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("The outcome is unknown");
  // Neither other text nor a restart may start a second reply.
  expect(await plugin.command(`reply ${ONE} Different`)).toContain("was not sent");
  const restarted = startPlugin(samva, { memory: plugin.memory });
  expect(await restarted.command(`receipt ${ONE}`)).toContain("The outcome is unknown");
  expect(await restarted.command(`reply ${ONE} Thanks`)).toContain("Queued");
  expect(samva.actions.size).toBe(1);
  expect(samva.replyRequests).toBe(2);
});

test("a rejected repeat does not settle an earlier unknown outcome", async () => {
  samva.policy = "drop";
  await plugin.command(`reply ${ONE} Thanks`);
  samva.rejectReplies = 403;
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("The outcome is unknown");
  samva.mail.set(ONE, syntheticMail("one", { thread: { folder: "spam" } }));
  const answer = await plugin.command(`reply ${ONE} Thanks`);
  expect(answer).toContain("The outcome is unknown");
  expect(answer).toContain("Nothing was sent now");
  expect(answer).toContain("in spam");
  expect(plugin.memory.replies.has(ONE)).toBe(true);
});

test("stops repeating before Samva may forget the key", async () => {
  let time = Date.parse("2026-12-01T00:00:00Z");
  plugin = startPlugin(samva, { now: () => time });
  samva.policy = "accept-then-drop";
  await plugin.command(`reply ${ONE} Thanks`);
  time += 23 * 60 * 60 * 1_000 + 1;
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("too old to repeat safely");
  expect(samva.replyRequests).toBe(1);
});

test("a lost local record cannot lead to a second reply", async () => {
  await plugin.command(`reply ${ONE} Thanks`);
  const forgetful = startPlugin(samva, { memory: new Memory() });
  expect(await forgetful.command(`reply ${ONE} Different`)).toContain("already has a reply");
  expect(samva.actions.size).toBe(1);
});

const useKey = (id: string) => Object.assign(samva.whoami.credential, { id });

test("does not repeat an unknown outcome after the API key changed", async () => {
  samva.policy = "accept-then-drop";
  await plugin.command(`reply ${ONE} Thanks`);
  useKey("key_rotated");
  const rotated = startPlugin(samva, { memory: plugin.memory });
  for (const command of [`reply ${ONE} Thanks`, `receipt ${ONE}`]) {
    const answer = await rotated.command(command);
    expect(answer).toContain("made with a different API key");
    expect(answer).toContain("Open the thread in Samva Mail");
  }
  expect(samva.replyRequests).toBe(1);

  // The record outlives the change, so the original key can still settle it.
  useKey("key_synthetic");
  expect(await rotated.command(`reply ${ONE} Thanks`)).toContain("Queued");
  expect(samva.actions.size).toBe(1);
});

test("does not repeat an unknown outcome recorded without its key", async () => {
  samva.policy = "accept-then-drop";
  await plugin.command(`reply ${ONE} Thanks`);
  const record = plugin.memory.replies.get(ONE);
  plugin.memory.replies.set(ONE, { ...record, credentialId: undefined } as never);
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("the key was not recorded");
  expect(samva.replyRequests).toBe(1);
});

test("a changed key still reads a settled reply instead of sending", async () => {
  await plugin.command(`reply ${ONE} Thanks`);
  useKey("key_rotated");
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("already has a reply");
  expect(samva.replyRequests).toBe(1);
});

test("two commands at once send one reply", async () => {
  await Promise.all([
    plugin.command(`reply ${ONE} Thanks`),
    plugin.command(`reply ${ONE} Different`),
  ]);
  expect(samva.actions.size).toBe(1);
  expect(samva.replyRequests).toBe(1);
});

test.each([
  ["Auto-Submitted: auto-replied"],
  ["Auto-Submitted:\r\n auto-generated; type=x"],
  ["Precedence: bulk"],
  ["Return-Path: <>"],
  ["List-Id: <news.example.com>"],
  ["Content-Type: multipart/report; report-type=delivery-status"],
])("refuses automated mail marked %j", async (rawHeaders) => {
  samva.mail.set(ONE, syntheticMail("one", { rawHeaders }));
  expect(await plugin.command(`reply ${ONE} Thanks`)).toMatch(/^Nothing was sent\. .*bounce/);
  expect(samva.replyRequests).toBe(0);
});

test.each<[string, Parameters<typeof syntheticMail>[1]]>([
  ["an outbound message", { message: { direction: "outbound" } }],
  ["its own address", { message: { from: { address: "Support@example.com" } as never } }],
  ["a no-reply sender", { message: { from: { address: "no-reply@example.com" } as never } }],
  ["a bounce sender", { message: { from: { address: "mailer-daemon@example.com" } as never } }],
  ["a redirected reply", { message: { replyTo: ["elsewhere@example.net"] } }],
  ["a warned message", { message: { safety: { level: "warning", reasons: ["phishing"] } } }],
  ["a chat message", { message: { channel: "whatsapp" as never } }],
  ["a spam thread", { thread: { folder: "spam" } }],
  ["an unsafe thread", { thread: { safety: "protected" } }],
  ["a mailing list", { thread: { unsubscribe: { method: "link" } } }],
  ["unreadable headers", { rawHeaders: "X: ".padEnd(600 * 1024, "x") }],
])("refuses %s", async (_, overrides) => {
  samva.mail.set(ONE, syntheticMail("one", overrides));
  expect(await plugin.command(`reply ${ONE} Thanks`)).toMatch(/^Nothing was sent\. /);
  expect(samva.replyRequests).toBe(0);
  expect(plugin.memory.replies.size).toBe(0);
});

test("refuses a message the key cannot see, and a key that cannot send", async () => {
  expect(await plugin.command(`reply ${messageId("other")} Thanks`)).toBe(
    "Nothing was sent. ResourceNotFoundError, HTTP 404.",
  );
  Object.assign(samva.whoami.credential, {
    access: {
      mode: "restricted",
      resources: {},
      mailboxes: { permissions: ["read"], mailboxIds: [MAILBOX_ID] },
    },
  });
  expect(await plugin.command(`reply ${ONE} Thanks`)).toContain("can only read");
  expect(samva.replyRequests).toBe(0);
});

test("refuses text that OpenClaw may have cut, and commands without a target or text", async () => {
  expect(await plugin.command(`reply ${ONE} ${"x".repeat(4096)}`)).toContain("may have been cut");
  expect(await plugin.command("reply ada@example.com Hello")).toContain("message ID");
  expect(await plugin.command(`reply ${ONE}`)).toContain("Add the text");
  expect(await plugin.command("")).toContain("/samva reply");
  expect(samva.requests).toEqual([]);
});

test("sends nothing once the caller stops being the owner", async () => {
  const answer = await plugin.command(`reply ${ONE} Thanks`, () => {
    throw new Error("owner changed");
  });
  expect(answer).toMatch(/^Nothing was sent\./);
  expect(samva.replyRequests).toBe(0);
  expect(plugin.memory.replies.size).toBe(0);
});
