# Deliver Clerk email with Samva

First run the [signed fixtures](./tests/route.test.ts) from this directory. They use Clerk's
verifier and a simulated Samva transport. You don't need accounts or a public URL.

```sh
bun install
bun run typecheck
bun run test
```

The [Next.js route](./app/api/webhooks/clerk/route.ts) has two jobs. A `user.created` event
sends a welcome email to the primary address only. An `email.created` event forwards the
rendered message only when Clerk delegates delivery. The route skips mail Clerk delivers
or suppresses. It turns off mailbox history, open tracking and click tracking for auth mail.

## Connect a test instance

1. Keep Clerk's existing auth delivery on. Choose an approved sender in the organization
   your Samva key belongs to. [Check sender readiness](https://samva.dev/docs/channels/email/send-an-email)
   before depending on short-lived codes. A hosted mailbox alone doesn't create a default sender.
2. Provide a public HTTPS URL for `/api/webhooks/clerk`, for example through a tunnel to
   your local Next.js server. Register this endpoint in a Clerk test instance. Subscribe to
   `user.created` first. Keep the route public in [proxy.ts](./proxy.ts) so Clerk can call it.
3. Copy `.env.example` to `.env`. Set `SAMVA_FROM` to the bare sender address and
   `SAMVA_API_KEY` to the server's send key. Set `CLERK_WEBHOOK_SIGNING_SECRET` to this
   endpoint's signing secret. Configure `CLERK_SECRET_KEY` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`.
   Only the publishable key belongs in browser code.
4. Run `bun run dev`. A real event here sends real email. Use an address you control. Match the
   event to the message in [Samva's logs](https://samva.dev/docs/developers/message-logs).
   A `204` acknowledges the handoff or an intentionally skipped event. Check delivery separately.

## Switch one template at a time

Subscribe to `email.created` before turning off **Delivered by Clerk** on a test template.
Confirm the right inbox receives exactly one intact code or link. If delivery fails, restore
Clerk delivery for that template and reconcile outstanding attempts before changing it again.
Use synthetic fields to design a custom template. Never log a live event body, code, link,
signature or provider error.

See [Clerk with Samva](../../cookbooks/clerk.md) for failure statuses, retry limits and
the steps to take when a response is lost.
