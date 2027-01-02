# Send email from Next.js with Samva

Use the `samva` SDK from Next.js server code.
Use Server Actions for forms. Use Route Handlers for HTTP endpoints.
Use Pages Router API routes for older apps.

## Setup

```sh
bun add samva@^0.76.0 server-only
```

Create a server-only client module. Never import this file from a Client
Component.

```ts
// lib/samva.ts
import "server-only";
import { createClient } from "samva";

const apiKey = process.env.SAMVA_API_KEY;
if (!apiKey) {
  throw new Error("SAMVA_API_KEY is not set.");
}

export const samva = createClient({ apiKey });
```

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for the
organization behind `SAMVA_API_KEY`. Set `SAMVA_FROM` to that bare address and `CONTACT_TO`
to the team inbox. Generate a separate `SAMVA_SEND_TOKEN` for the trusted HTTP client.
Keep all four values on the server. The token authorizes this endpoint only. Never put
the token or the Samva key into the form, a public environment variable or a client bundle.

## Server Action

The [contact form](../examples/nextjs-transactional/app/contact/contact-form.tsx) passes `name`, `email` and `message`
to a server action. Put the following shared helper in `lib/contact-email.ts`.

```ts
import { samva } from "./samva";

interface Contact {
  email: string;
  message: string;
  name: string;
}

export const validContact = ({ email, message, name }: Contact) =>
  email.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
  message.length > 0 &&
  message.length <= 4000 &&
  name.length <= 100;

export async function submitContact({ email, message, name }: Contact) {
  const inbox = process.env.CONTACT_TO;
  const from = process.env.SAMVA_FROM;
  if (!inbox || !from) throw new Error("Configure CONTACT_TO and SAMVA_FROM");
  // Keep unverified visitor fields in the text part, never in the envelope or headers.
  return samva.messages.send({
    from: { email: from },
    to: [{ email: inbox }],
    channel: "email",
    email: {
      subject: "New website enquiry",
      text: `Contact: ${name || "Visitor"}\nEmail: ${email}\n\n${message}`,
    },
  });
}
```

Treat the submitted address as unverified contact information. The example sends one
fixed notification to the configured inbox. A short per-instance cooldown limits bursts
during local testing. Before exposing the form, add a shared rate limit and abuse checks
at the application or edge. A server action can be called without the page.

Use the [complete action](../examples/nextjs-transactional/app/contact/actions.ts) to validate the fields, apply
the cooldown and report only the outcome. The browser can display the result with
`useActionState`. The accepted state means the business enquiry was submitted.

## Route Handler

A trusted service can submit the same fields to `POST /api/send`. In
`app/api/send/route.ts` check authorization before reading or sending anything.

```ts
import { submitContact, validContact } from "../../../lib/contact-email";

export const runtime = "edge";

export async function POST(request: Request) {
  const token = process.env.SAMVA_SEND_TOKEN;
  if (!token) return Response.json({ error: "Send endpoint not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${token}`)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Object.keys(body).some((key) => !["name", "email", "message"].includes(key)) ||
    typeof body.email !== "string" ||
    typeof body.message !== "string" ||
    (body.name !== undefined && typeof body.name !== "string")
  ) {
    return Response.json({ error: "Invalid contact fields" }, { status: 400 });
  }
  const contact = {
    name: body.name?.trim() ?? "",
    email: body.email.trim(),
    message: body.message.trim(),
  };
  if (!validContact(contact))
    return Response.json({ error: "Invalid contact fields" }, { status: 400 });

  try {
    const receipt = await submitContact(contact);
    return Response.json({ ok: true, id: receipt.id });
  } catch {
    return Response.json({ error: "Unable to accept the enquiry." }, { status: 502 });
  }
}
```

Start with the [test request](../examples/nextjs-transactional/README.md) without
authorization. It must return `401`. A caller-supplied `to` must fail validation even
with a valid token.

## React Email

For rich mail, [render a React Email component](./react-email.md) inside the server
module. Normalize and escape visitor data and keep the destination on the server.
An account notification should use the signed-in person's verified account address.

## Pages Router

For `pages/api/send.ts`, require POST and verify `req.headers.authorization` against
a configured server token. Apply the same field checks to `req.body` before calling
`submitContact`. Return only the outcome and message ID. Do not forward arbitrary
request data to the SDK.

## Edge vs Node

Samva's client uses `fetch`. Sending email works from Next.js Node routes,
Edge Route Handlers, Vercel Edge functions, Cloudflare Workers, and other Web
runtime hosts. Runtime compatibility is usually decided by the code around the
send.

- Choose Edge when your handler only uses Web APIs and fetch-based dependencies.
- Choose Node when your handler needs Node-only database drivers, filesystem
  access, SMTP-over-TCP, or other Node built-ins.
- Do not send email during static generation or from middleware or proxy code.

## FAQ

**Server Action or Route Handler?** Use a Server Action for forms inside your
Next.js app. Use a Route Handler for JSON endpoints, webhooks, or calls from
other services.

**Can I fire-and-forget?** Await transactional sends so the UI or API caller
knows whether Samva accepted the message. For bulk or post-response work, enqueue
a durable job before returning success. Background work alone can lose a failed handoff.

**Can I omit `from`?** The sample selects its sender explicitly. Elsewhere, only omit it if
the [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the one you intend. A hosted address by itself doesn't create a default.

**What about webhooks?** Receiving and verifying Samva webhooks is a separate
flow. See the [webhooks guide](https://samva.dev/docs/platform/webhooks)
and the `samva/webhooks` SDK subpath.

## Runnable example

See [`examples/nextjs-transactional`](../examples/nextjs-transactional) for a
self-contained App Router app with a contact form and `/api/send` endpoint.
