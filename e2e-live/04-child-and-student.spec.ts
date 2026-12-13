import { expect, test, type Page } from "@playwright/test";
import { RUN_ID, expectClean, login, loginAdmin, qaEmail, qaName, skipTour, watch } from "./helpers";

// Real case: a new parent signs in, adds a child through the enrollment form, the admin approves it, and the child is
// then visible in the parent's dashboard and the student portal (students have no separate account: /student is the
// parent's own login). Everything is prefixed QA-TEST and uses example.com addresses (never mailed).
test.describe.configure({ mode: "serial" });

const KEY = "kid";
const CHILD = `QA-TEST Child ${RUN_ID}`;
const parentEmail = qaEmail(KEY);
let pin = "";

async function chooseOption(page: Page, trigger: ReturnType<Page["locator"]>, name: string | RegExp) {
  await trigger.click();
  await page.getByRole("option", { name }).first().click();
}

test("admin creates a parent and reads the PIN", { tag: "@uat" }, async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/users", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await page.getByRole("button", { name: "Add User" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel(/Full name/).fill(qaName(KEY));
  await d.getByLabel(/Email/).fill(parentEmail);
  await d.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "Parent", exact: true }).click();
  await d.getByRole("button", { name: "Create User" }).click();
  await d.waitFor({ state: "hidden", timeout: 30_000 });

  await page.getByRole("tab", { name: "Parents" }).click();
  await page.getByPlaceholder(/search/i).first().fill(parentEmail);
  await page.waitForTimeout(1200);
  const row = page.locator("tr", { hasText: parentEmail });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: "Show PIN" }).click();
  await expect.poll(async () => /(\d)\s+(\d)\s+(\d)\s+(\d)\s*$/.test((await row.innerText()).trim()), { timeout: 15_000 }).toBe(true);
  pin = (await row.innerText()).trim().match(/(\d)\s+(\d)\s+(\d)\s+(\d)\s*$/)!.slice(1, 5).join("");
});

test("parent submits the add-child enrollment form (with validation)", { tag: "@uat" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  await login(page, parentEmail, pin, { fresh: true });
  await page.goto("/parent/add-child", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await expect(page.getByText("No children yet").or(page.getByText(/Enrolled children/))).toBeVisible();
  await page.goto("/parent/enrollment", { waitUntil: "domcontentloaded" });
  await skipTour(page);

  // Step 1 — validation first: empty Next must be blocked with messages
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Enter the student's full name.")).toBeVisible();
  await page.getByLabel(/Student's full name/).fill(CHILD);
  await page.getByLabel(/Date of birth/).fill("2030-01-01");
  await chooseOption(page, page.locator("#gender"), "Female");
  await page.getByLabel(/Grade \/ class/).fill("Grade 3");
  await page.getByLabel(/Current school/).fill("QA-TEST School");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/past|between 1 and 18/).first(), "future DOB must be rejected").toBeVisible();
  await page.getByLabel(/Date of birth/).fill("2017-05-10");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 2 — parent details, incl. validation of identical emergency number
  await page.getByLabel(/Parent \/ guardian name/).fill("QA-TEST Guardian");
  await chooseOption(page, page.locator("#relationship"), "Mother");
  await page.getByLabel(/Contact number/).fill("+91 98765 43210");
  await page.getByLabel(/Emergency contact name/).fill("QA-TEST Emergency");
  await page.getByLabel(/Emergency contact number/).fill("+91 98765 43210");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/different number/)).toBeVisible();
  await page.getByLabel(/Emergency contact number/).fill("+91 91234 56789");
  await page.getByRole("button", { name: "Next" }).click();

  // Step 3 — course, batch, schedule, consent
  await chooseOption(page, page.locator("#courseInterest"), /./);
  await page.getByRole("button", { name: "Next" }).click().catch(() => undefined); // not the last step's button; harmless if absent
  await page.getByRole("button", { name: "Group Batch" }).click();
  await page.getByRole("button", { name: /^2 days$|^1 day$/ }).first().click();
  const need = await page.getByText(/Choose exactly/).count();
  // pick preferred days: the day chips are buttons named Mon..Sun
  const wanted = (await page.getByRole("button", { name: /^1 day$/ }).getAttribute("aria-pressed")) === "true" ? 1 : 2;
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  let picked = 0;
  for (const d of days) {
    if (picked >= wanted) break;
    const b = page.getByRole("button", { name: d, exact: true });
    if (await b.count()) { await b.first().click(); picked++; }
  }
  for (const d of days.slice(0, 7)) {
    const sel = page.getByLabel(new RegExp(`preferred time on ${d}`, "i"));
    for (let i = 0; i < (await sel.count()); i++) { await sel.nth(i).click(); await page.getByRole("option").nth(i).click(); }
  }
  const tomorrow = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  await page.getByLabel(/Preferred start date/).fill(tomorrow);
  // submit without consent first
  await page.getByRole("button", { name: /Submit/ }).first().click();
  await expect(page.getByText(/give consent to submit/)).toBeVisible();
  await page.locator("#consent").click();
  await page.getByRole("button", { name: /Submit/ }).first().click();
  await expect(page.getByText(/submitted|under review|thank|received/i).first()).toBeVisible({ timeout: 30_000 });
  void need;
  expectClean(issues, testInfo);
});

test("admin sees the enrollment and approves it", { tag: "@uat" }, async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/enrollments", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await page.getByPlaceholder("Search by student name…").fill(CHILD);
  await page.waitForTimeout(1200);
  const row = page.locator("tr", { hasText: CHILD }).first();
  await expect(row, "submitted enrollment must reach the admin review list").toBeVisible();
  await row.click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText(/approved/i).first()).toBeVisible({ timeout: 30_000 });
});

test("parent sees the child, and the student portal opens", { tag: "@uat" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  await login(page, parentEmail, pin, { fresh: true });
  await page.goto("/parent", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  // the dashboard shows the child by first name only ("QA-TEST")
  await expect(page.getByRole("button", { name: /QA-TEST/ }).first(), "approved child on parent dashboard").toBeVisible({ timeout: 20_000 });
  const asksAgain = await page.getByText(/would like classes/).count();
  console.log(`SCHEDULE-PROMPT-AFTER-APPROVAL=${asksAgain}`);
  await page.goto("/student", { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await expect(page).toHaveURL(/\/student/);
  await expect(page.locator("main")).not.toBeEmpty();
  const links = await page.locator("nav a[href^='/student']").evaluateAll((as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!))]);
  expect(links.length, "student nav links").toBeGreaterThan(0);
  for (const href of links) {
    await page.goto(href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await expect(page, `${href} stayed signed in`).not.toHaveURL(/\/login/);
    await expect(page.getByText(/something went wrong|unexpected error/i), `${href} error screen`).toHaveCount(0);
  }
  expectClean(issues, testInfo);
});
