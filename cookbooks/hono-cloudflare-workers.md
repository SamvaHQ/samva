# Hono on Cloudflare Workers with Samva

Send email from a [Hono](https://hono.dev) app on
[Cloudflare Workers](https://developers.cloudflare.com/workers/) with Samva.
The Samva SDK uses `fetch`. The send path runs on `workerd` without SMTP,
`nodemailer`, Node built-ins, or `nodejs_compat`.

## Setup

```sh
bun add hono samva@^0.76.0
bun add -d wrangler @cloudflare/workers-types typescript
```

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for the
organization behind `SAMVA_API_KEY`. Set `SAMVA_FROM` to that bare address and `CONTACT_TO`
to the team inbox. Generate a separate `SAMVA_SEND_TOKEN` for the trusted HTTP client.
Keep all four values on the server. The token authorizes this endpoint only. Never put
the token or the Samva key in a public environment variable or a client bundle.

For local work copy the [sample bindings](../examples/hono-cloudflare-workers/.dev.vars.example) into an ignored
`.dev.vars` file. For deployment provision the corresponding Worker bindings first.
Use the endpoint's own `SAMVA_WEBHOOK_SECRET` to verify inbound events.

Configure the Worker with a module entrypoint. You do not need `nodejs_compat`.

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "hono-cloudflare-workers-samva",
  "main": "src/index.ts",
  "compatibility_date": "2026-06-29",
}
```

## Keep the key on the Worker

Read the bindings from `c.env` inside the request. Keep the Samva client on the
server. The [complete Worker](../examples/hono-cloudflare-workers/src/index.ts)
also includes a signed event receiver.

## Route handler send

The trusted client can choose the subject and content for one configured destination.
A different `to` returns `403`. A missing or incorrect token returns `401` before the Worker
parses the request. Use the [local test request](../examples/hono-cloudflare-workers) after
checking both cases.

```ts
import { Hono } from "hono";
import { createClient, SamvaApiError, SamvaTransportError } from "samva";
import { verifyRequest, WebhookVerificationError } from "samva/webhooks";

type Bindings = {
  SAMVA_API_KEY: string;
  SAMVA_FROM: string;
  SAMVA_SEND_TOKEN: string;
  CONTACT_TO: string;
  SAMVA_WEBHOOK_SECRET: string;
};

type SendRequestBody = {
  to?: unknown;
  subject?: unknown;
  html?: unknown;
  text?: unknown;
};

const app = new Hono<{ Bindings: Bindings }>();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

app.get("/", (c) => c.text("samva + hono on workers"));

app.post("/send", async (c) => {
  const { SAMVA_SEND_TOKEN: token, SAMVA_FROM: from, CONTACT_TO: inbox } = c.env;
  if (!token || !from || !inbox) return c.json({ error: "Send endpoint not configured" }, 503);
  if (c.req.header("Authorization") !== `Bearer ${token}`)
    return c.json({ error: "Unauthorized" }, 401);
  const body: unknown = await c.req.json().catch(() => null);
  if (!isRecord(body)) {
    return c.json({ error: "Expected a JSON object." }, 400);
  }

  const { to, subject, html, text } = body as SendRequestBody;
  const recipientEmail = readString(to);
  const emailSubject = readString(subject);

  if (
    !recipientEmail ||
    !emailSubject ||
    emailSubject.length > 160 ||
    /[\r\n]/.test(emailSubject)
  ) {
    return c.json({ error: "to and subject are required" }, 400);
  }

  if (recipientEmail !== inbox) return c.json({ error: "Recipient not allowed" }, 403);

  const apiKey = c.env.SAMVA_API_KEY;
  if (!apiKey) {
    throw new Error("SAMVA_API_KEY is not configured for this Worker.");
  }

  const samva = createClient({ apiKey });
  try {
    const message = await samva.messages.send({
      from: { email: from },
      to: [{ email: inbox }],
      channel: "email",
      email: {
        subject: emailSubject,
        html: readString(html) || "<p>Hello from Hono on Cloudflare Workers.</p>",
        text: readString(text) || undefined,
      },
    });

    return c.json({ ok: true, id: message.id });
  } catch (error) {
    if (!(error instanceof SamvaApiError) && !(error instanceof SamvaTransportError)) throw error;

    return c.json({ ok: false, error: "Send failed" }, 502);
  }
});

export default app;
```

## Edge-native send path

The SDK uses the Worker fetch implementation. Return the message ID for follow-up in
[message logs](https://samva.dev/docs/developers/message-logs). Keep upstream response
bodies private.

## Await or waitUntil

Await the send before returning success. If work must continue after the response,
persist a durable job first. A failed `waitUntil` alone cannot report failure to the caller.

## React Email on Workers

For a component template, [render on the server](./react-email.md#render-on-the-edge)
after verifying the caller and destination. Keep user text inside the rendered component
and supply a text fallback. Never route arbitrary HTML from an anonymous form to a recipient
supplied by that form.

## Webhook receiver shape

When you receive Samva webhooks in a Worker, read the raw body first.
Do not parse JSON before verification. Use the `samva/webhooks` SDK subpath.

```ts
import { verifyRequest, WebhookVerificationError } from "samva/webhooks";

app.post("/webhooks/samva", async (c) => {
  const secret = c.env.SAMVA_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("SAMVA_WEBHOOK_SECRET is not configured for this Worker.");
  }

  try {
    const verified = await verifyRequest(c.req.raw, secret);
    return c.json({ ok: true, id: verified.id, type: verified.event.type }, 202);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return c.json({ ok: false, error: "Invalid webhook signature." }, 400);
    }
    throw error;
  }
});
```

`verifyRequest` reads the untouched raw request, so do not parse the body first.
Reject unverified events with a 400 and act only on the verified `event`.

## FAQ

**Can I omit `from`?** The sample selects its sender explicitly. Elsewhere, only omit it if
the [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the one you intend. A hosted address by itself doesn't create a default.

**Can I use `process.env.SAMVA_API_KEY`?** Not on Workers.
Put the secret in Wrangler and read `c.env.SAMVA_API_KEY` inside the handler.

**Should sends use `waitUntil`?** Usually no.
Await the send when a user or API caller needs to know whether it worked.
Use `waitUntil` for background side effects where the response should return now.

**How do I send many emails?** Put the work behind a queue or batch process.
Keep the request handler focused on one user-facing send.

**Can I use the Effect-native SDK?** Yes.
`samva/effect` can run with a fetch-backed HTTP client.
This cookbook uses the Promise client because it is the shortest Hono route shape.

## Example

See the runnable
[`hono-cloudflare-workers` example](../examples/hono-cloudflare-workers) for a
complete Worker with `wrangler.jsonc`, `.dev.vars.example`, `POST /send`, and a
Samva webhook receiver stub.
