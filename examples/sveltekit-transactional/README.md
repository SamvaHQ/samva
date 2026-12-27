# SvelteKit Transactional Email

A self-contained SvelteKit app that sends transactional email with
[Samva](https://samva.dev).

It includes both common SvelteKit send paths:

- A contact form backed by a form action in `src/routes/contact/+page.server.ts`.
- A raw `POST /api/send` endpoint in `src/routes/api/send/+server.ts`.

## Setup

Run these commands in `examples/sveltekit-transactional` with Bun installed.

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

Open `http://localhost:5173/contact`. Submitting the form sends a real enquiry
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
curl -i http://localhost:5173/api/send \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"to":"team@example.com","subject":"Hello","message":"Hello from SvelteKit."}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

## Build

```sh
bun run typecheck
bun run build
```

The default adapter is `@sveltejs/adapter-node` so the example is buildable and
runnable from a local clone. Kit 3 reads that adapter from `sveltekit()` in
`vite.config.ts`. To deploy to Cloudflare Workers, pass
`@sveltejs/adapter-cloudflare` there instead; the Samva send calls do not
change.

## Files

- `src/env.ts` declares the server-only Samva secrets.
- `vite.config.ts` passes the Node adapter and preprocessor to `sveltekit()`.
- `src/lib/server/samva.ts` creates the server-only Samva client at request time.
- `src/lib/contact-email.ts` builds escaped HTML and text email content.
- `src/routes/contact/+page.server.ts` defines the form action send flow.
- `src/routes/contact/+page.svelte` renders the progressively enhanced form.
- `src/routes/api/send/+server.ts` exposes the raw HTTP send endpoint.

Read the [integration guide](../../cookbooks/sveltekit.md) for the request flow and setup details.
