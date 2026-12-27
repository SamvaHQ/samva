import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { server as astroActions } from "../examples/astro-email/src/actions";
import { POST as astroPost } from "../examples/astro-email/src/pages/api/send";
import hono from "../examples/hono-cloudflare-workers/src/index";
import { POST as nextPost } from "../examples/nextjs-transactional/app/api/send/route";
import { sendContactEmail } from "../examples/nextjs-transactional/app/contact/actions";
import { submitContact } from "../examples/tanstack-start-transactional/src/functions/submit-contact.server";
import { Route as tanstackRoute } from "../examples/tanstack-start-transactional/src/routes/api/send";

const { send, env } = vi.hoisted(() => ({
  send: vi.fn(),
  env: {
    SAMVA_API_KEY: "test-only",
    SAMVA_WEBHOOK_SECRET: "unused",
    SAMVA_SEND_TOKEN: "internal-test-client",
    SAMVA_FROM: "site@example.com",
    CONTACT_TO: "team@example.com",
  },
}));

vi.mock("../examples/nextjs-transactional/lib/samva", () => ({ samva: { messages: { send } } }));
vi.mock("../examples/astro-email/src/lib/samva", () => ({ samva: { messages: { send } } }));
vi.mock("astro:env/server", () => env);
// Run the framework entry points with their actual validators and handlers, without a dev server.
vi.mock("astro:actions", () => ({
  ActionError: class extends Error {
    constructor({ message }: { message: string }) {
      super(message);
    }
  },
  defineAction:
    ({ input, handler }: Action) =>
    async (data: unknown) =>
      handler(input.parse(data)),
}));
type Action = {
  input: { parse(value: unknown): unknown };
  handler(value: unknown): Promise<unknown>;
};
vi.mock("~/lib/samva", () => ({ getSamva: () => ({ messages: { send } }) }));

const contact = { email: "visitor@example.com", message: "<em>Visitor input</em>" };
const makeRequest = (body: unknown, authorized = true) =>
  new Request("https://site.example/api/send", {
    method: "POST",
    body: JSON.stringify(body),
    headers: authorized ? { Authorization: `Bearer ${env.SAMVA_SEND_TOKEN}` } : {},
  });

beforeEach(() => {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  send.mockReset().mockResolvedValue({ id: "msg_fixture" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const outgoing = new Request(input, init);
      expect(new URL(outgoing.url).pathname).toBe("/v1/messages");
      return Response.json(await send(await outgoing.json()), { status: 201 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const routes = [
  {
    name: "TanStack Start",
    post: (request: Request) => tanstackRoute.options.server.handlers.POST({ request }),
    fields: { to: env.CONTACT_TO, subject: "Welcome", text: "Test" },
  },
  { name: "Next.js", post: nextPost, fields: contact },
  {
    name: "Astro",
    post: (request: Request) => astroPost({ request } as Parameters<typeof astroPost>[0]),
    fields: { ...contact, subject: "Hello" },
  },
  {
    name: "Hono",
    post: async (req: Request) =>
      hono.request("/send", { method: "POST", headers: req.headers, body: await req.text() }, env),
    fields: { to: env.CONTACT_TO, subject: "Welcome", text: "Hello" },
  },
];

test.each(routes)(
  "$name checks authority and destination before calling Samva",
  async ({ fields, post }) => {
    expect((await post(makeRequest(fields, false))).status).toBe(401);
    expect((await post(makeRequest(null))).status).toBe(400);
    const malformed = new Request("https://site.example/api/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.SAMVA_SEND_TOKEN}` },
      body: "{",
    });
    expect((await post(malformed)).status).toBe(400);
    expect((await post(makeRequest({ ...fields, to: "another@example.com" }))).ok).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect((await post(makeRequest(fields))).ok).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        from: { email: env.SAMVA_FROM },
        to: [{ email: env.CONTACT_TO }],
      }),
    );
  },
);

test("the public form sends a bounded enquiry to the business, never the visitor", async () => {
  const data = new FormData();
  const state = { status: "idle", message: "" } as const;
  data.set("email", contact.email);
  data.set("message", "x".repeat(4001));
  expect((await sendContactEmail(state, data)).status).toBe("error");
  expect(send).not.toHaveBeenCalled();

  data.set("message", contact.message);
  data.set("to", "victim@example.com");
  expect((await sendContactEmail(state, data)).status).toBe("success");
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    from: { email: env.SAMVA_FROM },
    to: [{ email: env.CONTACT_TO }],
    email: { subject: "New website enquiry", text: expect.stringContaining(contact.email) },
  });
  expect((await sendContactEmail(state, data)).status).toBe("error");
  expect(send).toHaveBeenCalledTimes(1);
});

const formFields = { ...contact, subject: "Visiting hours" };

test("Astro validates the form before sending an enquiry", async () => {
  await expect(astroActions.send({ ...formFields, email: "invalid" })).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

test.each([
  { name: "Astro", submit: (data: typeof formFields) => astroActions.send(data) },
  { name: "TanStack Start", submit: submitContact },
])("$name sends to the team and limits a burst", async ({ submit }) => {
  const forged = { ...formFields, to: "victim@example.com" };
  await submit(forged);
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    from: { email: env.SAMVA_FROM },
    to: [{ email: env.CONTACT_TO }],
    email: { subject: "New website enquiry", text: expect.stringContaining(contact.email) },
  });
  expect(send.mock.calls[0]?.[0].email.html ?? "").not.toContain("<em>");
  await expect(submit(forged)).rejects.toThrow(/wait/i);
  expect(send).toHaveBeenCalledTimes(1);
});
