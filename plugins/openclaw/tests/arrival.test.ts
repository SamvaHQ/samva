import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Notice } from "../src/notices";
import { Memory, startPlugin, type PluginOptions } from "./support/plugin";
import {
  MAILBOX_ID,
  messageId,
  PRIVATE_TEXT,
  SyntheticSamva,
  syntheticMail,
  threadId,
} from "./support/samva";

let samva: SyntheticSamva;
let started: Array<ReturnType<typeof startPlugin>>;

beforeEach(async () => {
  samva = await new SyntheticSamva().listen();
  started = [];
});
afterEach(async () => {
  await Promise.all(started.map(({ follower }) => follower.stop()));
  await samva.close();
});

const launch = (options: PluginOptions = {}) => {
  const plugin = startPlugin(samva, options);
  started.push(plugin);
  plugin.follower.start();
  return plugin;
};
const live = (plugin: ReturnType<typeof startPlugin>) =>
  vi.waitFor(() => expect(plugin.follower.state).toEqual({ phase: "live" }));
const texts = (session: Map<string, Notice>) => [...session.values()].map(({ text }) => text);

test("announces new mail with IDs only and saves the position afterwards", async () => {
  const plugin = launch();
  await live(plugin);
  samva.receive(syntheticMail("one"));

  await vi.waitFor(() => expect(plugin.memory.positions.get(MAILBOX_ID)?.cursor).toBe("101"));
  const notices = [...plugin.session.values()];
  expect(notices).toHaveLength(1);
  expect(notices[0]).toMatchObject({
    type: "new-mail",
    data: { mailboxId: MAILBOX_ID, messageId: messageId("one"), threadId: threadId("one") },
  });
  expect(JSON.stringify([notices, plugin.logs])).not.toMatch(
    new RegExp(`${PRIVATE_TEXT}|example\\.com`),
  );
  expect(samva.replyRequests).toBe(0);
});

test("repeats an event whose notice was not posted before a restart", async () => {
  const memory = new Memory();
  const attempts: string[] = [];
  const first = launch({
    memory,
    postNotice: (notice, signal) => {
      attempts.push(notice.key);
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("stopped")));
      });
    },
  });
  await live(first);
  samva.receive(syntheticMail("one"));
  await vi.waitFor(() => expect(attempts).toHaveLength(1));
  await first.follower.stop();
  expect(memory.positions.get(MAILBOX_ID)?.cursor).toBe("100");

  const second = launch({ memory });
  await vi.waitFor(() => expect(second.session.size).toBe(1));
  expect([...second.session.keys()]).toEqual(attempts);
});

test("catches up on mail that arrived while it was off, without repeating any", async () => {
  const first = launch();
  await live(first);
  samva.receive(syntheticMail("one"));
  await vi.waitFor(() => expect(first.memory.positions.get(MAILBOX_ID)?.cursor).toBe("101"));
  await first.follower.stop();
  samva.receive(syntheticMail("two"));

  const second = launch({ memory: first.memory });
  await vi.waitFor(() => expect(second.memory.positions.get(MAILBOX_ID)?.cursor).toBe("102"));
  expect(texts(second.session)).toEqual([expect.stringContaining(messageId("two"))]);
  expect(samva.connections).toEqual([null, "101"]);
});

test("reconnects from the last handled event and announces a repeated one once", async () => {
  const posted: string[] = [];
  const plugin = launch({ postNotice: async ({ key }) => void posted.push(key) });
  await live(plugin);
  samva.receive(syntheticMail("one"));
  samva.repeatLast();
  await vi.waitFor(() => expect(posted).toHaveLength(1));
  samva.disconnect(4408);
  await vi.waitFor(() => expect(samva.connections).toHaveLength(2));
  samva.receive(syntheticMail("two"));
  await vi.waitFor(() => expect(posted).toHaveLength(2));
  expect(samva.connections).toEqual([null, "101"]);
});

test("moves past events that are not arrivals", async () => {
  const plugin = launch();
  await live(plugin);
  samva.publish("mailbox.thread.updated", { mailboxId: MAILBOX_ID });
  await vi.waitFor(() => expect(plugin.memory.positions.get(MAILBOX_ID)?.cursor).toBe("101"));
  expect(plugin.session.size).toBe(0);
});

test.each([
  ["left retention", "50"],
  ["was never issued", "not-a-cursor"],
])("pauses when the saved position %s, until the operator resumes", async (_, cursor) => {
  const memory = new Memory();
  memory.positions.set(MAILBOX_ID, { cursor, announced: [] });
  samva.oldestCursor = 90;
  samva.mail.set(messageId("missed"), syntheticMail("missed"));

  const first = launch({ memory });
  await vi.waitFor(() => expect(first.session.size).toBe(1));
  expect(first.follower.state).toEqual({ phase: "gap" });
  expect(texts(first.session)).toEqual([expect.stringContaining("may have arrived")]);
  await first.follower.stop();

  // A restart does not forget the gap, go live over it, or report it twice.
  const second = launch({ memory, session: first.session });
  await vi.waitFor(() => expect(second.follower.state).toEqual({ phase: "gap" }));
  expect(second.session.size).toBe(1);
  expect(samva.connections).toEqual([]);

  const answer = await second.command("resume");
  expect(answer).toContain(threadId("missed"));
  expect(answer).not.toContain(PRIVATE_TEXT);
  expect(samva.connections).toEqual([null]);
  samva.receive(syntheticMail("next"));
  await vi.waitFor(() => expect(texts(second.session).join()).toContain(messageId("next")));
});

test("stops when the key is revoked, says so once and resumes from the same position", async () => {
  const plugin = launch();
  await live(plugin);
  samva.receive(syntheticMail("one"));
  await vi.waitFor(() => expect(plugin.memory.positions.get(MAILBOX_ID)?.cursor).toBe("101"));
  samva.disconnect(4401);
  await vi.waitFor(() => expect(plugin.follower.state).toMatchObject({ phase: "stopped" }));
  await vi.waitFor(() => expect(plugin.session.size).toBe(2));
  expect(await plugin.command("status")).toContain("UnauthorizedError");

  expect(await plugin.command("resume")).toContain("from the saved position");
  expect(samva.connections).toEqual([null, "101"]);
});

test("stops on an event for another mailbox without announcing it", async () => {
  const plugin = launch();
  await live(plugin);
  samva.receive(syntheticMail("other"), "mbx_other");
  await vi.waitFor(() => expect(plugin.follower.state).toMatchObject({ phase: "stopped" }));
  await vi.waitFor(() => expect(plugin.session.size).toBe(1));
  expect(texts(plugin.session).join()).not.toContain(messageId("other"));
  expect(plugin.memory.positions.get(MAILBOX_ID)?.cursor).toBe("100");
});
