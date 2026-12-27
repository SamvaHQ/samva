# Run an email and WhatsApp agent on Vercel with Samva

Deploy an agent to Vercel that answers a Samva mailbox on email and WhatsApp. Samva delivers each
received message to your deployment as a signed webhook, the agent answers with tools, and the
mailbox's rules hold each reply until a person approves it.

This cookbook deploys the [`mailbox-agent-eve`](../examples/mailbox-agent-eve) example. It is one
Eve process built on [`@samva/eve`](../packages/eve), with no relay or second service. For the
agent itself, see the [Eve cookbook](./eve.md). For the mailbox, see the
[mailboxes cookbook](./mailboxes.md).

## What the deployment needs

| Variable               | Purpose                                                                     |
| ---------------------- | --------------------------------------------------------------------------- |
| `SAMVA_API_KEY`        | A mailbox-scoped Samva API key.                                             |
| `SAMVA_MAILBOX_ID`     | The mailbox the agent answers.                                              |
| `SAMVA_WEBHOOK_SECRET` | The signing secret of the webhook that delivers `mailbox.message.received`. |
| `ANTHROPIC_API_KEY`    | The model key. A model id string routed through the AI Gateway needs none.  |
| `REDIS_URL`            | A Redis server that every instance shares, for delivery deduplication.      |

Eve evaluates the Samva extension when the project builds, so set the Samva variables before the
deploy builds. A missing one fails the build and names the variable.

## Deploy the agent

Start with the [offline proof](../examples/mailbox-agent-eve/README.md#run-the-proof).
From `examples/mailbox-agent-eve` with Node.js 24 or newer, run `bun run eve link`
to link or create the project. Check the target team, project and production domain.

1. Choose the public HTTPS address that will serve `/eve/v1/samva`. If the project
   has no production address yet, assign a domain before enabling the channel.
2. [Connect Samva through Vercel](#connect-samva-with-add-to-vercel) or
   [set it up by hand](#connect-samva-by-hand). For an existing connection,
   verify the mailbox, event, production URL and all three Samva variables first.
3. Set the model key when needed and [configure shared state](#share-delivery-state-across-instances).
   Check that these settings are available to the production build.
4. Run `bun run eve deploy` when you are ready to publish. After any environment
   change, rebuild and redeploy. [Check the held reply](#check-it) before use.

## Connect Samva with Add to Vercel

Add to Vercel connects a Samva mailbox to your Vercel projects from the Samva dashboard. The
install works like this:

1. Sign in to Samva and pick a mailbox, or create one.
2. Choose the Vercel projects that run the agent.
3. Samva creates a key scoped to that mailbox, with a rule that holds every send for a person, and
   writes `SAMVA_API_KEY` and `SAMVA_MAILBOX_ID` to the chosen projects.
4. Optionally, Samva creates a webhook for the mailbox that delivers received messages to
   `<production URL>/eve/v1/samva`, and writes its signing secret as `SAMVA_WEBHOOK_SECRET`.

The bundled channel requires step 4. If you skip it, create the webhook by hand
before the first build. For an existing deployment, redeploy after the install. Removing the
integration from Vercel revokes the keys it created.

## Connect Samva by hand

Create the key and the webhook yourself when you do not use the install. Setup uses a person's
session, as in the [mailboxes cookbook](./mailboxes.md#create-a-mailbox-and-a-scoped-key): create a
restricted key for the mailbox, set its policy to `{ match: { effect: "write" }, atLeast: "person" }`,
and keep the key. Then create the webhook with the SDK:

```ts
const endpoint = await samva.webhooks.create({
  name: "Vercel agent",
  url: "https://<production URL>/eve/v1/samva",
  eventTypes: ["mailbox.message.received"],
  mailboxIds: [mailbox.id],
});
```

The CLI does the same with
`samva webhooks create --data '{"name":"Vercel agent","url":"https://<production URL>/eve/v1/samva","eventTypes":["mailbox.message.received"],"mailboxIds":["<mailbox id>"]}'`,
and a protected administrator session with `webhooks:update` can recover
the signing secret with `samva.webhooks.getSecret({ id })`. Keep it out of
terminal logs and chat. Put the key, the mailbox id,
and the secret in the Vercel project's environment as `SAMVA_API_KEY`, `SAMVA_MAILBOX_ID`, and
`SAMVA_WEBHOOK_SECRET` before deploying.

## Share delivery state across instances

Samva delivers each event at least once, and Vercel can run several instances of the route. The
channel records each verified delivery id in Chat SDK state, so instances need one shared state
store to answer a redelivery once. Add a Redis server to the project, such as one from the Vercel
Marketplace, and set `REDIS_URL`. The example switches from memory state to Redis state when it is
set. Replies are also keyed `reply:<delivery id>`, so a repeat that gets past the state check
recovers the first reply's receipt instead of sending again.

## Check it

Use a test mailbox with every reply held and a message from an address you control.
Check for a signed delivery at the expected URL and an `approvalRequired` receipt.
Inspect the exact recipient, channel and text in the dashboard. Leave the reply
held or deny it to finish without sending. To answer WhatsApp from the same mailbox,
add a number your organization has connected as an endpoint on it
([Answer WhatsApp in a mailbox](https://samva.dev/docs/channels/whatsapp/answer-in-a-mailbox)).
WhatsApp needs a paid plan, and free-form text needs an open 24-hour service window.

## Use the AI SDK instead

An agent built with the [Vercel AI SDK](./vercel-ai-sdk.md) deploys the same way. It needs
`SAMVA_API_KEY` and `SAMVA_MAILBOX_ID`, and it gets its tools from `samvaTools`. Receive messages
at a route handler that verifies the signed delivery with `@samva/webhooks`, then run one turn per
delivery with the delivery id as the event id.
