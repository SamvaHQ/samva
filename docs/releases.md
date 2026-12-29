# Releasing Samva integration packages

This repository uses [Tegami](https://tegami.fuma-nama.dev) for changelogs,
version pull requests, npm publication, Git tags, and GitHub Releases.

GitHub Actions publishes the public packages through two workflows.
`.github/workflows/prepare-release.yml` runs `bun run tegami version` on a
nightly schedule or a manual dispatch. When `.tegami/` has pending changelog
files it opens or updates a Version Packages pull request and writes
`.tegami/publish-lock.yaml`. Merging that pull request is the usual human gate:
the merge closes it on branch `tegami/version-packages`, which triggers
`.github/workflows/publish.yml` and runs `bun run tegami ci` to publish from the
lock. Ordinary pushes to `main` do not publish. Do not auto-merge that PR with
`GITHUB_TOKEN` — GitHub will not re-run workflows for commits created by that
token, so publish would never start.

To validate a pending lock without publishing, dispatch `publish.yml` with
`dry_run` enabled; it runs `bun run tegami publish --dry-run` instead.

`publish.yml` has exactly two merge triggers on `main`: a merged PR whose head
branch is `tegami/version-packages`, or a merged same-repository PR carrying the
`release` label. Apply the `release` label only when a maintainer intends that
PR to publish — for example an attended release that bypasses the nightly
Version Packages PR — because it starts the same trusted publish from the lock.
Remove the label, or do not apply it, for a PR that should not release.

Authentication is npm trusted publishing (OIDC). The workflow sets
`id-token: write` and does not use an `NPM_TOKEN`. Each public package on
npmjs.com must list GitHub Actions trusted publisher
`SamvaHQ/samva` with workflow filename `publish.yml` and no
environment name. Grant direct publishing permission to that workflow.

For new package names, prepare the Version Packages PR first so the publish lock
lists the names. From its checkout, a maintainer with npm publish access to the
scope can run `bun run tegami npm pretrust --dry-run` to see what needs setup.
Run `bun run tegami npm pretrust` in an attended terminal to create the empty
placeholder packages and register their trusted publishers before merging the
release PR. npm may prompt for two-factor authentication. Run the release
within two days of configuring trust.

This repository is public, so npm attaches provenance attestations to trusted
publishes. Current trusted CI publishes (`0.2.0`+) carry provenance; attended
local `0.1.1` tarballs have none.

The public packages version independently:

| Package               | Release group  |
| --------------------- | -------------- |
| `@samva/ai-sdk`       | `ai-sdk`       |
| `@samva/better-auth`  | `better-auth`  |
| `@samva/chat-adapter` | `chat-adapter` |
| `@samva/email-sdk`    | `email-sdk`    |
| `@samva/eve`          | `eve`          |

Pull requests that add Tegami changelog files get a release plan comment from
the split `release-plan.yml` / `release-plan-comment.yml` workflows.

## Queue a change

Run `bun run tegami` to create a pending file under `.tegami/`, or write one as
`YYYY-MM-DD-{hash}.md`:

```md
---
packages:
  "@samva/email-sdk": patch
---

## Preserve Email SDK metadata

The adapter now forwards normalized metadata to Samva.
```

Use a package name or `group:<release group>` from the table as the package key,
with a `patch`, `minor`, or `major` bump.
Commit the pending changelog with the user-visible change it describes. Do not
edit package `CHANGELOG.md` files or `.tegami/publish-lock.yaml` directly.
After the changelog reaches `main`, Actions opens the Version Packages pull
request.

## Version Packages pull request

Review the generated version bump, changelog aggregation, lockfile, and
`.tegami/publish-lock.yaml`. Merge it in the GitHub UI (or with a
non-`GITHUB_TOKEN` actor). Merging triggers `publish.yml`, which publishes and
creates GitHub Releases. CI on the version PR and the publish hook run
`bun run scripts/check-example-installs.mts` against the versioned manifests.
Each standalone example must allow the version being released and use its
adapter's Samva peer range. Workspace overrides can mask stale versions.

Before publishing, `beforePublishAll` runs `bun run release:packages:check`: it
builds each canonical package root twice and requires the packed tarballs to be
byte-identical across both clean builds. Each tarball must carry `README.md`,
`LICENSE`, and `AGENTS.md`, must not include `.map`, `src/`, or `scripts/` files
or an embedded checkout path, must resolve every dependency to a public
registry range, and must declare public MIT `license` and `repository`
metadata. The audit checks each packed adapter's Samva peer range against
`samva@latest` on npm. If a new SDK minor is pending, test the adapters against
its packed candidate first. After the SDK publishes, refresh the lockfile and
run `bun run release:check` before releasing the adapters.

## Verify a publish

```sh
gh run list --workflow=publish.yml --limit 5
gh run list --workflow=prepare-release.yml --limit 5
npm view @samva/better-auth version dist-tags --json
npm view @samva/email-sdk version dist-tags --json
gh release list --limit 10
```

If a publish job fails partway through, fix the cause and re-run the same
workflow. The publish lock makes retries safe.

## Emergency local publish

Use laptop publish only when Actions cannot. From a clean, current `main` with
npm 2FA:

```sh
npm whoami
GH_TOKEN="$(gh auth token)" bun run release:publish
```

Restore CI as the default path after that emergency succeeds.
