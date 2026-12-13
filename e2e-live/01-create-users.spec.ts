import { expect, test } from "@playwright/test";
import { ROLES, loadState, loginAdmin, qaEmail, qaName, saveState, skipTour, watch, expectClean } from "./helpers";

test.describe.configure({ mode: "serial" });

test("admin creates one QA user for every portal role through the UI", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  const state = loadState();
  await loginAdmin(page);

  for (const role of ROLES) {
    await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
    await skipTour(page);
    await page.getByRole("button", { name: "Add User" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Full name/).fill(qaName(role.key));
    await dialog.getByLabel(/Email/).fill(qaEmail(role.key));
    await dialog.getByLabel("Phone").fill("");
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: role.option, exact: true }).click();
    if (role.key === "teacher") {
      const dept = dialog.getByRole("combobox").nth(1);
      if (await dept.isVisible().catch(() => false)) { await dept.click(); await page.getByRole("option").first().click(); }
    }
    await dialog.getByRole("button", { name: "Create User" }).click();
    // success either closes the dialog or shows credentials; an inline error keeps it open with red text
    const err = dialog.locator("p.text-destructive").first();
    await Promise.race([dialog.waitFor({ state: "hidden", timeout: 30_000 }), err.waitFor({ timeout: 30_000 })]).catch(() => undefined);
    if (await dialog.isVisible().catch(() => false)) {
      const text = (await dialog.innerText()).replace(/\s+/g, " ");
      // Some roles may require extra fields; record and surface instead of silently skipping.
      throw new Error(`Creating ${role.option} failed or needs more input. Dialog: ${text.slice(0, 300)}`);
    }
    state.users = state.users.filter((u) => u.key !== role.key);
    state.users.push({ key: role.key, role: role.option, name: qaName(role.key), email: qaEmail(role.key), landing: role.nav });
    saveState(state);
  }
  expect(state.users).toHaveLength(ROLES.length);
  expectClean(issues, testInfo);
});
