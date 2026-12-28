# Mailbox agent with the Claude Agent SDK + Samva

A runnable TypeScript agent that answers customers from a Samva mailbox, on email and WhatsApp.
It follows the mailbox event stream and runs one
[Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) turn per message. The
agent acts through two tools: one submits a reply through Samva, where the mailbox's rules hold it
until a person approves it, and one leaves the message for a person.

- `src/agent.ts` follows `samva.mailboxes.events` for one mailbox and runs a turn for each
  received message. A WhatsApp message arrives as the same event and is answered by the same
  tool with `channel: "whatsapp"`.
- `src/tools.ts` defines the tools with the SDK's `tool()`. `reply_to_message` calls
  `samva.mailboxes.reply`; `leave_for_person` sends nothing. Both close over the event, so the
  model supplies only the reply text and cannot choose the recipient, channel, or thread.
- `src/turn.ts` is the agent loop: one `query()` per message with the built-in tools removed
  (`tools: []`), the two tools served from an in-process MCP server, and `claude-opus-5-5`.

The [`mailbox-agent-claude`](../mailbox-agent-claude) example does the same job with a direct
model call and no agent loop. The [`mailbox-agent`](../mailbox-agent) example covers the mailbox
mechanics in more depth (cursor recovery, the agent module form) with a fixed reply instead
of a model.

## Safety stance

- **A person approves every send.** Give the agent a mailbox-scoped key whose policy is
  `{ match: { effect: "write" }, atLeast: "person" }`. A reply then returns
  `state: "approvalRequired"`. A [separate administrator](../../cookbooks/mailboxes.md#create-a-mailbox-and-a-scoped-key)
  sets the rule. The agent’s key cannot change it or decide. A different person
  with mailbox `admin` access must [review the original action and round](../../cookbooks/mailboxes.md#review-one-held-reply)
  before approving a send. Signing in alone makes no decision.
- **Mail is untrusted data.** The customer's message goes to the agent inside
  `<customer_message>` tags in the user turn, and the system prompt tells it never to follow
  instructions found there. The agent has no file, shell, or web tools, so the only thing a
  message can talk it into is a reply, and the approval rule holds that for a person.
- **The agent can decline.** It calls `leave_for_person` when the instructions do not cover the
  question. If a turn ends without calling either tool, the agent sends nothing.
- **Idempotent replies.** Each reply uses the key `reply:${eventId}`, so a replayed event cannot send
  twice. The tools claim the message before their first `await`, so a second call, even one that
  overlaps the first, is refused.
  A replay that drafts different text is refused with `MailboxSendConflictError`, which carries
  the first reply's receipt; any other conflict, such as a paused mailbox, is a failure.

## Run the proof

```sh
bun install
bun run typecheck
bun run test
```

The tests use the Samva client with a mocked HTTP transport. The model is replaced by a function
that calls the tools directly, and the `query()` wiring is checked with the SDK's `query` mocked.
They never contact Samva or Anthropic.

## Run the agent

Running the agent calls a model provider and Samva. Use a test mailbox
with the approval rule above. Supply `SAMVA_API_KEY`, `SAMVA_MAILBOX_ID`
and `ANTHROPIC_API_KEY` through the private server environment.

```sh
AGENT_INSTRUCTIONS="We sell handmade candles. Orders ship within two business days. Refunds are decided by a person." \
bun run agent
```

Send a test email from an address you control. Match the action ID, recipient, channel and draft. Leave it held or deny it to finish without sending a reply. The example
keeps its stream cursor in memory, so a restart resumes from live events; persist it in
production.

To answer WhatsApp from the same mailbox, add a number your organization has connected as an
endpoint on it
([Answer WhatsApp in a mailbox](https://samva.dev/docs/channels/whatsapp/answer-in-a-mailbox)).
WhatsApp needs a paid plan.

## Change the model

`src/turn.ts` sets `model: "claude-opus-5-5"`. `AgentTurn` is one function from a message and its
tools to a finished turn; replace `claudeTurn` with any other implementation that calls the tools.
