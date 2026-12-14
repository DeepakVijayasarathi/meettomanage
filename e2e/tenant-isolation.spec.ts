import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type Route } from "@playwright/test";

const accounts = [
  { code: "academy-one", email: "academy-one@example.test", pin: "4821" },
  { code: "academy-two", email: "academy-two@example.test", pin: "4821" },
] as const;
type Account = { code: (typeof accounts)[number]["code"]; email: string; pin: string };
type Department = { id: string; name: string; description: string; isActive: boolean };
test.use({ actionTimeout: 15_000 });

async function runIsolationJourney(browser: Browser, origin: string, api?: (route: Route) => Promise<void>) {
  const first = await browser.newContext();
  const second = await browser.newContext();
  try {
    const [a, b] = await Promise.all([first.newPage(), second.newPage()]);
    if (api) {
      await Promise.all([a, b].map((page) =>
        page.route(/^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[^/]+\/)?(?:api|hubs)\//, api)));
    }
    await test.step("Sign in to two academies at the same time", async () => {
      await Promise.all([signIn(a, origin, accounts[0]), signIn(b, origin, accounts[1])]);
    });

    const marker = `Isolation ${randomUUID().slice(0, 8)}`;
    const sharedName = `${marker} Shared name`;
    const aDescription = `${marker} First academy description`;
    const bDescription = `${marker} Second academy description`;
    const aOnly = `${marker} First academy only`;
    const bOnly = `${marker} Second academy only`;

    await test.step("Both academies save the same department name concurrently", async () => {
      const [submitA, submitB] = await Promise.all([
        fillDepartment(a, sharedName, aDescription),
        fillDepartment(b, sharedName, bDescription),
      ]);
      await Promise.all([submitA(), submitB()]);
      await Promise.all([reloadDepartments(a, accounts[0]), reloadDepartments(b, accounts[1])]);
      await assertSharedRecords();
    });

    await test.step("Save in academy one while academy two stays signed in", async () => {
      await (await fillDepartment(a, aOnly, aDescription))();
      await Promise.all([reloadDepartments(a, accounts[0]), reloadDepartments(b, accounts[1])]);
      await assertSharedRecords();
      await expect(departmentRow(a, aOnly)).toBeVisible();
      await expect(departmentRow(b, aOnly)).toHaveCount(0);
    });

    await test.step("Save later in academy two and verify both refreshed screens", async () => {
      await (await fillDepartment(b, bOnly, bDescription))();
      await Promise.all([reloadDepartments(a, accounts[0]), reloadDepartments(b, accounts[1])]);
      await assertSharedRecords();
      await expect(departmentRow(a, aOnly)).toBeVisible();
      await expect(departmentRow(b, bOnly)).toBeVisible();
      await expect(departmentRow(b, aOnly)).toHaveCount(0);
      await expect(departmentRow(a, bOnly)).toHaveCount(0);
    });

    async function assertSharedRecords() {
      const rowA = departmentRow(a, sharedName);
      const rowB = departmentRow(b, sharedName);
      await expect(rowA).toContainText(aDescription);
      await expect(rowB).toContainText(bDescription);
      await expect(a.getByText(bDescription, { exact: true })).toHaveCount(0);
      await expect(b.getByText(aDescription, { exact: true })).toHaveCount(0);
    }
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
}

async function signIn(page: Page, origin: string, account: Account, role: "admin" | "teacher" | "parent" = "admin", screen = "departments") {
  await page.addInitScript((portalRole) => localStorage.setItem(`m2m-tour-done:${portalRole}`, "1"), role);
  const portal = `${origin}/t/${account.code}`;
  await page.goto(portal + "/login");
  await page.getByLabel("Email or Mobile Number").fill(account.email);
  await page.getByLabel("PIN", { exact: true }).fill(account.pin);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(portal + "/" + role);
  await page.goto(`${portal}/${role}/${screen}`);
}

function departmentRow(page: Page, name: string) {
  return page.getByRole("row").filter({
    has: page.getByText(name, { exact: true }),
  });
}

function isDepartmentRequest(url: string, account: Account) {
  return new URL(url).pathname.endsWith(`/t/${account.code}/api/departments`);
}

async function reloadDepartments(page: Page, account: Account) {
  const url = new URL(page.url());
  const key = randomUUID();
  url.searchParams.set("verify", key);
  const [response] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === "GET" && isDepartmentRequest(res.url(), account)
      && new URL(res.request().frame().url()).searchParams.get("verify") === key, { timeout: 60_000 }),
    page.goto(url.href, { timeout: 60_000 }),
  ]);
  expect(response.ok(), `Department list should load for ${account.code}`).toBe(true);
}

async function fillDepartment(page: Page, name: string, description: string) {
  // The first visit compiles the lazy Departments route on the dev server; two tenants do it at once under parallel load.
  await expect(page.getByRole("heading", { name: "Departments", exact: true })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Add Department", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a department" });
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByLabel("Description (optional)", { exact: true }).fill(description);
  const account = accounts.find(({ code }) => new URL(page.url()).pathname.startsWith(`/t/${code}/`));
  if (!account) throw new Error("The department form is outside the expected tenant portal.");
  return async () => {
    const [response] = await Promise.all([
      page.waitForResponse((res) => res.request().method() === "POST" && isDepartmentRequest(res.url(), account)),
      dialog.getByRole("button", { name: "Add department", exact: true }).click(),
    ]);
    expect(response.ok(), `Department save should succeed in ${account.code}`).toBe(true);
    await expect(dialog).toBeHidden();
    await expect(departmentRow(page, name)).toContainText(description);
  };
}

test("browser routes concurrent and sequential department writes to the correct tenant", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const records = new Map(accounts.map(({ code }) => [code, [] as Department[]]));
  const handleApi = async (route: Route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const account = accounts.find(({ code }) => pathname.includes(`/t/${code}/api/`));
    if (pathname.endsWith("/api/auth/login") || pathname.endsWith("/api/auth/me")) {
      if (!account || (request.method() === "POST" && request.postDataJSON().email !== account.email)) {
        return route.fulfill({ status: 401, json: { detail: "Tenant sign-in does not match the route." } });
      }
      return route.fulfill({ json: {
        tenantCode: account.code, accessToken: `token-${account.code}`, expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: account.code, email: account.email, firstName: "Test", lastName: "Admin",
          fullName: "Test Admin", role: "Admin", status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: "/admin",
      } });
    }
    if (pathname.endsWith("/api/departments")) {
      if (!account || request.headers().authorization !== `Bearer token-${account.code}`) {
        return route.fulfill({ status: 403, json: { detail: "Tenant token does not match the route." } });
      }
      const departments = records.get(account.code)!;
      if (request.method() === "POST") {
        const input = request.postDataJSON() as Omit<Department, "id">;
        if (departments.some(({ name }) => name === input.name)) return route.fulfill({ status: 409 });
        const department = { ...input, id: randomUUID() };
        departments.push(department);
        return route.fulfill({ status: 201, json: department });
      }
      return route.fulfill({ json: departments });
    }
    return route.fulfill({ json: [] });
  };
  await runIsolationJourney(browser, baseURL!, handleApi);
});

test("isolated PostgreSQL keeps concurrent and sequential UI writes inside their own tenants", async ({ browser, baseURL }) => {
  test.skip(!process.env.E2E_TENANT_API_ORIGIN, "The isolated PostgreSQL integration harness runs this case.");
  test.setTimeout(120_000);
  await runIsolationJourney(browser, baseURL!);
});

const roleWorkflows = {
  teacher: {
    screen: "leave", post: "leave-requests", own: "leave-requests/mine", adminScreen: "leave",
    adminRead: "leave-requests",
    async prepare(page: Page, marker: string, date: string) {
      await page.getByLabel(/^From date/).fill(date);
      await page.getByLabel(/^To date/).fill(date);
      await page.getByLabel(/^Reason/).fill(marker);
      return page.getByRole("button", { name: "Submit Leave Request", exact: true });
    },
  },
  parent: {
    screen: "support", post: "support-tickets/mine", own: "support-tickets/mine", adminScreen: "support-tickets",
    adminRead: "support-tickets",
    async prepare(page: Page, marker: string) {
      await page.getByRole("button", { name: "Raise a ticket", exact: true }).first().click();
      const form = page.getByRole("dialog", { name: "Raise a ticket" });
      await form.getByRole("combobox", { name: "What is it about?" }).click();
      await page.getByRole("option", { name: "Billing / payment", exact: true }).click();
      await form.getByLabel("Subject").fill(marker);
      await form.getByLabel("Details").fill("Temporary test ticket for tenant isolation.");
      return form.getByRole("button", { name: "Submit ticket" });
    },
  },
} as const;

for (const role of ["teacher", "parent"] as const) {
  test(`isolated PostgreSQL keeps ${role} submissions and admin queues isolated by tenant`, async ({ browser, baseURL }) => {
    test.skip(!process.env.E2E_TENANT_API_ORIGIN, "The isolated PostgreSQL integration harness runs this case.");
    test.setTimeout(120_000);
    const workflow = roleWorkflows[role];
    const users = accounts.map((admin, index) => {
      const pin = process.env[`E2E_TENANT_${index + 1}_${role.toUpperCase()}_PIN`];
      if (!pin) throw new Error(`Missing isolated test PIN for ${admin.code} ${role}.`);
      return { ...admin, email: `${admin.code}-${role}@example.test`, pin };
    });
    const contexts = await Promise.all(users.map(() => browser.newContext()));
    try {
      const pages = await Promise.all(contexts.map((context) => context.newPage()));
      const run = randomUUID().slice(0, 8);
      const concurrent = users.map((_, index) => `Isolation ${run} concurrent ${index + 1}`);
      const sequential = users.map((_, index) => `Isolation ${run} sequential ${index + 1}`);
      const date = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

      await test.step(`Sign in as ${role} in both academies`, async () => {
        await Promise.all(pages.map((page, index) => signIn(page, baseURL!, users[index], role, workflow.screen)));
      });
      async function prepareWrite(index: number, marker: string, day: string) {
        const page = pages[index];
        const submit = await workflow.prepare(page, marker, day);
        const route = `/t/${users[index].code}/api/${workflow.post}`;
        return async () => {
          const [response] = await Promise.all([
            page.waitForResponse((res) => res.request().method() === "POST" && new URL(res.url()).pathname.endsWith(route)),
            submit.click(),
          ]);
          expect(response.ok(), `${role} write should succeed in ${users[index].code}`).toBe(true);
        };
      }

      async function verifyLists(own: string[][], other: string[][], endpoint: string, screen?: string) {
        await Promise.all(pages.map(async (page, index) => {
          const path = `/t/${users[index].code}/api/${endpoint}`;
          const url = new URL(screen ? `${baseURL}/t/${users[index].code}/admin/${screen}` : page.url());
          const key = randomUUID();
          url.searchParams.set("verify", key);
          const [body] = await Promise.all([
            page.waitForResponse((res) => res.request().method() === "GET" && new URL(res.url()).pathname.endsWith(path)
              && new URL(res.request().frame().url()).searchParams.get("verify") === key).then((response) => {
              expect(response.ok(), `${endpoint} should load for ${users[index].code}`).toBe(true);
              return response.text();
            }),
            page.goto(url.href),
          ]);
          for (const marker of own[index]) {
            expect(body).toContain(marker);
            await expect(page.getByText(marker, { exact: true }).filter({ visible: true }).first()).toBeVisible();
          }
          for (const marker of other[index]) {
            expect(body).not.toContain(marker);
            await expect(page.getByText(marker, { exact: true })).toHaveCount(0);
          }
        }));
      }

      await test.step("Submit from both tenants concurrently", async () => {
        const submissions = await Promise.all(pages.map((_, index) => prepareWrite(index, concurrent[index], date(8))));
        await Promise.all(submissions.map((submit) => submit()));
        await verifyLists([[concurrent[0]], [concurrent[1]]], [[concurrent[1]], [concurrent[0]]], workflow.own);
      });
      await test.step("Submit at different times and verify both tenants after each write", async () => {
        await (await prepareWrite(0, sequential[0], date(9)))();
        await verifyLists([[concurrent[0], sequential[0]], [concurrent[1]]],
          [[concurrent[1]], [concurrent[0], sequential[0]]], workflow.own);
        await (await prepareWrite(1, sequential[1], date(9)))();
        await verifyLists([[concurrent[0], sequential[0]], [concurrent[1], sequential[1]]],
          [[concurrent[1], sequential[1]], [concurrent[0], sequential[0]]], workflow.own);
      });
      await test.step("Verify each academy administrator sees only their own tenant's submissions", async () => {
        await Promise.all(pages.map(async (page, index) => {
          const accessToken = process.env[`E2E_TENANT_${index + 1}_ADMIN_TOKEN`];
          if (!accessToken) throw new Error(`Missing scratch administrator session for ${users[index].code}.`);
          await page.context().clearCookies();
          await page.evaluate(({ code, token }) => {
            localStorage.clear();
            sessionStorage.clear();
            localStorage.setItem("trn.tenantCode", code);
            localStorage.setItem("trn.role", "admin");
            localStorage.setItem("trn.homePath", "/admin");
            localStorage.setItem("trn.accessToken", token);
            localStorage.setItem("m2m-tour-done:admin", "1");
          }, { code: users[index].code, token: accessToken });
        }));
        await verifyLists([[concurrent[0], sequential[0]], [concurrent[1], sequential[1]]],
          [[concurrent[1], sequential[1]], [concurrent[0], sequential[0]]], workflow.adminRead, workflow.adminScreen);
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}
