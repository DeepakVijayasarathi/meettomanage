import { expect, test } from "@playwright/test";
import { ADMIN, loginAdmin, expectClean, watch } from "./helpers";

// Level 1 — SMOKE: is the product alive? Fast (about a minute), read-only, no data created.
const API = `https://api.meettomanage.cloud/t/${process.env.QA_TENANT ?? "test"}/api`;

test("API is reachable and protected endpoints refuse anonymous callers", { tag: "@smoke" }, async ({ request }) => {
  const health = await request.get("https://api.meettomanage.cloud/health");
  expect(health.status()).toBe(200);
  for (const p of ["users", "invoices", "batches", "parent-portal/invoices"]) {
    const r = await request.get(`${API}/${p}`);
    expect([401, 403], `${p} must not be public`).toContain(r.status());
  }
});

test("sign-in page renders the form", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Email or Mobile Number")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("PIN", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Sign In/i })).toBeVisible();
});

test("a wrong PIN is refused with a visible message", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email or Mobile Number").fill("qa-test-nobody@example.com");
  await page.getByLabel("PIN", { exact: true }).fill("0000");
  await page.getByRole("button", { name: /Sign In/i }).click();
  await expect(page.locator("[role=alert], [role=status], .text-destructive").first()).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/login/);
});

test("admin signs in and the dashboard and core lists open", { tag: "@smoke" }, async ({ page }, testInfo) => {
  expect(ADMIN.email, "QA_ADMIN_EMAIL is required").toBeTruthy();
  const issues = watch(page);
  await loginAdmin(page);
  for (const path of ["/admin", "/admin/users", "/admin/batches", "/admin/billing"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page, `${path} stays signed in`).not.toHaveURL(/\/login/);
    await expect.poll(async () => (await page.locator("body").innerText()).trim().length, { message: `${path} renders content`, timeout: 20_000 }).toBeGreaterThan(120);
    await expect(page.getByText(/something went wrong|unexpected error|page not found/i)).toHaveCount(0);
  }
  expectClean(issues, testInfo);
});
