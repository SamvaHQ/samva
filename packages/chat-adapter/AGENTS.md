# Chat SDK adapter

Install the adapter and its peers in your application with `npm install @samva/chat-adapter@^0.7.0 chat samva@^0.76.0 @chat-adapter/state-memory`.
See the [package guide](./README.md) for configuration and verification. Keep the key
on the server and restrict it to the intended mailbox. Never include credentials or
raw customer messages in logs.

Verify a signed test event against your handler with an isolated state store. Check that your handler ran as well as its HTTP status. If the signature fails, check the endpoint secret and the unmodified request body.

Pass raw requests to the webhook verifier. Claim verified deliveries in Chat SDK state before dispatch. Preserve the inbound reply target and mailbox approval receipt when posting.

## For contributors

In the [source repository](https://github.com/SamvaHQ/samva/tree/main/packages/chat-adapter),
build the workspace dependencies first. From `packages/chat-adapter` run
`bun run typecheck`, `bun run test`, and `bun run build`.
