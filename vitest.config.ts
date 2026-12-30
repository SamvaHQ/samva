import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    passWithNoTests: true,
    include: [
      "scripts/**/*.test.ts",
      "packages/**/tests/**/*.{test,spec}.ts",
      "examples/**/*.{test,spec}.{ts,tsx}",
      "plugins/**/tests/**/*.{test,spec}.ts",
    ],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.turbo/**",
      "**/coverage/**",
      // Outside the workspace, with its own install. The `openclaw plugin` CI job runs it.
      "plugins/openclaw/**",
    ],
    coverage: {
      enabled: false,
      provider: "v8",
      reportsDirectory: "./coverage",
      include: ["packages/**/src/**"],
    },
  },
});
