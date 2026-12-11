import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 30000,
  reporter: "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    // A locally installed Chrome; set PLAYWRIGHT_CHROME to override.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME ?? "/usr/bin/google-chrome" },
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1100, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 320, height: 800 } } },
  ],
});
