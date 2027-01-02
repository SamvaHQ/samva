# Give an Eve agent an email inbox with Samva

Give an [Eve](https://eve.dev) agent a shared mailbox using your included Samva address
or an address on a verified domain. On a [paid plan](https://samva.dev/pricing), an administrator can
[connect a WhatsApp Business number you control](https://samva.dev/docs/channels/whatsapp/answer-in-a-mailbox).
The mailbox
delivers each received message to the agent as a signed webhook, and the agent replies through the
same API. The mailbox's rules can hold each reply until a person approves it.

The runnable example lives in [`examples/mailbox-agent-eve`](../examples/mailbox-agent-eve). For
the mailbox itself, see the [mailboxes cookbook](./mailboxes.md). To run the agent on Vercel, see
the [Vercel cookbook](./vercel.md).

## What you build

One Eve process. [`@samva/eve`](../packages/eve) mounts into the agent as an extension and brings
four things: a webhook channel at `/eve/v1/samva` that verifies Samva's signature and starts one
turn per received message, the tools `samva__reply_to_customer`, `samva__leave_for_person`,
`samva__get_thread`, and `samva__search_threads`, and instructions that treat customer messages as
untrusted data. A turn that calls neither action tool sends nothing.

## Install

```sh
bun add @samva/eve@^0.6.3 eve ai chat samva@^0.76.0 @chat-adapter/state-memory @chat-adapter/state-redis
```

The example uses `eve@^1.24.0`, `ai@^7.1.18`, `samva@^0.73.0 || ^0.74.0 || ^0.75.0 || ^0.76.0`, and Node.js 24 or newer.
Start with the [offline test](../examples/mailbox-agent-eve/README.md#run-the-proof).
For the bundled channel, choose a public HTTPS URL first. Use a reserved tunnel
for local work or [link your Vercel project](./vercel.md#deploy-the-agent).
Use the [mailbox setup](./mailboxes.md#create-a-mailbox-and-a-scoped-key)
to get a restricted key with a rule that holds replies for a person. Create a
`mailbox.message.received` webhook for that mailbox at `<your URL>/eve/v1/samva`
and save the signing `secret`. Supply the key, mailbox ID and webhook secret
before starting Eve or building the deployment. Reuse an existing webhook if
the mailbox and route match.

To recover the signing secret, use a protected server with `webhooks:update`
and call `GET /v1/webhooks/{id}/secret` or `client.webhooks.getSecret({ id })`.
MCP’s `webhooks_get_secret` needs an authorized API-key connection. OAuth
connections cannot retrieve it. If you lack permission, have an administrator
put the value directly into secret storage. Keep it out of chat and logs.
Rotate only to replace a secret. The previous secret remains valid for
[24 hours](https://samva.dev/docs/platform/webhook-events#delivery).
API key secrets cannot be read back.

## The agent

The agent is `agent/instructions.md`, which holds your business's instructions, and
`agent/agent.ts`, which chooses the model:

```ts
import { defineAgent } from "eve";
import { anthropic } from "eve/models/anthropic";

export default defineAgent({
  model: anthropic("claude-opus-5-5"),
  defaultTools: false,
});
```

`defaultTools: false` removes Eve's shell, file, web, and subagent tools. Strangers can write to this
agent, and the approval rule covers what it sends through Samva, not a web request it makes on its
own. Add back only the tools your agent needs.

`anthropic()` reads `ANTHROPIC_API_KEY`. Eve also accepts a model id string that routes through the
Vercel AI Gateway, or any AI SDK language model. A model id Eve has no AI Gateway context window
metadata for fails the build with "does not have known AI Gateway context window metadata", so pick
an id Eve knows.

## The extension

`agent/extensions/samva.ts` mounts Samva. It reads the three Samva variables and fails when one is
missing:

```ts
import { createMemoryState } from "@chat-adapter/state-memory";
import { createRedisState } from "@chat-adapter/state-redis";
import samva from "@samva/eve";

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") throw new Error(`Missing required env var ${name}`);
  return value;
}

export default samva({
  apiKey: required("SAMVA_API_KEY"),
  mailboxId: required("SAMVA_MAILBOX_ID"),
  webhook: {
    secret: required("SAMVA_WEBHOOK_SECRET"),
    state: process.env.REDIS_URL ? createRedisState() : createMemoryState(),
  },
});
```

The reply and leave tools take the mailbox, message, and channel from the verified delivery, so the
model supplies only the reply text or a reason. It cannot choose the recipient, channel, or thread.
Both end the turn, and the first one called claims the message, so a turn cannot reply and also
leave the message for a person.

## Delivery and duplicates

Samva delivers each event at least once. The channel records each verified delivery id in Chat
SDK state, so a redelivery starts no second turn. Memory state suits one local process. When more
than one instance serves the route, give them shared state such as Redis, so each instance sees
the same delivery ids. Each reply is keyed `reply:<delivery id>`. A replay that drafts different
text recovers the first reply's receipt instead of sending twice.

Use an existing Eve channel instead by omitting `webhook`. The extension then mounts no channel or
route, and only `SAMVA_API_KEY` and `SAMVA_MAILBOX_ID` are needed. Expose `eventId`, `mailboxId`,
`messageId`, and `channel` from the channel's server-owned metadata after verifying the event. The
instructions stay mounted, and the four tools appear on turns that carry them. Never fill them
from model input or customer text.

## The approval rule

Give the agent a mailbox-scoped key whose policy is
`{ match: { effect: "write" }, atLeast: "person" }`. A signed-in administrator or a separate full-access organization-wide key owned by an owner or admin sets the rule. The agent's own key cannot set or lift it. A
reply then returns
`state: "approvalRequired"`, and nothing is sent until an eligible reviewer approves it. Use the dashboard or the signed-in CLI to review the original action. An API key can never approve a send, so a message that talks the model into a
bad reply still waits for a person. The mailboxes cookbook shows how to
[set the policy](./mailboxes.md#create-a-mailbox-and-a-scoped-key) and how a person
[approves or denies](./mailboxes.md#reply-and-the-approval-flow) a held reply.

To let routine replies go, replace the key's rule with
[`policy.auto.json`](../examples/mailbox-agent-eve/policy.auto.json). A model then checks each drafted
reply against your instructions and holds what they do not cover. It does not see the customer's
message, and it can be wrong, so start with every reply held. See
[Let routine replies go](../examples/mailbox-agent-eve/README.md#let-routine-replies-go).

A reply that stays `queued` has a `waitReason` or `problem.code` on its receipt, for example
`onboarding-review` while a new organization's email onboarding review is pending. Check with
`samva email review status`. See
[A send that stays queued](https://samva.dev/docs/mailboxes/approvals#a-send-that-stays-queued).

## WhatsApp from the same mailbox

Add a number your organization has connected as an endpoint on the mailbox, and a WhatsApp message
arrives as the same event. The reply tool answers it on WhatsApp. See
[Answer WhatsApp in a mailbox](https://samva.dev/docs/channels/whatsapp/answer-in-a-mailbox).
WhatsApp needs a paid plan, and free-form text needs an open 24-hour service window.

## Example

See the runnable [`mailbox-agent-eve` example](../examples/mailbox-agent-eve).

```sh
bun --cwd examples/mailbox-agent-eve run typecheck
bun --cwd examples/mailbox-agent-eve run test
```
