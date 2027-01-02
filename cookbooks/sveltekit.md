# Send email from SvelteKit with Samva

Use the `samva` SDK from SvelteKit server code.
Use form actions for in-app forms. Use `+server.ts` endpoints for JSON clients.

## Setup

```sh
bun add samva@^0.76.0
```

Add React Email only when you want component templates:

```sh
bun add react-email react react-dom
```

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for the
organization behind `SAMVA_API_KEY`. Set `SAMVA_FROM` to that bare address and `CONTACT_TO`
to the team inbox. Generate a separate `SAMVA_SEND_TOKEN` for the trusted HTTP client.
Keep all four values on the server. The token authorizes this endpoint only. Never put
the token or the Samva key into the form, a public environment variable or a client bundle.

Create a Samva client helper in `src/lib/server`.
SvelteKit 3 no longer provides `$lib`. Map `#lib` in `package.json` and again
in `tsconfig.json`. Kit does not copy that import into the generated
TypeScript config, so a project that only sets one of them fails typecheck
or the dev server. Modules under `src/lib/server` and `$app/env/private` are
server-only by construction. Importing either from client code is a build
error.

```jsonc
// package.json
{
  "imports": {
    "#lib/*": "./src/lib/*",
  },
}
```

```jsonc
// tsconfig.json
{
  "extends": "$app/tsconfig",
  "compilerOptions": {
    "paths": {
      "#lib/*": ["./src/lib/*"],
    },
  },
}
```

Declare the secrets in `src/env.ts`. A schema that returns `undefined` keeps
the variables optional so a clone can typecheck and build before `.env` exists:

```ts
// src/env.ts
import { defineEnvVars } from "@sveltejs/kit/env";

const optionalSecret = (value: string | undefined): string | undefined =>
  value ? value : undefined;

export const variables = defineEnvVars({
  SAMVA_API_KEY: { schema: optionalSecret },
  SAMVA_SEND_TOKEN: { schema: optionalSecret },
  SAMVA_FROM: { schema: optionalSecret },
  CONTACT_TO: { schema: optionalSecret },
});
```

```ts
// src/lib/server/samva.ts
import { SAMVA_API_KEY } from "$app/env/private";
import { createClient } from "samva";
import type { SamvaClient } from "samva";

let samva: SamvaClient | undefined;

export function getSamva(): SamvaClient {
  if (!SAMVA_API_KEY) {
    throw new Error("SAMVA_API_KEY is not set.");
  }

  return (samva ??= createClient({ apiKey: SAMVA_API_KEY }));
}
```

## Form action

Copy the [email helper](../examples/sveltekit-transactional/src/lib/contact-email.ts)
into `src/lib/contact-email.ts`. It escapes visitor input in HTML and uses a
fixed subject.

Treat the submitted address as unverified contact information. The example sends one
fixed notification to the configured inbox. A short per-instance cooldown limits bursts
during local testing. Before exposing the form, add a shared rate limit and abuse checks
at the application or edge. A server action can be called without the page.

In `src/routes/contact/+page.server.ts`, post from
[the contact form](../examples/sveltekit-transactional/src/routes/contact/+page.svelte) and return validation
errors through `fail` so the visitor can correct them.

```ts
import { CONTACT_TO, SAMVA_FROM } from "$app/env/private";
import { fail } from "@sveltejs/kit";

import { buildContactEmail } from "#lib/contact-email";
import { getSamva } from "#lib/server/samva";

import type { Actions } from "./$types";

const getField = (formData: FormData, field: string): string =>
  String(formData.get(field) ?? "").trim();

const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// A per-instance burst limit for the demo. Use a shared rate limit in production.
let nextSubmission = 0;

export const actions = {
  default: async ({ request }) => {
    const formData = await request.formData();
    const name = getField(formData, "name");
    const email = getField(formData, "email");
    const message = getField(formData, "message");
    const values = { name, email, message };

    if (
      !isEmail(email) ||
      email.length > 254 ||
      name.length > 100 ||
      !message ||
      message.length > 4000
    ) {
      return fail(400, {
        error: "Check your email and enter a message of up to 4,000 characters.",
        values,
      });
    }

    if (!CONTACT_TO || !SAMVA_FROM)
      return fail(503, { error: "Contact form not configured.", values });
    if (Date.now() < nextSubmission)
      return fail(429, { error: "Please wait a moment and try again.", values });
    nextSubmission = Date.now() + 10_000;
    try {
      await getSamva().messages.send({
        from: { email: SAMVA_FROM },
        to: [{ email: CONTACT_TO }],
        channel: "email",
        email: buildContactEmail(values),
      });
    } catch {
      return fail(502, { error: "Unable to submit the enquiry. Try again later.", values });
    }

    return { success: true };
  },
} satisfies Actions;
```

## `+server.ts` endpoint

Use [the server route](../examples/sveltekit-transactional/src/routes/api/send/+server.ts) for an authorized service.
It requires `Authorization: Bearer <route token>`, checks `to` against `CONTACT_TO`
and rejects malformed fields before calling the SDK. Omit the token to verify `401`.
A different destination gets `403`. The
[message builder](../examples/sveltekit-transactional/src/lib/contact-email.ts) escapes text before placing it in HTML.
Use the [runnable request](../examples/sveltekit-transactional) with an inbox you control.

## Edge and Cloudflare Workers

The Samva SDK uses `fetch`.
The send path works with `@sveltejs/adapter-cloudflare` and other Web runtime
hosts.
The code around the send decides compatibility.
Avoid Node-only database drivers, filesystem access, SMTP-over-TCP, and
`node:crypto` in Workers handlers.

Prefer `$app/env/private` with `static: false` (the default) for runtime secrets.
Set `static: true` only when the key is present during build and typecheck.
The SvelteKit Cloudflare adapter reads the same module for environment
variables.
If your key is available only as a Worker binding, read it on the server
from `platform.env`. In the [complete endpoint](../examples/sveltekit-transactional/src/routes/api/send/+server.ts)
keep the token, sender, destination and input checks. Replace the call to
`getSamva()` with a client constructed from the binding for that request.

```ts
import { error } from "@sveltejs/kit";
import { createClient } from "samva";

function clientFor(platform: App.Platform | undefined) {
  const apiKey = platform?.env.SAMVA_API_KEY;
  if (!apiKey) error(503, "Send endpoint not configured.");
  return createClient({ apiKey });
}
```

Type the binding in `src/app.d.ts` if you use this fallback:

```ts
declare global {
  namespace App {
    interface Platform {
      env: {
        SAMVA_API_KEY: string;
      };
    }
  }
}
```

## React Email

React Email renders a component to the `html` string Samva sends.
Keep the full template workflow in the [React Email cookbook](./react-email.md).
The SvelteKit seam is render, derive text, then send.

```tsx
import { SAMVA_FROM } from "$app/env/private";
import { render, toPlainText } from "react-email";

import WelcomeEmail from "#lib/emails/welcome";
import { getSamva } from "#lib/server/samva";

const html = await render(<WelcomeEmail name="Ada" />);
const text = toPlainText(html);

if (!SAMVA_FROM) throw new Error("Set SAMVA_FROM");
await getSamva().messages.send({
  from: { email: SAMVA_FROM },
  to: [{ email: "ada@example.com" }],
  channel: "email",
  email: { subject: "Welcome", html, text },
});
```

## Auth.js magic links

In an existing `@auth/sveltekit` app, keep your verification-token adapter configured.
Auth.js owns the verification token and magic-link URL. Samva owns delivery.

```ts
import { SAMVA_FROM } from "$app/env/private";
// src/auth.ts
import { SvelteKitAuth } from "@auth/sveltekit";

import { getSamva } from "#lib/server/samva";

export const { handle, signIn, signOut } = SvelteKitAuth({
  // adapter: <your database adapter>,
  providers: [
    {
      id: "samva",
      type: "email",
      name: "Email",
      maxAge: 24 * 60 * 60,
      async sendVerificationRequest({ identifier, url }) {
        if (!SAMVA_FROM) throw new Error("Set SAMVA_FROM");
        const { host } = new URL(url);
        const html = `<p><a href="${url}">Sign in to ${host}</a></p>`;
        const text = `Sign in to ${host}\n${url}\n`;

        await getSamva().messages.send({
          from: { email: SAMVA_FROM },
          mailboxHistory: { visibility: "off" },
          to: [{ email: identifier }],
          channel: "email",
          email: {
            subject: `Sign in to ${host}`,
            html,
            text,
            tracking: { opens: false, clicks: false },
          },
        });
      },
    },
  ],
});
```

Auth.js email providers require a user-owned database adapter for verification
token storage.
When you port a Resend or Nodemailer provider, do not pass `provider.from` to
Samva.

For deeper Auth.js wiring and React Email templates, see the
[Auth.js cookbook](./authjs.md).

## FAQ

**Form action or `+server.ts`?** Use a form action for SvelteKit-owned forms.
Use `+server.ts` for JSON clients, external services, and webhook endpoints.

**Can I omit `from`?** The sample selects its sender explicitly. Elsewhere, only omit it if
the [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the one you intend. A hosted address by itself doesn't create a default.

**Static or runtime secrets?** Declare the server values in `src/env.ts` and import them
from `$app/env/private`. Leave `static` unset for cloneable examples and hosts
that inject secrets at runtime. Set `static: true` when the value is available
during build and typecheck and you want compile-time replacement. The module
is server-only.

**Can I fire-and-forget?** Usually no.
Await transactional sends so the UI or API caller knows whether Samva accepted
the message.
Use a queue or the host's background primitive for non-user-facing work.

**Can I send from `load`?** Do not send from `load`.
It may rerun during navigation, invalidation, or preloading.
Send from actions, endpoints, hooks, or background jobs.

**What about webhooks?** Receiving and verifying Samva webhooks is a separate
flow. See the [webhooks guide](https://samva.dev/docs/platform/webhooks)
and the `samva/webhooks` SDK subpath.

## Runnable example

See [`examples/sveltekit-transactional`](../examples/sveltekit-transactional)
for a self-contained SvelteKit app with a contact form action and `/api/send`
endpoint.
