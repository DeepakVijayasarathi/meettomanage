import { defineConfig, devices } from "@playwright/test";

// One script per module (e2e-live/modules/*.spec.ts, generated from the menus). Same live-site rules as the other live config:
// needs QA_ADMIN_EMAIL / QA_ADMIN_PIN of a TEST tenant; non-admin portals use QA_<ROLE>_EMAIL/PIN or the users the live suite created.
// Read-only: nothing is ever saved.
export default defineConfig({
  testDir: "./e2e-live/modules",
  outputDir: "./qa-report/module-results",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "qa-report/modules-playwright.json" }]],
  use: { baseURL: process.env.QA_BASE_URL ?? "https://meettomanage.cloud", trace: "retain-on-failure", screenshot: "only-on-failure", actionTimeout: 20_000, navigationTimeout: 60_000 },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
});
