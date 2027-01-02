## @samva/email-sdk@0.21.3

### Use the adapters with Samva SDK 0.76

You can now install these adapters with `samva@^0.76.0`. If you use SDK 0.73, 0.74 or 0.75,
you can upgrade the adapter without changing your SDK version.

## @samva/email-sdk@0.21.2

### Use the adapters with Samva 0.73, 0.74 or 0.75

You can upgrade the SDK and an adapter separately. The adapter API is unchanged.

SDK 0.75 replaces `organization.hostedMailDomain` and `organization.hostedMailDomainSendable`
in the `whoami.get()` response with `organization.hostedAddresses`. The adapters read none of
these. Check your own code for the old fields before you upgrade the SDK.

## @samva/email-sdk@0.21.1

### Use the adapters with Samva 0.73 or 0.74

You can upgrade the SDK and an adapter separately. The adapter API is unchanged.

SDK 0.74 removes `approvalRequests`, `samva/effect/approval-requests` and the approval
request types. Decide approval requests in the Samva dashboard. Mailbox reply approvals
are unchanged.

Older publications may have no compiled manifest. Read `publication.manifest.compiled?.version`
to handle both cases.

### Set up and check the adapters from an installed package

The guides link directly to examples and explain which commands need a source checkout.
The AI SDK guide shows how to match a reply to its event. Chat SDK and Eve explain
how to recover a webhook secret and when to configure it.

## @samva/email-sdk@0.21.0

### Upgrade your adapter and Samva SDK together

These adapter versions require `samva@^0.73.0`. If your app still uses Samva 0.71 or 0.72,
keep your current adapter until you can upgrade both packages together. The adapters' own
APIs are unchanged.

For example, to upgrade the AI SDK adapter, run

```sh
npm install samva@^0.73.0 @samva/ai-sdk@^0.6.0
```

## @samva/email-sdk@0.20.1

### Use the adapters with Samva 0.71 or 0.72

The adapters now accept `samva@^0.71.0 || ^0.72.0`, so you can upgrade the SDK and an adapter
separately. No code changes are needed.

### Avoid a duplicate email when a send is still running

If a request times out and its retry finds the first one still running, the error now has
`delivery: "unknown"` instead of `"not_sent"`. Email SDK then stops before a fallback adapter
sends the same email again.

## @samva/email-sdk@0.20.0

### Upgrade your adapter and Samva SDK together

These adapter versions require `samva@^0.71.0`. If your app still uses Samva 0.70,
keep your current adapter until you can upgrade both packages together.

For example, to upgrade the AI SDK adapter, run

```sh
npm install samva@^0.71.0 @samva/ai-sdk@^0.5.0
```

## @samva/email-sdk@0.19.0

### Upgrade to `samva@^0.70.0` alongside your integration

`@samva/ai-sdk`, `@samva/better-auth`, `@samva/chat-adapter`, `@samva/email-sdk`, and `@samva/eve`
now require `samva@^0.70.0` and no longer support `0.69`. The Chat SDK adapter also uses
`@samva/webhooks@^0.70.0`. You don't need to change your integration code.

```sh
npm install samva@^0.70.0 @samva/ai-sdk@latest
```

## @samva/email-sdk@0.18.0

### Upgrade to `samva@^0.69.0`

Install `samva@^0.69.0` alongside these integrations. The Chat SDK adapter also uses
`@samva/webhooks@^0.69.0`. The mailbox tools still return one page and a cursor, and
the chat adapter still checks every page when finding the latest inbound message.

If you call a cursor-paged SDK operation directly, use `.page()` for one page.
For example, `client.mailboxes.listThreads(input)` becomes
`client.mailboxes.listThreads.page(input)`. Use `.items()` to iterate through
all results or `.pages()` to process one page at a time.

## @samva/email-sdk@0.17.5

### Requires `samva@^0.68.0`

Every Samva integration package now requires `samva@^0.68.0` and no longer accepts 0.66. `@samva/chat-adapter`, which `@samva/eve` uses, depends on `@samva/webhooks@^0.68.0`. Install the SDK next to the package:

```sh
npm install samva@^0.68.0
```

The packages behave as before. The SDK changes between 0.66 and 0.68 add fields and options; if you call the SDK yourself beside these packages, one behavior changed:

- `mailboxes.listThreads` with `folder: "sent"` also returns threads outside Trash and Spam that hold a message the mailbox sent, such as a reply to an inbound conversation. Those threads still list under `folder: "inbox"`. Thread summaries carry `hasSentMessage`.

## @samva/email-sdk@0.17.4

### Requires `samva@^0.66.0`

Every Samva integration package now requires `samva@^0.66.0` and no longer accepts 0.51. Install it next to the package:

```sh
npm install samva@^0.66.0
```

The packages behave as before. If you call the SDK yourself beside them, these changes between 0.52 and 0.66 can need code updates; the `samva` release notes cover the rest:

- WhatsApp business account lists, integration search, integration tool lists and `topics.list` return one page with `nextCursor` instead of page numbers, offsets or every item.
- WhatsApp send and delivery status webhooks carry `data.estimatedProviderCost` (`amount`, `currency`, `billingMode`, `category`) in place of `data.cost`; SMS webhooks keep `data.cost`. The webhook decoder requires `billingMode` whenever `estimatedProviderCost` is present, so update saved fixtures.
- WhatsApp accounts (`waacct_…`) and numbers (`wanum_…`) are read separately, and `whatsapp.number.*` webhooks carry `accountId` and `numberId`. `updateNumber`, `releaseNumber`, `setDefaultNumber`, `syncNumberStatus` and `disconnectNumber` replace the business-account number operations.
- Connect a WhatsApp number through a signup session instead of `connectBusinessAccount`: `createSignupSession`, then `completeSignupSession`, which answers `202` with a `sessionId`; poll `getSignupSessionStatus` with that `sessionId`.
- When WhatsApp refuses to create or publish a flow, the registration answers `422` `WhatsAppFlowRefusedError` with `providerCode` and `validationErrors` instead of `ValidationError`.
- `integrations.remove` answers `202` with `status: "removing"` instead of `deleted: true`. The Shopify integration and its check-in recipe operations are gone.
- `email.setDefaultSender` saves a shared default for a namespace whose setup is pending and returns `sendable: false`. Sends from that namespace fail with the retryable `SenderNotReadyError`, with `retryAfterSeconds`, until setup completes.

## @samva/email-sdk@0.17.3

### Requires `samva@^0.51.0`

Every Samva integration package now supports `samva@^0.51.0` and no longer accepts 0.50. Install it next to the package:

```sh
npm install samva@^0.51.0
```

If you call the SDK yourself beside these packages, read the `samva` 0.51 release notes. `email.enableReceiving` takes the domain id alone, scheduled-message, campaign and API key responses no longer carry a member's email, and every SDK request attempt now times out after 30 seconds unless you set `timeoutMs`.

## @samva/email-sdk@0.17.2

### Requires `samva@^0.50.0`

Every Samva integration package now supports `samva@^0.50.0` and no longer accepts 0.48. Install it next to the package:

```sh
npm install samva@^0.50.0
```

If you call the SDK yourself beside these packages, read the `samva` 0.49 and 0.50 release notes. Spam replaces quarantine, inbound attachment downloads need a passing malware scan, and mailbox history import now uploads in parts.

## @samva/email-sdk@0.17.1

### Require samva 0.48

The packages now declare `samva@^0.48.0` as a peer, and the Chat SDK adapter and Eve extension depend on `@samva/webhooks@^0.48.0`. Install them alongside `samva@0.48`.

## @samva/email-sdk@0.17.0

### Require Samva SDK 0.45

Both adapters now require `samva@^0.45.0` and validate against SDK 0.45.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` and
`@samva/better-auth` still calls `messages.send`; neither payload changed in 0.45.

### Require Samva SDK 0.47

Both adapters now require `samva@^0.47.0` and validate against SDK 0.47.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` and
`@samva/better-auth` still calls `messages.send`; neither payload changed in 0.47.

## @samva/email-sdk@0.16.0

### Require Samva SDK 0.44

Both adapters now require `samva@^0.44.0` and validate against SDK 0.44.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` and
`@samva/better-auth` still calls `messages.send`; neither payload changed in 0.44.
What changed around them:

- **Breaking:** `message.received` webhooks require `disposition` and `reason`. Act
  only on `delivered` mail; `@samva/webhooks` validates both fields.
- Email senders report `sendable`.
- `templates.suggestStarters` and `templates.createFromBrief` start a template from a brief.
- The API, not the Effect SDK, now checks control characters in sender names and
  subjects, email address shape, and template paths, and rejects invalid values with
  a `422` response.

## @samva/email-sdk@0.15.0

### Require Samva SDK 0.43

Both adapters now require `samva@^0.43.0` and validate against SDK 0.43.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` and
`@samva/better-auth` still calls `messages.send`; neither payload changed in 0.43.
What changed around them:

- `organizations.inviteMember` can restrict a teammate to one namespace.
- `namespaces.createPortalLink`, `listPortalLinks`, and `revokePortalLink` manage
  hosted customer portal links.
- Non-send mailbox actions carry `handoff`, with the agent's `reason` on a hand-off.
- `email.removeDomain` types its `409` conflict and `429` rate-limit errors.

## @samva/email-sdk@0.14.0

### Require Samva SDK 0.42

Both adapters now require `samva@^0.42.0` and validate against SDK 0.42.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` and
`@samva/better-auth` still calls `messages.send`; neither payload changed in 0.42.
What changed around them:

- Organization-level email domains can be `shared`, so a namespace credential can
  send from a shared domain's senders.
- `email.setDefaultSender` takes a request body. Pass `{}` for the sender's own
  scope or `{ namespaceId }` for a namespace default.

## @samva/email-sdk@0.13.0

### Require Samva SDK 0.41

Both adapters now require `samva@^0.41.0` and validate against SDK 0.41.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` still calls `email.send` with
a flat email payload and reads `id`; `@samva/better-auth` still calls
`messages.send` with `{ to, channel: "email", email }`. The email payload and both
send responses keep the same shape in 0.41. What changed around them:

- Samva refuses quoted and non-ASCII local parts. Send bare addresses with ASCII
  dot-atom local parts; Unicode domains are converted to punycode.
- Topic IDs start with `tpc_` instead of `unsub_`, and requests that pass an
  `unsub_` ID are rejected. Replace the prefix wherever you store a topic ID.
- Suppression entries carry `namespaceId`. A namespace credential lists, counts,
  and removes only its own entries.

### Require Samva SDK 0.35

Both adapters now require `samva@^0.35.0` and validate against SDK 0.35.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

### Require Samva SDK 0.37

Both adapters now require `samva@^0.37.0` and validate against SDK 0.37.0.
Only the current SDK minor is supported; upgrade Samva alongside the adapter.

The adapter surface is unchanged. `@samva/email-sdk` builds a flat email payload,
calls `email.send`, and reads `id` from the response. `@samva/better-auth` builds
`{ to, channel: "email", email }`, calls `messages.send`, and ignores the
response. Both contracts survived 0.36 and 0.37. What changed around them:

- Mailbox keys and extension installations carry decision policies instead of
  `sendMode`. A held send returns `approvalRequired` with a `decision`; a person
  approves with that decision's `reviewRound`, and a stale round returns 409.
  Replacing a policy requires the version you read as `ifVersion`.
- `samva` 0.37 removes the RSA `v2` helpers from the webhooks package.
  Verify a delivery with `verify` or `verifyRequest` from `samva/webhooks` and
  the endpoint signing secret.
- Template responses and create/update payloads no longer expose `isActive`.
  `templates.delete` and `templates.deleteProject` delete permanently and refuse
  a referenced template with `TemplateInUseError` (409).
- Scheduled sends, analytics, and conversations accept `namespaceId`, and an
  agent's knowledge sources must belong to its namespace.

## @samva/email-sdk@0.12.0

### Require Samva SDK 0.33

Upgrade `samva` to `^0.33.0` alongside either adapter. Only the current 0.x SDK
minor is supported; adapter development and tests now use `0.33.0`.

Both adapters pick up the default-on retry the SDK gained in 0.30: reads and
idempotent mutations are retried up to four attempts, and an explicit
`{ idempotencyKey }` in the second argument is the only way to pin a key across
calls.

### Require Samva SDK 0.34

Upgrade `samva` to `^0.34.0` alongside either adapter. Only the current 0.x SDK
minor is supported; adapter development and tests now use `0.34.0`.

0.34 adds a `kind: "replay"` webhook delivery attempt with
`classification: "skipped"` and a `queueMessageId` for replays of terminal
deliveries. Those receipts make no HTTP request and do not advance the
automatic retry lifecycle, so attempt counts that assume every entry is a
request need to filter on `kind` first.

## @samva/email-sdk@0.11.0

### Require Samva SDK 0.27

Upgrade `samva` to `^0.27.0` alongside either adapter. Only the current 0.x SDK
minor is supported; adapter development and tests use `0.27.0`.

### Require Email SDK 3

`@samva/email-sdk` now peers `@opencoredev/email-sdk@^3.0.1`. Email SDK 2 and 3 are breaking upgrades for consumers still on 1.x.

## @samva/email-sdk@0.10.0

### Require Samva SDK 0.25

Upgrade `samva` to `^0.25.0` alongside either adapter. Only the current 0.x SDK
minor is supported; adapter development and tests use `0.25.0`.

### Treat a missing sender as a known rejection

`FromAddressRequiredError` now reports `delivery: "not_sent"` and
`retryable: false`, so Email SDK can apply its configured fallback policy.
The adapter keeps the request ID without retaining verified domain details.

## @samva/email-sdk@0.9.0

### Require Samva 0.23

The adapters now require `samva@^0.23.0`, with development and tests pinned to `0.23.0`.
Only the current SDK minor is supported while Samva is 0.x; update Samva alongside the adapter.

## @samva/email-sdk@0.8.0

### Require Samva 0.22

The adapters now require `samva@^0.22.0`, with development and tests pinned to `0.22.0`.
Only the current SDK minor is supported while Samva is 0.x; update Samva alongside the adapter.

## @samva/email-sdk@0.7.0

### Require Samva 0.20

The integrations require `samva@^0.20.0`. Only the current Samva SDK minor is supported while Samva is 0.x.

## @samva/email-sdk@0.6.0

### Require Samva 0.18

The integrations require `samva@^0.18.0`. Only the current Samva SDK minor is supported while Samva is 0.x.

## @samva/email-sdk@0.5.0

### Require Samva 0.15

The integrations require `samva` 0.15 for their SDK dependency.

## @samva/email-sdk@0.4.0

### Preserve safe fallback for sender readiness

Classify `SenderNotReadyError` as `delivery: "not_sent"` so Email SDK can safely fall back to another provider when a Samva sending identity is still getting ready.

Require the Samva SDK 0.13 series so consumers can receive the typed sender-readiness error.

## @samva/email-sdk@0.3.0

### Target the Samva 0.11 SDK

Both packages now require `samva@^0.11.0`. Upgrade `samva` alongside them; the send calls they make
are unchanged.

`@samva/email-sdk` reports a `DeliveryUnavailableError` (Samva could not hand the send to delivery)
as `delivery: "not_sent"`, so Email SDK can retry it with the same idempotency key.

## @samva/email-sdk@0.2.0

### Target the Samva 0.5 SDK

Both packages now target `samva@^0.5.0`. `@samva/better-auth` also moves its
Better Auth peer to `1.7.2` and requires Node 22 or newer, matching the SDK.

`@samva/email-sdk` declares native idempotency support: an `idempotencyKey` from
Email SDK is forwarded as Samva's `Idempotency-Key` header, onboarding-review
refusals report `delivery: "not_sent"`, and a `409 ConflictError` is reported as
non-retryable.

## @samva/email-sdk@0.1.1

### Support Samva 0.3

Expand the Samva peer dependency to support the current public email SDK.

## @samva/email-sdk@0.1.0

### Initial Email SDK adapter

Publish the first public release of the Samva community adapter for Email SDK.
