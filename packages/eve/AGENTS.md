# Eve extension

Install the adapter and its peers in your application with `npm install @samva/eve@^0.6.3 eve ai chat samva@^0.76.0 @chat-adapter/state-memory`.
See the [package guide](./README.md) for configuration and verification. Keep the key
on the server and restrict it to the intended mailbox. Never include credentials or
raw customer messages in logs.

Reserve the public URL and configure the mailbox, key and webhook secret before building the bundled channel. A missing setting stops the build. After updating the environment, rebuild and verify a held reply in a test mailbox.

Keep inbound references in trusted Eve context and constrain tools to the mounted mailbox. Use Eve's extension build to generate the mount and contribution artifacts.

## For contributors

In the [source repository](https://github.com/SamvaHQ/samva/tree/main/packages/eve),
build the workspace dependencies first. From `packages/eve` run
`bun run typecheck` and `bun run build`.
