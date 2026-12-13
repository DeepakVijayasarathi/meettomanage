import { expect, type Page, type TestInfo } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const STATE_FILE = join(process.cwd(), "qa-report", "live-state.json");

/**
 * One id per QA run, shared by every spec file and every restarted worker: taken from QA_RUN_ID, else from the state file
 * of the run in progress, else a fresh timestamp. (Playwright re-imports this module whenever it restarts a worker after
 * a failure, so a plain timestamp constant would change in the middle of a run.)
 */
export const RUN_ID: string = (() => {
  if (process.env.QA_RUN_ID) return process.env.QA_RUN_ID;
  if (existsSync(STATE_FILE)) { const id = (JSON.parse(readFileSync(STATE_FILE, "utf8")) as { runId?: string }).runId; if (id) return id; }
  return new Date().toISOString().replace(/\D/g, "").slice(4, 14); // MMDDHHmmss
})();

export const ADMIN = { email: process.env.QA_ADMIN_EMAIL ?? "", pin: process.env.QA_ADMIN_PIN ?? "" };

export interface QaUser { key: string; role: string; name: string; email: string; pin?: string; landing: string }
export interface LiveState { runId: string; users: QaUser[] }

export function loadState(): LiveState {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as LiveState;
  return { runId: RUN_ID, users: [] };
}
export function saveState(state: LiveState) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

/** Every role the Add User dialog offers (Student has no account of its own: it is a child of a parent). */
export const ROLES: { key: string; option: string; landing: RegExp; nav: string }[] = [
  { key: "parent", option: "Parent", landing: /\/parent/, nav: "/parent" },
  { key: "teacher", option: "Teacher", landing: /\/teacher/, nav: "/teacher" },
  { key: "admission", option: "Admission Team", landing: /\/admission/, nav: "/admission" },
  { key: "prm", option: "Parent Relationship Manager", landing: /\/subadmin/, nav: "/subadmin" },
  { key: "coordinator", option: "Coordinator", landing: /\/coordinator/, nav: "/coordinator" },
  { key: "founder", option: "Founder Dashboard", landing: /\/executive|\/founder/, nav: "/executive" },
  { key: "management", option: "Management", landing: /\/management/, nav: "/management" },
];

export const qaEmail = (key: string) => `qa-test-${key}-${RUN_ID}@example.com`; // example.com is never mailed by the API
export const qaName = (key: string) => `QA-TEST ${key[0].toUpperCase()}${key.slice(1)} ${RUN_ID}`;

export async function skipTour(page: Page) {
  await page.getByRole("button", { name: "Skip tour" }).click({ timeout: 4000 }).catch(() => undefined);
}

/** The app redirects client-side, so poll the URL instead of waiting for a navigation event. */
async function pollLeftLogin(page: Page, timeout: number) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (!/\/login(\/|$|\?)/.test(new URL(page.url()).pathname)) return true;
    await page.waitForTimeout(400);
  }
  return false;
}

const SESSION_DIR = join(process.cwd(), "qa-report");
const sessionFile = (id: string) => join(SESSION_DIR, `session-${id.replace(/\W/g, "_")}.json`);

/**
 * Signs in through the real login form. The resulting browser storage is cached for 40 minutes so a long run does not
 * hammer the production login rate limiter; a stale cache silently falls back to the form. Retries with the visible error.
 */
export async function login(page: Page, id: string, pin: string, opts: { fresh?: boolean } = {}) {
  const file = sessionFile(id);
  // The first-visit product tour would cover the page mid-test; mark it as already seen for every role.
  await page.addInitScript(() => {
    for (const r of ["admin", "teacher", "parent", "student", "subadmin", "admission", "coordinator", "management", "executive", "founder", "itadmin", "marketing", "prm"])
      try { localStorage.setItem(`m2m-tour-done:${r}`, "1"); } catch { /* ignore */ }
  });
  if (!opts.fresh && existsSync(file)) {
    const cached = JSON.parse(readFileSync(file, "utf8")) as { at: number; local: Record<string, string>; session: Record<string, string> };
    if (Date.now() - cached.at < 40 * 60_000) {
      await page.addInitScript((c) => {
        if (window.top !== window) return; // sandboxed preview frames (e.g. email template preview) have no storage
        try {
          for (const [k, v] of Object.entries(c.local)) localStorage.setItem(k, v);
          for (const [k, v] of Object.entries(c.session)) sessionStorage.setItem(k, v);
        } catch { /* storage unavailable */ }
      }, cached);
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      // A valid cached session redirects away from /login; an expired one shows the form. Wait for whichever happens first.
      const outcome = await Promise.race([
        pollLeftLogin(page, 15_000).then((left) => (left ? "in" : "timeout")),
        page.getByLabel("Email or Mobile Number").waitFor({ timeout: 15_000 }).then(() => "form", () => "timeout"),
      ]);
      if (outcome === "in" || (outcome !== "form" && !/\/login/.test(new URL(page.url()).pathname))) { await skipTour(page); return; }
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    }
  }
  let lastError = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1 || !/\/login/.test(new URL(page.url()).pathname)) await page.goto("/login", { waitUntil: "domcontentloaded" });
    // A still-valid session may redirect away from /login while we wait: that is a successful sign-in, not a missing form.
    const seen = await Promise.race([
      page.getByLabel("Email or Mobile Number").waitFor({ timeout: 30_000 }).then(() => "form", () => "none"),
      pollLeftLogin(page, 30_000).then((left) => (left ? "left" : "none")),
    ]);
    if (seen === "left") { await skipTour(page); return; }
    await page.getByLabel("Email or Mobile Number").fill(id);
    await page.getByLabel("PIN", { exact: true }).fill(pin);
    await page.getByRole("button", { name: /Sign In/i }).click();
    const ok = await pollLeftLogin(page, 30_000);
    if (ok) {
      const dump = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
      writeFileSync(file, JSON.stringify({ at: Date.now(), ...dump }));
      await skipTour(page);
      return;
    }
    lastError = (await page.locator("[role=alert], [role=status], .text-destructive").allInnerTexts()).join(" / ").slice(0, 200) || "no error text shown";
    await page.waitForTimeout(attempt * 15_000);
  }
  throw new Error(`Login as ${id} failed 3 times. Last visible message: ${lastError}`);
}

export const loginAdmin = (page: Page) => login(page, ADMIN.email, ADMIN.pin);


/** Collects what a real user would never see but a tester must: uncaught errors, console errors, failed API calls. */
export function watch(page: Page) {
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource: the server responded with a status of 4\d\d|Blocked script execution in 'about:srcdoc'/.test(m.text())) issues.push(`console: ${m.text().slice(0, 200)}`); });
  page.on("response", (r) => {
    const u = r.url();
    if (/\/api\//.test(u) && r.status() >= 500) issues.push(`HTTP ${r.status()} ${r.request().method()} ${new URL(u).pathname}`);
  });
  return issues;
}

/** Fail with every collected issue at once instead of stopping at the first. */
export function expectClean(issues: string[], testInfo?: TestInfo) {
  if (issues.length && testInfo) testInfo.annotations.push({ type: "issues", description: issues.join(" || ") });
  expect(issues, issues.join("\n")).toEqual([]);
}

export async function navLinks(page: Page, prefix: string): Promise<string[]> {
  await page.locator(`a[href^='${prefix}']`).first().waitFor({ timeout: 20_000 }).catch(() => undefined); // the menu renders after the shell loads
  const links = await page.$$eval(`a[href^='${prefix}']`, (as) => [...new Set(as.map((a) => a.getAttribute("href") as string))]);
  return links.filter((h) => !h.includes("generate=") && !h.includes("logout"));
}
