# TanStack Start with Samva

Send transactional email from a TanStack Start app with Samva.
Use `createServerFn` for in-app forms. Use a server route for raw HTTP triggers.
The Samva SDK uses `fetch`. The same send path works in Node and edge SSR
runtimes such as Cloudflare Workers when you keep API keys on the server.

## Setup

```sh
bun add samva@^0.76.0 zod
```

Add React Email when you want component templates:

```sh
bun add react-email react react-dom
```

Set a server-only key. Do not prefix it with `VITE_`.
Client-side env vars are public in TanStack Start.

```sh
SAMVA_API_KEY=samva_sk_live_your_key_here
```

Create a tiny server-only helper:

```ts
// src/lib/samva.ts
import "@tanstack/react-start/server-only";
import { createClient } from "samva";

export function getSamva() {
  const apiKey = process.env.SAMVA_API_KEY;
  if (!apiKey) {
    throw new Error("SAMVA_API_KEY is not set");
  }

  return createClient({ apiKey });
}
```

Build the client inside a handler or another per-request callback.
On Cloudflare Workers and other edge SSR runtimes, `process.env` is injected per
request. A module-scope `process.env.SAMVA_API_KEY` read can be `undefined`.

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for the
organization behind `SAMVA_API_KEY`. Set `SAMVA_FROM` to that bare address and `CONTACT_TO`
to the team inbox. Generate a separate `SAMVA_SEND_TOKEN` for the trusted HTTP client.
Keep all four values on the server. The token authorizes this endpoint only. Never put
the token or the Samva key into the form, a public environment variable or a client bundle.

## Send from a server function

In `src/functions/send-email.ts`, let the server function validate the form
before passing it to the server-only sender.

```ts
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { submitContact } from "./submit-contact.server";

const sendEmailInput = z.object({
  email: z.string().email().max(254),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(4000),
});

export const sendEmail = createServerFn({ method: "POST" })
  .validator(sendEmailInput)
  .handler(({ data }) => submitContact(data));
```

Place the sender in `src/functions/submit-contact.server.ts`. Only server
configuration selects the sender and destination.

```ts
import { getSamva } from "~/lib/samva";

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export async function submitContact(data: { email: string; subject: string; message: string }) {
  const from = process.env.SAMVA_FROM;
  const inbox = process.env.CONTACT_TO;
  if (!from || !inbox) throw new Error("Contact form not configured.");
  if (Date.now() < nextSubmission) throw new Error("Please wait a moment and try again.");
  nextSubmission = Date.now() + 10_000;
  await getSamva().messages.send({
    from: { email: from },
    to: [{ email: inbox }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text: `Website enquiry from ${data.email}\nTopic: ${data.subject}\n\n${data.message}`,
    },
  });
  return { ok: true };
}
```

Treat the submitted address as unverified contact information. The example sends one
fixed notification to the configured inbox. A short per-instance cooldown limits bursts
during local testing. Before exposing the form, add a shared rate limit and abuse checks
at the application or edge. A server action can be called without the page.

## Call it from a form

In the [form component](../examples/tanstack-start-transactional/src/routes/index.tsx), bind `useServerFn(sendEmail)`.
Pass `email`, `subject` and `message`. The address identifies the visitor, and their
subject becomes a line of text inside the enquiry. Show success after the promise
resolves. If submission fails, preserve the form and offer another attempt.

## Add a server route

An external service can use the [POST handler](../examples/tanstack-start-transactional/src/routes/api/send.ts).
It checks the server token, validates JSON and restricts `to` to `CONTACT_TO` before
using the client. Test a missing token (`401`) and a different destination (`403`)
before submitting to an inbox you control. See the
[request and setup](../examples/tanstack-start-transactional).

## Render React Email

React Email renders a component to the `html` string Samva sends.
Keep the full template work in your email files.
Pass the rendered result to `samva.messages.send()`.

```tsx
import { render, toPlainText } from "react-email";

import WelcomeEmail from "~/emails/welcome";
import { getSamva } from "~/lib/samva";

const html = await render(<WelcomeEmail name="Ada" />);
const text = toPlainText(html);

await getSamva().messages.send({
  from: { email: process.env.SAMVA_FROM! },
  to: [{ email: "ada@example.com" }],
  channel: "email",
  email: { subject: "Welcome", html, text },
});
```

You can also derive text with a second render:

```tsx
const text = await render(<WelcomeEmail name="Ada" />, { plainText: true });
```

For deeper template structure, preview workflows, and Tailwind examples, see the
[React Email cookbook](./react-email.md).

## Edge and Workers notes

The Samva SDK uses `fetch`. React Email's edge render path avoids Node-only
runtime APIs. A TanStack Start app on Cloudflare Workers can render and send in
the same request path.

Build the Samva client per request. Do that inside `.handler()`, middleware
`.server()`, or a server route handler.
Do not build a module-scope client from `process.env.SAMVA_API_KEY` in a
Workers-targeted app.

The official TanStack `start-basic-cloudflare` example is the right reference
for framework deployment shape. This cookbook focuses on the Samva send seam.

## Effect aside

Promise APIs are the default. The SDK also exposes `samva/effect` for Effect
applications.

```ts
import { Effect } from "effect";
import { Client, Email } from "samva/effect";

const program = Email.send({
  from: { email: process.env.SAMVA_FROM! },
  to: "ada@example.com",
  subject: "Hello",
  html: "<p>Hello</p>",
  text: "Hello",
}).pipe(Effect.provide(Client.layerFetch({ apiKey: process.env.SAMVA_API_KEY! })));
```

Keep the same server-only and per-request env rules when you run this from
TanStack Start.

## FAQ

**Server function or server route?** Use a server function for app UI mutations
called with `useServerFn`. Use a server route for raw HTTP integrations and
external triggers.

**Can I omit `from`?** The sample selects its sender explicitly. Elsewhere, only omit it if
the [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the one you intend. A hosted address by itself doesn't create a default.

**Can I put the key in `VITE_SAMVA_API_KEY`?** No. `VITE_` variables are client
visible. Use `process.env.SAMVA_API_KEY` from server-only code.

**What should fail loudly?** Invalid form input should fail validation.
A missing `SAMVA_API_KEY` should throw inside the handler.
Do not silently skip sends or stub them in production code.

**What about webhooks?** Webhook receiving and signature verification are owned
by `samva/webhooks`. The TanStack Start server route shape above is the raw HTTP
seam. It is not webhook verification by itself.

**What about bulk sends?** Put high-volume or retry-heavy work behind a queue.
Call Samva from the worker. This cookbook covers request and response sends.

## Runnable example

See [`examples/tanstack-start-transactional`](../examples/tanstack-start-transactional)
for a self-contained TanStack Start app with both send flows.
