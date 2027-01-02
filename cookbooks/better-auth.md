# Better Auth with Samva

`@samva/better-auth` sends Better Auth transactional email through Samva.
It provides callback fragments for manual wiring.
It also provides a `withSamva()` transformer for the common setup.

## Install

```sh
bun add better-auth@^1.7.2 samva@^0.76.0 @samva/better-auth@^0.20.3
```

Add `@react-email/render` only when your templates return React Email elements:

```sh
bun add @react-email/render react react-dom
```

## Set up the sender and keep codes private

Keep your key on the server. Choose a default sender for its organization
or namespace before enabling callbacks. The adapter has no `from` field.
If you see `FromAddressRequiredError`, check the sender in that scope.

Create `samva-auth.ts` next to your auth configuration. If you supply a client,
forward `email.tracking` and `mailboxHistory` to keep open and click tracking
and shared mailbox history off for sign-in emails.

```ts
import type { SamvaClient } from "@samva/better-auth";
import { createClient } from "samva";

const apiKey = process.env.SAMVA_API_KEY;
if (!apiKey) throw new Error("Set SAMVA_API_KEY on the server.");
const samva = createClient({ apiKey });

export const client: SamvaClient = {
  messages: {
    send: (input) =>
      samva.messages.send({
        ...input,
        email: { ...input.email, tracking: { opens: false, clicks: false } },
        mailboxHistory: { visibility: "off" },
      }),
  },
};
```

Use this client in either of the following setups.

## Use the transformer

```ts
import { withSamva } from "@samva/better-auth";
import { betterAuth } from "better-auth";

import { client } from "./samva-auth";

export const auth = betterAuth(
  withSamva(
    {
      emailAndPassword: {
        enabled: true,
      },
    },
    {
      client,
      appUrl: process.env.BETTER_AUTH_URL!,
      plugins: {
        emailOTP: true,
        magicLink: true,
      },
    },
  ),
);
```

`withSamva()` fills missing email verification and password reset callbacks.
It fills change-email and delete-account callbacks when those user flows are
already enabled.
It appends only the plugins you enable.
Existing callbacks are preserved.

## Use callback fragments

```ts
import { samvaEmail } from "@samva/better-auth";
import { betterAuth } from "better-auth";
import { emailOTP, magicLink } from "better-auth/plugins";

import { client } from "./samva-auth";

const samva = samvaEmail({ client });

export const auth = betterAuth({
  emailVerification: samva.emailVerification,
  emailAndPassword: {
    enabled: true,
    sendResetPassword: samva.emailAndPassword.sendResetPassword,
  },
  plugins: [emailOTP(samva.plugins.emailOTP), magicLink(samva.plugins.magicLink)],
});
```

## Customize templates

Default templates exist for all eight Better Auth email triggers.

- `verification`
- `resetPassword`
- `changeEmail`
- `deleteAccount`
- `emailOtp`
- `twoFactorOtp`
- `magicLink`
- `organizationInvitation`

Set `appUrl` when you use the default `organizationInvitation` template so the
accept-invitation link is absolute.

Override only the templates you need:

```ts
import { samvaEmail } from "@samva/better-auth";

import { client } from "./samva-auth";

const samva = samvaEmail({
  client,
  templates: {
    resetPassword: ({ url }) => ({
      subject: "Reset your password",
      html: `<p><a href="${new URL(url).href.replaceAll("&", "&amp;")}">Reset your password</a></p>`,
      text: `Reset your password: ${url}`,
    }),
  },
});
```

Template functions may return HTML, `{ subject, html, text }`, or a React Email
element.
React Email rendering is optional.
It uses `@react-email/render` when a template returns an element.

The [Next.js example](../examples/better-auth-nextjs) tests an email code
with a simulated transport. Check the serialized request in that test before
enabling real delivery.
