import { expect, test, type Page, type Route } from "@playwright/test";

const API_REQUEST = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?api\//;
const routes = ["/", "/pricing", "/get-started", "/resources", "/customers", "/demo", "/login", "/docs"];
const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
}

async function mockPublicApi(page: Page) {
  await page.route(API_REQUEST, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/api/settings/public") || path.endsWith("/api/store/departments")) return json(route, []);
    if (path.endsWith("/api/platform/public/status")) return json(route, { services: [], incidents: [] });
    if (path.endsWith("/api/store/demo-availability")) return json(route, []);
    return json(route, []);
  });
}

for (const viewport of viewports) {
  for (const path of routes) {
    test(`${path} is visually healthy on ${viewport.name}`, async ({ page }) => {
      const runtimeErrors: string[] = [];
      page.on("pageerror", (error) => runtimeErrors.push(error.message));
      await page.setViewportSize(viewport);
      await mockPublicApi(page);

      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#root")).not.toBeEmpty();
      await expect(page.locator("main").first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe("loaded");

      const overflow = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
      }));
      expect(overflow.page, `horizontal overflow on ${path}: ${overflow.page}px page in ${overflow.viewport}px viewport`).toBeLessThanOrEqual(overflow.viewport + 1);
      expect(runtimeErrors, `runtime errors on ${path}`).toEqual([]);
    });
  }
}
