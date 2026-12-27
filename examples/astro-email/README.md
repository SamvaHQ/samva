# Astro Email + Samva

Send email from Astro with Samva using an Astro Action for the contact form and
a JSON API endpoint for headless clients. The example uses `@astrojs/cloudflare`
with `output: "server"` so the same app can run on Cloudflare Workers.

## Setup

Run these commands in `examples/astro-email` with Bun installed.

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

## Run locally

```sh
bun run dev
```

Open `http://localhost:4321/`. Submitting the form sends a real enquiry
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
curl -i http://localhost:4321/api/send \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email":"ada@example.com","subject":"Hours","message":"When do you open?"}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

## Build

```sh
bun run typecheck
bun run build
```

The build script injects a placeholder key so Astro can validate the typed
server secret at build time.

## Node adapter swap

To run as a Node server instead of a Worker, install `@astrojs/node`, replace the
Cloudflare import and adapter in `astro.config.mjs`, and copy `.env.example` to
`.env`. The Samva client and send calls do not change.

## Files

- `src/lib/samva.ts` — typed server-only Samva client from `astro:env/server`.
- `src/actions/index.ts` — form Action using Zod input validation.
- `src/pages/index.astro` — progressive-enhancement contact form.
- `src/pages/api/send.ts` — JSON endpoint alternative.

Read the [integration guide](../../cookbooks/astro.md) for the request flow and setup details.
