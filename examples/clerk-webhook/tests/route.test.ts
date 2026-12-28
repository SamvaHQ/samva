import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { POST } from "../app/api/webhooks/clerk/route";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../lib/samva", () => ({ samva: { messages: { send } } }));

const secret = "local webhook fixture";
const auth = {
  delivered_by_clerk: false,
  subject: "Sign in",
  body: '<a href="https://example.com/login?test=private">Use this link</a>',
  body_plain: "Use the private fixture",
  data: { otp_code: "fixture-one-time-code" },
  to_email_address: "member@example.com",
};
const user = {
  primary_email_address_id: "primary",
  email_addresses: [
    { id: "other", email_address: "other@example.com" },
    { id: "primary", email_address: "member@example.com" },
  ],
};

function signed(type: string, data: object, id = "msg_example") {
  const body = JSON.stringify({ type, data, object: "event" });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return new NextRequest("https://example.com/api/webhooks/clerk", {
    method: "POST",
    body,
    headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
  });
}

beforeEach(() => {
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", `whsec_${Buffer.from(secret).toString("base64")}`);
  vi.stubEnv("SAMVA_FROM", "team@example.com");
  send.mockReset().mockResolvedValue({ id: "msg_accepted" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("verifies the signed delivery ID before dispatch", async () => {
  const request = signed("email.created", auth);
  request.headers.set("svix-id", "wrong");
  expect((await POST(request)).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

test.each([{ delivered_by_clerk: true }, { suppression_reason: "suppressed" }])(
  "leaves delivery with Clerk or honors suppression %o",
  async (flags) => {
    expect((await POST(signed("email.created", { ...auth, ...flags }))).ok).toBe(true);
    expect(send).not.toHaveBeenCalled();
  },
);

test.each([
  ["user.created", { ...user, primary_email_address_id: "missing" }],
  ["email.created", { ...auth, to_email_address: "" }],
  ["email.created", { ...auth, delivered_by_clerk: undefined }],
  ["email.created", { ...auth, subject: "" }],
  ["email.created", { ...auth, body: " ", body_plain: "" }],
] as const)("rejects incomplete %s without a fallback send", async (type, event) => {
  expect((await POST(signed(type, event))).status).toBe(422);
  expect(send).not.toHaveBeenCalled();
});

test("requires a configured sender", async () => {
  vi.stubEnv("SAMVA_FROM", "");
  expect((await POST(signed("email.created", auth))).status).toBe(503);
  expect(send).not.toHaveBeenCalled();
});

test("uses the primary address and separate keys for welcome and private auth email", async () => {
  expect((await POST(signed("user.created", user))).ok).toBe(true);
  expect((await POST(signed("email.created", auth))).ok).toBe(true);
  expect(send).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      to: [{ email: "member@example.com" }],
      from: { email: "team@example.com" },
    }),
    { idempotencyKey: "clerk-welcome-msg_example" },
  );
  expect(send).toHaveBeenNthCalledWith(
    2,
    {
      to: [{ email: auth.to_email_address }],
      from: { email: "team@example.com" },
      channel: "email",
      mailboxHistory: { visibility: "off" },
      email: {
        subject: auth.subject,
        html: auth.body,
        text: auth.body_plain,
        tracking: { opens: false, clicks: false },
      },
    },
    { idempotencyKey: "clerk-auth-msg_example" },
  );
});

test.each([
  ["email.created", auth],
  ["user.created", user],
] as const)(
  "retries %s under the original key without revealing the payload",
  async (type, data) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error(JSON.stringify(auth)));
    const failed = await POST(signed(type, data));
    expect(failed.status).toBe(502);
    expect((await POST(signed(type, data))).ok).toBe(true);
    expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
    const diagnostics = JSON.stringify([log.mock.calls, error.mock.calls, await failed.text()]);
    for (const value of [
      "fixture-one-time-code",
      "private",
      "member@example.com",
      "svix-signature",
    ]) {
      expect(diagnostics).not.toContain(value);
    }
  },
);

test("a missing receipt is not an acknowledgement", async () => {
  send.mockResolvedValueOnce({});
  expect((await POST(signed("email.created", auth))).status).toBe(502);
});
