import { defineConfig, devices } from "@playwright/test";

const tenantIntegration = Boolean(process.env.E2E_TENANT_API_ORIGIN);
const port = tenantIntegration ? 4175 : 4174;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 2,
  reporter: [
    [process.env.CI ? "line" : "list"],
    ["html", { open: "never" }],
    ...(process.env.TEST_DASHBOARD_RESULT_JSON ? [
      ["json", { outputFile: process.env.TEST_DASHBOARD_RESULT_JSON }] as ["json", { outputFile: string }],
    ] : []),
  ],
  use: {
    baseURL: origin,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    env: {
      NODE_OPTIONS: "--use-system-ca",
      VITE_API_BASE_URL: tenantIntegration ? "/__api" : origin,
      VITE_HUB_TRANSPORT: "",
    },
    url: origin,
    reuseExistingServer: !tenantIntegration && !process.env.CI,
    timeout: 120_000,
  },
});
