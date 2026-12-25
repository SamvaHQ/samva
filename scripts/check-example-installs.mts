import { readFileSync } from "node:fs";
import { join } from "node:path";

// Check after versioning. Until then examples may target the next release,
// and the root workspace overrides hide incompatible standalone ranges.
export function checkExampleInstalls(root: string): void {
  const adapters = new Map<string, { version: string; sdk: string }>();
  for (const path of new Bun.Glob("packages/*/package.json").scanSync({ cwd: root })) {
    const { name, version, peerDependencies } = JSON.parse(readFileSync(join(root, path), "utf8"));
    adapters.set(name, { version, sdk: peerDependencies.samva });
  }
  for (const path of new Bun.Glob("examples/*/package.json").scanSync({ cwd: root })) {
    const { dependencies } = JSON.parse(readFileSync(join(root, path), "utf8"));
    for (const [name, { version, sdk }] of adapters) {
      const range = dependencies?.[name];
      if (range === undefined) continue;
      if (!Bun.semver.satisfies(version, range)) {
        throw new Error(`${path} requests ${name}@${range}, which excludes the release ${version}`);
      }
      if (dependencies.samva !== sdk) {
        throw new Error(`${path} must use samva@${sdk} alongside ${name}@${version}`);
      }
    }
  }
}

if (import.meta.main) checkExampleInstalls(process.cwd());
