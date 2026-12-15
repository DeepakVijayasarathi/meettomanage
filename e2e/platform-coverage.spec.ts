import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import ts from "typescript";
import type { ApiDepartment } from "../src/api/departments";
import type { ApiSupportTicketDetail } from "../src/api/supportTickets";

const tenant = "/t/academy-one";
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?(?:api|hubs)\//;
const app = ts.createSourceFile("App.tsx",
  readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

type AppRoute = { path: string; guard?: string; marketing: boolean };

function routeInventory(node: ts.Node, parentPath = "", inheritedGuard?: string): AppRoute[] {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(app) === "Route") {
    return routeInventory(node.openingElement, parentPath, inheritedGuard);
  }
  if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(app) === "Route") {
    const attribute = (name: string) => node.attributes.properties.find(
      (item): item is ts.JsxAttribute => ts.isJsxAttribute(item) && item.name.getText(app) === name,
    )?.initializer;
    const pathValue = attribute("path");
    const segment = pathValue && ts.isStringLiteral(pathValue) ? pathValue.text : "";
    const path = segment.startsWith("/") ? segment : [parentPath, segment].filter(Boolean).join("/");
    const element = attribute("element")?.getText(app) ?? "";
    const guard = element.match(/<RequireAuth\s+role="([^"]+)"/)?.[1] ?? inheritedGuard;
    const route: AppRoute[] = path && segment ? [{ path, guard, marketing: element.includes("<MarketingTranslationLayer>") }] : [];
    if (ts.isJsxOpeningElement(node) && ts.isJsxElement(node.parent)) {
      route.push(...node.parent.children.flatMap((child) => routeInventory(child, path, guard)));
    }
    return route;
  }
  return node.getChildren(app).flatMap((child) => routeInventory(child, parentPath, inheritedGuard));
}

const routes = routeInventory(app);
const guardedRoutes = routes.filter(({ guard }) => guard);
const portalRoots = [...new Map(guardedRoutes.filter(({ path }) => /^\/[^/]+$/.test(path))
  .map((route) => [route.path, route])).values()];

async function mockApi(page: Page, role?: string) {
  const departments: ApiDepartment[] = [];
  const writes: { method: string; body: unknown }[] = [];
  await page.route(api, async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (role && /\/api\/auth\/(login|me)$/.test(pathname)) {
      return route.fulfill({ json: {
        tenantCode: "academy-one", accessToken: "platform-browser-test", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: "test-user", email: "qa@example.test", firstName: "QA", lastName: role,
          fullName: `QA ${role}`, role: role[0].toUpperCase() + role.slice(1), status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: `/${role}`,
      } });
    }
    if (pathname.endsWith("/api/platform/public/status")) return route.fulfill({ json: { services: [], incidents: [] } });
    if (pathname.endsWith("/api/status")) return route.fulfill({ json: {
      title: "System status", overallStatus: "Operational", components: [], incident: null,
    } });
    if (pathname.endsWith("/api/reports/dashboard-summary")) return route.fulfill({ json: {
      revenueTrend: [], revenueByDepartment: [], revenueByCourse: [], enrollmentFunnel: [],
      weeklyAttendanceTrend: [], batchOccupancyByCourse: [], conversionRateTrend: [],
    } });
    if (/\/api\/departments(?:\/test-department)?$/.test(pathname)) {
      if (method === "GET") return route.fulfill({ json: departments });
      if (method === "POST" || method === "PUT") {
        const body = route.request().postDataJSON();
        writes.push({ method, body });
        const department = { id: "test-department", ...body };
        departments[0] = department;
        return route.fulfill({ status: method === "POST" ? 201 : 200, json: department });
      }
    }
    return route.fulfill({ json: [] });
  });
  return writes;
}

function expectPageToRender(page: Page) {
  // Each public page is a lazy route the dev server compiles on first visit, which is slow when the whole suite runs in parallel.
  return expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 45_000 });
}

const standalonePublicPages = new Set(["/signup", "/status", "/forgot-pin", "/terms", "/webinars"]);
for (const { path } of routes.filter(({ path, marketing }) =>
  (marketing && !path.includes(":")) || standalonePublicPages.has(path))) {
  test(`public page ${path} renders`, async ({ page }) => {
    const runtimeErrors: string[] = [];
    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    await mockApi(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expectPageToRender(page);
    await expect(page.getByRole("heading", { name: /page not found|something went wrong/i })).toHaveCount(0);
    expect(runtimeErrors).toEqual([]);
  });
}

for (const { path, guard } of portalRoots) {
  test(`signed-out visitor cannot open the ${path} portal`, async ({ page }) => {
    await mockApi(page);
    const base = guard === "marketing" ? "" : tenant;
    const login = path === "/sales" ? "/sales/login" : guard === "marketing" ? "/marketing/login" : "/login";
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL((url) => url.pathname === base + login);
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  });
}

for (const [role, destination, heading] of [
  ["teacher", "/teacher/classes", "My Classes"],
  ["parent", "/parent/schedule", "Schedule & Live Class"],
  ["coordinator", "/coordinator/calendar", "Academic Calendar"],
  ["admission", "/admission/leads", "Leads"],
  ["management", "/management/revenue", "Revenue & Courses"],
  ["subadmin", "/subadmin/departments", "Departments"],
]) {
  test(`${role} opens ${destination} in the academy portal`, async ({ page }) => {
    await mockApi(page, role);
    await page.addInitScript(({ role }) => {
      localStorage.setItem("trn.tenantCode", "academy-one");
      localStorage.setItem("trn.role", role);
      localStorage.setItem("trn.homePath", `/${role}`);
      localStorage.setItem("trn.accessToken", "platform-browser-test");
    }, { role });
    await page.goto(tenant + destination, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === tenant + destination);
    if (role === "parent") {
      await page.goto(tenant + "/admin/departments", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL((url) => url.pathname === tenant + "/parent");
    }
    if (role === "subadmin") await expect(page.getByRole("button", { name: "Add Department" })).toHaveCount(0);
  });
}

async function signIn(page: Page, role: "admin" | "parent") {
  await page.goto(tenant + "/login");
  await page.getByLabel("Email or Mobile Number").fill("qa@example.test");
  await page.getByLabel("PIN", { exact: true }).fill("1234");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === tenant + "/" + role);
}

test("admin creates, searches for, and deactivates a department", async ({ page }) => {
  const writes = await mockApi(page, "admin");
  await signIn(page, "admin");
  await page.goto(tenant + "/admin/departments");
  await page.getByRole("button", { name: "Add Department", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const add = dialog.getByRole("button", { name: "Add department", exact: true });
  await expect(add).toBeDisabled();
  await dialog.getByPlaceholder("e.g. Hindi, Abacus, Spoken English").fill("  Test Language Lab  ");
  await dialog.getByLabel("Description (optional)").fill("Language classes");
  await add.click();
  const row = page.getByRole("row", { name: /Test Language Lab/ });
  await expect(row.getByText("Active", { exact: true })).toBeVisible();

  const search = page.getByPlaceholder(/Search departments/);
  await search.fill("No matching department");
  await expect(row).toBeHidden();
  await search.fill("Test Language Lab");
  await row.getByRole("button", { name: "Edit" }).click();
  await dialog.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Inactive" }).click();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row.getByText("Inactive", { exact: true })).toBeVisible();
  expect(writes).toEqual([
    { method: "POST", body: { name: "Test Language Lab", description: "Language classes", isActive: true } },
    { method: "PUT", body: { name: "Test Language Lab", description: "Language classes", isActive: false } },
  ]);
});

test("parent submits a support ticket and follows up in the thread", async ({ page }) => {
  await mockApi(page, "parent");
  const requests: unknown[] = [];
  let ticket: ApiSupportTicketDetail | undefined;
  const timestamp = new Date().toISOString();
  await page.route("**/api/support-tickets/mine**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      return route.fulfill({ json: [ticket].filter(Boolean) });
    }
    const payload = request.postDataJSON();
    requests.push(payload);
    if (ticket && new URL(request.url()).pathname.endsWith("/messages")) {
      ticket.messages.push({ id: "message-2", authorName: "QA parent", isStaff: false, body: payload.message, createdAtUtc: timestamp });
      ticket.messageCount = 2;
      ticket.lastMessagePreview = payload.message;
    } else {
      ticket = {
        id: "test-ticket", reference: "QA-001", subject: payload.subject, category: payload.category, status: "Open",
        parentUserId: "test-user", parentName: "QA parent", parentEmail: "qa@example.test", parentPhone: null,
        childId: null, childName: null, awaitingStaffReply: true, messageCount: 1,
        lastMessagePreview: payload.message, createdAtUtc: timestamp, lastActivityAtUtc: timestamp, resolvedAtUtc: null,
        messages: [{ id: "message-1", authorName: "QA parent", isStaff: false, body: payload.message, createdAtUtc: timestamp }],
      };
    }
    return route.fulfill({ json: ticket });
  });
  await signIn(page, "parent");
  await page.goto(tenant + "/parent/support");
  await page.getByRole("button", { name: "Raise a ticket", exact: true }).first().click();
  const form = page.getByRole("dialog", { name: "Raise a ticket" });
  const submit = form.getByRole("button", { name: "Submit ticket" });
  await expect(submit).toBeDisabled();
  await form.getByRole("combobox", { name: "What is it about?" }).click();
  await page.getByRole("option", { name: "Billing / payment" }).click();
  await form.getByLabel("Subject").fill("Question about invoice");
  await form.getByLabel("Details").fill("Please check the fee breakdown.");
  await submit.click();
  const thread = page.getByRole("dialog", { name: /Question about invoice/ });
  await expect(thread.getByText("Please check the fee breakdown.", { exact: true })).toBeVisible();
  await thread.getByPlaceholder(/Write a message to the team/).fill("I found the invoice number.");
  await thread.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(thread.getByText("I found the invoice number.", { exact: true })).toBeVisible();
  expect(requests).toEqual([
    { subject: "Question about invoice", category: "BillingPayment", message: "Please check the fee breakdown.", childId: null },
    { message: "I found the invoice number." },
  ]);
});
