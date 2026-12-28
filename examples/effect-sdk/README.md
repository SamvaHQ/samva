# Effect SDK example

Send email with the `samva/effect` SDK entrypoint.

## Setup

Run these commands in `examples/effect-sdk` with Bun installed.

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

## Send from a script

After checking the sender, replace `team@example.com` with an inbox you
control. This script makes a real request. Only the HTTP handler restricts
the recipient to `CONTACT_TO`.

```sh
bun run send --to team@example.com --subject "Welcome" --message "Your workspace is ready."
```

`src/send.ts` calls `Email.send` with an explicit sender and runs the program
with `Client.layerFetch` and `Effect.runPromise`.

## Run locally

```sh
bun run serve
```

## Check the protected endpoint

A request without the bearer token should return `401` before any message
is sent. For a real test, set `SAMVA_SEND_TOKEN` in the calling shell to the
same private value as on the server.
Replace `team@example.com` below with the exact `CONTACT_TO` address.
Requests for a different inbox are rejected.

```sh
curl -i http://127.0.0.1:3000/ \
  -H "Authorization: Bearer $SAMVA_SEND_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"to":"team@example.com","subject":"Hello","message":"Your workspace is ready."}'
```

Invalid input returns `400`. A successful response confirms acceptance.
Check the message in Samva for its delivery outcome before trying again.
If the sender is rejected, check its readiness and the key's scope.

`src/server.ts` builds `Client.layerFetch(config)` once, parses the JSON
body, escapes the plain-text `message` before placing it into HTML, and maps
Samva's semantic tagged errors to HTTP responses:

- `ValidationError` -> `400 validation_failed`, forwarding `error.fields`
- `RateLimitedError` -> `429 rate_limited`, forwarding `error.retryAfterSeconds`
- `UnauthorizedError` and `ForbiddenError` with `catchAuthError` -> `500 samva_configuration_error`

Anything left over is split by `isRetryable`: a retryable failure that outlived
the SDK's backoff answers `502 samva_unavailable`, everything else `500`.

The handler does not wrap the send in `Effect.retry`. Sends carry an
`Idempotency-Key` and retry themselves on throttling and transient failures, so
a failure reaching those handlers has already exhausted the built-in backoff.
Provide `Retry.layer` to tune that policy or `Retry.layerDisabled` to
turn it off.

## Validate the example

```sh
bun run typecheck
bun run build
bun run smoke
```

`bun run smoke` checks HTML escaping, missing configuration and rejected requests. It
does not stub a successful send; `bun run send` and `bun run serve` call the real
Samva API when configured.
