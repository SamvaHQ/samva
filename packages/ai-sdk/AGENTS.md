# AI SDK tools

Install the adapter and its peers in your application with `npm install @samva/ai-sdk@^0.7.0 ai samva@^0.76.0`.
See the [package guide](./README.md) for configuration and verification. Keep the key
on the server and restrict it to the intended mailbox. Never include credentials or
raw customer messages in logs.

Create one tool set per verified inbound event. Use the same event ID on a retry. If a reply is held or its outcome is unclear, inspect the original action in the mailbox before drafting again.

Tool results are projections for the model: keep the ids and fields an agent acts on, and never pass raw SDK pages through. Keep the reply target bound to the inbound event. Pass the model's text through the mailbox reply API and preserve the send receipt, including approval holds and idempotency conflicts.

## For contributors

In the [source repository](https://github.com/SamvaHQ/samva/tree/main/packages/ai-sdk),
build the workspace dependencies first. From `packages/ai-sdk` run
`bun run typecheck`, `bun run test`, and `bun run build`.
