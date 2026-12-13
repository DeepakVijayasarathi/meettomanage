import { expect, test, type Page } from "@playwright/test";
import type { ApiPayout, ApiPayoutApproval } from "../src/api/payouts";

test.use({ actionTimeout: 10_000 });
const tenant = "/t/academy-one";
const sessionId = "74e75a82-cdda-423f-a7c9-758aad8eed57";
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?(?:api|hubs)\//;
const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const startAt = `${date}T10:30:00.000Z`;
const endAt = `${date}T11:15:00.000Z`;
const session = {
  id: sessionId, batchId: "batch-1", batchName: "QA Phonics", teacherProfileId: "teacher-1",
  teacherName: "QA Teacher", type: "Regular", status: "Scheduled", meetingRoomId: "qa-room",
  scheduledStartAtUtc: startAt, scheduledEndAtUtc: endAt, summary: "Long vowels",
};

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function mockDefaults(page: Page, role: "Admin" | "Teacher" = "Admin") {
  await page.route(api, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (/\/api\/auth\/(me|login)$/.test(pathname)) {
      const portal = role.toLowerCase();
      const tenantCode = pathname.match(/\/t\/([^/]+)/)?.[1] ?? "academy-one";
      return route.fulfill({ json: {
        tenantCode, accessToken: "academy-operations-test", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: "qa-user", email: "qa@example.test", firstName: "QA", lastName: role,
          fullName: `QA ${role}`, role, status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: `/${portal}`,
      } });
    }
    if (pathname.endsWith("/api/menus/mine")) {
      const links = role === "Admin" ? [
        ["Sessions", "/admin/sessions"], ["Payout Approvals", "/admin/payout-approvals"],
      ] : [
        ["Attendance & Records", "/teacher/attendance"], ["My Payout", "/teacher/payout"],
      ];
      return route.fulfill({ json: links.map(([label, path], sortOrder) => ({
        id: path, portal: role.toLowerCase(), section: null, sectionOrder: 0,
        label, path, icon: "CalendarClock", sortOrder, isActive: true, requiredModule: null,
      })) });
    }
    return route.fulfill({ json: [] });
  });
}

async function seedSession(page: Page, role: "admin" | "teacher") {
  await page.addInitScript((portal) => {
    localStorage.setItem("trn.tenantCode", "academy-one");
    localStorage.setItem("trn.role", portal);
    localStorage.setItem("trn.homePath", `/${portal}`);
    localStorage.setItem("trn.accessToken", "academy-operations-test");
    localStorage.setItem("trn.timeZoneId", "UTC");
    localStorage.setItem(`m2m-tour-done:${portal}`, "1");
  }, role);
}

test("admin schedules a class from the menu, recovers from a conflict, then cancels it", async ({ page }) => {
  await mockDefaults(page);
  await seedSession(page, "admin");
  let record: Record<string, unknown> | undefined;
  const requests: unknown[] = [];
  await page.route("**/api/batches", (route) => route.fulfill({ json: [
    { id: "batch-1", name: "QA Phonics", courseName: "Phonics", teacherProfileId: "teacher-1", enrolledCount: 2 },
  ] }));
  await page.route("**/api/users/teachers", (route) => route.fulfill({ json: [
    { teacherProfileId: "teacher-1", fullName: "QA Teacher" },
  ] }));
  await page.route(/\/api\/sessions(?:\?.*)?$/, (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: record ? [record] : [] });
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) return route.fulfill({ status: 409, json: { detail: "The teacher already has a class at that time." } });
    record = { ...session };
    return route.fulfill({ status: 201, json: record });
  });
  let cancellation: unknown;
  await page.route(`**/api/sessions/${sessionId}/cancel`, (route) => {
    cancellation = route.request().postDataJSON();
    record = { ...session, status: "Cancelled", cancellationReason: "Teacher unavailable" };
    return route.fulfill({ json: record });
  });
  await page.goto(tenant + "/admin/departments");
  await page.getByRole("link", { name: "Sessions", exact: true }).click();
  await expect(page).toHaveURL(tenant + "/admin/sessions");
  await button(page, "Schedule Session").click();
  const dialog = page.getByRole("dialog", { name: "Schedule a session" });
  const submit = dialog.getByRole("button", { name: "Schedule", exact: true });
  await expect(submit).toBeDisabled();
  await dialog.getByRole("combobox", { name: "Batch" }).click();
  await page.getByRole("option", { name: /QA Phonics/ }).click();
  await expect(dialog.getByRole("combobox", { name: "Teacher" })).toHaveText("QA Teacher");
  await dialog.getByLabel("Date", { exact: true }).fill(date);
  await dialog.getByLabel(/^Start time/).fill("10:30");
  await dialog.getByLabel("Duration (min)").fill("0");
  await expect(submit).toBeDisabled();
  await dialog.getByLabel("Duration (min)").fill("45");
  await submit.click();
  await expect(dialog.getByText(/teacher already has a class/)).toBeVisible();
  await submit.click();
  await expect(dialog).toBeHidden();
  const payload = { batchId: "batch-1", teacherProfileId: "teacher-1", type: "Regular", scheduledStartAtUtc: startAt, scheduledEndAtUtc: endAt };
  expect(requests).toEqual([payload, payload]);
  const row = page.getByRole("row", { name: /QA Phonics/ });
  await expect(row.getByText("Scheduled", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Cancel", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Cancel this session?" });
  const cancel = confirmation.getByRole("button", { name: "Cancel Session", exact: true });
  await expect(cancel).toBeDisabled();
  await confirmation.getByLabel("Reason for cancelling").fill("Teacher unavailable");
  await cancel.click();
  await expect(row.getByText("Cancelled", { exact: true })).toBeVisible();
  expect(cancellation).toMatchObject({ reason: "Teacher unavailable" });
});

test("teacher opens attendance and reconciles the per-class payment with the monthly earnings screen", async ({ page }) => {
  await mockDefaults(page, "Teacher");
  await seedSession(page, "teacher");
  const today = new Date();
  const payout: ApiPayout = {
    id: "qa-payout", teacherProfileId: "teacher-1", teacherName: "QA Teacher",
    periodYear: today.getFullYear(), periodMonth: today.getMonth() + 1, status: "Pending",
    totalAmount: 550, finalizedAtUtc: null, emailSentAtUtc: null,
    items: [
      { id: "earning", classSessionId: sessionId, className: "QA Phonics", sessionDate: startAt,
        amount: 600, type: "SessionEarning", note: null, requiresReview: false, createdAtUtc: startAt },
      { id: "adjustment", classSessionId: sessionId, className: "QA Phonics", sessionDate: startAt,
        amount: -50, type: "Adjustment", note: "QA adjustment", requiresReview: false, createdAtUtc: startAt },
    ],
  };
  await page.route(/\/api\/sessions\/mine\?/, (route) => route.fulfill({ json: [{ ...session, status: "Completed" }] }));
  await page.route(`**/api/sessions/${sessionId}/attendance`, (route) => route.fulfill({ json: [
    { id: "a1", childId: "child-1", childName: "QA Present", participantType: "Student", status: "Present" },
    { id: "a2", childId: "child-2", childName: "QA Absent", participantType: "Student", status: "Absent" },
  ] }));
  await page.route("**/api/payouts/mine", (route) => route.fulfill({ json: [payout] }));
  await page.route(/\/api\/payouts\/mine\/summary\?/, (route) => route.fulfill({ json: {
    periodYear: payout.periodYear, periodMonth: payout.periodMonth, status: payout.status, totalAmount: 550,
    batches: [{ batchId: "batch-1", batchName: "QA Phonics", ratePerClass: 600, classesTaken: 1, totalEarned: 600 }],
    adjustments: [{ id: "adjustment", type: "Adjustment", amount: -50, note: "QA adjustment" }],
  } }));
  await page.goto(tenant + "/teacher/classes");
  await page.getByRole("link", { name: "Attendance & Records", exact: true }).click();
  const row = page.getByRole("row", { name: /QA Phonics/ });
  await expect(row.getByText("1/2 present", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "View summary" }).click();
  const summary = page.getByRole("dialog");
  await expect(summary.getByText("QA Present", { exact: true })).toBeVisible();
  await expect(summary.getByText("QA Absent", { exact: true })).toBeVisible();
  await expect(summary.getByText("Long vowels", { exact: true })).toBeVisible();
  await expect(summary.getByText(/₹\s*550/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "My Payout", exact: true }).click();
  await expect(page.getByRole("heading", { name: "My Earnings", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /QA Phonics/ })).toContainText(/₹\s*600/);
  await expect(page.getByRole("row", { name: /QA adjustment/ })).toContainText(/-₹\s*50/);
  await expect(page.getByRole("row", { name: /Total this month/ })).toContainText(/₹\s*550/);
});

test("admin reviews a short class, rejects an out-of-range amount, and approves a partial payout", async ({ page }) => {
  await mockDefaults(page);
  await seedSession(page, "admin");
  const row: ApiPayoutApproval = {
    itemId: "review-item", payoutId: "payout-1", payoutStatus: "Pending", classSessionId: sessionId,
    teacherName: "QA Teacher", className: "QA Phonics", studentNames: "QA Student",
    scheduledStartAtUtc: startAt, scheduledEndAtUtc: endAt, actualStartAtUtc: startAt,
    actualEndAtUtc: `${date}T11:00:00.000Z`, scheduledMinutes: 45, deliveredMinutes: 30,
    shortfallMinutes: 15, fullAmount: 600, proRatedAmount: 400, amount: 600,
    pending: true, decision: null, reviewedByName: null, reviewedAtUtc: null, note: null, createdAtUtc: startAt,
  };
  let posted: unknown;
  await page.route(/\/api\/payouts\/approvals\?/, (route) => {
    const pending = new URL(route.request().url()).searchParams.get("pending") === "true";
    return route.fulfill({ json: row.pending === pending ? [row] : [] });
  });
  await page.route("**/api/payouts/approvals/review-item/decide", (route) => {
    const payload = route.request().postDataJSON();
    posted = payload;
    Object.assign(row, { pending: false, decision: payload.decision, amount: payload.amount, note: payload.note });
    return route.fulfill({ json: row });
  });
  await page.goto(tenant + "/admin/sessions");
  await page.getByRole("link", { name: "Payout Approvals", exact: true }).click();
  await button(page, "Review").click();
  const review = page.getByRole("dialog", { name: "Decide payout" });
  const amount = review.getByLabel("Partial payout amount");
  await expect(amount).toHaveValue("400");
  await amount.fill("601");
  await review.getByRole("button", { name: "Approve partial" }).click();
  await expect(page.getByText("Enter a partial amount", { exact: true })).toBeVisible();
  expect(posted).toBeUndefined();
  await amount.fill("400");
  await review.getByLabel("Note (optional)").fill("30 of 45 minutes delivered");
  await review.getByRole("button", { name: "Approve partial" }).click();
  await expect(review).toBeHidden();
  await expect(page.getByText("Nothing waiting for approval")).toBeVisible();
  await button(page, "Decided").click();
  await expect(page.getByText(/Paid ₹\s*400 of ₹\s*600/)).toBeVisible();
  expect(posted).toEqual({ decision: "ApprovedPartial", amount: 400, note: "30 of 45 minutes delivered" });
});

test("platform operator creates a tenant and opens its AI usage from the console menu", async ({ page }) => {
  await mockDefaults(page);
  let created: Record<string, unknown> | undefined;
  let submission: unknown;
  await page.route("**/api/platform/login", (route) => route.fulfill({ json: { accessToken: "qa-platform-token" } }));
  await page.route("**/api/platform/plans", (route) => route.fulfill({ json: [
    { id: "p1", code: "starter", name: "Starter", isPublic: true, isActive: true, trialDays: 14, prices: [], entitlements: [] },
  ] }));
  await page.route("**/api/platform/tenants", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: created ? [created] : [] });
    submission = route.request().postDataJSON();
    created = { id: "qa-tenant", code: "qa-academy", name: "QA Academy", status: "Active", appAccessGranted: false };
    return route.fulfill({ status: 201, json: created });
  });
  const usageMonths: string[] = [];
  await page.route(/\/api\/platform\/ai-usage\?/, (route) => {
    const month = new URL(route.request().url()).searchParams.get("month")!;
    usageMonths.push(month);
    const usedTokens = usageMonths[0] === month ? 90_000 : 10_000;
    return route.fulfill({ json: {
      month, tenantTotalTokens: usedTokens, removedTenantTokens: 0, marketing: { requests: 1, usedTokens: 100, features: [] },
      tenants: [{ tenantId: "qa-tenant", code: "qa-academy", name: "QA Academy", status: "Active", plan: "Starter",
        requests: 12, usedTokens, limit: 100_000, percentUsed: usedTokens / 1_000, features: [] }],
    } });
  });
  await page.goto("/platform/tenants");
  await page.getByLabel("Email", { exact: true }).fill("operator@example.test");
  await page.getByLabel("Password", { exact: true }).fill("test-platform-password");
  await button(page, "Sign in").click();
  await expect(page.getByRole("heading", { name: "Tenant management" })).toBeVisible();
  await page.getByRole("button", { name: /New tenant/ }).first().click();
  const form = page.getByRole("dialog", { name: "Create tenant" });
  await form.getByLabel("Tenant code").fill("qa-academy");
  await form.getByLabel("Tenant name").fill("QA Academy");
  await form.getByLabel("Administrator email", { exact: true }).fill("owner@example.test");
  await form.getByLabel("Initial four-digit PIN").fill("1234");
  await form.getByRole("checkbox", { name: /Grant mobile app access/ }).uncheck();
  await form.getByLabel("Starting plan").selectOption("starter");
  await form.getByRole("button", { name: "Create tenant", exact: true }).click();
  await expect(page.getByText(/QA Academy is ready/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "QA Academy", exact: true })).toBeVisible();
  expect(submission).toMatchObject({ code: "qa-academy", name: "QA Academy", planCode: "starter", adminEmail: "owner@example.test", appAccessGranted: false });
  await page.getByRole("button", { name: "More actions for QA Academy" }).click();
  await expect(page.getByRole("menuitem", { name: "Subscription & invoices" })).toHaveAttribute("href", "/platform/subscriptions?tenant=qa-tenant");
  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "AI usage" }).click();
  const usage = page.getByRole("row", { name: /QA Academy/ });
  await expect(usage.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "90");
  const month = page.getByRole("combobox", { name: "Month", exact: true });
  await month.selectOption({ index: 1 });
  await expect(usage.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");
  await page.getByRole("textbox", { name: "Search academies", exact: true }).fill("unknown");
  await expect(usage).toBeHidden();
  expect(new Set(usageMonths).size).toBe(2);
});

test("self-service onboarding checks the address, enforces consent, and opens the new academy login", async ({ page }) => {
  await mockDefaults(page);
  const checked: string[] = [];
  const submissions: unknown[] = [];
  const signUp = "/api/platform/public/signup";
  await page.route(`**${signUp}/settings`, (route) => route.fulfill({ json: {
    enabled: true, trialDays: 14, platformName: "Meet to Manage", freePlanCode: "free", freePlanName: "Free",
  } }));
  await page.route(`**${signUp}/check-code?*`, (route) => {
    const code = new URL(route.request().url()).searchParams.get("code")!;
    checked.push(code);
    return route.fulfill({ json: code === "taken-academy"
      ? { available: false, reason: "This address is already taken." }
      : { available: true, reason: null } });
  });
  await page.route(`**${signUp}`, (route) => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: {
      tenantCode: "new-academy", loginPath: "/t/new-academy/login", planCode: "free", planName: "Free",
    } });
  });
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.getByLabel("Academy name").fill("New Academy");
  const address = page.getByLabel(/^Your web address/);
  await address.fill("taken-academy");
  await page.getByLabel("Administrator e-mail").fill("new-owner@example.test");
  await expect(page.getByText("This address is already taken.")).toBeVisible();
  const create = button(page, "Create my workspace");
  await expect(create).toBeDisabled();
  await address.fill("new-academy");
  await page.getByLabel("Choose a 4-digit PIN").fill("1234");
  await expect(page.getByText("That address is available.")).toBeVisible();
  await create.click();
  const consent = page.getByRole("checkbox", { name: /I agree/ });
  expect(await consent.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true);
  expect(submissions).toEqual([]);
  await consent.check();
  await create.click();
  await expect(page.getByRole("heading", { name: "Your workspace is ready" })).toBeVisible();
  await page.getByRole("link", { name: "Go to sign in" }).click();
  await expect(page).toHaveURL("/t/new-academy/login");
  await expect(page.getByLabel("Email or Mobile Number")).toBeVisible();
  expect(checked).toEqual(["taken-academy", "new-academy"]);
  expect(submissions).toEqual([{
    organizationName: "New Academy", code: "new-academy", adminEmail: "new-owner@example.test",
    adminPin: "1234", acceptTerms: true, planCode: "free",
  }]);
});

test("staff Join Class keeps the live monitor in the current tenant", async ({ page }) => {
  await mockDefaults(page);
  await seedSession(page, "admin");
  await page.route(/\/api\/sessions\?/, (route) => route.fulfill({ json: [{
    ...session, scheduledStartAtUtc: new Date(Date.now() - 60_000).toISOString(),
    scheduledEndAtUtc: new Date(Date.now() + 20 * 60_000).toISOString(),
  }] }));
  await page.route(`**/api/sessions/${sessionId}/jitsi-join`, (route) => route.fulfill({ json: {
    sessionId, domain: "meet.test", room: "qa-room", token: "qa-token",
  } }));
  // Stop the new tab at the monitor URL so this assertion cannot load an external video script.
  await page.context().route("**/staff/live/**", (route) => route.fulfill({ body: "Class monitor target" }));
  await page.goto(tenant + "/admin/sessions");
  const launch = page.getByRole("row", { name: /QA Phonics/ }).getByRole("button", { name: "Join", exact: true });
  await expect(launch).toBeEnabled();
  const [monitor] = await Promise.all([page.waitForEvent("popup"), launch.click()]);
  await monitor.waitForLoadState("domcontentloaded");
  expect(new URL(monitor.url()).pathname).toBe(`${tenant}/staff/live/${sessionId}`);
});

test("a late student is counted consistently in the attendance table and detail", async ({ page }) => {
  await mockDefaults(page, "Teacher");
  await seedSession(page, "teacher");
  await page.route(/\/api\/sessions\/mine\?/, (route) => route.fulfill({ json: [{ ...session, status: "Completed" }] }));
  await page.route(`**/api/sessions/${sessionId}/attendance`, (route) => route.fulfill({ json: [
    { id: "late-record", childId: "late-student", childName: "QA Student", participantType: "Student", status: "Late" },
  ] }));
  await page.goto(tenant + "/teacher/attendance");
  const row = page.getByRole("row", { name: /QA Phonics/ });
  await row.getByRole("button", { name: "View summary" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Joined late", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Present", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const attendance = await row.getByText(/^\d+\/\d+ present$/).innerText();
  expect(attendance).toBe("1/1 present");
});
