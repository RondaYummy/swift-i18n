import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary", "lcov"],
      include: ["src/**"],
      exclude: ["src/**/*.test.*", "src/types/**", "src/index.ts", "src/bin.ts", "src/flags.ts"],
    },
  },
});
