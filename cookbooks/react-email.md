# React Email with Samva

[React Email](https://react.email) gives you a React component model for HTML
email. You get typed props, reusable components, and Tailwind instead of
hand-written table markup.
Samva is the `samva` entry in its provider matrix.
Render a template to HTML. Then send it with the [Samva](https://samva.dev) SDK.

React Email is your dependency. It renders. Samva sends the rendered string.
Neither locks you into the other.

## Setup

```sh
bun add react-email react react-dom samva@^0.76.0
```

`react-email` is the canonical v6 package.
One install gives you the components such as `<Tailwind>` and `<Button>`,
the `render` and `toPlainText` helpers, and the `email` CLI.
Keep `SAMVA_API_KEY` on the server. Set `SAMVA_FROM` to a
[ready sender](https://samva.dev/docs/channels/email/send-an-email) for that key.
Use `TEST_RECIPIENT` for an inbox you control. Save the
[styled template](#a-styled-template-with-tailwind) as `emails/verify-email.tsx` first.
Each send creates a real message. Choose one version per verification attempt.

If you do not want the CLI, import components from `@react-email/components`.
Import `render` and `toPlainText` from `@react-email/render`.
The code below is identical. It is only sourced from those two packages.

## Render a template and send it

```tsx
import { render } from "react-email";
import { createClient } from "samva";

import VerifyEmail from "./emails/verify-email";

const samva = createClient({ apiKey: process.env.SAMVA_API_KEY! });

const html = await render(<VerifyEmail url="https://app.example.com/verify" />);

await samva.messages.send({
  to: [{ email: process.env.TEST_RECIPIENT! }],
  from: { email: process.env.SAMVA_FROM! },
  channel: "email",
  mailboxHistory: { visibility: "off" },
  email: { subject: "Verify your email", html, tracking: { opens: false, clicks: false } },
});
```

`render` is async. Always `await` it.
Keep verification links intact. The tracking settings belong in `email` and the mailbox history override belongs at the top level.

## Add a plain-text part

`toPlainText` derives a text alternative from the HTML. To send both parts,
use this file in place of the previous example.

```tsx
import { render, toPlainText } from "react-email";
import { createClient } from "samva";

import VerifyEmail from "./emails/verify-email";

const samva = createClient({ apiKey: process.env.SAMVA_API_KEY! });
const html = await render(<VerifyEmail url="https://app.example.com/verify" />);
const text = toPlainText(html);

await samva.messages.send({
  to: [{ email: process.env.TEST_RECIPIENT! }],
  from: { email: process.env.SAMVA_FROM! },
  channel: "email",
  mailboxHistory: { visibility: "off" },
  email: { subject: "Verify your email", html, text, tracking: { opens: false, clicks: false } },
});
```

You can also render text directly with the option
`await render(<VerifyEmail url={url} />, { plainText: true })`.

## A styled template with Tailwind

Wrap the email in `<Tailwind>` and style with utility classes.
React Email inlines them into email-safe CSS at render time.

```tsx
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from "react-email";

export interface VerifyEmailProps {
  url: string;
  name?: string;
}

export const VerifyEmail = ({ url, name }: VerifyEmailProps) => (
  <Tailwind>
    <Html lang="en">
      <Head />
      <Preview>Confirm your email address</Preview>
      <Body className="bg-gray-100 py-[40px] font-sans">
        <Container className="mx-auto max-w-[465px] rounded-[12px] bg-white px-[40px] py-[32px]">
          <Heading className="m-0 text-[22px] font-bold text-gray-900">Confirm your email</Heading>
          <Text className="mt-[16px] text-[15px] text-gray-700">
            {name ? `Hi ${name},` : "Hi,"} confirm this address to activate your account.
          </Text>
          <Section className="mt-[28px] text-center">
            <Button href={url} className="rounded-[8px] bg-gray-900 px-[28px] py-[14px] text-white">
              Verify email address
            </Button>
          </Section>
        </Container>
      </Body>
    </Html>
  </Tailwind>
);

export default VerifyEmail;
```

The full template, including link fallback, divider, and footer, lives in the
[`react-email-samva` example](../examples/react-email-samva).

## Preview while you build

With `react-email` installed, the `email` CLI is available locally.

```sh
bun run email dev
bun run email export
```

`email dev` opens a live preview at `http://localhost:3000`.
`email export` writes the rendered `.html` to disk.
`email dev` watches your `emails/` directory and hot-reloads.
Attach sample data so a template renders on its own.

```tsx
VerifyEmail.PreviewProps = {
  url: "https://app.example.com/verify",
  name: "Ada",
} satisfies VerifyEmailProps;
```

See the [React Email docs](https://react.email/docs) for the full component set.

## Render on the edge

The Samva SDK uses `fetch`. Check that your edge runtime can bundle the
React Email renderer and the styled template before enabling delivery.

Save this helper in a `.tsx` file. Call it only from a verified auth callback.
Use the address and fresh link issued for that account. Never accept them directly from a
public HTTP request.

```tsx
import { render, toPlainText } from "react-email";
import { createClient } from "samva";

import VerifyEmail from "./emails/verify-email";

export async function deliverVerification(
  env: { SAMVA_API_KEY: string; SAMVA_FROM: string },
  account: { email: string; url: string },
) {
  const html = await render(<VerifyEmail url={account.url} />);
  const samva = createClient({ apiKey: env.SAMVA_API_KEY });
  return samva.messages.send({
    from: { email: env.SAMVA_FROM },
    to: [{ email: account.email }],
    channel: "email",
    mailboxHistory: { visibility: "off" },
    email: {
      subject: "Verify your email",
      html,
      text: toPlainText(html),
      tracking: { opens: false, clicks: false },
    },
  });
}
```

To render React Email from a framework route such as a Next.js Route Handler or
Server Action, see the [Next.js cookbook](./nextjs.md).

## FAQ

**Can I omit `from`?** Only rely on it when the
[default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from)
is the right one for this key. If your Samva address is ready to send, you can
pass it explicitly even when the organization has no default.

**`render` returns a Promise.** It is async in v6. `await` it.
Calling it without `await` yields a `Promise`, not a string.

**HTML vs text.** Send `html` for the rich version.
Send `text` from `toPlainText` as the fallback.
Many clients and spam filters prefer a text part.

**Does the edge runtime need the CLI?** No.
The `email` CLI is a build-time tool.
At runtime you only import `render` and `toPlainText`.
Those run on Workers and Edge directly.
