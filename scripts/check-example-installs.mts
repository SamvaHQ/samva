import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

// Bun links direct dependencies into each example. A compiler on the repository
// PATH can hide a missing dependency until a reader copies the example out.
function checkLocalTools(directory: string, scripts: Record<string, string>): void {
  const config = join(directory, "tsconfig.json");
  if (
    existsSync(config) &&
    Bun.JSONC.parse(readFileSync(config, "utf8")).extends?.startsWith("../")
  ) {
    throw new Error(`${config} must work without the repository tsconfig`);
  }
  for (const script of Object.values(scripts)) {
    // Example scripts use simple commands, optional environment assignments and &&.
    for (const command of script.split("&&")) {
      const bin = command
        .trim()
        .split(/\s+/)
        .find((part) => !/^\w+=/.test(part));
      if (!bin || ["bun", "node", "deno"].includes(bin)) continue;
      if (!existsSync(join(directory, "node_modules", ".bin", bin))) {
        throw new Error(`${directory} needs a local dependency that provides ${bin}`);
      }
    }
  }
}

// Check after versioning. Until then examples may target the next release,
// and the root workspace overrides hide incompatible standalone ranges.
export function checkExampleInstalls(root: string): void {
  const adapters = new Map<string, { version: string; sdk: string }>();
  for (const path of new Bun.Glob("packages/*/package.json").scanSync({ cwd: root })) {
    const { name, version, peerDependencies } = JSON.parse(readFileSync(join(root, path), "utf8"));
    adapters.set(name, { version, sdk: peerDependencies.samva });
  }
  for (const path of new Bun.Glob("examples/*/package.json").scanSync({ cwd: root })) {
    const manifest = join(root, path);
    const { dependencies, scripts } = JSON.parse(readFileSync(manifest, "utf8"));
    checkLocalTools(dirname(manifest), scripts);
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
