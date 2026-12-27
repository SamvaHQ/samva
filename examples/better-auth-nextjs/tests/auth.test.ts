import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("a new account can request an email verification code", async () => {
  const origin = "http://localhost:3000";
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomUUID());
  vi.stubEnv("SAMVA_API_KEY", "samva_sk_test_example");
  const messages: Request[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    messages.push(new Request(input, init));
    return Response.json({ id: "msg_example", status: "queued" }, { status: 201 });
  });

  const { auth } = await import("../src/auth");
  const email = "ada@example.com";
  await auth.api.signUpEmail({ body: { name: "Ada", email, password: crypto.randomUUID() } });
  const response = await auth.handler(
    new Request(`${origin}/api/auth/email-otp/send-verification-otp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, type: "email-verification" }),
    }),
  );

  expect(response.status).toBe(200);
  expect(messages).toHaveLength(1);
  const message = messages[0]!;
  expect(message.method).toBe("POST");
  expect(new URL(message.url).pathname).toBe("/v1/messages");
  expect(await message.json()).toMatchObject({
    channel: "email",
    to: [{ email }],
    email: { html: expect.stringMatching(/\d{6}/), tracking: { opens: false, clicks: false } },
    mailboxHistory: { visibility: "off" },
  });
});
