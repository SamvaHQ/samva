#!/usr/bin/env bun

/**
 * CI and local release config for Samva integration packages.
 *
 * Tegami owns changelogs, version pull requests, npm registry preflight,
 * dependency ordering, publication, Git tags, and GitHub Releases. Repository
 * checks still build and audit the canonical workspace package roots before a
 * publish can start.
 */

import { tegami, type TegamiPlugin } from "tegami";
import { runCli } from "tegami/cli";
import { github } from "tegami/plugins/github";

import { checkExampleInstalls } from "./check-example-installs.mts";

const REPOSITORY = "SamvaHQ/samva";
const publicNames = new Set([
  "@samva/ai-sdk",
  "@samva/better-auth",
  "@samva/chat-adapter",
  "@samva/email-sdk",
  "@samva/eve",
]);

const releaseChecks = (): TegamiPlugin => ({
  name: "samva-release-checks",
  enforce: "pre",
  // Tegami also runs preflight on the old lock while drafting new versions.
  // Only a publish or its dry run has the versioned adapter manifests.
  async beforePublishAll({ plan }) {
    const shouldPublish = [...plan.packages.entries()].some(
      ([id, packagePlan]) =>
        publicNames.has(this.graph.get(id)?.name ?? "") &&
        packagePlan.preflight?.shouldPublish === true,
    );
    if (!shouldPublish) return;
    checkExampleInstalls(this.cwd);

    if (plan.options.dryRun) {
      console.log("[dry-run] would build and audit the public integration package roots");
      return;
    }

    const child = Bun.spawn(["bun", "run", "release:packages:check"], {
      cwd: this.cwd,
      stdout: "inherit",
      stderr: "inherit",
    });
    if ((await child.exited) !== 0) {
      throw new Error("Public integration package audit failed");
    }
  },
});

const paper = tegami({
  ignore: ["@samva/workspace", /^@samva-examples\//],
  npm: {
    client: "bun",
    updateLockFile: true,
    trustedPublish: {
      provider: "github",
      workflow: "publish.yml",
    },
    bumpDep: ({ dependent, kind }) => {
      if (!publicNames.has(dependent.name)) return false;
      // Peer ranges are declared, not rewritten: a peer bump is a decision for
      // the affected package's own changelog, matching the platform repo.
      switch (kind) {
        case "dependencies":
        case "optionalDependencies":
          return "patch";
        default:
          return false;
      }
    },
  },
  groups: {
    "ai-sdk": { syncBump: true, syncGitTag: true },
    "chat-adapter": { syncBump: true, syncGitTag: true },
    eve: { syncBump: true, syncGitTag: true },
    "better-auth": { syncBump: true, syncGitTag: true },
    "email-sdk": { syncBump: true, syncGitTag: true },
  },
  packages: {
    "@samva/ai-sdk": { group: "ai-sdk" },
    "@samva/chat-adapter": { group: "chat-adapter" },
    "@samva/eve": { group: "eve" },
    "@samva/better-auth": { group: "better-auth" },
    "@samva/email-sdk": { group: "email-sdk" },
  },
  plugins: [
    github({
      repo: REPOSITORY,
      pushTags: true,
      versionPr: {
        branch: "tegami/version-packages",
        base: "main",
        forceCreate: false,
        create() {
          return { title: "chore(release): prepare integration packages" };
        },
      },
      release: {
        create({ tag }) {
          return { title: tag };
        },
      },
    }),
    releaseChecks(),
  ],
});

await runCli(paper);
