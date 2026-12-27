# React Email + Samva

Render a [React Email](https://react.email) template to HTML and send it with
[Samva](https://samva.dev). This is the **"samva"** entry in the React Email
provider matrix.

## Setup

```sh
bun install
bun run typecheck
```

## Preview the template

```sh
bun run dev            # email dev — live preview at http://localhost:3000
```

Edit `emails/verify-email.tsx` and the preview hot-reloads. `bun run export`
writes the rendered HTML to disk for inspection.

## Send a test message

Copy `.env.example` to `.env`. Set `SAMVA_API_KEY`, `SAMVA_FROM` to an
[authorized sender](https://samva.dev/docs/channels/email/send-an-email) and
`TEST_RECIPIENT` to an inbox you control. This command sends real email with a
synthetic verification URL. It does not create a login token.

```sh
bun run send           # render → html + text → samva.messages.send
```

`src/send.tsx` renders the template, derives a plain-text fallback with
`toPlainText`, and sends both via `samva.messages.send`. Check the
returned message ID in [message logs](https://samva.dev/docs/developers/message-logs).
Confirm the intact link reaches your inbox and stays out of shared Sent mail.

## Files

- `emails/verify-email.tsx` — the `<Tailwind>` verification email (typed props).
- `src/send.tsx` — the render-and-send script.

See the [React Email cookbook](../../cookbooks/react-email.md) for the full
walkthrough, including edge rendering.
