import { expect, test, type Page } from "@playwright/test";
import { ROLES, expectClean, loadState, login, loginAdmin, navLinks, saveState, skipTour, watch } from "./helpers";

test.describe.configure({ mode: "default" });

const TAB: Record<string, string> = { parent: "Parents", teacher: "Teachers", admission: "Admission & Sub-admins", prm: "Admission & Sub-admins", coordinator: "Admission & Sub-admins", founder: "Admission & Sub-admins", management: "Admission & Sub-admins" };

async function readPin(page: Page, email: string, tab: string): Promise<string> {
  await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await page.getByRole("tab", { name: tab }).click();
  const search = page.getByPlaceholder(/search/i).first();
  if (await search.count()) { await search.fill(email); await page.waitForTimeout(1200); }
  const row = page.locator("tr", { hasText: email });
  await expect(row, `row for ${email} in tab ${tab}`).toHaveCount(1);
  await row.getByRole("button", { name: "Show PIN" }).click();
  await expect.poll(async () => /(\d)\s+(\d)\s+(\d)\s+(\d)\s*$/.test((await row.innerText()).trim()), { timeout: 15_000 }).toBe(true);
  const m = (await row.innerText()).trim().match(/(\d)\s+(\d)\s+(\d)\s+(\d)\s*$/)!;
  return m.slice(1, 5).join("");
}

test("admin can reveal each QA user's PIN", { tag: "@regression" }, async ({ page }) => {
  const state = loadState();
  expect(state.users.length, "run 01-create-users first").toBeGreaterThan(0);
  await loginAdmin(page);
  for (const u of state.users) {
    u.pin = await readPin(page, u.email, TAB[u.key]);
    expect(u.pin).toMatch(/^\d{4}$/);
  }
  saveState(state);
});

for (const role of ROLES) {
  test(`${role.option}: signs in, lands in the right portal and every menu page loads`, { tag: "@regression" }, async ({ page }, testInfo) => {
    const user = loadState().users.find((u) => u.key === role.key)!;
    expect(user?.pin, "PIN not collected").toBeTruthy();
    const issues = watch(page);
    await login(page, user.email, user.pin!);
    await expect(page, `landing for ${role.option}`).toHaveURL(role.landing, { timeout: 30_000 });
    const landed = new URL(page.url()).pathname.split("/").slice(0, 2).join("/");

    const links = await navLinks(page, landed);
    expect(links.length, `${role.option} should have menu links`).toBeGreaterThan(0);
    const problems: string[] = [];
    for (const href of links) {
      const before = issues.length;
      await page.goto(href, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1800);
      const body = (await page.innerText("body").catch(() => "")).replace(/\s+/g, " ");
      if (/something went wrong|unexpected error|page not found/i.test(body)) problems.push(`${href}: error screen`);
      if (new URL(page.url()).pathname.endsWith("/login")) problems.push(`${href}: bounced to login`);
      if (body.length < 120) problems.push(`${href}: blank page`);
      if (issues.length > before) problems.push(`${href}: ${issues.slice(before).join("; ")}`);
    }
    testInfo.annotations.push({ type: "pages", description: `${links.length} pages visited` });
    expect(problems, problems.join("\n")).toEqual([]);

    // Role isolation: no non-admin role may use the admin console, and parents/teachers must not reach the user directory API.
    // (GET /api/audit-logs is intentionally open to every signed-in user but scoped to their own actions, so it is not a probe.)
    await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    expect(new URL(page.url()).pathname, `${role.option} must not reach /admin/users`).not.toBe("/admin/users");
    if (role.key === "parent" || role.key === "teacher") {
      const status = await page.evaluate(async () => {
        const token = localStorage.getItem("trn.accessToken") ?? sessionStorage.getItem("trn.accessToken") ?? "";
        const tenant = localStorage.getItem("trn.tenantCode") ?? "test";
        const r = await fetch(`https://api.meettomanage.cloud/t/${tenant}/api/users`, { headers: { Authorization: `Bearer ${token}` } });
        return r.status;
      });
      expect([401, 403], `${role.option} calling the user directory API`).toContain(status);
    }
    expectClean(issues, testInfo);
  });
}
