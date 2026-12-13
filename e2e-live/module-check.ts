import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ADMIN, login, skipTour, watch } from "./helpers";

/** Which QA user signs in for each portal: admin uses QA_ADMIN_*; the others QA_<ROLE>_EMAIL/PIN, else the user the live suite created. */
const ROLE_KEY: Record<string, string> = { admin: "admin", teacher: "teacher", parent: "parent", student: "parent", admission: "admission", subadmin: "prm", coordinator: "coordinator", management: "management", executive: "founder" };

function credentials(portal: string): { id: string; pin: string } | null {
  const key = ROLE_KEY[portal];
  if (key === "admin") return ADMIN.email && ADMIN.pin ? { id: ADMIN.email, pin: ADMIN.pin } : null;
  const env = (n: string) => process.env[`QA_${key.toUpperCase()}_${n}`];
  if (env("EMAIL") && env("PIN")) return { id: env("EMAIL")!, pin: env("PIN")! };
  const file = join(process.cwd(), "qa-report", "live-state.json");
  if (existsSync(file)) {
    const u = (JSON.parse(readFileSync(file, "utf8")) as { users?: { key: string; email: string; pin?: string }[] }).users?.find((x) => x.key === key);
    if (u?.pin) return { id: u.email, pin: u.pin };
  }
  return null;
}

export interface ModuleSpec { portal: string; name: string; path: string }

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
const errorScreen = /something went wrong|unexpected error|page not found|not authorized|access denied/i;

/**
 * One module, read-only: it opens, renders a heading and content, throws no errors, makes no failing API calls, fits a phone
 * screen, and its primary controls (search box, tabs, Add/New/Create dialog) respond. Nothing is ever saved.
 */
export function moduleTest(m: ModuleSpec) {
  test.describe(`${m.portal} · ${m.name}`, () => {
    test(`${m.name} module opens, renders, responds and fits a phone`, { tag: "@regression" }, async ({ page }, testInfo: TestInfo) => {
      const creds = credentials(m.portal);
      test.skip(!creds, `No ${m.portal} QA user available (set QA_${ROLE_KEY[m.portal].toUpperCase()}_EMAIL/PIN or run the live suite 01–02 first).`);
      const issues = watch(page);
      await login(page, creds!.id, creds!.pin);
      await page.goto(m.path, { waitUntil: "domcontentloaded" });
      await skipTour(page);

      let body = "";
      for (let i = 0; i < 60 && body.length < 120; i++) { await page.waitForTimeout(250); body = (await page.locator("body").innerText()).trim(); }
      const problems: string[] = [];
      if (/\/login/.test(new URL(page.url()).pathname)) problems.push("bounced to the sign-in page");
      if (body.length < 120) problems.push("blank page");
      if (errorScreen.test(body)) problems.push("error screen shown");
      if (!(await page.locator("h1, h2").first().isVisible().catch(() => false))) problems.push("no heading");
      if (await overflows(page)) problems.push("horizontal overflow on desktop");

      // Controls respond (never submit anything).
      const search = page.getByPlaceholder(/search/i).first();
      if (await search.isVisible().catch(() => false)) {
        await search.fill("qa-test-zzz"); await page.waitForTimeout(500); await search.fill("");
      }
      for (const tab of (await page.getByRole("tab").all()).slice(0, 8)) {
        if (!(await tab.isVisible().catch(() => false))) continue;
        await tab.click().catch(() => undefined); await page.waitForTimeout(300);
        if (errorScreen.test(await page.locator("body").innerText())) problems.push(`error screen after opening tab "${(await tab.innerText()).trim()}"`);
      }
      const add = page.getByRole("button", { name: /^(add|new|create|invite|schedule)\b/i }).first();
      if (await add.isVisible().catch(() => false) && await add.isEnabled().catch(() => false)) {
        const before = page.url();
        await add.click().catch(() => undefined);
        await page.waitForTimeout(600);
        if (page.url() !== before) await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => undefined);
        else if (await page.getByRole("dialog").count()) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
      }

      // Phone width: the same page must not scroll sideways.
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto(m.path, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1200);
      if (await overflows(page)) problems.push("horizontal overflow on a 390px phone");

      problems.push(...issues);
      await testInfo.attach("module", { body: `${m.portal} ${m.path}`, contentType: "text/plain" });
      expect(problems, `${m.portal} / ${m.name} (${m.path})`).toEqual([]);
    });
  });
}
