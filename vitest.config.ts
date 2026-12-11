import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts", "packages/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
  },
  resolve: {
    alias: {
      "@spread/shared": path.resolve(__dirname, "packages/shared/src"),
      "@spread/ui": path.resolve(__dirname, "packages/ui/src"),
    },
  },
});
