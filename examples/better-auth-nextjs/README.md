# Better Auth Next.js Example

This example wires a Next.js App Router Better Auth route handler to Samva with
`@samva/better-auth`.

## Check the route locally

From the repository root, build the adapter that Bun links into the example.
For this check, the sample environment values are enough. Keep any existing
`.env` file.

```sh
bun install
bun run --filter @samva/better-auth build
cp -n examples/better-auth-nextjs/.env.example examples/better-auth-nextjs/.env
bun run --filter better-auth-nextjs-samva dev
```

In another terminal, check that the handler loads without sending email.

```sh
curl -fsS http://localhost:3000/api/auth/ok
```

Expect `{"ok":true}`. If Next.js picked a different port, use the URL it printed.

## Check the callback without delivery

From the repository root, run `bun run test examples/better-auth-nextjs`.
The test signs up an in-memory user and inspects the outgoing request with
a simulated transport. It checks that the code is present and the send
disables tracking and shared mailbox history.

Starting in 0.20.1, `@samva/better-auth` disables open and click tracking and
shared mailbox history for every email it sends. This example's client sets
the same options explicitly.

## Try an email callback

Set `SAMVA_API_KEY` to a server-side key for an account with a default sender.
Set `BETTER_AUTH_SECRET` to your own secret and `BETTER_AUTH_URL` to your local
URL, then restart the server. Email callbacks can now send real mail.
The example stores users in memory, so restarting clears them.

The route handler lives at `app/api/auth/[...all]/route.ts`. It enables
email/password callbacks plus the email OTP plugin.
