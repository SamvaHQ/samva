# Effect SDK with Samva

Use `samva/effect` when your app already runs on
[Effect](https://effect.website).
Import `Client` and `Email` from `samva/effect`.
Call `Email.send`. Provide `Client.layerFetch` with your API key.
The client fails with semantic tagged errors.
Retry is on by default for idempotent sends.

If you do not use Effect, import `createClient` from `samva`.
The payload is the same. This cookbook covers the Effect runtime.

## Setup

```sh
bun add samva@^0.73.0 effect@4.1.2
```

Keep `SAMVA_API_KEY` on the server.
Pin Effect 4 to `4.1.2`, which satisfies the SDK's `^4.0.4` peer range.
`Client.layerFetch` already provides the fetch layer.

## First send

Choose a [ready email sender](https://samva.dev/docs/channels/email/send-an-email)
that your key may use. Set `SAMVA_FROM` on the server and replace the example
recipient with an inbox you control before running a real send.

Call `Email.send`. Provide `Client.layerFetch` with your API key.
`Client.layerFetch` uses `globalThis.fetch`. You do not import `FetchHttpClient`.

```ts
import { Effect } from "effect";
import { Client, Email } from "samva/effect";

const program = Email.send({
  from: { email: process.env.SAMVA_FROM! },
  to: "ada@example.com",
  subject: "Hello",
  text: "Hi",
}).pipe(Effect.provide(Client.layerFetch({ apiKey: process.env.SAMVA_API_KEY! })));

const message = await Effect.runPromise(program);
console.log(message.id, message.status);
```

The `from` field is optional when a default sender applies. Otherwise the send
fails with `FromAddressRequiredError`; pass an address on one of its
`verifiedDomains`, or configure a default sender.

## Layer-provided client

For an application, provide `Client.layerFetch(config)` at the boundary.
Then call `Email.send` in the program.

```ts
import { Effect } from "effect";
import { Client, Email } from "samva/effect";

const SamvaLayer = Client.layerFetch({
  apiKey: process.env.SAMVA_API_KEY!,
});

const sendWelcome = (to: string) =>
  Email.send({
    to,
    subject: "Welcome",
    html: "<p>Your workspace is ready.</p>",
    text: "Your workspace is ready.",
  });

await Effect.runPromise(sendWelcome("ada@example.com").pipe(Effect.provide(SamvaLayer)));
```

Use `Client.layer(config)` when you provide your own `HttpClient.HttpClient` layer.

## Typed errors

The client is derived from the same API contract the Samva API serves.
Every operation fails with the server's own semantic tagged errors, such as
`RateLimitedError`, `ValidationError`, and `UnauthorizedError`.
Those errors land directly in the Effect error channel.
Match them by tag and read each error's own fields.
There is no per-status wrapper and no `cause` to unwrap.

```ts
import { Effect } from "effect";

const handled = sendWelcome("ada@example.com").pipe(
  Effect.catchTags({
    RateLimitedError: (error) =>
      Effect.succeed({
        retryAfterSeconds: error.retryAfterSeconds,
      }),
    FromAddressRequiredError: (error) =>
      Effect.succeed({
        verifiedDomains: error.verifiedDomains,
      }),
    ValidationError: (error) =>
      Effect.succeed({
        validationFields: error.fields ?? {},
      }),
    UnauthorizedError: () =>
      Effect.succeed({
        configurationError: "SAMVA_API_KEY is invalid or missing permissions.",
      }),
  }),
);
```

`retryAfterSeconds` is always a finite number.
`ValidationError.fields` is a `Record<string, string[]>` keyed by field name.
`FromAddressRequiredError.verifiedDomains` lists domains available for `from`.

You can also handle a whole category at once.
The SDK exports `catchAuthError`, `catchValidationError`, `catchNotFoundError`,
`catchConflictError`, `catchThrottlingError`, `catchBillingError`, and
`catchTransient`.
It also exports matching `isAuthError`, `isRetryable`, and `isTransient`
predicates.
`catchAuthError` covers both `UnauthorizedError` and `ForbiddenError`.
`catchValidationError` covers `ValidationError` and `FromAddressRequiredError`.

```ts
import { Effect } from "effect";
import { catchAuthError, isRetryable } from "samva/effect";

const handledByCategory = sendWelcome("ada@example.com").pipe(
  catchAuthError(() => Effect.succeed({ configurationError: "SAMVA_API_KEY is unusable." })),
  Effect.match({
    onFailure: (error) => (isRetryable(error) ? "upstream_unavailable" : "failed"),
    onSuccess: (result) => result,
  }),
);
```

Absolute-instant inputs take a `Date` (for example, `ScheduledMessages.create`'s
`scheduledFor`), and sensitive outputs are `Redacted` (for example,
`ApiKeys.create` returns a redacted `key`). Unwrap a sensitive value with
`Redacted.value` only where it is needed. Response timestamps are ISO 8601
strings: `Email.send` returns a `MessageReceipt` whose `createdAt` is a string.

```ts
const message = await Effect.runPromise(
  sendWelcome("ada@example.com").pipe(Effect.provide(SamvaLayer)),
);
console.log(message.createdAt);
```

## Default-on retry

Retry-safe operations retry on their own.
Do not wrap calls in `Effect.retry`.
Reads and sends retry on throttling `429`, transient server errors, and
request-transport failures.
Backoff is jittered exponential and bounded to four attempts.
A `429` waits for the server's `retryAfterSeconds` hint, capped at 60s.
Keyless mutating calls are never auto-retried.

Because retry is built in, a `RateLimitedError` or `InternalError` that reaches
your handler means retrying already failed to recover.

Override or disable the policy with the `Retry` layer.

```ts
import { Effect } from "effect";
import { Retry, isRetryable } from "samva/effect";

// No auto-retry for this program:
sendWelcome("ada@example.com").pipe(Effect.provide(Retry.layerDisabled));

// Or a custom policy, using any Effect.retry options:
sendWelcome("ada@example.com").pipe(Effect.provide(Retry.layer({ times: 6, while: isRetryable })));
```

## Idempotency keys

Every `Email.send` and `Messages.send` generates an `Idempotency-Key` per call.
That key is stable across the built-in retries.
A successful send can be replayed for [24 hours](https://samva.dev/docs/developers/rest-api#idempotency).
Store the key, first attempt time, input fingerprint and accepted ID. The SDK
does not automatically retry `409`. If the typed error does not expose
`Retry-After`, reconcile the original outcome. Never infer a delay from the
message or replay an expired key without checking for an existing send.
Pass your own key to deduplicate a send you might replay from another process.
Within the window, reusing the key with identical content replays the response.
Reusing it with different content fails with `ConflictError`.

```ts
Email.send(input, { idempotencyKey: "order-4417-receipt" });
```

## React Email

Samva accepts rendered `html` and optional `text`.
React Email stays in your app.
Render the component. Derive text. Pass the strings to `Email.send`.

```tsx
import { render, toPlainText } from "react-email";
import { Email } from "samva/effect";

const html = await render(<WelcomeEmail name="Ada" />);
const text = toPlainText(html);

Email.send({
  to: "ada@example.com",
  subject: "Welcome",
  html,
  text,
});
```

See the [React Email cookbook](./react-email.md) for template structure, preview,
plain-text fallbacks, and edge rendering.

## Edge and Workers

`Client.layerFetch` runs through the platform `globalThis.fetch`.
The same send works in Bun, Node with fetch, Vercel Edge, and Cloudflare
Workers.
For Workers, pass the key from the Worker environment.
Build the layer at the request or module boundary.

```ts
import { Effect } from "effect";
import { Client, Email } from "samva/effect";

// Call this from a trusted job after authorizing the event.
async function sendNotice(env: { SAMVA_API_KEY: string; SAMVA_FROM: string; CONTACT_TO: string }) {
  const program = Email.send({
    from: { email: env.SAMVA_FROM },
    to: env.CONTACT_TO,
    subject: "Hello from the edge",
    text: "Hello from the edge.",
  }).pipe(Effect.provide(Client.layerFetch({ apiKey: env.SAMVA_API_KEY })));

  const message = await Effect.runPromise(program);
  return { id: message.id, status: message.status };
}
```

For a public endpoint, verify the caller and enforce a destination on the server
before starting the job. Keep the sender and team inbox in server bindings.

## Runnable example

The [`examples/effect-sdk`](../examples/effect-sdk) app includes:

- `src/send.ts` is a first-send script with `Email.send` and `Client.layerFetch`.
- `src/server.ts` is a local fetch handler that requires `SAMVA_SEND_TOKEN` and restricts delivery to `CONTACT_TO`.
  It maps semantic tagged errors and `catchAuthError` to HTTP responses.
  It uses `isRetryable` to split exhausted-retry failures from unexpected ones.
- Loud `SAMVA_API_KEY` validation.
- Escaping for user text before it is placed into HTML.

## FAQ

**When can I leave out `from`?** The `from` field is optional when a default sender
applies. Otherwise the send fails with `FromAddressRequiredError`; pass an address
on one of its `verifiedDomains`, or configure a default sender at
[samva.dev](https://samva.dev).

**Where should the API key live?** Only on the server or in an edge environment
binding. Do not expose it to browser code.

**Do I need to add my own retries?** No.
Reads and sends retry on throttling and transient failures out of the box.
Sends stay safe under retry because they carry an `Idempotency-Key`.
Wrapping a call in `Effect.retry` nests your policy on top of the built-in one.
Use `Retry.layer` to change it instead.

**Can I receive webhooks here too?** Receiving and verifying Samva webhooks is a
separate concern. Use the `samva/webhooks` SDK export or the webhook cookbook
when you need inbound delivery events.
