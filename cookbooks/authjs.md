# Auth.js with Samva

Use Auth.js to create, store and consume the verification token. Use Samva to deliver
the link from the email provider's `sendVerificationRequest` callback. This example
assumes an existing Next.js app with an Auth.js database adapter.

## Install

```sh
bun add next-auth@beta samva@^0.76.0
```

Add React Email only when you want component-based templates:

```sh
bun add react-email react react-dom
```

Keep `SAMVA_API_KEY` server-side only.
Auth.js also needs `AUTH_SECRET`. Generate one with its CLI:

```sh
npx auth secret
```

Choose a [ready sender](https://samva.dev/docs/channels/email/send-an-email) for
`SAMVA_FROM` in the server environment. Pass its bare address. Check the key can
use this sender and that onboarding review won't delay a short-lived link. Do not log
the URL, message body or exception from a sign-in attempt.

## Create the provider

Keep the database adapter from your existing Auth.js configuration. The import
below represents that configured adapter. This provider disables tracking and shared
mailbox history on each sign-in email.

```ts
import NextAuth from "next-auth";
import type { EmailConfig } from "next-auth/providers/email";
import { createClient } from "samva";

import { adapter } from "@/lib/auth-adapter";

const apiKey = process.env.SAMVA_API_KEY;
if (!apiKey) {
  throw new Error("SAMVA_API_KEY is not set.");
}

const samva = createClient({ apiKey });
const from = process.env.SAMVA_FROM?.trim();
if (!from) throw new Error("Set SAMVA_FROM");

function SamvaEmail(from: string, config: Partial<EmailConfig> = {}): EmailConfig {
  return {
    id: "samva",
    type: "email",
    name: "Email",
    from,
    maxAge: 24 * 60 * 60,
    async sendVerificationRequest({ identifier: to, url }) {
      const { host } = new URL(url);
      const html = `<p><a href="${url}">Sign in to ${host}</a></p>`;
      const text = `Sign in to ${host}\n${url}\n`;

      await samva.messages.send({
        from: { email: from },
        mailboxHistory: { visibility: "off" },
        to: [{ email: to }],
        channel: "email",
        email: {
          tracking: { opens: false, clicks: false },
          subject: `Sign in to ${host}`,
          html,
          text,
        },
      });
    },
    options: config,
  };
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter,
  providers: [SamvaEmail(from)],
});
```

Auth.js awaits `sendVerificationRequest`.
If `samva.messages.send` rejects, the sign-in attempt fails.
It does not silently pretend the email was sent.

Email providers require a database adapter so Auth.js can store verification
tokens.
Choose the adapter for your application. Samva only handles the send.

## Add the route handler

```ts
import { handlers } from "@/auth";

export const { GET, POST } = handlers;
```

Place that in `app/api/auth/[...nextauth]/route.ts`.

## Trigger sign-in

Call the provider by its `id` from a server action.
Auth.js reads the `email` field from the form data.

```tsx
import { signIn } from "@/auth";

export function SignInForm() {
  return (
    <form
      action={async (formData) => {
        "use server";
        await signIn("samva", formData);
      }}
    >
      <input type="email" name="email" required />
      <button type="submit">Email me a sign-in link</button>
    </form>
  );
}
```

## Template with React Email

For a richer magic-link email, render a React Email component before calling
Samva.
The deep React Email workflow lives in the
[React Email cookbook](./react-email.md).
The Auth.js-specific part is `url` to `html` to `text` to `messages.send`.

```tsx
import { Button, Html, Text } from "react-email";

export function MagicLinkEmail({ host, url }: { host: string; url: string }) {
  return (
    <Html lang="en">
      <Text>Sign in to {host}</Text>
      <Button href={url}>Sign in</Button>
      <Text>If the button does not work, open this link: {url}</Text>
    </Html>
  );
}
```

In your auth module, import `render` and `toPlainText` from `react-email` and
`MagicLinkEmail` from the file you just created. Replace only the `html` and `text`
declarations in `sendVerificationRequest`. Keep the same delivery options.

```tsx
const html = await render(<MagicLinkEmail host={host} url={url} />);
const text = toPlainText(html);
```

`render` is async. `toPlainText` is sync.

## Already on Nodemailer?

If your app already uses the Auth.js Nodemailer provider, you can override its
`sendVerificationRequest` with the same Samva send.

```ts
import Nodemailer from "next-auth/providers/nodemailer";
import { createClient } from "samva";

const samva = createClient({ apiKey: process.env.SAMVA_API_KEY! });
const from = process.env.SAMVA_FROM?.trim();
if (!from) throw new Error("Set SAMVA_FROM");

Nodemailer({
  // Nodemailer() still requires a server option even when this callback owns delivery.
  server: process.env.EMAIL_SERVER,
  from,
  async sendVerificationRequest({ identifier: to, url }) {
    const { host } = new URL(url);
    await samva.messages.send({
      from: { email: from },
      mailboxHistory: { visibility: "off" },
      to: [{ email: to }],
      channel: "email",
      email: {
        tracking: { opens: false, clicks: false },
        subject: `Sign in to ${host}`,
        html: `<p><a href="${url}">Sign in to ${host}</a></p>`,
        text: `Sign in to ${host}\n${url}\n`,
      },
    });
  },
});
```

The custom `SamvaEmail()` provider is the better default for Samva-only senders.
There is no SMTP transport to configure.
There is no required `EMAIL_SERVER`.
The send path is `fetch`-based.
Use the Nodemailer override only as a migration bridge when the rest of the app
is already built around that provider.

## Notes and FAQ

**Can I rely on a default?** Yes, if the [default or sole eligible
sender](https://samva.dev/docs/channels/email/send-an-email#omit-from) is the intended
one. The examples supply `from` explicitly. Before enabling login, check a test link
arrives intact and stays out of shared Sent mail. Use the message ID to investigate
a delay. An accepted send can still be waiting for delivery.

**Does this run on the edge?** The Samva send is edge-safe because the SDK is
`fetch`-based.
The database adapter you choose for Auth.js verification-token storage is the
runtime gate.
Many adapters need Node.
Or use the split-config pattern with `auth.config.ts` for edge proxy and
middleware, and full `auth.ts` with the adapter elsewhere.

**What about NextAuth v4?** v4's `EmailProvider` uses the same
`sendVerificationRequest` seam, but the wiring differs.
See the [Auth.js v5 migration guide](https://authjs.dev/getting-started/migrating-to-v5).

**Can I track delivery and bounces?** Use Samva webhooks for delivery events.
The [Samva webhooks docs](https://samva.dev/docs/platform/webhooks) cover
signature verification and event handling.
