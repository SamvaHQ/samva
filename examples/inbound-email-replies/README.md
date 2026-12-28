# Inbound email replies + Samva

This runnable TypeScript example receives an email reply, verifies its signed
webhook, reads the conversation and its messages, then sends a reply on the same
thread.

## Run the proof

From this directory:

```sh
bun install
bun run typecheck
bun run test
```

The test uses the published SDK surface with a local HTTP seam, so it verifies the
requests without sending email. To use the handler in your app, install `samva`,
create a client with your API key, and call `configureInboundEmail` after the
domain is verified:

```typescript
import { createClient } from "samva";

import { configureInboundEmail, handleInboundReply } from "./src/inbound";

const samva = createClient({ apiKey: process.env.SAMVA_API_KEY! });

const { endpoint } = await configureInboundEmail(samva, {
  domainId: process.env.SAMVA_DOMAIN_ID!,
  webhookUrl: "https://app.example.com/webhooks/samva",
});

const processedWebhookIds = new Set<string>();

export async function POST(request: Request) {
  const result = await handleInboundReply(request, {
    samva,
    webhookSecret: endpoint.secret ?? process.env.SAMVA_WEBHOOK_SECRET!,
    processedWebhookIds,
  });
  return new Response(null, { status: result.accepted ? 204 : 200 });
}
```

Only delivered mail gets a reply. Every `message.received` event carries the
`disposition` Samva committed at receipt and, for held mail, its `reason`. When
`disposition` is not `"delivered"` (Samva quarantined or isolated the message for
spam, malware, or failed authentication), the handler returns
`{ accepted: false, reason: "not-delivered" }` without reading or sending, so a
forged or malicious message never draws a reply.

A conversation the handler cannot read sends no reply. When `conversations.getById`
or `conversations.listMessages.page` throws, `handleInboundReply` returns
`{ accepted: false, reason }` and sends nothing:

- `ResourceNotFoundError` → `"not-found"`
- `ForbiddenError` → `"forbidden"`
- `UnauthorizedError` → `"unauthorized"`

The handler above answers `200`, so Samva does not deliver the same event again.
Retrying cannot make that read succeed. The webhook id stays out of
`processedWebhookIds` because no reply was sent. Any other read or send failure
still throws, so a transient error can be retried, and an invalid signature still
fails the request.

`configureInboundEmail` creates the endpoint on the first run and reconciles and
reuses it on later runs, so a partial setup converges. On reuse the
helper returns `secret: null` and leaves your existing signing secret intact.

To recover the signing secret, use a protected server with `webhooks:update`
and call `GET /v1/webhooks/{id}/secret` or `samva.webhooks.getSecret({ id })`.
MCP’s `webhooks_get_secret` needs an authorized API-key connection. OAuth
connections cannot retrieve it. If you lack permission, have an administrator
put the value directly into secret storage. Keep it out of chat and logs.
Rotate only to replace a secret. The previous secret remains valid for
[24 hours](https://samva.dev/docs/platform/webhook-events#delivery).
API key secrets cannot be read back.

Use durable storage with a unique constraint for `processedWebhookIds` in
production. Webhook delivery is at least once and unordered. Publish the root MX
record Samva proposes after enabling receiving, and use a dedicated subdomain if
an existing mailbox owns your primary MX route.

See the [inbound email cookbook](../../cookbooks/inbound-email.md) for the full
walkthrough.
