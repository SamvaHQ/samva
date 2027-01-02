# Clerk with Samva

Clerk authenticates users. Your Next.js server verifies Clerk's webhook and hands the
email to Samva. Start with a welcome email while Clerk continues delivering login codes.
Move auth delivery only after the signed fixtures and a controlled delivery check pass.

## Run the complete handler

Use [the Next.js project](../examples/clerk-webhook) for a working route, an email
component and offline tests. From that directory, run the following commands.

```sh
bun install
bun run typecheck
bun run test
```

In an existing Next.js app with React installed, add the dependencies used by the example.

```sh
bun add @clerk/nextjs@^7.9.24 samva@^0.76.0 server-only @react-email/render @react-email/components
```

- Create a [server-only client](../examples/clerk-webhook/lib/samva.ts) with `SAMVA_API_KEY`.
  Set `SAMVA_FROM` to a bare address the organization may use, such as an address on the hosted
  domain shown in `samva whoami`. [Check the sender and review status](https://samva.dev/docs/channels/email/send-an-email).
  Both branches supply `from` explicitly. Other integrations can omit it when the
  [default or sole eligible sender](https://samva.dev/docs/channels/email/send-an-email#omit-from) is the intended one.
- Register your HTTPS endpoint in Clerk, for example `https://app.example.com/api/webhooks/clerk`.
  Keep `CLERK_WEBHOOK_SIGNING_SECRET` and `CLERK_SECRET_KEY` on the server. Only
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is public. Follow the [setup steps](../examples/clerk-webhook/README.md#connect-a-test-instance).
- Exclude this route from sign-in checks in [proxy.ts](../examples/clerk-webhook/proxy.ts).
  The [handler](../examples/clerk-webhook/app/api/webhooks/clerk/route.ts) passes the original
  request to `verifyWebhook` from `@clerk/nextjs/webhooks` before trusting its ID or fields.
  A JSON parser ahead of the verifier can change the signed bytes. The Samva webhook verifier
  is for events from Samva.

## Send a welcome email on user.created

Subscribe to `user.created`. Match `primary_email_address_id` against the email addresses.
If it doesn't match, stop. Choosing the first address can notify someone else.
The example renders a [welcome component](../examples/clerk-webhook/emails/welcome.tsx) to
HTML and plain text. You can adapt the component with the [React Email guide](./react-email.md).

## Deliver Clerk auth email with Samva

Subscribe to `email.created` in a test instance. Turn off **Delivered by Clerk** for one
test template. Check `delivered_by_clerk` and `suppression_reason` before sending. Only
forward a delegated email with an intended recipient, a subject and at least one body.
The handler uses the signed event ID and the rendered text and HTML. It sets
`mailboxHistory: { visibility: "off" }` on the message and
`tracking: { opens: false, clicks: false }` inside `email` to protect codes and links.

For a custom template, define the fields you expect per slug. Exercise each one with a synthetic
fixture, for example `{ "otp_code": "fixture-only" }`. Reject a missing field. Never log the
event, signature, recipient, OTP, rendered body, verification URL or an exception containing
the provider's response.

## Recover a failed handoff

| Response from this handler | Next step                                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `204`                      | The send returned a message ID, or the event needed no send. Check [message logs](https://samva.dev/docs/developers/message-logs) for delivery, waits or a failed recipient. |
| `400`                      | Check the endpoint's signing secret and the unmodified request, including its Svix headers.                                                                                  |
| `422`                      | Compare the signed event's required fields with the tested template. Correct the configuration before replay.                                                                |
| `503`                      | Configure the missing signing secret or sender.                                                                                                                              |
| `502`                      | Samva acceptance is unconfirmed. Check the original message and sender status before retrying.                                                                               |

For Workers or Hono, await the send before acknowledging the request, or persist it in a
durable queue first. Background work started after a success response can fail without
triggering a webhook retry.

The [signed route tests](../examples/clerk-webhook/tests/route.test.ts) cover redelivery,
rejected sends, unsigned requests, missing fields and suppressed messages. The same verified
`svix-id` produces the same `clerk-auth-` or `clerk-welcome-` key. Retry the identical request
under that key. Samva's [replay window](https://samva.dev/docs/developers/rest-api#idempotency)
is 24 hours. A changed body can conflict. After expiry, a retry can send again.

Before using automatic replay in production, record the event ID, purpose and accepted message
ID in protected storage. Reconcile uncertain outcomes by that record. A new sign-in request
can have a new ID and code. Never replay an expired challenge or switch to a new key to bypass
a conflict. See [Clerk's webhook guidance](https://clerk.com/docs/guides/development/webhooks/overview)
and [the Samva integration guide](https://samva.dev/docs/integrations/clerk).
