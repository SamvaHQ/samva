# Hono + Cloudflare Workers + Samva

A deployable [Hono](https://hono.dev) Worker that sends email through
[Samva](https://samva.dev). The send path uses Worker bindings and `fetch`; it
does not need SMTP, Node APIs, or `nodejs_compat`.

## Setup

Run these commands in `examples/hono-cloudflare-workers` with Bun installed.

```sh
bun install
bun run typecheck
cp .dev.vars.example .dev.vars
```

Keep `.dev.vars` private. Set `SAMVA_API_KEY` to a server key with `email:send`
and `SAMVA_FROM` to a ready email address that key can use. Set `CONTACT_TO`
to a team inbox you control. Generate a separate random `SAMVA_SEND_TOKEN`
for trusted callers and keep it out of client code. Never use the API key as
the route token.
For webhooks set `SAMVA_WEBHOOK_SECRET` to the signing secret for this endpoint.
The handler verifies the raw request before reading the event.

## Run locally

```sh
bun run dev
```

## Check the protected endpoint

A request without the bearer token should return `401` before any message
is sent. For a real test, set `SAMVA_SEND_TOKEN` in the calling shell to the
same private value as on the server.
Replace `team@example.com` below with the exact `CONTACT_TO` address.
Requests for a different inbox are rejected.

```sh
curl -i http://localhost:8787/send \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"to":"team@example.com","subject":"Hello from Hono","text":"Hello from a Worker."}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

## Deploy

Provide the same five values as Worker secrets in the target environment
using `bun run wrangler secret put NAME` for each name. Confirm that the
webhook URL ends in `/webhooks/samva` and that its secret matches this
deployment. Run `bun run deploy` only when ready to publish the Worker.

Read the [integration guide](../../cookbooks/hono-cloudflare-workers.md) for the request flow and setup details.
