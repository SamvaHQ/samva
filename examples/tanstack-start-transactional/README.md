# TanStack Start Transactional Email

A self-contained TanStack Start app that sends transactional email with
[Samva](https://samva.dev).

It includes both common TanStack Start send paths:

- A contact form that calls a `createServerFn` through `useServerFn`.
- A raw `POST /api/send` server route.

## Setup

Run these commands in `examples/tanstack-start-transactional` with Bun installed.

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

Open `http://localhost:3000/`. Submitting the form sends a real enquiry
to `CONTACT_TO`. The visitor address appears in the body. The fixed subject
and destination come from the server. The ten-second cooldown only covers
one running instance. Add shared rate limits and abuse checks before exposing
the form publicly.

## Check the protected endpoint

A request without the bearer token should return `401` before any message
is sent. For a real test, set `SAMVA_SEND_TOKEN` in the calling shell to the
same private value as on the server.
Replace `team@example.com` below with the exact `CONTACT_TO` address.
Requests for a different inbox are rejected.

```sh
curl -i http://localhost:3000/api/send \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"to":"team@example.com","subject":"Hello","text":"Hello from TanStack Start."}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

## Files

- `src/lib/samva.ts` builds the Samva client per request from `process.env.SAMVA_API_KEY`.
- `src/functions/send-email.ts` validates the form with `createServerFn`.
- `src/functions/submit-contact.server.ts` sends to the team inbox and limits bursts.
- `src/routes/index.tsx` renders the contact form and calls `useServerFn`.
- `src/routes/api/send.ts` exposes the raw HTTP route.

Read the [integration guide](../../cookbooks/tanstack-start.md) for the request flow and setup details.
