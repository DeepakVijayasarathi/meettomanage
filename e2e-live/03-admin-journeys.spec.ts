import { expect, test, type Page } from "@playwright/test";
import { RUN_ID as RUN, expectClean, loadState, login, loginAdmin, qaEmail, saveState, skipTour, watch } from "./helpers";

test.describe.configure({ mode: "default" });

// QA_ENTITY_SUFFIX lets a re-run create fresh records instead of colliding with the previous attempt's.
const RUN_ID = `${RUN}${process.env.QA_ENTITY_SUFFIX ?? ""}`;
const DEPT = `QA-TEST Dept ${RUN_ID}`;
const COURSE = `QA-TEST Course ${RUN_ID}`;
const PLAN = `QA-TEST Plan ${RUN_ID}`;
const BATCH = `QA-TEST Batch ${RUN_ID}`;

const note = (key: string, value: string) => { const s = loadState() as unknown as Record<string, unknown>; s[key] = value; saveState(s as never); };

async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await skipTour(page);
  await page.waitForTimeout(1500);
}
/** Radix Select: open the trigger that belongs to a label, then choose an option by (partial) text. */
async function choose(page: Page, scope: ReturnType<Page["getByRole"]>, label: RegExp | string, option: RegExp | string) {
  await scope.getByLabel(label).first().click();
  await page.getByRole("option", { name: option }).first().click();
}
/** Rows currently visible with exactly this text (the layout also renders hidden copies for other breakpoints). */
const visibleRows = (page: Page, text: string) => page.getByText(text, { exact: true }).locator("visible=true");
async function searchList(page: Page, text: string) {
  const box = page.getByPlaceholder(/search/i).first();
  if (await box.count()) { await box.fill(text); await page.waitForTimeout(900); }
}

test("department: required name, create, then appears in the list; duplicate is rejected", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page); await loginAdmin(page); await open(page, "/admin/departments");
  await page.getByRole("button", { name: "Add Department" }).click();
  let d = page.getByRole("dialog");
  await expect(d.getByRole("button", { name: "Add department" }), "empty name must not be submittable").toBeDisabled();
  await d.getByLabel(/Name/).fill(DEPT);
  await d.getByRole("button", { name: "Add department" }).click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  // The list is paginated (8 per page, alphabetical), so look the new row up through the search box like a user would.
  await searchList(page, DEPT);
  await expect(visibleRows(page, DEPT)).toHaveCount(1);
  note("dept", DEPT);

  await page.getByRole("button", { name: "Add Department" }).click();
  d = page.getByRole("dialog");
  await d.getByLabel(/Name/).fill(DEPT);
  await d.getByRole("button", { name: "Add department" }).click();
  await page.waitForTimeout(2500);
  const stillOpen = await d.isVisible().catch(() => false);
  if (stillOpen) await d.getByRole("button", { name: "Cancel" }).click();
  await searchList(page, DEPT);
  const copies = await visibleRows(page, DEPT).count();
  expect(stillOpen || copies <= 1, `duplicate department "${DEPT}" was created twice (${copies} rows)`).toBe(true);
  expectClean(issues, testInfo);
});

test("course: validation (negative price, zero duration) then create in the new department", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page); await loginAdmin(page); await open(page, "/admin/courses");
  await page.getByRole("button", { name: "Create Course" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel(/Course name/).fill(`${COURSE} bad`);
  await d.getByLabel(/Category/).fill("QA");
  await choose(page, d, /Department/, DEPT);
  await d.getByLabel(/Duration/).fill("0");
  await d.getByLabel(/Price/).fill("-500");
  await d.getByRole("button", { name: "Create Course" }).click();
  await page.waitForTimeout(2500);
  expect(await d.isVisible(), "a course with price -500 and duration 0 must be rejected").toBe(true);

  await d.getByLabel(/Course name/).fill(COURSE);
  await d.getByLabel(/Duration/).fill("30");
  await d.getByLabel(/Price/).fill("999");
  await d.getByRole("button", { name: "Create Course" }).click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  await searchList(page, COURSE);
  await expect(visibleRows(page, COURSE)).toHaveCount(1);
  note("course", COURSE);
  expectClean(issues, testInfo);
});

test("package plan: create a plan linked to the course", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page); await loginAdmin(page); await open(page, "/admin/packages");
  await page.getByRole("button", { name: "New plan" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel(/Plan name/).fill(PLAN);
  await choose(page, d, /Course/, COURSE);
  await d.getByLabel(/Price/).fill("500");
  await d.getByRole("button", { name: "Create plan" }).click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  await searchList(page, PLAN);
  await expect(visibleRows(page, PLAN)).toHaveCount(1);
  note("plan", PLAN);
  expectClean(issues, testInfo);
});

test("batch: create a batch with the QA teacher, then schedule a session and see it listed", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  const teacher = loadState().users.find((u) => u.key === "teacher")!;
  await loginAdmin(page); await open(page, "/admin/batches");
  await page.getByRole("button", { name: "New Batch" }).click();
  let d = page.getByRole("dialog");
  await d.getByLabel(/Batch name/).fill(BATCH);
  await choose(page, d, /Course/, COURSE);
  await choose(page, d, /Teacher \*/, teacher.name);
  await d.getByLabel(/Capacity/).fill("3");
  await d.getByRole("button", { name: /Create/ }).last().click();
  await expect(d).toBeHidden({ timeout: 20_000 });
  await searchList(page, BATCH);
  await expect(visibleRows(page, BATCH)).toHaveCount(1);
  note("batch", BATCH);

  await open(page, "/admin/sessions");
  // A different hour per run so re-runs never collide with a class scheduled by an earlier attempt.
  const hour = String(8 + (Math.floor(Date.now() / 60_000) % 12)).padStart(2, "0");
  const tomorrow = new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10);
  const schedule = async () => {
    await page.getByRole("button", { name: "Schedule Session" }).click();
    const dlg = page.getByRole("dialog");
    await choose(page, dlg, /Batch/, BATCH);
    await choose(page, dlg, /Teacher/, teacher.name);
    await dlg.getByLabel(/Date/).fill(tomorrow);
    await dlg.getByLabel(/Start time/).fill(`${hour}:00`);
    await dlg.getByRole("button", { name: "Schedule" }).click();
    await page.waitForTimeout(3000);
    return dlg;
  };
  d = await schedule();
  expect(await d.isVisible(), `session was not scheduled: ${(await d.locator("p.text-destructive").allInnerTexts()).join(" ")}`).toBe(false);
  note("sessionAt", `${tomorrow} ${hour}:00`);

  // The same teacher cannot be booked twice at the same time.
  d = await schedule();
  await expect(d.locator("p.text-destructive")).toContainText(/already has a session/i);
  await d.getByRole("button", { name: "Cancel" }).click();
  expectClean(issues, testInfo);
});

test("cross-portal: the QA teacher sees the class the admin just scheduled", { tag: "@uat" }, async ({ page }, testInfo) => {
  const issues = watch(page);
  const state = loadState() as unknown as { sessionAt?: string; batch?: string; users: { key: string; email: string; pin?: string }[] };
  const teacher = state.users.find((u) => u.key === "teacher")!;
  expect(state.batch, "run the batch test first").toBeTruthy();
  await login(page, teacher.email, teacher.pin!);
  await open(page, "/teacher/classes");
  await page.waitForTimeout(2500);
  const body = (await page.innerText("body")).replace(/\s+/g, " ");
  expect(body, `teacher's "My Classes" should list batch ${state.batch}`).toContain(state.batch!);
  expectClean(issues, testInfo);
});

test("user form validation: duplicate email, bad email, empty name, and an XSS-looking name stays inert", { tag: "@regression" }, async ({ page }, testInfo) => {
  const issues = watch(page); await loginAdmin(page); await open(page, "/admin/users");
  const add = async (name: string, email: string) => {
    await page.getByRole("button", { name: "Add User" }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel(/Full name/).fill(name);
    await d.getByLabel(/Email/).fill(email);
    await d.getByRole("button", { name: "Create User" }).click();
    await page.waitForTimeout(2500);
    return d;
  };
  let d = await add("QA-TEST Dup", qaEmail("parent"));
  await expect(d.locator("p.text-destructive")).toContainText(/already exists/i);
  await d.getByRole("button", { name: "Cancel" }).click();

  d = await add("QA-TEST BadEmail", "not-an-email");
  expect(await d.isVisible(), "an invalid email must be rejected").toBe(true);
  await d.getByRole("button", { name: "Cancel" }).click();

  d = await add("   ", `qa-test-blank-${RUN_ID}@example.com`);
  expect(await d.isVisible(), "a blank name must be rejected").toBe(true);
  await d.getByRole("button", { name: "Cancel" }).click();

  const xssName = `QA-TEST <img src=x onerror="window.__qaxss=1"> ${RUN_ID}`;
  d = await add(xssName, `qa-test-xss-${RUN_ID}@example.com`);
  if (await d.isVisible().catch(() => false)) await d.getByRole("button", { name: "Cancel" }).click();
  await open(page, "/admin/users");
  await page.getByPlaceholder(/search/i).first().fill(`qa-test-xss-${RUN_ID}`);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { __qaxss?: number }).__qaxss), "script in a user name must never execute").toBeUndefined();
  expect(await page.locator("main img[src='x']").count(), "name must be rendered as text, not HTML").toBe(0);
  note("xssEmail", `qa-test-xss-${RUN_ID}@example.com`);
  expectClean(issues, testInfo);
});
