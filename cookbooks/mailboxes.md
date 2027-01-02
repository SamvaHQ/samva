# Mailboxes for agents with Samva

Give an agent its own email address. A Samva mailbox holds threads, drafts, and
attachments, and an agent reads and replies through the API, an event stream, or an
agent module that Samva runs on each event.

The runnable example lives in [`examples/mailbox-agent`](../examples/mailbox-agent).
The tests use fakes, so the whole flow runs without an account. Full reference:
<https://samva.dev/docs/mailboxes>.

## Mailbox or inbound webhooks

- Use [inbound email webhooks](./inbound-email.md) when your application reacts to
  mail on a domain and replies as the application.
- Use a mailbox when an agent or a team needs an inbox of its own: threads that
  persist, drafts, grants for people, and approval before the agent sends.

## Install

```sh
bun add samva@^0.76.0
```

These examples use `samva@^0.75.0 || ^0.76.0`. Agent module helpers are part of the SDK at `samva/agent`
and `samva/agent/test`, which need `effect` at runtime. To add an agent module to an existing
project, install it too (`samva agents init` adds it for a new one):

```sh
bun add samva@^0.76.0 effect
```

## Create a mailbox and a scoped key

For this SDK example, `SAMVA_USER_TOKEN` is an OAuth access token supplied by your
application. `samva login` signs the CLI in locally. It does not set that variable. Use a
server-side token for the person and set `SAMVA_ORG_SLUG` to their intended organization.
If you already have a mailbox, use its ID instead of creating another one. For a new mailbox,
use the exact available address from Samva or an address on a verified domain with receiving
enabled. The organization slug does not determine the address.

Setup uses a person's OAuth session to create the mailbox, issue a restricted key, and set its
policy. An organization-wide API key (full access, no namespace, owned by a current organization
owner or admin) can set the agent key's rule in place of that session. It sets a rule in another
key's scope, never its own, and may only tighten a mailbox's policy. The agent uses the restricted
key; it cannot configure policies or approve actions.

```ts
import { createClient } from "samva";

const samva = createClient({
  authToken: process.env.SAMVA_USER_TOKEN!,
  orgSlug: process.env.SAMVA_ORG_SLUG!,
});

const { organization } = await samva.whoami.get();
if (organization.slug !== process.env.SAMVA_ORG_SLUG) throw new Error("Check your organization");
const hosted = organization.hostedAddresses.find((entry) => entry.available);
if (!hosted) throw new Error("Use an existing mailbox or verify your own domain.");

const mailbox = await samva.mailboxes.create({
  endpoint: { channel: "email", address: hosted.address },
  name: "Support",
});

// The create response holds the only copy of the secret. Write it to a secret store, and never
// log or print the response.
const { id: keyId, key: agentKey } = await samva.apiKeys.create({
  name: "Support agent",
  access: {
    mode: "restricted",
    resources: {},
    mailboxes: {
      permissions: ["read", "send"],
      mailboxIds: [mailbox.id],
    },
  },
});

const currentPolicy = await samva.policies.getPolicy({ kind: "apiKey", id: keyId });
await samva.policies.setPolicy({
  kind: "apiKey",
  id: keyId,
  ifVersion: currentPolicy.version,
  presets: [],
  rules: [{ match: { effect: "write" }, atLeast: "person" }],
});
```

Policy replacement checks the version read above. A stale write returns `409`; reload and review the
current rules before replacing them again.

Grant only the permissions the agent uses: `read`, `update`, `send`, and
`spam.read` (lists malware held outside threads).
Use a `write` minimum of `person` so sends and replies
wait for review.

## Follow events

`samva.mailboxes.events` is an async iterable of `mailbox.*` events for a program
with no public webhook URL. Save each event's `cursor` after handling it and pass
it back to resume.

```ts
import { createClient, MailboxEventStreamError } from "samva";

const samva = createClient({ apiKey: agentKey });

try {
  for await (const event of samva.mailboxes.events({
    cursor: await loadCursor(),
    mailboxIds: [mailbox.id],
  })) {
    await handle(event);
    await saveCursor(event.cursor);
  }
} catch (error) {
  if (error instanceof MailboxEventStreamError && error._tag === "CursorExpiredError") {
    // The retained window passed. Re-read state, then start without a cursor.
  } else {
    throw error;
  }
}
```

The event `data` is `unknown`. Validate the fields you rely on before use; the
example does this in `parseReceivedMessage`. Read mail is untrusted data.

## Reply and the approval flow

In the [stream handler](../examples/mailbox-agent/src/agent.ts), validate the event before
using it. This shorter version handles email only. Use the example's
[parser and reply rules](../examples/mailbox-agent/src/reply.ts) alongside this file.

```ts
import type { MailboxEvent, SamvaClient } from "samva";

import { composeReply, parseReceivedMessage } from "./reply";

async function proposeEmail(samva: SamvaClient, event: MailboxEvent) {
  if (event.type !== "mailbox.message.received") return;
  const message = parseReceivedMessage(event.data);
  if (message === undefined) throw new Error("Malformed received message");
  if (message === "unsupported-channel" || message.channel !== "email") return;

  const text = composeReply(message);
  if (text === undefined) return;
  const receipt = await samva.mailboxes.reply(
    { id: message.mailboxId, messageId: message.messageId, text },
    { idempotencyKey: `reply:${event.id}` },
  );
  return { mailboxId: message.mailboxId, receipt };
}
```

Call `proposeEmail` in place of `handle` for the email-only version. When it returns a
receipt, save the mailbox ID and `receipt.actionId` together before advancing the cursor. If the
receipt says `approvalRequired`, give that pair to your review screen. Other states need
status checks, never a second proposal.

Mailbox sends, replies, reply-all, forwards, and draft sends return a receipt with
`state`: `approvalRequired`, `queued`, `accepted`, `completed`, `notSent`, or `uncertain`.
HTTP 202 means the action is in progress. `messageId` and `acceptedAt` are null until
acceptance; `accepted` and `completed` do not mean recipient delivery. Follow the
same action with `mailboxes.getAction({ id, actionId })`; send actions include the
receipt under `send`. `approveAction` returns an action with this nested receipt.

Rate limits, sender readiness, and pending onboarding review queue the send for
automatic retry until `executeUntil`. Read `retryAt` and `problem.error._tag` for the
wait and its cause. A new organization's sends can wait on email onboarding review: the receipt
stays `queued` with `waitReason: "onboarding-review"` and `problem.code` `reviewPending`, and
`problem.error.nextAction` names the next step. A sender wait shows `problem.code` `senderNotReady`
with `waitReason: null`. Check with `samva email review status`, `samva.email.getOnboardingReview()`
(`GET /v1/email/onboarding-review`), or the MCP tool `email_review_get_status`. See
[A send that stays queued](https://samva.dev/docs/mailboxes/approvals#a-send-that-stays-queued).
Template operations report a transient template service failure as
`ServiceUnavailableError` (503) with `retryAfterSeconds` from the `Retry-After` header;
wait that long and reuse the same idempotency key for writes. Policy refusal returns 403,
validation 422, and competing actions 409. If a response is lost, repeat the same
idempotency key and body. A reply or send that reuses a key with a different body is refused with
`MailboxSendConflictError`, which carries the first send's `receipt`; treat it as already
submitted. Any other conflict, such as a paused mailbox, recorded nothing and is a failure.
Do not submit a replacement send to recover accepted or uncertain work.

Only a permitted person can call `mailboxes.cancelAction({ id, actionId })` or
`mailboxes.retryAction({ id, actionId })`. Cancel requires a definitely unsent action;
retry requires an eligible ended execution and preserves the content and deadline. It stays
unavailable while cleanup from an ended attempt is still running, and while an attempt's status
is unknown. Check `retryEligible` on the receipt. Automatic waits need no manual retry.

### Review one held reply

A different person with an `admin` grant on this mailbox decides. The proposer and API keys
cannot approve or deny. Use **Approvals** in Samva Mail, or build a private review screen.
Start from the saved receipt, even if other actions are waiting.

In the reviewer's session, [load the reply](../examples/mailbox-agent/src/review.ts) with
`getAction`. This step only reads. The helper checks that the action is that exact held reply,
with a snapshot and a positive review round.

```ts
import { createClient } from "samva";

import { loadReplyForReview } from "./review";

const person = createClient({
  authToken: process.env.SAMVA_USER_TOKEN!,
  orgSlug: process.env.SAMVA_ORG_SLUG!,
});
const review = await loadReplyForReview(person, mailboxId, receipt.actionId);
```

`person` is a client created with the reviewer's OAuth session and organization, as in setup.
Show `review.proposedBy` and the frozen `review.intent` privately. Check the channel, sender,
every recipient including Cc and Bcc, the subject, content and attachments. Treat message HTML
as untrusted. Keep the displayed decision with this review. Never choose an item by queue position.

Only after the person explicitly chooses **Approve and send** for this reply, invoke the following
handler with the decision from that screen. Keep it separate from loading the page.

```ts
async function onApprove(decision: typeof review.decision) {
  const action = await person.mailboxes.approveAction(decision);
  if (action.type !== "reply") throw new Error("Check the original action");
  return action.send;
}
```

For **Deny**, pass the same decision and the person's reason to `denyAction`. On a `403`,
stop and check the reviewer's mailbox grant. On a `409`, reload the original action and require
a fresh review if it is still held. Never substitute the new round in an old decision. If the
response is lost, read that action again. A queued receipt means the message is waiting.
Follow [approval and delivery status](https://samva.dev/docs/mailboxes/approvals).

Key the reply by the event id. Events are delivered at least once, and a retry
with the same key and body returns the original action's current receipt.

## Agent modules

An agent module is code Samva runs on mailbox events. Author it with `defineAgent` from
`samva/agent`, register a handler under `events`, and publish it with the CLI.

The [complete module](../examples/mailbox-agent/src/agent-module.ts) uses `model: "auto"`.
It validates the unknown event data, skips channels it cannot handle and explicitly names
WhatsApp for those replies. It reuses the example's `src/reply.ts`. The module never grants
itself approval authority.

Install the [CLI](https://samva.dev/docs/developers/cli) and `jq`. In a separate shell with no
`SAMVA_API_KEY`, run `samva login` and check `samva whoami`. From `examples/mailbox-agent`,
install the dependencies with `bun install` and replace the sample `mbxep_…` in
`src/agent-module.ts` with the actual endpoint ID from your mailbox. Validate the module first.

```sh
samva agents info . --entry src/agent-module.ts
```

After checking the organization, endpoint and policy, create and publish only if you want
Samva to run the handler on live events. For an existing agent, use its ID and skip creation.

```sh
AGENT_ID=$(samva agents create "Reply agent" --json | jq -er .data.id)
samva agents publish "$AGENT_ID" --dir . --entry src/agent-module.ts
```

A handler gets the event and a per-call `ctx`. In a mailbox handler `ctx.samva` reads the
event's mailbox and replies to the received message; any other operation fails with HTTP 403. A
handler that throws is retried with the same event id, so keep it safe to repeat. The manifest's
`policy` holds each write for a person, and an agent can never approve a send, release held mail,
or change grants. To receive events on your own server instead, use a
[webhook](https://samva.dev/docs/platform/webhooks). Reference:
<https://samva.dev/docs/agents#event-handlers>.

## Test locally

The [module test](../examples/mailbox-agent/tests/agent-module.test.ts) supplies a complete
synthetic event and per-call context. Inspect `client.calls` for the method, path, body and
idempotency key. The [review test](../examples/mailbox-agent/tests/review.test.ts) swaps two
pending replies and checks stale and unauthorized decisions with no live traffic.

In a published module, a write's idempotency key derives from the agent, event, operation, and
call order, so a handler that makes the same calls in the same order reuses them after a retry.
Pass `{ idempotencyKey }` as the call's second argument to supply a stable key for your own intent.

From `examples/mailbox-agent`, run the offline checks before publishing.

```sh
bun run typecheck
bun run test
```

## Example

See the runnable [`mailbox-agent` example](../examples/mailbox-agent) for the event
loop with cursor persistence and cursor-expiry recovery, and the same behavior as an
agent module.
