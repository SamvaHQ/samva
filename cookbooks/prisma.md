# Prisma with Samva

Send transactional email from your Prisma app with Samva.
Save the order and a pending notification in the same transaction. Once it commits,
send the confirmation using the saved details.

This guide uses order events because the database write is the trigger.
For signup, password reset, magic link, or OTP mail, put the send in your auth
library's callback instead. See the [Better Auth cookbook](./better-auth.md).

## Setup

```sh
bun add samva@^0.76.0 server-only
```

Start with a Next.js project that already has a generated Prisma client and an order model.
Keep `SAMVA_API_KEY` server-side only. In a Next.js app, `server-only` makes the
boundary explicit.

```ts
// lib/samva.ts
import "server-only";
import { createClient } from "samva";

const apiKey = process.env.SAMVA_API_KEY;
if (!apiKey) {
  throw new Error("SAMVA_API_KEY is required to send order email");
}

export const samva = createClient({ apiKey });
```

Use one Prisma client instance and reuse it across the app.
For the Prisma 6 default `prisma-client-js` generator, import from
`@prisma/client`.

```ts
// lib/prisma.ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

Set `SAMVA_FROM` to a [ready address](https://samva.dev/docs/channels/email/send-an-email)
that this key can use. Keep the sender, recipient and content fixed for a retry.
For a multi-tenant installation load the correct organization’s credentials and
sender in the job instead of sharing environment variables across tenants.

## Query, then send

Start with a trusted order confirmation. During checkout, verify the session and
its organization, calculate the total on the server and take the buyer's verified
address from their account. Write one notification per confirmed order. Save
an opaque event ID, the immutable confirmation details and the first attempt time.

This worker fragment assumes a Prisma model with `organizationId`, `buyerId`,
`email` and `status`. Pass the authorized job from your own queue after commit.
Check its stored receipt and retry window before calling the function.

```ts
import { prisma } from "./lib/prisma";
import { samva } from "./lib/samva";

type Confirmation = {
  organizationId: string;
  buyerId: string;
  orderId: string;
  eventId: string;
  email: string;
  sender: string;
};

async function confirmOrder(job: Confirmation) {
  const order = await prisma.order.findFirstOrThrow({
    where: {
      id: job.orderId,
      organizationId: job.organizationId,
      buyerId: job.buyerId,
      status: "confirmed",
    },
  });
  if (!job.sender || job.sender !== process.env.SAMVA_FROM || order.email !== job.email) {
    throw new Error("Review the confirmation address before sending");
  }

  return samva.messages.send(
    {
      from: { email: job.sender },
      to: [{ email: job.email }],
      channel: "email",
      email: { subject: "Order confirmed", text: `Thanks. We confirmed order #${order.id}.` },
    },
    { idempotencyKey: `confirmation:${job.eventId}` },
  );
}
```

Save the returned message ID with the event. Acceptance starts delivery.
If you lose the response, reconcile that event before creating a new one.
Keep private order details and message bodies out of logs.

## Next.js Server Action

A Server Action is reachable by clients. Authenticate the buyer, authorize
checkout in that organization and rate limit it. Ignore any supplied recipient,
price or confirmation status. Enqueue the notification as part of the transaction
that confirms the order. An email failure must never cause a second purchase.

See the [Next.js cookbook](./nextjs.md) for server-side request handling.

## Route Handler

For a provider webhook, verify the signature on the raw request before reading
the order ID. Match the provider account and event to the correct organization,
check the order and confirmed amount, and store the event ID once. A duplicate
delivery must find the existing notification. Only acknowledge the event after
the transaction commits. Use `samva/webhooks` to verify subsequent Samva events.

## React Email template

For a custom receipt, render your own component with the saved data before the
first attempt. Keep the resulting `html` and `text` with the notification and
use that same content on retries. See the [React Email cookbook](./react-email.md)
for template structure and previewing.

## Prisma Client Extension

A query extension sees the result of an operation before the surrounding
interactive transaction commits. Sending inside it can deliver a confirmation
for a rolled-back order. If you use an extension to standardize reads or check
inputs, keep delivery in the worker after commit.

## Edge and Workers

The Samva send runs anywhere `fetch` is available.
To run the Prisma query at the edge too, pair Prisma with an edge-compatible
driver adapter and the Rust-free client.

Prisma version split:

- Prisma 6 default uses the `prisma-client-js` generator.
  Import `PrismaClient` from `@prisma/client` and instantiate `new PrismaClient()`.
- Prisma 6.16.0 and Prisma 7 use the Rust-free `prisma-client` generator.
  Import the client from your generated output path and pass a driver adapter.
  Prisma 7 requires a driver adapter for all databases.

Example shape:

```ts
import { Pool } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";

import { PrismaClient } from "@/app/generated/prisma/client";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaNeon(pool);

export const prisma = new PrismaClient({ adapter });
```

Choose an adapter that works in your runtime.
Neon Serverless, PlanetScale Serverless, Turso via `@libsql/client`, Cloudflare
D1, and Prisma Postgres have edge-compatible paths.
`pg` uses Cloudflare's TCP `connect()` and is Workers-only, not Vercel Edge.

Keep the main examples on Node unless your database adapter is already
edge-ready. Samva is not the runtime constraint. The database connection is.

## FAQ

**Where do I set the sender?** This example uses `SAMVA_FROM`. If you omit `from`,
check that an eligible default applies to the key and its scope first.

**Should I send inside `$transaction`?** No. Email cannot be rolled back.
Write the rows in a transaction. Let the transaction resolve. Then send.
If you need durable retries, write an outbox row in the same transaction.
Have a worker send from that outbox.

**How do I make retries idempotent?** Samva retains a successful send for
[24 hours](https://samva.dev/docs/developers/rest-api#idempotency). Reuse the
same key only for the same payload in that window. If the original send is
still in progress, honor `Retry-After` in seconds and limit retries. If the
key expired, the payload changed or a conflict has no retry delay, stop and
reconcile the original event before another attempt.

**What about bulk sends?** Queue them.
Prisma can batch database writes.
Delivery should be retried and rate-limited outside the request path.

**What about user signup emails?** Put those in your auth layer's email callback.
If you use Better Auth with Prisma as the store, use the
[Better Auth cookbook](./better-auth.md).

**How do I update my database from Samva delivery events?** Use the
`samva/webhooks` SDK subpath to verify Samva webhook signatures.
Then update rows from the verified event.
Do not hand-roll signature verification in each integration.
