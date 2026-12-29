# Authentication, data, and permissions

Samva's hosted MCP is organization-scoped. Choose the authentication mode by
who is acting:

| Mode    | Best for                          | Organization scope             |
| ------- | --------------------------------- | ------------------------------ |
| OAuth   | A person working interactively    | Organization chosen at consent |
| API key | Servers and unattended automation | Organization bound to the key  |

An OAuth connection stays bound to the organization approved at consent;
changing the active organization elsewhere does not move it. To work in another
organization, create a separate connection.

Keep API keys in private client secret storage. Never commit them to an MCP
configuration, environment example, prompt, or evidence file.

The Cursor package includes the public OAuth client ID
`samva-cursor-plugin`. It is not a secret: the registered client authenticates
as a public client and Samva requires PKCE for every authorization-code flow.

## Data boundary

Read tools can expose the authenticated organization's email configuration,
contacts, messages and events, inbound email, templates, campaigns, webhooks,
usage, and readiness data. The MCP surface does not expose billing status,
entitlements, or billing-portal actions.

If you lose a webhook signing secret, use a protected environment with
`webhooks:update` to read it again. Use `samva webhooks secret <webhook-id>`
or the SDK's `client.webhooks.getSecret({ id })`. The native Effect equivalent is
`Webhooks.getSecret({ id })` from `samva/effect/webhooks`; its `secret` is
`Redacted`. The SDK and CLI return `secret`, `createdAt` and `previousExpiresAt`.

OAuth connections do not offer `webhooks_get_secret`. An authorized API-key
connection can return `webhookId` and `signingSecret` through that tool. Keep
the value out of chat, logs and evidence files. If you lack permission, ask
an authorized administrator to put the secret directly into protected
storage. Rotate only to replace a secret. Deliveries carry both signatures
for 24 hours after rotation, so update the receiver within that window.

`samva webhooks secret --json` returns those fields inside `data`. API-key
secrets are shown once, on create or rotation; reading an API key does not
return its secret. See the
[webhook signing guide](https://samva.dev/docs/platform/webhooks).

Use synthetic recipient addresses, content, domains, templates, and webhook
endpoints when exploring the integration. Do not inspect or send customer data
unless the task explicitly requires it and the caller is authorized for that
organization.

An MCP OAuth connection cannot edit policy or approve held sends. Use the dashboard to manage
permissions, rules and credentials. Only a full-access API key with no namespace restriction
and a current organization owner or admin as its owner can write policy. It can set another
key's rules or tighten a mailbox's rules. It cannot change its own rules or set organization
or agent policy. No API key approves or
denies an action. Approval and denial also require the held action's observed
`decision.reviewRound`; a stale round returns `409`.

## Side-effect boundary

Clients decide when to ask before calling a tool. Annotations describe the effect of
the call. A client may send a message without asking again. Use `mailbox_draft_create`
for drafts, including replies. Sending tools reject the old `draft: true` argument.

A campaign launch, journey publication or forwarding change normally requires a person
to review one action in Samva. Organization rules can require review for other actions.
On `approval_required`, show `outcome.approvalUrl` to an eligible reviewer. Confirming
executes that action. Check its receipt with `approval_requests_get` before doing anything
else. A mailbox can separately hold the send for review in Samva Mail.

The canonical MCP tool inventory marks these external deliveries as
`readOnlyHint: false`, `destructiveHint: true`, and `openWorldHint: true`:

- `mailbox_send`, `mailbox_reply`, `mailbox_forward` and `mailboxes_send_draft`
- `messages_send_email`
- `scheduled_messages_schedule_email`
- `campaigns_schedule_run`
- `webhooks_test`
- `webhooks_retry_delivery`

`messages_send_email` remains `idempotentHint: false` because its
`idempotencyKey` is optional. A particular send is retry-safe only when the
caller supplies a stable key for the same logical input.

`scheduled_messages_cancel` changes Samva state but is closed-world
(`openWorldHint: false`). `webhooks_rotate_secret` is destructive and
closed-world. Domain, sender, webhook, schedule, campaign, and template-workspace
mutations should be confirmed deliberately from their current tool schema.

## Public resources

The hosted server exposes five operating references:

- `samva://guide/email`
- `samva://guide/template-editor`
- `samva://guide/scheduling`
- `samva://reference/contract`
- `samva://reference/sml`
