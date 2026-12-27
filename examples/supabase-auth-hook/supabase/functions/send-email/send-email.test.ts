import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { inspect } from "node:util";

import { afterEach, describe, expect, it, vi } from "vitest";

import { deliveryKey, dispatchSupabaseAuthEmail, renderForAction } from "./dispatch.tsx";
import { createSendEmailHookHandler } from "./handler.ts";
import { createSamvaClient, SamvaSendError } from "./samva.ts";
import type { HookEnv, SamvaClient, SendEmailHookPayload, SendEmailInput } from "./types.ts";
import { buildVerifyURL, deliveryTargetsForEmailData } from "./verify-url.ts";
import { verifySupabaseSendEmailHook, normalizeSupabaseWebhookSecret } from "./verify.ts";

const rawSecret = "supabase-send-email-hook-secret";
const base64Secret = Buffer.from(rawSecret).toString("base64");
const apiKey = "samva_sk_test_fixture";
const env: HookEnv = {
  SEND_EMAIL_HOOK_SECRET: `v1,whsec_${base64Secret}`,
  SUPABASE_PROJECT_REF: "project-ref",
  SAMVA_API_KEY: apiKey,
  SAMVA_FROM: "auth@example.com",
};

function fixture(name: string): SendEmailHookPayload {
  return JSON.parse(
    readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), "utf8"),
  ) as SendEmailHookPayload;
}

function signedRequest(
  payload: SendEmailHookPayload,
  init?: { timestamp?: number; secret?: string; id?: string },
) {
  const body = JSON.stringify(payload);
  const id = init?.id ?? "msg_test";
  const timestamp = String(init?.timestamp ?? Math.floor(Date.now() / 1000));
  const secret = init?.secret ?? base64Secret;
  const signature = createHmac("sha256", Buffer.from(secret, "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");

  return new Request("https://example.com/send-email", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-signature": `v1,${signature}`,
      "webhook-timestamp": timestamp,
    },
  });
}

function fakeClient() {
  const calls: SendEmailInput[] = [];
  const send = vi.fn(async (input: SendEmailInput) => {
    calls.push(input);
    return { id: "msg_123" };
  });
  const client = { messages: { send } } satisfies SamvaClient;
  return { calls, client, send };
}

afterEach(() => vi.unstubAllGlobals());

describe("Supabase Auth Send Email Hook example", () => {
  it("builds verify URLs with token_hash, type, and redirect_to", () => {
    const url = buildVerifyURL(
      {
        tokenHash: "hashed-token",
        type: "signup",
        redirectTo: "https://app.example.com/welcome",
        siteURL: "https://app.example.com",
      },
      env,
    );

    expect(url).toBe(
      "https://project-ref.supabase.co/auth/v1/verify?token=hashed-token&type=signup&redirect_to=https%3A%2F%2Fapp.example.com%2Fwelcome",
    );
  });

  it("falls back to site_url when redirect_to is empty", () => {
    const url = buildVerifyURL(
      {
        tokenHash: "hashed-token",
        type: "magiclink",
        redirectTo: "",
        siteURL: "https://app.example.com",
      },
      env,
    );

    expect(url).toContain("redirect_to=https%3A%2F%2Fapp.example.com");
  });

  it("normalizes Supabase v1 whsec secrets before verification", () => {
    expect(normalizeSupabaseWebhookSecret(`v1,whsec_${base64Secret}`)).toBe(base64Secret);
    expect(normalizeSupabaseWebhookSecret(`whsec_${base64Secret}`)).toBe(base64Secret);
  });

  it.each([
    [{ SUPABASE_AUTH_URL: "http://127.0.0.1:54321/" }, "http://127.0.0.1:54321"],
    [{ SUPABASE_URL: "https://project.example.com" }, "https://project.example.com"],
  ] as const)("uses the browser-facing Auth origin %o", (config, origin) => {
    const payload = fixture("signup");
    const [target] = deliveryTargetsForEmailData(payload.user, payload.email_data, config);
    expect(target?.verifyURL).toMatch(`${origin}/auth/v1/verify?`);
  });

  it("verifies a signed raw request body", async () => {
    await expect(
      verifySupabaseSendEmailHook(signedRequest(fixture("signup")), env),
    ).resolves.toEqual(fixture("signup"));
  });

  it("rejects tampered bodies, wrong secrets, and expired timestamps", async () => {
    const payload = fixture("signup");
    await expect(
      verifySupabaseSendEmailHook(
        new Request("https://example.com/send-email", {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            user: { ...payload.user, email: "tampered@example.com" },
          }),
          headers: signedRequest(payload).headers,
        }),
        env,
      ),
    ).rejects.toThrow();

    await expect(
      verifySupabaseSendEmailHook(
        signedRequest(payload, { secret: Buffer.from("wrong-secret").toString("base64") }),
        env,
      ),
    ).rejects.toThrow();

    await expect(
      verifySupabaseSendEmailHook(
        signedRequest(payload, { timestamp: Math.floor(Date.now() / 1000) - 10 * 60 }),
        env,
      ),
    ).rejects.toThrow();
  });

  it.each([
    ["signup", "Confirm your email", "ada@example.com"],
    ["invite", "You're invited", "invitee@example.com"],
    ["magiclink", "Your magic link", "magic@example.com"],
    ["recovery", "Reset your password", "recover@example.com"],
    ["email_change", "Confirm email change", "new@example.com"],
    ["reauthentication", "Confirm it's you", "reauth@example.com"],
  ])(
    "dispatches a private %s email from the configured sender",
    async (name, subject, recipient) => {
      const { calls, client } = fakeClient();
      await dispatchSupabaseAuthEmail(fixture(name), client, env, "msg_test");

      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        to: [{ email: recipient }],
        channel: "email",
        email: { subject },
      });
      expect(calls[0]).toMatchObject({
        from: { email: "auth@example.com" },
        mailboxHistory: { visibility: "off" },
        email: { tracking: { opens: false, clicks: false } },
      });
      expect(calls[0]?.email.html).toContain(
        name === "reauthentication" ? "666666" : "project-ref.supabase.co",
      );
      expect(calls[0]?.email.text).not.toBe("");
    },
  );

  it("sends both secure email-change confirmations with the documented token/hash pairs", async () => {
    const { calls, client } = fakeClient();
    await dispatchSupabaseAuthEmail(fixture("email_change_secure"), client, env, "msg_test");

    expect(calls.map((call) => call.to[0]?.email)).toEqual([
      "current@example.com",
      "updated@example.com",
    ]);
    expect(calls[0]?.email.html).toContain("current-email-token-hash");
    expect(calls[0]?.email.html).toContain("123456");
    expect(calls[1]?.email.html).toContain("new-email-token-hash");
    expect(calls[1]?.email.html).toContain("654321");
  });

  it("renders email_change with a link and OTP, and reauthentication with OTP only", async () => {
    const emailChange = fixture("email_change");
    const [emailChangeTarget] = deliveryTargetsForEmailData(
      emailChange.user,
      emailChange.email_data,
      env,
    );
    const emailChangeRendered = await renderForAction(emailChange.email_data, emailChangeTarget!);

    expect(emailChangeRendered.html).toContain("email-change-token-hash");
    expect(emailChangeRendered.html).toContain("555555");

    const reauth = fixture("reauthentication");
    const [reauthTarget] = deliveryTargetsForEmailData(reauth.user, reauth.email_data, env);
    const reauthRendered = await renderForAction(reauth.email_data, reauthTarget!);

    expect(reauthRendered.html).toContain("666666");
    expect(reauthRendered.html).not.toContain("/auth/v1/verify");
  });

  it("returns 200 empty on success and 401 without sending on bad signatures", async () => {
    const { calls, client } = fakeClient();
    const handler = createSendEmailHookHandler({ client, env });

    const success = await handler(signedRequest(fixture("signup")));
    expect(success.status).toBe(200);
    expect(await success.text()).toBe("");
    expect(calls).toHaveLength(1);

    const invalid = await handler(
      signedRequest(fixture("signup"), { secret: Buffer.from("wrong-secret").toString("base64") }),
    );
    expect(invalid.status).toBe(401);
    expect(calls).toHaveLength(1);
  });

  it("returns 500 when the webhook signing secret is not configured", async () => {
    const { calls, client } = fakeClient();
    const handler = createSendEmailHookHandler({
      client,
      env: { ...env, SEND_EMAIL_HOOK_SECRET: "" },
    });

    const response = await handler(signedRequest(fixture("signup")));

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("missing webhook secret");
    expect(calls).toHaveLength(0);
  });

  it("fails loudly for unsupported email_action_type values", async () => {
    const { calls, client } = fakeClient();

    await expect(
      dispatchSupabaseAuthEmail(fixture("unsupported"), client, env, "msg_test"),
    ).rejects.toThrow("Unsupported email action");
    expect(calls).toHaveLength(0);
  });

  it("posts the rendered email to Samva with the API key only in its header", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ id: "msg_123" }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetch);
    const handler = createSendEmailHookHandler({ client: createSamvaClient(apiKey), env });

    expect((await handler(signedRequest(fixture("signup")))).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.samva.dev/v1/messages");
    expect(init).toMatchObject({
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "supabase-signup-msg_test",
      },
      redirect: "error",
    });
    expect(init?.body).not.toContain(apiKey);
    expect(JSON.parse(init?.body as string)).toEqual({
      channel: "email",
      to: [{ email: "ada@example.com" }],
      from: { email: "auth@example.com" },
      mailboxHistory: { visibility: "off" },
      email: {
        tracking: { opens: false, clicks: false },
        subject: "Confirm your email",
        html: expect.stringContaining("project-ref.supabase.co"),
        text: expect.stringContaining("project-ref.supabase.co"),
      },
    });
  });

  it.each([
    ["a refusal", async () => Response.json({ message: `refused ${apiKey}` }, { status: 422 })],
    ["a network failure", async () => Promise.reject(new TypeError(`failed ${apiKey}`))],
  ])("returns 502 after %s without exposing its details", async (_name, reply) => {
    vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>(reply));
    const client = createSamvaClient(apiKey);
    const input = {
      to: [{ email: "ada@example.com" }],
      channel: "email",
      from: { email: "auth@example.com" },
      mailboxHistory: { visibility: "off" },
      email: {
        subject: "Hi",
        html: "<p>Hi</p>",
        text: "Hi",
        tracking: { opens: false, clicks: false },
      },
    } as const;
    const error = await client.messages.send(input, "test").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(SamvaSendError);
    expect(inspect(error)).not.toContain(apiKey);

    const response = await createSendEmailHookHandler({ client, env })(
      signedRequest(fixture("signup")),
    );
    expect(response.status).toBe(502);
    expect(await response.text()).toBe("send failed");
  });

  it("fails the hook when the second secure email-change send fails", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ id: "msg_123" }, { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    const recordAcceptance = vi.fn();
    const handler = createSendEmailHookHandler({
      client: createSamvaClient(apiKey),
      env,
      recordAcceptance,
    });

    expect((await handler(signedRequest(fixture("email_change_secure")))).status).toBe(502);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(recordAcceptance.mock.calls).toEqual([
      ["supabase-email_change-current-msg_test", "msg_123"],
    ]);
  });
  it("checks the sender, recipient and both OTPs before the first send", async () => {
    const { calls, client } = fakeClient();
    const handler = createSendEmailHookHandler({ client, env });
    const payload = fixture("email_change_secure");
    for (const bad of [
      { ...payload, user: { ...payload.user, new_email: "" } },
      { ...payload, email_data: { ...payload.email_data, token_new: "" } },
      fixture("unsupported"),
    ]) {
      expect((await handler(signedRequest(bad))).status).toBe(400);
    }
    const missingFrom = createSendEmailHookHandler({ client, env: { ...env, SAMVA_FROM: "" } });
    expect((await missingFrom(signedRequest(payload))).status).toBe(500);
    expect(calls).toHaveLength(0);
  });

  it.each(["lost-response", "second-refusal"])(
    "replays the signed delivery safely after %s",
    async (failure) => {
      const accepted = new Map<string, { id: string; body: string }>();
      const calls: string[] = [];
      let interrupted = false;
      vi.stubGlobal(
        "fetch",
        vi.fn<typeof globalThis.fetch>(async (_url, init) => {
          const key = new Headers(init?.headers).get("Idempotency-Key");
          if (!key) throw new Error("No idempotency key");
          calls.push(key);
          const body = String(init?.body);
          const old = accepted.get(key);
          if (old && old.body !== body) return new Response(null, { status: 409 });
          if (!interrupted && failure === "second-refusal" && accepted.size === 1) {
            interrupted = true;
            return new Response(null, { status: 503 });
          }
          const receipt = old ?? { id: `msg_${accepted.size}`, body };
          accepted.set(key, receipt);
          if (!interrupted && failure === "lost-response") {
            interrupted = true;
            throw new TypeError("Response lost");
          }
          return Response.json({ id: receipt.id }, { status: 201 });
        }),
      );
      const handler = createSendEmailHookHandler({ client: createSamvaClient(apiKey), env });
      const payload = fixture("email_change_secure");
      expect((await handler(signedRequest(payload))).status).toBe(502);
      expect(accepted.size).toBe(1);
      expect((await handler(signedRequest(payload))).status).toBe(200);
      expect((await handler(signedRequest(payload))).status).toBe(200);
      expect([...accepted.keys()]).toEqual([
        "supabase-email_change-current-msg_test",
        "supabase-email_change-new-msg_test",
      ]);
      expect(new Set(calls).size).toBe(2);
      const changed = { ...payload, email_data: { ...payload.email_data, token: "different" } };
      expect((await handler(signedRequest(changed))).status).toBe(502);
      expect(accepted.size).toBe(2);
      const stale = signedRequest(payload, { timestamp: Math.floor(Date.now() / 1000) - 86401 });
      expect((await handler(stale)).status).toBe(401);
      expect(accepted.size).toBe(2);
      expect((await handler(signedRequest(changed, { id: "msg_new" }))).status).toBe(200);
      expect(accepted.size).toBe(4);
    },
  );

  it("requires an actual message receipt even after a successful HTTP response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({}, { status: 201 })),
    );
    const handler = createSendEmailHookHandler({ client: createSamvaClient(apiKey), env });
    expect((await handler(signedRequest(fixture("signup")))).status).toBe(502);
  });
  it("binds each key to a role even if recipients are visited in the other order", () => {
    const { user, email_data } = fixture("email_change_secure");
    const targets = deliveryTargetsForEmailData(user, email_data, env);
    const keys = Object.fromEntries(
      [...targets]
        .reverse()
        .map((t) => [t.email, deliveryKey("msg_test", email_data.email_action_type, t.role)]),
    );
    expect(keys).toEqual({
      "current@example.com": "supabase-email_change-current-msg_test",
      "updated@example.com": "supabase-email_change-new-msg_test",
    });
  });
});
