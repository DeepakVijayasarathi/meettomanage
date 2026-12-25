import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const pdf = readFileSync(new URL("./fixtures/sample.pdf", import.meta.url));
const api = /^https?:\/\/[^/]+\/(?:__api\/)?(?:t\/[a-z0-9-]+\/)?(?:api\/|hubs\/)/;

test("teacher views a file in the platform viewer, can annotate it and cannot download it", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("trn.tenantCode", "academy-one");
    localStorage.setItem("trn.role", "teacher");
    localStorage.setItem("trn.accessToken", "teacher-token");
    localStorage.setItem("trn.homePath", "/teacher");
  });
  await page.route(api, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/mine/download")) return route.fulfill({ status: 200, contentType: "application/pdf", body: pdf });
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.goto("/t/academy-one/resource-viewer/res-1?title=Phonics+sheet.pdf&kind=pdf", { waitUntil: "commit" });
  const pageCanvas = page.getByLabel("Phonics sheet.pdf, page 1");
  await expect(pageCanvas).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/1\s*\/\s*2/)).toBeVisible();

  // No way to download or print: no download link/button, and right-click is blocked.
  await expect(page.getByRole("link", { name: /download/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /download|print/i })).toHaveCount(0);

  // Full screen is the default: the first click on the file takes it there, and it can be minimised.
  await page.getByRole("button", { name: "Click anywhere for full screen" }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(page.getByRole("button", { name: "Click anywhere for full screen" })).toHaveCount(0);

  // Draw with the pen: ink appears on the overlay.
  await page.getByRole("button", { name: "Pen" }).click();
  const ink = page.locator("canvas").last();
  const box = (await ink.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 8 });
  await page.mouse.up();
  const inkPixels = () => ink.evaluate((c: HTMLCanvasElement) => { const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
  expect(await inkPixels()).toBeGreaterThan(100);

  // Marks belong to the page: the next page is clean, and undo clears the stroke.
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByLabel("Phonics sheet.pdf, page 2")).toBeVisible();
  expect(await inkPixels()).toBe(0);
  await page.getByRole("button", { name: "Previous page" }).click();
  expect(await inkPixels()).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await inkPixels()).toBe(0);
});
