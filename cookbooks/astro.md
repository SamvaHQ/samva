# Astro with Samva

Use Astro to collect email input and send it with the `samva` SDK from server
code.
The primary path is an [Astro Action](https://docs.astro.build/en/guides/actions/)
for progressively enhanced forms.
A plain API endpoint is the right alternative for headless JSON clients.

The SDK is `fetch`-based.
The same send code runs under `@astrojs/cloudflare`, `@astrojs/node`, and other
SSR adapters.

## Setup

Install the SDK and add an SSR adapter.
The Cloudflare adapter proves the edge runtime path.
Use `@astrojs/node` if you want the simplest Node server.

```sh
bun add samva@^0.76.0
bunx astro add cloudflare
```

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for the
organization behind `SAMVA_API_KEY`. Set `SAMVA_FROM` to that bare address and `CONTACT_TO`
to the team inbox. Generate a separate `SAMVA_SEND_TOKEN` for the trusted HTTP client.
Keep all four values on the server. The token authorizes this endpoint only. Never put
the token or the Samva key into the form, a public environment variable or a client bundle.

Use [the typed server environment schema](../examples/astro-email/astro.config.mjs).
For Cloudflare development use the local bindings described in the
[example setup](../examples/astro-email/README.md#setup).

Then keep the Samva client in a module imported only from server code:

```ts
// src/lib/samva.ts
import { SAMVA_API_KEY } from "astro:env/server";
import { createClient } from "samva";

export const samva = createClient({ apiKey: SAMVA_API_KEY });
```

Astro does not have a `server-only` import guard like Next.js.
Keep this module off client islands.
Import it only from Actions, API endpoints, middleware, or `.astro` frontmatter
that runs on the server.

For a smaller setup, you can read `import.meta.env.SAMVA_API_KEY` from server
code instead.
Do not use a `PUBLIC_` prefix for API keys.
Public variables are client-exposed.

## Send from an Astro Action

Use [the contact form](../examples/astro-email/src/pages/index.astro) with
[its Astro Action](../examples/astro-email/src/actions/index.ts). The handler takes a visitor's email,
a topic and a message. The topic stays inside the escaped body. The subject and both
envelope addresses are controlled by the server.

Treat the submitted address as unverified contact information. The example sends one
fixed notification to the configured inbox. A short per-instance cooldown limits bursts
during local testing. Before exposing the form, add a shared rate limit and abuse checks
at the application or edge. A server action can be called without the page.

Save this helper in `src/lib/contact.ts` alongside the [HTML escaping helper](../examples/astro-email/src/lib/html.ts).

```ts
import { z } from "astro/zod";
import { CONTACT_TO, SAMVA_FROM } from "astro:env/server";

import { escapeHtml } from "./html";
import { samva } from "./samva";

export const contactInput = z.object({
  email: z.email().max(254),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(4000),
});

export async function sendContact(contact: z.infer<typeof contactInput>) {
  if (!CONTACT_TO || !SAMVA_FROM) throw new Error("Configure CONTACT_TO and SAMVA_FROM");
  const text = `Website enquiry from ${contact.email}\nTopic: ${contact.subject}\n\n${contact.message}`;
  return samva.messages.send({
    from: { email: SAMVA_FROM },
    to: [{ email: CONTACT_TO }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text,
      html: `<p>${escapeHtml(text).replaceAll("\n", "<br />")}</p>`,
    },
  });
}
```

## Send from an API endpoint

For a trusted JSON client, reuse the same schema and delivery helper. In
`src/pages/api/send.ts` verify the bearer token before reading the body.

```ts
import type { APIRoute } from "astro";
import { SAMVA_SEND_TOKEN } from "astro:env/server";

import { contactInput, sendContact } from "../../lib/contact";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!SAMVA_SEND_TOKEN)
    return Response.json({ error: "Send endpoint not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${SAMVA_SEND_TOKEN}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = contactInput.strict().safeParse(body);
  if (!parsed.success) return Response.json({ error: "Invalid contact fields" }, { status: 400 });
  try {
    const receipt = await sendContact(parsed.data);
    return Response.json({ ok: true, id: receipt.id });
  } catch {
    return Response.json({ error: "Unable to accept the enquiry." }, { status: 502 });
  }
};
```

Test with the token omitted first. Expect `401` before any call to Samva. The
[example](../examples/astro-email) includes a request for a controlled inbox.

## Edge and Workers

Samva uses `fetch`, not SMTP or Node-only modules.
The same send call works in Cloudflare Workers through `@astrojs/cloudflare`.

```js
import cloudflare from "@astrojs/cloudflare";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
});
```

Use `.dev.vars` for local Worker secrets:

```sh
SAMVA_API_KEY=samva_sk_live_...
```

If you do not need Workers, `@astrojs/node` is a straightforward alternative.
The Samva code does not change.

## Render React Email in Astro

For a welcome message, get `email` from the verified account record. In a server-only TSX file, render the component before sending.

```tsx
import { render } from "@react-email/render";
import { SAMVA_FROM } from "astro:env/server";

import WelcomeEmail from "../emails/welcome";
import { samva } from "../lib/samva";

const html = await render(<WelcomeEmail name="Ada" />);

if (!SAMVA_FROM) throw new Error("Set SAMVA_FROM");
await samva.messages.send({
  from: { email: SAMVA_FROM },
  to: [{ email }],
  channel: "email",
  email: { subject: "Welcome", html },
});
```

Import from the bare `@react-email/render` package.
Its exports map selects the Workers-safe build under `workerd` and edge
conditions.
There is no `/edge` subpath to import.
See the [React Email cookbook](./react-email.md) for Tailwind, preview, export,
and plain-text fallback patterns.

## Receive Samva webhooks

An Astro webhook receiver is an API endpoint.
Read the raw body before parsing so the same bytes can be verified by a real
signature verifier.

```ts
// src/pages/api/webhooks/samva.ts
import type { APIRoute } from "astro";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const rawBody = await request.text();

  // Warning: this example does not verify the signature. Do not trust events
  // from the public internet in production until you verify them with the
  // `samva/webhooks` helper.
  let event: unknown;

  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof event !== "object" ||
    event === null ||
    !("type" in event) ||
    typeof event.type !== "string"
  ) {
    return Response.json({ error: "Webhook event type is required." }, { status: 400 });
  }

  switch (event.type) {
    case "message.delivered":
      // update delivery state
      break;
    case "message.failed":
      // alert or retry
      break;
    default:
      break;
  }

  return Response.json({ ok: true });
};
```

This is only the route shape.
Do not hand-roll a signature algorithm or ship an always-passing verifier.
Use `samva/webhooks` for production verification.

## FAQ

**Action or endpoint?** Use Actions for Astro-owned forms and endpoints for JSON
clients.
Actions are still public endpoints.
Do the same auth, rate-limit, and abuse checks you would do in an API route.

**Can I send from a prerendered route?** No.
Email is runtime work.
Use `output: "server"` or `export const prerender = false`.

**Do I need an adapter?** Yes for runtime sends in production.
Use `@astrojs/cloudflare` for Workers or `@astrojs/node` for a Node server.

**Where does the API key live?** Server-only env.
Prefer `astro:env/server` with an
`envField.string({ context: "server", access: "secret" })` schema.
Never use `PUBLIC_SAMVA_API_KEY`.

**Can I omit `from`?** The sample selects its sender explicitly. Elsewhere, only omit it if
the [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the one you intend. A hosted address by itself doesn't create a default.

**Can this run on Cloudflare Workers?** Yes.
The SDK is `fetch`-based.
React Email rendering works from the bare `@react-email/render` import under
Workers.

## Example

Clone the [Astro email example](../examples/astro-email) for a complete
Cloudflare-backed app with a contact form Action and `/api/send` endpoint.
