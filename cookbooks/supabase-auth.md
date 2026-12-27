# Supabase Auth Send Email Hook with Samva

Use the [complete Edge Function](../examples/supabase-auth-hook) when Supabase Auth calls
a signed HTTP hook. The [short signup example](https://samva.dev/docs/integrations/supabase-auth)
illustrates one action. A project with other actions enabled needs a handler for each of them.
Keep the current email path active until you have tested every enabled flow.

## Install and verify

Use Bun for the signed fixtures and Deno 2 for the Edge Function. The
[import map](../examples/supabase-auth-hook/deno.json) pins the Deno dependencies.
From `examples/supabase-auth-hook`, run the offline proof.

```sh
bun install
bun run test
bun run typecheck
bun run smoke
```

The [test file](../examples/supabase-auth-hook/supabase/functions/send-email/send-email.test.ts)
signs synthetic payloads locally. It checks tampering, expired signatures, missing configuration,
a lost response, changed content and a partially successful email change. The tests stub
`fetch`. Use a separate test project for an end-to-end delivery check.

## Configure the Supabase hook

Follow the [local and hosted setup](../examples/supabase-auth-hook/README.md#configure-a-test-project).
The Supabase CLI and a container runtime are only needed for the local stack. The
[config](../examples/supabase-auth-hook/supabase/config.toml) sets `verify_jwt = false` under
`[functions.send-email]` because a user may have no session yet. Other functions keep their own
settings. The [verifier](../examples/supabase-auth-hook/supabase/functions/send-email/verify.ts)
checks the original body, signed ID, timestamp and signature using `SEND_EMAIL_HOOK_SECRET`.

Keep `SAMVA_API_KEY` and `SAMVA_FROM` on the function. Pass a bare sender address to the
function, which sends `from: { email: from }`. A verified domain alone doesn't select a
sender. [Verify the sender and check for onboarding review](https://samva.dev/docs/channels/email/send-an-email)
before relying on a short-lived code. The template is rendered to strings, so the example
explicitly disables mailbox history and open and click tracking.

## Build the verify link

Use a browser-reachable origin. The function prefers `SUPABASE_AUTH_URL`, then a hosted
origin derived from `SUPABASE_PROJECT_REF`, then `SUPABASE_URL`. The
[URL builder](../examples/supabase-auth-hook/supabase/functions/send-email/verify-url.ts)
sets `token` to the token hash, `type` to the action and `redirect_to` to the supplied
destination or site URL. Check your Supabase redirect allowlist. Never put the internal
container address in a message.

## Dispatch the core actions

| Action                                      | Recipient and content                                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `signup`, `invite`, `magiclink`, `recovery` | The current email receives a verification link.                                                           |
| `reauthentication`                          | The current email receives the one-time code. No link.                                                    |
| `email_change` with one confirmation        | The new email receives a link using `token_hash`, with `token_new` or the single `token`.                 |
| `email_change` with two confirmations       | The current address uses `token` and `token_hash_new`. The new address uses `token_new` and `token_hash`. |

The [Supabase field mapping](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)
is easy to reverse. The combined case validates both targets before sending. The
[dispatcher](../examples/supabase-auth-hook/supabase/functions/send-email/dispatch.tsx)
renders the [components](../examples/supabase-auth-hook/supabase/functions/send-email/emails)
and a plain-text version. Unsupported notifications and the bare `email` OTP action return
an error. Add a signed fixture and explicit case before enabling either.

## Recover a failed request

| HTTP status              | What to check                                                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `200` with an empty body | Samva returned an ID for every target. Check [message logs](https://samva.dev/docs/developers/message-logs) for delivery or delay.             |
| `400` or `405`           | Check the action, required fields and POST method.                                                                                             |
| `401`                    | Check the raw request, timestamp and signing secret on each side. Do not bypass verification.                                                  |
| `500`                    | Check configuration, the browser-facing origin and rendering. A missing required startup secret can prevent the function from starting at all. |
| `502`                    | One acceptance was unconfirmed. Inspect the protected acceptance records before trying again.                                                  |

The function records the opaque send key and message ID after each confirmed acceptance.
Restrict access to those records. Never log an event body, signature, address, OTP, link,
key credential or provider response. For production, persist the mapping with the logical
notification before you automate recovery across new hook IDs.

The verified `webhook-id` and action identify a submission. Email changes additionally
use `current` and `new` roles, independent of array order. A replay with the same ID and
identical body returns the original acceptance for an already accepted role within
[Samva's 24-hour window](https://samva.dev/docs/developers/rest-api#idempotency).
Wait for `Retry-After` on an in-progress conflict. Stop on changed content. Reconcile by
message ID before a manual resubmission or a retry under a different ID. After the replay
window, the same key can send again. An expired challenge needs a new auth request.

[Supabase gives HTTP hooks five seconds including retries](https://supabase.com/docs/guides/auth/auth-hooks).
Its retryable responses require `429` or `503` and a nonempty `Retry-After`. This example's
`502` does not request an automatic retry. If delivery consistently exceeds that budget,
use a durable per-target handoff and acknowledge only after it succeeds.

For other integration paths, see [Better Auth](./better-auth.md) or
[React Email rendering](./react-email.md).
