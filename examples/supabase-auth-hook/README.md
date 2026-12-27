# Supabase Auth Send Email Hook with Samva

Check the complete hook before switching auth delivery. The Edge Function verifies the signed
request, renders React Email and calls Samva with Deno's `fetch`. It supports signup, invites,
magic links, recovery, email changes and reauthentication.

## Run the offline proof first

Install Bun and Deno 2. From this directory, run the following commands. Package installation
and the first Deno check can download dependencies. The tests sign local fixtures and replace
the network transport. No service, key or Supabase project is needed for the tests.

```sh
bun install
bun run test
bun run typecheck
bun run smoke
```

Inspect [the fixtures and assertions](./supabase/functions/send-email/send-email.test.ts).
The secure email-change case expects one acceptance per address, even if the first response
is lost or the second send fails. No code or link is used as a retry key.

## Configure a test project

1. Inventory every email action enabled in Supabase. Add and test any missing handler before
   switching. Notification actions and bare `email` OTP requests are unsupported here.
2. Copy `supabase/functions/.env.example` to `supabase/functions/.env` for local testing.
   Keep this file private. Set `SAMVA_API_KEY` and `SAMVA_FROM` on the function. Pick a
   [ready sender](https://samva.dev/docs/channels/email/send-an-email) such as an address
   on your organization's hosted mail domain. Verify the key can use that sender.
3. Give Supabase Auth and this function the same `SEND_EMAIL_HOOK_SECRET`.
   The local [configuration](./supabase/config.toml) resolves the variable for Auth from the
   Supabase CLI environment. Set it there too. Keep the API key out of Auth and the browser.
4. Set `SUPABASE_AUTH_URL` to the origin the recipient can open, such as
   `http://127.0.0.1:54321` for a browser on the development machine. For a hosted project,
   set `SUPABASE_PROJECT_REF` to build `https://<project-ref>.supabase.co` or use the supplied
   `SUPABASE_URL`. The explicit Auth origin wins, followed by the project ref.
5. For local integration only, install the Supabase CLI and a container runtime. From this
   example, start an isolated test project and serve the function.

```sh
supabase start
supabase functions serve send-email
```

Auth reaches the function through `http://host.docker.internal:54321/functions/v1/send-email`.
That internal address never belongs in an email. The local config disables JWT verification
only for `send-email`. The [handler](./supabase/functions/send-email/handler.ts) verifies
the raw signed body before reading it. Anyone with this URL can attempt a request. Never
remove that signature check.

## Verify before switching

Local integration with a working API key can send real mail. Use a controlled test inbox
and verify each enabled flow, including both addresses for secure email changes. Check that
each intended message is accepted once, that its link opens the expected Auth host, and
that the code works before it expires. For hosted use, configure the deployed function's
secrets and register `https://<project-ref>.supabase.co/functions/v1/send-email` in Auth.

Enabling the hook replaces Supabase's built-in or custom SMTP delivery for these flows.
Keep the prior configuration available. If the checks fail, restore that path, reconcile
pending messages and request a fresh challenge when necessary. Read the
[troubleshooting and retry guide](../../cookbooks/supabase-auth.md#recover-a-failed-request)
before replaying anything.
