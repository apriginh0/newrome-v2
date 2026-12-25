import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/shared", "apps/server", "apps/web", "apps/desktop"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["packages/*/src/**", "apps/*/src/**"],
      exclude: ["**/*.test.{ts,tsx}", "**/test/**"],
      thresholds: {
        statements: 60,
        branches: 50,
        functions: 52,
        lines: 62,
      },
    },
  },
});
