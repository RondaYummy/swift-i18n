import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.e2e.js",
  outputDir: ".results",
  forbidOnly: !!process.env.CI,
  // `E2E_CHANNEL=msedge` uses an installed browser instead of the one of Playwright
  use: { channel: process.env.E2E_CHANNEL, locale: "en-US" },
  webServer: {
    command: "node serve.mjs",
    // The last server that starts
    url: "http://localhost:4303",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
