import { afterEach, beforeEach, expect, test } from "vitest";

import { BindingError, createMailboxClient, verifyBinding } from "../src/binding";
import { readConfig, SYNTHETIC_API_KEY } from "../src/config";
import { configFor } from "./support/plugin";
import { MAILBOX_ID, SyntheticSamva } from "./support/samva";

let samva: SyntheticSamva;
beforeEach(async () => {
  samva = await new SyntheticSamva().listen();
});
afterEach(() => samva.close());

const verify = () => verifyBinding(createMailboxClient(configFor(samva)), configFor(samva));
const restrict = (access: Record<string, unknown>) => {
  Object.assign(samva.whoami.credential, {
    access: {
      mode: "restricted",
      resources: {},
      mailboxes: { permissions: ["read"], mailboxIds: [MAILBOX_ID] },
      ...access,
    },
  });
};

test("accepts a key for exactly the configured shared mailbox", async () => {
  expect(await verify()).toEqual({
    credentialId: "key_synthetic",
    canReply: true,
    ownAddresses: new Set(["support@example.com"]),
  });
  restrict({});
  expect(await verify()).toMatchObject({ canReply: false });
});

test.each<[string, () => void]>([
  ["another organization", () => (samva.whoami.organization.id = "org_other")],
  ["a personal mailbox", () => (samva.kind = "personal")],
  ["a full-access key", () => restrict({ mode: "full" })],
  ["another resource", () => restrict({ resources: { messages: "read" } })],
  ["no mailbox access", () => restrict({ mailboxes: null })],
  ["every mailbox", () => restrict({ mailboxes: { permissions: ["read"] } })],
  [
    "a second mailbox",
    () => restrict({ mailboxes: { permissions: ["read"], mailboxIds: [MAILBOX_ID, "mbx_b"] } }),
  ],
  [
    "a different mailbox",
    () => restrict({ mailboxes: { permissions: ["read"], mailboxIds: ["mbx_b"] } }),
  ],
  [
    "a wider permission",
    () => restrict({ mailboxes: { permissions: ["read", "update"], mailboxIds: [MAILBOX_ID] } }),
  ],
  [
    "no read permission",
    () => restrict({ mailboxes: { permissions: ["send"], mailboxIds: [MAILBOX_ID] } }),
  ],
])("refuses %s", async (_, arrange) => {
  arrange();
  await expect(verify()).rejects.toBeInstanceOf(BindingError);
});

test("reads configuration from the plugin entry alone", () => {
  const entry = { organizationId: "org_a", mailboxId: "mbx_a", apiKey: "k" };
  expect(readConfig(undefined)).toEqual({
    ok: false,
    problem: "Set organizationId, mailboxId, apiKey.",
  });
  expect(readConfig(entry)).toMatchObject({
    ok: true,
    config: { agentId: "main", sessionKey: "agent:main:main", testOrigin: undefined },
  });
  expect(readConfig({ ...entry, sessionKey: "main" })).toMatchObject({ ok: false });
});

test("uses a test origin only on loopback and only with the synthetic key", () => {
  const entry = { organizationId: "org_a", mailboxId: "mbx_a", apiKey: SYNTHETIC_API_KEY };
  const testOrigin = "http://127.0.0.1:4000";
  expect(readConfig({ ...entry, testOrigin })).toMatchObject({ ok: true, config: { testOrigin } });
  expect(readConfig({ ...entry, testOrigin, apiKey: "samva_live_key" })).toMatchObject({
    ok: false,
  });
  expect(readConfig(entry)).toMatchObject({ ok: false });
  for (const other of ["https://127.0.0.1", "http://127.0.0.1.example.com", "nonsense"]) {
    expect(readConfig({ ...entry, testOrigin: other })).toMatchObject({ ok: false });
  }
});
