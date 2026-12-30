# Contributing

Thanks for your interest in improving Samva integrations. This guide covers
local setup, the conventions every integration follows, and how to propose new
ones.

## Prerequisites

- [Bun](https://bun.com) `>= 1.4.4` (the repo's package manager)
- Node.js `>= 24.10.0`
- Deno for the Supabase example (CI uses 2.9.5)

## Local setup

```sh
bun install --frozen-lockfile
bun run verify
```

Run `bun run verify` before opening a PR. It runs the checks below, builds the examples with
placeholder credentials and leaves publishing and live integration tests to separate commands.
Bun 1.5 reserves `bun check` for native type checking here.

CI runs the build, typechecks, tests, lint and formatting separately. It also tests the latest
Eve release. Version PRs check example dependency ranges. Merging a version PR triggers
publishing. Use `bun run release:check` to include the package audit locally.

`plugins/openclaw` has its own install outside the workspace, and its own CI job. After changing
it, run `bun install` and `bun run verify` in that directory.

Common tasks (run from the repo root):

```sh
bun run build         # build all packages
bun run typecheck     # run each workspace compiler
bun run templates:check
bun run agent-plugin:check
bun run test          # run the Vitest suite
bun run lint          # oxlint
bun run format:check  # oxfmt --check
```

`bun run lint:fix` and `bun run format` apply fixes.

## Repository layout

- `packages/*` — published integration packages (`@samva/*`).
- `examples/*` — complete, runnable example apps.
- `cookbooks/*.md` — documentation-first, copy-pasteable recipes.

## Integration conventions

Every integration package should:

- Ship a `README.md` with install, minimal usage, configuration, and any safety
  notes.
- Include tests that mock Samva API responses rather than calling the network.
- Handle unsupported inputs **loudly** — reject fields the integration cannot
  honor instead of silently dropping them.
- Never fall back to stub or demo delivery. If credentials or a client are
  missing, fail clearly.
- Delegate concerns owned by the upstream library (for example, auth token
  generation and validation) to that library. Samva is responsible for
  delivery, templates, events, and visibility.

Packages that receive webhooks should verify signatures by default. Packages
that expose tools to agents should default to draft/approval flows for outbound
sends.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
  messages and PR titles (e.g. `feat(<integration>): ...`).
- Keep changes scoped; run `bun run verify` before opening a PR.
- A review of a diff, by a person or a tool, applies the rules in
  [`REVIEW.md`](./REVIEW.md).

User-visible package changes also need a pending Tegami changelog under
`.tegami/`. See [the release guide](./docs/releases.md) for the file format and
package names. Commit the changelog with the implementation it describes; do
not edit package `CHANGELOG.md` files or `.tegami/publish-lock.yaml` directly.
After the changelog reaches `main`, GitHub Actions opens the Version Packages
pull request.

## Proposing a new integration

Open an integration request issue first so we can align on scope, package shape,
and naming before you invest in an implementation.
