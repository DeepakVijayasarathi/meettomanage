import { expect, test } from "@playwright/test";
import { expectClean, watch } from "./helpers";

// Public (signed-out) pages of the marketing site and the demo-booking funnel must load cleanly.
const PAGES = ["/", "/login", "/pricing", "/store", "/forgot-pin", "/privacy", "/terms", "/demo", "/signup", "/get-started", "/status", "/blog", "/docs", "/security", "/careers", "/customers", "/compare", "/testimonials", "/enterprise", "/policy", "/pricing-calculator", "/free-games", "/resources", "/portal-select", "/demo-login", "/reset-pin"]; const _UNUSED = ["/", "/login", "/pricing", "/store", "/forgot-pin", "/privacy", "/terms"];

test("public pages load without errors and without horizontal overflow", { tag: "@smoke" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  const bad: string[] = [];
  for (const p of PAGES) {
    const r = await page.goto(p, { waitUntil: "domcontentloaded" });
    let body = "";
    for (let i = 0; i < 40 && body.length < 40; i++) { await page.waitForTimeout(250); body = (await page.locator("body").innerText()).trim(); }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    if (!r || r.status() >= 400) bad.push(`${p}: HTTP ${r?.status()}`);
    else if (body.length < 40) bad.push(`${p}: blank`);
    else if (/something went wrong|unexpected error|page not found|404/i.test(body)) bad.push(`${p}: error/404 screen`);
    if (overflow) bad.push(`${p}: horizontal overflow`);
  }
  console.log("PUBLIC-ISSUES", JSON.stringify(bad));
  expect(bad, bad.join("\n")).toEqual([]);
  expectClean(issues, testInfo);
});
