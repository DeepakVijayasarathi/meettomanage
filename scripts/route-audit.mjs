import { readFile } from "node:fs/promises";

const source = await readFile("src/App.tsx", "utf8");
const portals = ["admin", "itadmin", "marketing", "executive", "teacher", "parent", "subadmin", "admission", "coordinator", "management", "student"];
const failures = [];
for (const portal of portals) {
  const escaped = portal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const guarded = new RegExp(`<Route\\s+path="/${escaped}"[^>]+element=\\{<RequireAuth\\s+role="${escaped}"`);
  if (!guarded.test(source)) failures.push(`/${portal} is not guarded by RequireAuth role="${portal}"`);
}
if (!source.includes('<Route path="/marketing/login" element={<MarketingLogin />} />'))
  failures.push("marketing login must remain outside the protected marketing shell");
// Every sidebar link in src/lib/nav.ts must resolve to a registered route.
const nav = await readFile("src/lib/nav.ts", "utf8");
const platformNav = await readFile("src/features/platform/PlatformShell.tsx", "utf8");
const routes = new Set();
let root = null;
for (const line of source.split("\n")) {
  let m = line.match(/<Route\s+path="(\/[^"]*)"\s+element=\{<RequireAuth/);
  if (m) { root = m[1]; routes.add(root); continue; }
  m = line.match(/<Route\s+path="(\/[^"]*)"/);
  if (m) { routes.add(m[1]); continue; }
  m = line.match(/<Route\s+path="([^"/][^"]*)"/);
  if (m && root) routes.add(`${root}/${m[1]}`);
}
const patterns = [...routes].map((r) => new RegExp(`^${r.replace(/:[^/]+/g, "[^/]+")}$`));
for (const m of (nav + "\n" + platformNav).matchAll(/to:\s*"([^"]+)"/g)) {
  const path = m[1].split(/[?#]/)[0];
  if (!patterns.some((re) => re.test(path))) failures.push(`nav link ${path} has no matching route in App.tsx`);
}
if (failures.length) {
  console.error(`route-audit failed:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(`route-audit: ${portals.length} portal roots have matching role guards`);
