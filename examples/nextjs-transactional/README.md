# Next.js transactional email with Samva

This example sends transactional email from a Next.js App Router app with the
Samva SDK.

It includes:

- a Server Action contact form at `app/contact`;
- a JSON Route Handler at `app/api/send`;
- a `server-only` Samva client module in `lib/samva.ts`;
- a fixed sender and team inbox configured on the server.

## Setup

Run these commands in `examples/nextjs-transactional` with Bun installed.

```sh
bun install
bun run typecheck
cp .env.example .env
```

Keep `.env` private. Set `SAMVA_API_KEY` to a server key with `email:send`
and `SAMVA_FROM` to a ready email address that key can use. Set `CONTACT_TO`
to a team inbox you control. Generate a separate random `SAMVA_SEND_TOKEN`
for trusted callers and keep it out of client code. Never use the API key as
the route token.

## Run locally

```sh
bun run dev
```

Open `http://localhost:3000/contact`. Submitting the form sends a real enquiry
to `CONTACT_TO`. The visitor address appears in the body. The fixed subject
and destination come from the server. The ten-second cooldown only covers
one running instance. Add shared rate limits and abuse checks before exposing
the form publicly.

## Check the protected endpoint

A request without the bearer token should return `401` before any message
is sent. For a real test, set `SAMVA_SEND_TOKEN` in the calling shell to the
same private value as on the server.
Send only the fields below. The server chooses the team inbox.

```sh
curl -i http://localhost:3000/api/send \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada","email":"ada@example.com","message":"When do you open?"}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

## Validate

```sh
bun run typecheck
bun run build
```

The build script injects a placeholder key so the server-only module fails
loudly in development but still compiles in CI.

Read the [integration guide](../../cookbooks/nextjs.md) for the request flow and setup details.
