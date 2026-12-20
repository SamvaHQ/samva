# Mailbox agent with Chat SDK + Samva

A [Chat SDK](https://chat-sdk.dev) bot that answers customers from a Samva mailbox, on email and
WhatsApp, in one Next.js route you deploy to Vercel.
[`@samva/chat-adapter`](../../packages/chat-adapter) verifies each signed mailbox webhook and
hands the message to your Chat SDK handlers. A reply goes through the mailbox's sending and
approval rules, so it returns a held receipt until a person approves it.

The bot lives in `lib/bot.ts` and answers every message with a fixed acknowledgement. Replace
`acknowledge` with your own logic. `app/api/samva/route.ts` exports `POST` from the bot.

For the adapter's behavior in depth, read the
[package README](../../packages/chat-adapter/README.md) and the
[Chat SDK guide](https://samva.dev/docs/mailboxes/chat-sdk).

## Test a reply without an account

Run these commands from the repository root. Bun links the local adapter, so build it first.

```sh
bun install
bun run --filter @samva/chat-adapter build
cd examples/mailbox-agent-chat-sdk
bun run test
```

The tests sign a sample delivery, call the route and check that the reply is held for approval.
They also check that a bad signature produces no reply. All Samva requests are mocked.

## Setup

1. Create a mailbox-scoped API key with the approval rule
   `{ match: { effect: "write" }, atLeast: "person" }`. A reply then returns
   `state: "approvalRequired"`, and nothing is sent until a person approves it in the dashboard or
   with `samva login` in the CLI. A person, or an organization-wide API key, sets the rule; the
   agent's own key cannot set or lift it, and no API key can approve a send. See the
   [mailboxes cookbook](../../cookbooks/mailboxes.md).
2. Create a webhook on the mailbox for `mailbox.message.received` that points at
   `<your URL>/api/samva`, and copy its signing secret.
3. In `examples/mailbox-agent-chat-sdk`, copy `.env.example` to `.env.local` and fill it in.

## Environment

| Variable               | Purpose                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| `SAMVA_API_KEY`        | A mailbox-scoped Samva API key.                                    |
| `SAMVA_MAILBOX_ID`     | The mailbox the bot answers.                                       |
| `SAMVA_WEBHOOK_SECRET` | The signing secret of the webhook that delivers received messages. |

The bot reads them when the route loads, and a missing one fails with its name.

## Run it locally

After building the adapter above, start the server from the example directory.

```sh
bun run dev
```

Expose the server with a tunnel and point the mailbox webhook at `<tunnel URL>/api/samva`. Send
the mailbox an email, then approve or deny the held reply in the dashboard. The server logs
`Reply held for approval` with the action id.

## Check the app

From the example directory, run `bun run typecheck` and `bun run build`.

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSamvaHQ%2Fsamva%2Ftree%2Fmain%2Fexamples%2Fmailbox-agent-chat-sdk&project-name=samva-chat-sdk-agent&repository-name=samva-chat-sdk-agent&integration-ids=oac_RdN0gZpEwX72IuR2I1FVC5hw)

The button clones this example into a new repository and installs Samva on the new project. In
the Samva step, choose the mailbox, select the new project, and set **Receive messages at** to
`https://<project>.vercel.app/api/samva`. Samva then writes `SAMVA_API_KEY`, `SAMVA_MAILBOX_ID`,
and `SAMVA_WEBHOOK_SECRET` to the project.

To deploy another way, deploy this directory as a Next.js project and set the three variables. The example keeps Chat
SDK state in memory, so use a shared state adapter such as `@chat-adapter/state-redis` when more
than one instance serves the route. See the [Vercel cookbook](../../cookbooks/vercel.md).
