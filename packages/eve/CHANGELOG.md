## @samva/eve@0.6.3

### Use the adapters with Samva SDK 0.76

You can now install these adapters with `samva@^0.76.0`. If you use SDK 0.73, 0.74 or 0.75,
you can upgrade the adapter without changing your SDK version.

## @samva/eve@0.6.2

### Use the adapters with Samva 0.73, 0.74 or 0.75

You can upgrade the SDK and an adapter separately. The adapter API is unchanged.

SDK 0.75 replaces `organization.hostedMailDomain` and `organization.hostedMailDomainSendable`
in the `whoami.get()` response with `organization.hostedAddresses`. The adapters read none of
these. Check your own code for the old fields before you upgrade the SDK.

## @samva/eve@0.6.1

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

## @samva/eve@0.6.0

### Upgrade your adapter and Samva SDK together

These adapter versions require `samva@^0.73.0`. If your app still uses Samva 0.71 or 0.72,
keep your current adapter until you can upgrade both packages together. The adapters' own
APIs are unchanged.

For example, to upgrade the AI SDK adapter, run

```sh
npm install samva@^0.73.0 @samva/ai-sdk@^0.6.0
```

## @samva/eve@0.5.1

### Use the adapters with Samva 0.71 or 0.72

The adapters now accept `samva@^0.71.0 || ^0.72.0`, so you can upgrade the SDK and an adapter
separately. No code changes are needed.

## @samva/eve@0.5.0

### Upgrade your adapter and Samva SDK together

These adapter versions require `samva@^0.71.0`. If your app still uses Samva 0.70,
keep your current adapter until you can upgrade both packages together.

For example, to upgrade the AI SDK adapter, run

```sh
npm install samva@^0.71.0 @samva/ai-sdk@^0.5.0
```

## @samva/eve@0.4.0

### Upgrade to `samva@^0.70.0` alongside your integration

`@samva/ai-sdk`, `@samva/better-auth`, `@samva/chat-adapter`, `@samva/email-sdk`, and `@samva/eve`
now require `samva@^0.70.0` and no longer support `0.69`. The Chat SDK adapter also uses
`@samva/webhooks@^0.70.0`. You don't need to change your integration code.

```sh
npm install samva@^0.70.0 @samva/ai-sdk@latest
```

### Turn off Eve's default tools for customer mail

The README now sets `defaultTools: false` in `agent/agent.ts`. Eve otherwise gives every agent shell, file, web, and subagent tools, which a Samva approval rule does not cover. Add the setting to an existing agent that answers customers, then add back only the tools it needs.

## @samva/eve@0.3.0

### Upgrade to `samva@^0.69.0`

Install `samva@^0.69.0` alongside these integrations. The Chat SDK adapter also uses
`@samva/webhooks@^0.69.0`. The mailbox tools still return one page and a cursor, and
the chat adapter still checks every page when finding the latest inbound message.

If you call a cursor-paged SDK operation directly, use `.page()` for one page.
For example, `client.mailboxes.listThreads(input)` becomes
`client.mailboxes.listThreads.page(input)`. Use `.items()` to iterate through
all results or `.pages()` to process one page at a time.

## @samva/eve@0.2.2

### Requires `samva@^0.68.0`

Every Samva integration package now requires `samva@^0.68.0` and no longer accepts 0.66. `@samva/chat-adapter`, which `@samva/eve` uses, depends on `@samva/webhooks@^0.68.0`. Install the SDK next to the package:

```sh
npm install samva@^0.68.0
```

The packages behave as before. The SDK changes between 0.66 and 0.68 add fields and options; if you call the SDK yourself beside these packages, one behavior changed:

- `mailboxes.listThreads` with `folder: "sent"` also returns threads outside Trash and Spam that hold a message the mailbox sent, such as a reply to an inbound conversation. Those threads still list under `folder: "inbox"`. Thread summaries carry `hasSentMessage`.

## @samva/eve@0.2.1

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

## @samva/eve@0.2.0

### Requires `samva@^0.51.0`

Every Samva integration package now supports `samva@^0.51.0` and no longer accepts 0.50. Install it next to the package:

```sh
npm install samva@^0.51.0
```

If you call the SDK yourself beside these packages, read the `samva` 0.51 release notes. `email.enableReceiving` takes the domain id alone, scheduled-message, campaign and API key responses no longer carry a member's email, and every SDK request attempt now times out after 30 seconds unless you set `timeoutMs`.

### Tool results are shaped for the model

The mailbox tools now return what an agent acts on instead of the raw API response, so the model reads fewer tokens and less untrusted markup.

- `get_thread` returns `{ threadId, items, nextCursor }`. Each item has the message `id`, `channel`, `direction`, `occurredAt`, `from` (`address`, `name`), `to`, `text`, and `attachments` (`name`, `type`); email items add `subject` and `cc` when anyone was copied; WhatsApp and SMS items add `template` for an outbound template message and `contextMessageId` for the message they quote or react to. `text` is the reply without its quoted history when Samva could separate it. HTML bodies, headers, authentication results, campaign attribution and actor references are gone.
- `search_threads` returns `{ items, nextCursor }` with each thread's `id`, `channel`, `subject`, `preview`, `from`, `messageCount`, `folder`, `lastActivityAt`, and `spam: { reason }` for a thread in Spam.
- `reply_to_customer` returns `{ status, receipt }` where `receipt` keeps `actionId`, `state`, `messageId`, `threadId`, `waitReason`, `retryAt`, `reviewExpectedAt`, `executeUntil`, `skippedRecipients`, `problem` (`code`, `message`), and `decision` (`outcome`, `decider`, `reason`). Read the full action with `samva.mailboxes.getAction({ id, actionId })`.

The package exports the new result types: `SamvaReplyReceipt`, `SamvaThreadContent`, `SamvaThreadMessage`, `SamvaThreadList`, `SamvaThreadSummary`, `SamvaParticipant`, and `SamvaAttachment`. `@samva/eve` passes the same results to its model.

## @samva/eve@0.1.5

### Requires `samva@^0.50.0`

Every Samva integration package now supports `samva@^0.50.0` and no longer accepts 0.48. Install it next to the package:

```sh
npm install samva@^0.50.0
```

If you call the SDK yourself beside these packages, read the `samva` 0.49 and 0.50 release notes. Spam replaces quarantine, inbound attachment downloads need a passing malware scan, and mailbox history import now uploads in parts.

## @samva/eve@0.1.4

### Point npm at each package's docs

Each package's npm `homepage` now links to its guide on samva.dev, and its keywords name the frameworks it works with. The READMEs show the Samva mark and npm badges, the AI SDK example uses `isStepCount`, and the Chat SDK adapter README follows the standard Chat SDK sections: installation, usage, environment variables, configuration, platform setup, features, and license.

## @samva/eve@0.1.2

### Require samva 0.48

The packages now declare `samva@^0.48.0` as a peer, and the Chat SDK adapter and Eve extension depend on `@samva/webhooks@^0.48.0`. Install them alongside `samva@0.48`.

## @samva/eve@0.1.1

### Read the full body of long emails

Webhook payloads cap `message.text` at 32,000 characters. The Chat SDK adapter and the Eve channel now fetch the full message from the mailbox when a body reaches that length, so long emails reach the agent uncut. Shorter messages need no extra request.

## @samva/eve@0.1.0

### Connect mailbox agents to AI SDK, Chat SDK, and Eve

Use inbound-bound AI SDK tools, a Chat SDK adapter for signed email and WhatsApp webhooks, or an Eve extension that bundles both.
