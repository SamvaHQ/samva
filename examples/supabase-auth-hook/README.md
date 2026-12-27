# Supabase Auth Send Email Hook with Samva

This example runs a Supabase Edge Function for the Supabase Auth Send Email Hook.
Supabase signs each hook request with Standard Webhooks headers.
The function verifies the raw request body and renders a React Email template.
It uses Deno's built-in `fetch` to send a `POST` request to
`https://api.samva.dev/v1/messages` with `x-api-key` and `Content-Type: application/json` headers.
No Samva SDK is required.

This example omits the optional `from` field, so Samva uses the verified sender
configured for your organization.

## Configure

Create `supabase/functions/.env` from the example file:

```sh
cp supabase/functions/.env.example supabase/functions/.env
```

Set:

```sh
SAMVA_API_KEY=samva_sk_live_...
SEND_EMAIL_HOOK_SECRET='v1,whsec_<base64-secret>'
SUPABASE_PROJECT_REF=your-project-ref
```

`SUPABASE_PROJECT_REF` builds links like
`https://<project-ref>.supabase.co/auth/v1/verify`. Use `SUPABASE_AUTH_URL`
instead when your auth endpoint is not the hosted Supabase URL.

## Supabase hook config

`supabase/config.toml` enables the Send Email Hook:

```toml
[auth.hook.send_email]
enabled = true
uri = "http://host.docker.internal:54321/functions/v1/send-email"
secrets = "env(SEND_EMAIL_HOOK_SECRET)"
```

Enabling the hook overrides Supabase's built-in email and Custom SMTP sending for
the covered auth flows.

Before deploying, set `verify_jwt = false` only under `[functions.send-email]`
in `supabase/config.toml` to disable the platform JWT check for this function.
The Auth hook fires before a user JWT exists, so the handler authenticates each
request by verifying its hook signature.
See [Hook config](https://samva.dev/docs/integrations/supabase-auth#hook-config).

## Run locally

Serve the Edge Function locally without JWT verification:

```sh
supabase functions serve send-email --no-verify-jwt
```

A successful hook returns an empty `200`.
Invalid signatures return `401`.
If Samva rejects the send or is unreachable, the hook returns `502` with the
body `send failed` and never exposes Samva's response.
Other dispatch errors, such as an unsupported action or a missing Supabase Auth
URL, return `500`.

## Test

The tests run offline, sign fixture payloads locally, and stub `fetch`.

```sh
bun run test
bun run typecheck
bun run smoke
```

The dispatch covers the core Supabase Auth email actions: `signup`, `invite`,
`magiclink`, `recovery`, `email_change`, and `reauthentication`. Notification
actions and the bare `email` OTP action fail loudly until you add an explicit
case for them.
