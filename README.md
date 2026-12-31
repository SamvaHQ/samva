# Samva

Packages, examples, cookbooks, and agent plugins for building on
[Samva](https://samva.dev), email and WhatsApp for AI agents.

Give an agent a mailbox using your organization's included Samva address. On a paid plan,
you can also [connect a WhatsApp number your organization controls](https://samva.dev/docs/channels/whatsapp/accounts-and-numbers).
Read mail through the API, CLI or hosted MCP server. Follow replies through signed webhooks
or the event stream, and hold agent sends for a person's review.

For application email, start with [transactional delivery](https://samva.dev/docs/developers),
[login codes and links](./cookbooks/supabase-auth.md) or [templates](./cookbooks/html-templates.md).
Ask questions about the code on [DeepWiki](https://deepwiki.com/SamvaHQ/samva).

## Start here

**From an MCP client.** Samva's hosted MCP server is at `https://mcp.samva.dev` and signs in with
OAuth. In Claude Code:

```sh
claude mcp add --transport http samva https://mcp.samva.dev
```

Setup guides: [Claude Code](https://samva.dev/docs/integrations/claude-code),
[Codex](https://samva.dev/docs/integrations/codex),
[Cursor](https://samva.dev/docs/integrations/cursor), and
[opencode](https://samva.dev/docs/integrations/opencode).

**From code.** Use Node.js 22 or newer for the SDK. For an offline test first,
[run the mailbox fixtures](./examples/mailbox-agent/README.md#run-the-proof) with Bun.
For a transactional message, [install the SDK and choose a sender](https://samva.dev/docs/developers#step-2-install-the-sdk).
For a mailbox reply or send, use a mailbox you already have. If you need a new one,
[set it up with an administrator](./cookbooks/mailboxes.md#create-a-mailbox-and-a-scoped-key)
first. Add `samva` to your application and use a server-side key with `read` and `send`
access to the selected mailbox.

```sh
npm install samva
```

Set `SAMVA_API_KEY` and `SAMVA_MAILBOX_ID` in your server environment.
Start with a read. Check that the returned mailbox is the one you intended and that
its email endpoint is ready. If you get `403`, confirm the organization and
the mailbox grant with an administrator. If the sender is pending, stop and
check its setup status before continuing. There is no need to create it again.

```ts
import { createClient } from "samva";

const apiKey = process.env.SAMVA_API_KEY;
const id = process.env.SAMVA_MAILBOX_ID;
if (!apiKey || !id) throw new Error("Set the API key and mailbox ID first");

const samva = createClient({ apiKey });
const mailbox = await samva.mailboxes.get({ id });
console.log(mailbox.id, mailbox.name, mailbox.sendingStatus);
```

The next block sends a real message. Use a test inbox you control for `TEST_RECIPIENT`
and a new `REQUEST_ID` for this one request. Keep that ID and the same content if
you need to retry a lost response.

```ts
const to = process.env.TEST_RECIPIENT;
const requestId = process.env.REQUEST_ID;
if (!to || !requestId) throw new Error("Set a test recipient and a request ID");
if (mailbox.sendingStatus !== "ready") throw new Error("Check the mailbox's sending status");

const receipt = await samva.mailboxes.sendMessage(
  { id: mailbox.id, to: [to], subject: "Support request", text: "We received your request." },
  { idempotencyKey: "support-" + requestId },
);
console.log(receipt.state, receipt.actionId);
```

Follow the same action in [mailbox approvals and receipts](https://samva.dev/docs/mailboxes/approvals).
A person may need to approve it. Queued mail can be waiting on sender readiness or
onboarding review. Acceptance does not confirm recipient delivery.

**From a terminal.** Install Node.js 22 or newer and the [CLI](https://samva.dev/docs/developers/cli).
Use a shell without `SAMVA_API_KEY` so you're working as the signed-in person.

Replace `your-org-slug` with a slug from the list.

```sh
npm install -g @samva/cli
samva login
samva org list
samva org use your-org-slug
samva whoami
samva mailboxes list
```

Check `whoami` before
selecting the mailbox. Set `SAMVA_MAILBOX_ID` to its ID. The following read
waits for one event. Use a test mailbox and keep the output private. If
nothing arrives within a minute, stop with Ctrl+C and check the mailbox ID,
the read grant and whether a new event occurred.

```sh
samva mailboxes get "$SAMVA_MAILBOX_ID"
samva mailboxes events "$SAMVA_MAILBOX_ID" --limit 1
```

Answer an inbound message with `mailboxes.reply` and its `messageId`. Samva sets the recipients,
subject, and threading headers. The [`mailbox-agent`](./examples/mailbox-agent) example is a
complete agent that follows the event stream and replies in approval mode, and
[Give an agent an inbox](https://samva.dev/docs/mailboxes) is the full tutorial. The free plan needs
no card and includes one mailbox. To use WhatsApp, connect a number you control to a shared
mailbox on a [paid plan](https://samva.dev/pricing).

## Structure

- `packages/*` — package integrations (`@samva/*`).
- `examples/*` — complete, runnable example apps.
- `cookbooks/*.md` — documentation-first, copy-pasteable recipes.
- `plugins/*` — coding-agent plugins and public documentation.

The integrations support Samva SDK 0.73, 0.74 and 0.75 (`samva@^0.73.0 || ^0.74.0 || ^0.75.0`),
so you can upgrade the SDK and an integration separately. Examples that install an integration
use the same SDK range. The other examples use `samva@^0.75.0`.

Each example declares the integration version it needs from npm so you can copy it out of this
repository. Inside the repository, Bun uses the root `overrides` to link the five integrations
from `packages/`. That lets examples test changes before the next integration versions ship.

## Package integrations

Agent frameworks:

- [`@samva/ai-sdk`](./packages/ai-sdk) — AI SDK tools that reply to a mailbox's
  email and WhatsApp messages through its approval rules, hand a message to a
  person, and read or search its threads.
- [`@samva/chat-adapter`](./packages/chat-adapter) — Chat SDK adapter that
  receives email and WhatsApp through signed mailbox webhooks and posts replies
  into the same thread.
- [`@samva/eve`](./packages/eve) — Eve extension that mounts the mailbox tools
  and customer-message instructions, plus an optional Chat SDK channel for signed
  webhooks.

Auth and email:

- [`@samva/better-auth`](./packages/better-auth) — Better Auth email callbacks
  powered by Samva.
- [`@samva/email-sdk`](./packages/email-sdk) — Provider-owned Samva community
  adapter for Email SDK.

## Agent plugins

- [`samva`](./plugins/samva) — OpenAI Codex and Cursor packaging for the
  canonical hosted MCP server and Samva agent skill.
- [`openclaw`](./plugins/openclaw) — an OpenClaw plugin that announces new mail in one shared
  mailbox and replies when its owner asks. Install it from source.
- [Samva in ChatGPT](./plugins/samva/docs/chatgpt.md) — the published ChatGPT
  plugin is a separate listing from the Codex and Cursor package; the guide
  covers connecting one organization and a read-only first check.

## Cookbooks

Agents and mailboxes:

- [`Mailboxes`](./cookbooks/mailboxes.md)
- [`WhatsApp onboarding agent`](./cookbooks/onboarding-agent.md)
- [`Inbound email replies`](./cookbooks/inbound-email.md)

Agent frameworks:

- [`Claude Agent SDK`](./cookbooks/claude-agent-sdk.md)
- [`Vercel AI SDK`](./cookbooks/vercel-ai-sdk.md)
- [`Eve`](./cookbooks/eve.md)
- [`Vercel`](./cookbooks/vercel.md)
- [`OpenAI Agents SDK`](./cookbooks/openai-agents-sdk.md)
- [`LangGraph`](./cookbooks/langgraph.md)

Frameworks and auth:

- [`Astro`](./cookbooks/astro.md)
- [`Auth.js`](./cookbooks/authjs.md)
- [`Better Auth`](./cookbooks/better-auth.md)
- [`Clerk`](./cookbooks/clerk.md)
- [`Effect SDK`](./cookbooks/effect-sdk.md)
- [`Email SDK`](./cookbooks/email-sdk.md)
- [`Hono on Cloudflare Workers`](./cookbooks/hono-cloudflare-workers.md)
- [`Next.js`](./cookbooks/nextjs.md)
- [`Prisma`](./cookbooks/prisma.md)
- [`Supabase Auth`](./cookbooks/supabase-auth.md)
- [`SvelteKit`](./cookbooks/sveltekit.md)
- [`TanStack Start`](./cookbooks/tanstack-start.md)

Templates:

- [`React Email`](./cookbooks/react-email.md)
- [`HTML templates`](./cookbooks/html-templates.md)

Integrations land as individual pull requests. See
[CONTRIBUTING.md](./CONTRIBUTING.md) to propose or build one.

## Examples

Agents and mailboxes:

- [`mailbox-agent`](./examples/mailbox-agent) — an agent that follows a mailbox
  event stream and answers email and WhatsApp in approval mode, plus the same
  behavior as an agent module with a `mailbox.message.received` handler.
- [`mailbox-agent-chat-sdk`](./examples/mailbox-agent-chat-sdk) — a Chat SDK adapter
  that receives signed events and posts governed replies.
- [`onboarding-agent`](./examples/onboarding-agent) — a WhatsApp onboarding module
  with local checks for permissions and approval rules.
- [`mailbox-agent-claude`](./examples/mailbox-agent-claude) — an agent that asks
  Claude to draft each reply to a mailbox's email and WhatsApp messages and sends
  it held for a person's approval.
- [`mailbox-agent-claude-agent-sdk`](./examples/mailbox-agent-claude-agent-sdk) —
  the same agent on the Claude Agent SDK, replying through two tools.
- [`mailbox-agent-ai-sdk`](./examples/mailbox-agent-ai-sdk) — the same agent on
  the Vercel AI SDK, with tools from `@samva/ai-sdk`.
- [`mailbox-agent-eve`](./examples/mailbox-agent-eve) — a support agent on
  Eve, one process on `@samva/eve` that deploys to Vercel, sends routine replies, and holds refund
  replies for a person.
- [`mailbox-agent-openai-agents`](./examples/mailbox-agent-openai-agents) — the
  same agent on the OpenAI Agents SDK.
- [`mailbox-agent-langgraph`](./examples/mailbox-agent-langgraph) — the same
  agent on LangGraph.
- [`inbound-email-replies`](./examples/inbound-email-replies) — receives an
  inbound reply, verifies the signed webhook, and answers in-thread.

Frameworks, auth, and templates:

- [`astro-email`](./examples/astro-email) — Astro Action and JSON endpoint on
  Cloudflare Workers.
- [`better-auth-nextjs`](./examples/better-auth-nextjs) — Better Auth callbacks
  in a Next.js App Router application.
- [`clerk-webhook`](./examples/clerk-webhook) — Clerk webhook verification and
  transactional email in Next.js.
- [`effect-sdk`](./examples/effect-sdk) — Email sends through the `samva/effect`
  SDK entrypoint.
- [`email-sdk`](./examples/email-sdk) — Email SDK sends through the provider-owned
  Samva community adapter.
- [`hono-cloudflare-workers`](./examples/hono-cloudflare-workers) — Hono Worker
  with a JSON email endpoint.
- [`nextjs-transactional`](./examples/nextjs-transactional) — App Router
  contact form plus `/api/send` route handler using the Samva SDK.
- [`react-email-samva`](./examples/react-email-samva) — React Email rendering
  and delivery through Samva.
- [`supabase-auth-hook`](./examples/supabase-auth-hook) — Supabase Auth Send
  Email Hook implemented as an Edge Function.
- [`sveltekit-transactional`](./examples/sveltekit-transactional) — SvelteKit
  form action and raw email endpoint.
- [`tanstack-start-transactional`](./examples/tanstack-start-transactional) —
  TanStack Start server function and server route.
- [`html-template-samva`](./examples/html-template-samva) — check, render, and
  preview a welcome email and a receipt with the Samva CLI.

## Run a single example

Open the example directory and follow its README. Install Bun and run `bun install`
and `bun run typecheck` there. Use `bun run test` when provided. The Supabase example
also needs Deno. Commands that start an agent, publish a module or send email can
use real credentials, so run the offline checks first.

## Develop this repository

This is a [Bun](https://bun.com) + [Turborepo](https://turborepo.com) monorepo.

```sh
bun install --frozen-lockfile
bun run verify
```

Use Node.js 24.10 or newer, the Bun version in `package.json` and Deno for the Supabase
example. `verify` checks formatting, lint, the plugin and templates, then builds,
typechecks and tests the workspace. It needs no Samva credentials. See
[Contributing](./CONTRIBUTING.md) for CI and release checks.

## Related open source

- [SML](https://github.com/SamvaHQ/SML) — the markup, Vite plugin, and editor
  behind Samva's HTML templates.
- [DomainKit](https://github.com/AryaLabsHQ/domainkit) — Samva sets up customer
  domains with DomainKit. See
  [how it works](https://domain-kit.dev/customers/samva).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for local
setup, package conventions, and how to propose a new integration. Maintainers
use the [Tegami release flow](./docs/releases.md) for package versions,
changelogs, npm publication, tags, and GitHub Releases. GitHub Actions
publishes; merging the Version Packages pull request is the human gate.

## Security

To report a vulnerability, see [SECURITY.md](./SECURITY.md). Please do not file
public issues for security reports.

## License

[MIT](./LICENSE) © Arya Labs, Inc.
