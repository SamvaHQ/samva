# Samva for Better Auth

`@samva/better-auth` wires Better Auth email callbacks to the Samva SDK. It
covers email verification, password reset, change-email confirmation,
delete-account confirmation, email OTP, two-factor OTP, magic links, and
organization invitations. Requires `samva@^0.73.0 || ^0.74.0 || ^0.75.0`. New SDK minors need a
matching release of this package while Samva is 0.x.

## Install and configure

```sh
bun add @samva/better-auth samva@^0.74.0 better-auth@^1.7.2
```

Keep `SAMVA_API_KEY` on the server. Choose a default sender for the
organization or namespace the key uses. The adapter has no `from` option.
If Samva cannot resolve a sender, the callback propagates
`FromAddressRequiredError`. Check the sender before retrying.

Each callback supplied by this version disables open and click tracking and
opts out of shared mailbox history. If you inject a client, forward the full
request, including `email.tracking` and `mailboxHistory`. Callbacks you wrote
yourself still control their own sends.

If you use 0.20.0, set both options on the injected client before enabling
delivery. The [Better Auth cookbook](https://github.com/SamvaHQ/samva/blob/main/cookbooks/better-auth.md#set-up-the-sender-and-keep-codes-private)
shows the full request.

```ts
import { withSamva } from "@samva/better-auth";
import { betterAuth } from "better-auth";

export const auth = betterAuth(
  withSamva(
    {
      emailAndPassword: { enabled: true },
    },
    {
      apiKey: process.env.SAMVA_API_KEY!,
      appUrl: process.env.BETTER_AUTH_URL!,
      plugins: {
        emailOTP: true,
      },
    },
  ),
);
```

`withSamva` wires change-email and delete-account callbacks only when you configure
Better Auth's `user.changeEmail` and `user.deleteUser` options, respectively.
It preserves any send callbacks you supply.

## Callback Fragments

Use `samvaEmail()` when you want to wire Better Auth yourself:

```ts
import { samvaEmail } from "@samva/better-auth";
import { betterAuth } from "better-auth";
import { emailOTP, magicLink } from "better-auth/plugins";

const samva = samvaEmail({ apiKey: process.env.SAMVA_API_KEY! });

export const auth = betterAuth({
  emailVerification: samva.emailVerification,
  emailAndPassword: {
    enabled: true,
    sendResetPassword: samva.emailAndPassword.sendResetPassword,
  },
  plugins: [emailOTP(samva.plugins.emailOTP), magicLink(samva.plugins.magicLink)],
});
```

## Templates

Default HTML templates are included. Override any trigger with a function that
returns HTML, `{ subject, html, text }`, or a React Email element. React Email
rendering requires `@react-email/render` in your app.

Set `appUrl` when you use the default organization invitation template so accept
links are absolute in email clients.

```ts
import { samvaEmail } from "@samva/better-auth";

const samva = samvaEmail({
  apiKey: process.env.SAMVA_API_KEY!,
  templates: {
    resetPassword: ({ url }) => ({
      subject: "Reset your password",
      html: `<p><a href="${new URL(url).href.replaceAll("&", "&amp;")}">Reset your password</a></p>`,
      text: `Reset your password: ${url}`,
    }),
  },
});
```
