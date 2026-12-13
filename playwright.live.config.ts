import { defineConfig, devices } from "@playwright/test";

// Live (deployed) UI automation. Separate from playwright.config.ts so `npm run test:e2e` never touches a real server.
// Needs QA_ADMIN_EMAIL and QA_ADMIN_PIN (an Admin of a TEST tenant) in the environment. See e2e-live/README.md.
export default defineConfig({
  testDir: "./e2e-live",
  testIgnore: "**/modules/**", // per-module scripts have their own config (playwright.modules.config.ts)
  // Own output folder: the default test-results/ is shared with the normal e2e run and gets wiped by it.
  outputDir: "./qa-report/live-results",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "qa-report/live-playwright.json" }]],
  use: {
    baseURL: process.env.QA_BASE_URL ?? "https://meettomanage.cloud",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // Phones: run with --project=mobile (portals must be usable on a 412px screen).
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
