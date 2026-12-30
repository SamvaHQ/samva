import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { SYNTHETIC_API_KEY } from "../src/config";
import { Gateway, SESSION_KEY } from "./support/gateway";
import {
  actionId,
  MAILBOX_ID,
  messageId,
  ORGANIZATION_ID,
  PRIVATE_TEXT,
  SyntheticSamva,
  syntheticMail,
} from "./support/samva";

/*
 * The built plugin in a real OpenClaw gateway. One gateway serves the file and the tests run in
 * order, because starting it takes several seconds. Run `bun run build` first.
 */
let samva: SyntheticSamva;
let gateway: Gateway;

const connected = (streams: number) =>
  vi.waitFor(() => expect(samva.connections).toHaveLength(streams), { timeout: 60_000 });
const notices = async () =>
  (await gateway.history()).filter(({ text }) => text.startsWith("New message in Samva"));

beforeAll(async () => {
  samva = await new SyntheticSamva().listen();
  gateway = await Gateway.create(
    {
      organizationId: ORGANIZATION_ID,
      mailboxId: MAILBOX_ID,
      apiKey: ["$", "{SAMVA_MAILBOX_KEY}"].join(""),
      sessionKey: SESSION_KEY,
      testOrigin: samva.origin,
    },
    SYNTHETIC_API_KEY,
  );
  gateway.start();
  await connected(1).catch((error: unknown) => {
    throw new Error(gateway.log.slice(-4_000), { cause: error });
  });
  await gateway.call("sessions.create", { key: SESSION_KEY });
}, 90_000);

afterAll(async () => {
  await gateway.dispose();
  await samva.close();
}, 30_000);

test("announces mail without a model turn", { timeout: 30_000 }, async () => {
  samva.receive(syntheticMail("one"));
  await vi.waitFor(async () => expect(await notices()).toHaveLength(1), { timeout: 20_000 });
  const history = await gateway.history();
  expect(history.map(({ role, model }) => [role, model])).toEqual([
    ["assistant", "delivery-mirror"],
  ]);
  expect(history[0]?.text).toContain(messageId("one"));
});

test("runs the command only for an administrator", { timeout: 30_000 }, async () => {
  const reply = `/samva reply ${messageId("one")} Thanks`;
  expect(await gateway.command(reply, { admin: false })).toContain("operator.admin");
  expect(samva.replyRequests).toBe(0);
  expect(await gateway.command("/samva status")).toContain("Following new mail.");
});

test("holds, denies and refuses replies as Samva decides", { timeout: 60_000 }, async () => {
  samva.policy = "hold";
  expect(await gateway.command(`/samva reply ${messageId("one")} Thanks`)).toContain(
    "Held for review. Nothing has been sent.",
  );
  samva.resolve(actionId(1), "denied");
  expect(await gateway.command(`/samva receipt ${messageId("one")}`)).toContain("Denied in review");
  expect(await gateway.command(`/samva reply ${messageId("one")} Thanks`)).toContain("Denied");
  expect(samva.replyRequests).toBe(1);

  samva.policy = "refuse";
  samva.receive(syntheticMail("two"));
  expect(await gateway.command(`/samva reply ${messageId("two")} Thanks`)).toContain(
    "Refused by policy",
  );
});

test("keeps its place and its replies when killed", { timeout: 90_000 }, async () => {
  await vi.waitFor(async () => expect(await notices()).toHaveLength(2), { timeout: 20_000 });
  samva.policy = "accept-then-drop";
  samva.receive(syntheticMail("three"));
  expect(await gateway.command(`/samva reply ${messageId("three")} Thanks`)).toContain(
    "The outcome is unknown",
  );
  await vi.waitFor(async () => expect(await notices()).toHaveLength(3), { timeout: 20_000 });
  const sent = samva.replyRequests;

  await gateway.stop("SIGKILL");
  samva.receive(syntheticMail("four"));
  gateway.start();
  await connected(2);
  await vi.waitFor(async () => expect(await notices()).toHaveLength(4), { timeout: 20_000 });

  expect(await gateway.command(`/samva reply ${messageId("three")} Other`)).toContain(
    "was not sent",
  );
  expect(samva.replyRequests).toBe(sent);
  expect(await gateway.command(`/samva reply ${messageId("three")} Thanks`)).toContain("Queued");
  expect(samva.actions.size).toBe(3);
});

test("leaves no mail content or key in the host", async () => {
  const history = JSON.stringify(await gateway.history());
  for (const secret of [PRIVATE_TEXT, SYNTHETIC_API_KEY, "ada@example.com"]) {
    expect(history).not.toContain(secret);
    expect(gateway.log).not.toContain(secret);
  }
}, 20_000);
