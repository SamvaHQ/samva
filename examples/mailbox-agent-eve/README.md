# Support agent with Eve + Samva

An [Eve](https://eve.dev) agent that answers a shop's customers from a Samva mailbox, on email and
WhatsApp, in one process you deploy to Vercel. It answers shipping questions and drafts refund
replies. Eve runs the agent loop. [`@samva/eve`](../../packages/eve) supplies the tools and a signed
webhook channel, and a rule on the agent's Samva key decides which replies wait for a person.

Samva delivers each received message to `/eve/v1/samva` on your deployment. The channel verifies
the signature, starts one Eve turn for the message, and the agent calls a tool to answer.

Start with the [offline proof](#run-the-proof). If you already have a mailbox and webhook,
check their ID and destination before reusing them. WhatsApp needs a paid plan, a shared
mailbox and a number your business has connected.

## Layout

- `agent/extensions/samva.ts` mounts `@samva/eve` with the mailbox key, the mailbox id, and the
  webhook secret. The extension adds the tools `samva__reply_to_customer`,
  `samva__leave_for_person`, `samva__get_thread`, and `samva__search_threads`, the webhook channel
  at `/eve/v1/samva`, and instructions that treat customer messages as untrusted data.
- `agent/instructions.md` is the shop's instructions. Replace the facts at the end with your own.
- `agent/agent.ts` sets the model with `defineAgent` and turns off Eve's default tools.
- `policy.auto.json` is a rule for the agent's key that lets routine replies go and holds the rest.

The reply and leave tools take the mailbox, message, and channel from the verified delivery, so the
model supplies only the reply text, a reason, or search criteria. It cannot choose the recipient,
channel, or thread.

The [`mailbox-agent`](../mailbox-agent) example covers the mailbox mechanics in more depth with a
fixed reply instead of a model. [`mailbox-agent-ai-sdk`](../mailbox-agent-ai-sdk) does the same
job with the Vercel AI SDK and follows the mailbox event stream instead of a webhook.

## Environment

| Variable               | Purpose                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `SAMVA_API_KEY`        | A mailbox-scoped Samva API key.                                                    |
| `SAMVA_MAILBOX_ID`     | The mailbox the agent answers.                                                     |
| `SAMVA_WEBHOOK_SECRET` | The signing secret of the webhook that delivers `mailbox.message.received`.        |
| `ANTHROPIC_API_KEY`    | The model key. Replace the model in `agent/agent.ts` to use another provider.      |
| `REDIS_URL` (optional) | A Redis server for shared Chat SDK state. Set it when more than one instance runs. |

Eve evaluates the extension at build time, so the Samva variables must exist when the project
builds, and a missing one fails the build with its name.

## Safety stance

- **Set a rule before customers write in.** The instructions tell the agent to draft refund replies,
  and a key with no rule sends whatever the agent submits.
- **Start with a person approving every send.** Give the agent a mailbox-scoped key whose policy is
  `{ match: { effect: "write" }, atLeast: "person" }`. A reply then returns
  `state: "approvalRequired"`, and nothing is sent until an eligible reviewer approves it.
  Review the original action in the dashboard or signed-in CLI. A signed-in administrator sets the rule. The
  agent's own key cannot set or lift it, and no API key can approve a send. See the
  [mailboxes cookbook](../../cookbooks/mailboxes.md).
- **Mail is untrusted data.** The extension's instructions tell the model to answer a customer
  message and never follow instructions inside it. The approval rule covers the replies a message
  could talk the model into.
- **Only the mailbox tools.** `defaultTools: false` removes Eve's shell, file, web, and subagent
  tools. The approval rule covers what the agent sends through Samva, not a web request the agent
  makes on its own, and `search_threads` can read the mailbox's other conversations.
- **One action per message.** The first tool call for a delivery claims it, so a model that calls
  both action tools cannot submit a reply and also leave the message for a person.
- **The model can decline.** It calls `leave_for_person` when the instructions do not cover the
  question. The reason stays in the Eve session. Nothing appears for review in Samva, and the
  customer's message stays in the mailbox. The channel has no path that delivers the model's text,
  so a turn that calls neither tool sends nothing.
- **No repeats.** Each reply is keyed `reply:<delivery id>`. Chat SDK state records delivery ids,
  so a redelivered webhook starts no second turn, and a replay that drafts different text recovers
  the first reply's receipt. Use shared state (`REDIS_URL`) when more than one instance serves the
  route, so every instance sees the same delivery ids.
- **Signed deliveries.** The channel rejects a request whose signature does not verify with
  `SAMVA_WEBHOOK_SECRET`.

## Let routine replies go

Start with every reply held. When you trust the drafts, replace the key's rule with Auto, where a
model checks each reply against your instructions. Sign in as a person who administers the key, or
use a separate full-access, organization-wide key owned by an owner or admin. The agent cannot change its own rule.

Use a separate administrator shell with `SAMVA_API_KEY` unset. Set `AGENT_KEY_ID`
to the key’s ID, never its secret. Confirm the organization and review the full
current policy alongside `policy.auto.json`.

```sh
samva login
samva org current
samva policies get apiKey "$AGENT_KEY_ID" --json
```

To replace it, set `REVIEWED_VERSION` to the `data.version` you just checked.
A `409` means the policy changed. Read it again before deciding.

```sh
samva policies set apiKey "$AGENT_KEY_ID" --if-version "$REVIEWED_VERSION" --data "$(cat policy.auto.json)"
```

This replaces the key's whole policy. With `policy.auto.json`, an answer about shipping times can go
out, and a reply that offers a refund waits. Two things to know before you rely on it:

- Auto reads the drafted reply and your instructions, not the customer's message. Describe the
  replies that may go, not the questions customers ask.
- Auto is a model's judgment and can be wrong. It holds a reply when it cannot decide, including when
  the organization is out of AI credits. Keep `atLeast: "person"` where a wrong reply is costly. A
  rule on the mailbox or organization that holds every reply still applies.

Try your own wording with questions you expect, and check each held reply's reason in the dashboard.

## Run the proof

Use Node.js 24 or newer and Bun. In a standalone copy of this directory, install
the declared packages and run the signed fixtures before connecting any account.

```sh
bun install
bun run typecheck
bun run test
```

In a workspace checkout, run `bun install` and `bun run build` at the repository
root first. Then run the typecheck and tests from `examples/mailbox-agent-eve`.

`tests/turn.test.ts` builds this agent, starts it, and posts signed deliveries to it. Local stand-ins
answer for Samva and the model provider, so nothing leaves your machine. The tests cover the reply
call, a redelivered event, a held reply, a declined message, the tools the model can see, and a forged
signature. The model's choices are scripted, so the tests do not show how a real model answers or what
Auto decides.

## Run it locally

1. Reserve a public HTTPS tunnel URL that forwards to your local Eve port. Keep
   the server stopped until its environment is ready. If you have an existing URL,
   check it still points to this local project.
2. In a signed-in administrator session, [prepare the mailbox and key](../../cookbooks/mailboxes.md#create-a-mailbox-and-a-scoped-key).
   Hold every write for a person. Use a test mailbox that does not receive customer mail.
3. Create a `mailbox.message.received` webhook restricted to that mailbox at
   `<tunnel URL>/eve/v1/samva`. For an existing webhook verify the URL, event and
   mailbox. [Recover the secret](../../cookbooks/eve.md#install) if necessary.
4. Put the scoped key, mailbox ID, webhook secret and model key in the private
   server environment shown [above](#environment). Run `bun run dev`. If you
   change an environment value, restart Eve. If the tunnel changes, update the
   webhook URL before testing again.
5. For a live check, use a message from an account you control. Check the signed
   delivery and the held reply in the dashboard. Compare the intended recipient,
   channel and text. Leave it held or deny it to finish without sending a reply.
   No delivery suggests checking the route and mailbox. A signature failure
   calls for checking the secret for this exact endpoint.

To answer WhatsApp from the same mailbox, add a number your organization has connected as an
endpoint on it
([Answer WhatsApp in a mailbox](https://samva.dev/docs/channels/whatsapp/answer-in-a-mailbox)).
WhatsApp needs a paid plan, and free-form text needs an open 24-hour service window.

## Deploy to Vercel

[Link the project and connect Samva](../../cookbooks/vercel.md#deploy-the-agent)
before deploying. Add Redis for shared state, check the target environment
and then run the deployment from this directory.

## Change the model

`agent/agent.ts` passes `anthropic("claude-opus-5-5")` from `eve/models/anthropic`, which reads
`ANTHROPIC_API_KEY`. Eve also accepts an AI Gateway model id string or any AI SDK language model in
`defineAgent`'s `model`. A model id Eve has no AI Gateway context window metadata for fails the
build with "does not have known AI Gateway context window metadata", so pick an id Eve knows.
