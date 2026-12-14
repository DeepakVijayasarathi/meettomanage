import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Locator } from "@playwright/test";
import { NAV_BY_ROLE } from "../src/lib/nav";
import { isOperatorOnlyPath } from "../src/lib/operatorOnly";

const tenant = "/t/academy-one";
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[^/]+\/)?api\//;
const platformShell = readFileSync(new URL("../src/features/platform/PlatformShell.tsx", import.meta.url), "utf8");
const platformPaths = Array.from(platformShell.matchAll(/\bto:\s*"([^"]+)"/g), ([, path]) => path);

async function expectAllLinks(nav: Locator, paths: string[]) {
  await expect(nav).toBeVisible();
  await expect.poll(async () => {
    const links = await nav.getByRole("link").evaluateAll((items) => items.map((item) => item.getAttribute("href")));
    return links.sort();
  }).toEqual([...paths].sort());
  for (const path of paths) {
    const link = nav.locator(`a[href=${JSON.stringify(path)}]`);
    await expect(link).toBeVisible();
    await expect(link).toHaveAccessibleName(/\S/);
  }
}

test("every academy and platform menu destination is a registered application route", () => {
  execFileSync(process.execPath, ["scripts/route-audit.mjs"], { cwd: new URL("../", import.meta.url) });
});

for (const [role, sections] of Object.entries(NAV_BY_ROLE)) {
  test(`every ${role} sidebar menu renders a labelled link with the correct destination`, async ({ page }) => {
    const prefix = role === "marketing" ? "" : tenant;
    const items = sections.flatMap(({ title }, sectionOrder) => sections[sectionOrder].items.map((item, sortOrder) => ({
      id: `${sectionOrder}-${sortOrder}`, portal: role, section: title ?? null, sectionOrder,
      label: item.label, path: item.to, icon: "LayoutDashboard", sortOrder, isActive: true, requiredModule: null,
    })));
    const expected = items.filter((item) => role === "marketing" || !isOperatorOnlyPath(item.path));
    await page.route(api, (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith("/api/menus/mine")) return route.fulfill({ json: items });
      if (pathname.endsWith("/api/auth/me")) return route.fulfill({ json: {
        tenantCode: "academy-one", accessToken: "qa-menu-token", expiresAtUtc: "2099-01-01T00:00:00Z",
        user: { id: "qa-user", email: "qa@example.test", firstName: "QA", fullName: "QA User",
          role: role[0].toUpperCase() + role.slice(1), status: "Active", timeZoneId: "UTC" },
        permissions: [], defaultRoute: `/${role}`,
      } });
      if (pathname.endsWith("/api/settings/public")) return route.fulfill({ json: [] });
      return route.fulfill({ status: 503, json: { detail: "No data fixture for this menu test." } });
    });
    await page.addInitScript(({ portal, tenantPath }) => {
      localStorage.setItem("trn.tenantCode", tenantPath ? "academy-one" : "");
      localStorage.setItem("trn.role", portal);
      localStorage.setItem("trn.accessToken", "qa-menu-token");
      localStorage.setItem("trn.homePath", `/${portal}`);
      localStorage.setItem(`m2m-tour-done:${portal}`, "1");
    }, { portal: role, tenantPath: prefix });
    await page.goto(`${prefix}/${role}`, { waitUntil: "domcontentloaded" });
    const nav = page.getByRole("navigation", { name: "Main", exact: true });
    await expectAllLinks(nav, expected.map(({ path }) => prefix + path));
    const destination = expected.find(({ path }) => path !== `/${role}` && !/[?#]/.test(path));
    if (destination) {
      await nav.locator(`a[href=${JSON.stringify(prefix + destination.path)}]`).click();
      await expect(page).toHaveURL(prefix + destination.path);
    }
  });
}

test("platform advanced view and profile menu expose every operator destination", async ({ page }) => {
  await page.route(api, (route) => route.fulfill({ json: [] }));
  await page.addInitScript(() => sessionStorage.setItem("mtm.platformToken", "qa-platform-token"));
  await page.goto("/platform/tenants");
  await page.getByRole("radio", { name: "advanced", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Administration", exact: true });
  await expectAllLinks(nav, platformPaths);
  const labels = await nav.getByRole("link").allTextContents();
  await page.getByRole("button", { name: "Tenant Admin profile menu" }).click();
  const menu = page.getByRole("menu");
  for (const label of labels) await expect(menu.getByRole("menuitem", { name: label.trim(), exact: true })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Tenant users", exact: true }).click();
  await expect(page).toHaveURL("/platform/users");
});
