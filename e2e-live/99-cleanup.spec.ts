import { test } from "@playwright/test";
import { loginAdmin } from "./helpers";

// Removes everything the live suite created (anything named QA-TEST / qa-test-*) from the test tenant.
// QA_CLEANUP_APPLY=1 deletes; otherwise it only lists.
const APPLY = process.env.QA_CLEANUP_APPLY === "1";
const API = `https://api.meettomanage.cloud/t/${process.env.QA_TENANT ?? "test"}/api`;
const isQa = (s: unknown) => typeof s === "string" && /qa-test/i.test(s);
const rows = (b: any): any[] => (Array.isArray(b) ? b : b?.items ?? b?.data ?? []);

test("cleanup QA-TEST data", { tag: "@maintenance" }, async ({ page }) => {
  test.setTimeout(300_000);
  await loginAdmin(page);
  const token = await page.evaluate(() => localStorage.getItem("trn.accessToken"));
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const call = async (m: string, p: string, body?: unknown) =>
    page.request.fetch(`${API}/${p}`, { method: m, headers: h, data: body as any });
  const list = async (p: string) => {
    const out: any[] = [];
    for (let pg = 1; pg < 40; pg++) {
      const r = await call("GET", `${p}${p.includes("?") ? "&" : "?"}page=${pg}&pageSize=100`);
      if (!r.ok()) { console.log("LIST FAIL", p, r.status()); break; }
      const b = await r.json(); const rs = rows(b); out.push(...rs);
      if (rs.length < 100 || !Array.isArray(b) === false) break;
    }
    return out;
  };

  const batches = (await list("batches")).filter((x) => isQa(x.name));
  const users = (await list("users")).filter((x) => isQa(x.email) || isQa(x.fullName) || isQa(x.name));
  const depts = (await list("departments")).filter((x) => isQa(x.name));
  const courses = (await list("courses")).filter((x) => isQa(x.name));
  const plans = (await list("package-plans")).filter((x) => isQa(x.name));
  console.log(`FOUND batches=${batches.length} users=${users.length} depts=${depts.length} courses=${courses.length} plans=${plans.length}`);
  if (users[0]) console.log("user keys", Object.keys(users[0]).join(","));
  if (depts[0]) console.log("dept keys", Object.keys(depts[0]).join(","));
  if (!APPLY) return;

  for (const b of batches) {
    await call("POST", `batches/${b.id}/cancel-upcoming`);
    const r = await call("DELETE", `batches/${b.id}`); console.log("batch", b.name, r.status());
  }
  for (const u of users) {
    let r = await call("DELETE", `users/${u.id}/hard-delete`);
    // staff roles cannot be hard-deleted; fall back to the soft delete (deactivation)
    if (r.status() === 400 && u.status !== "Inactive" && u.status !== "Deleted") r = await call("DELETE", `users/${u.id}`); console.log("user", u.email, r.status(), r.ok() ? "" : (await r.text()).slice(0, 300));
  }
  for (const [path, set] of [["departments", depts], ["courses", courses], ["package-plans", plans]] as const) {
    for (const x of set) {
      if (x.isActive === false) continue;
      const r = await call("PUT", `${path}/${x.id}`, { ...x, isActive: false, status: x.status === undefined ? undefined : "Inactive" });
      console.log(path, x.name, r.status());
    }
  }
});
