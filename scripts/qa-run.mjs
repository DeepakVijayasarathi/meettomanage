#!/usr/bin/env node
// Runs every automated suite (backend .NET, web Vitest, mobile node:test, optionally Playwright e2e),
// groups the results per module and writes qa-report/latest.json. With --submit it also records the run in
// the Platform console (Platform -> Test runs).
//
//   node scripts/qa-run.mjs                       run everything, write the report
//   node scripts/qa-run.mjs --submit              ...and submit it
//   node scripts/qa-run.mjs --only web,mobile     choose areas (backend,web,mobile,e2e,live); e2e, live and modules are opt-in
//   node scripts/qa-run.mjs --only modules [--module admin-courses] --submit    one script per module (147), read-only
//   node scripts/qa-run.mjs --only live --level smoke --submit    live UI suite, one level (smoke | regression | uat), shown in Platform -> QA Monitor
//   node scripts/qa-run.mjs --from qa-report/latest.json --submit     submit an existing report
//
// Submitting needs QA_API_URL (e.g. https://api.example.com), QA_PLATFORM_EMAIL and QA_PLATFORM_PASSWORD in the
// environment. Credentials are never printed or written to the report. Point it at a test/UAT API, not production data.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildPayload, mobileModule, parseJUnit, parsePlaywrightJson, parseTrx, parseVitestJson } from "./qa-lib.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

const webDir = process.cwd();
const backendDir = resolve(process.env.QA_BACKEND_DIR ?? join(webDir, "..", "meettomanagebackend"));
const mobileDir = resolve(process.env.QA_MOBILE_DIR ?? join(webDir, "..", "meettomanage-student"));
const reportPath = join(webDir, "qa-report", "latest.json");
const areas = (opt("only") ?? "backend,web,mobile").split(",").map((s) => s.trim()).filter(Boolean);

const run = (cmd, cmdArgs, cwd, extraEnv = {}) =>
  spawnSync(cmd, cmdArgs, { cwd, stdio: "inherit", shell: true, env: { ...process.env, ...extraEnv } });
const git = () => spawnSync("git", ["rev-parse", "HEAD"], { cwd: webDir, encoding: "utf8", shell: true }).stdout?.trim();

async function collect() {
  const tmp = mkdtempSync(join(tmpdir(), "qa-run-"));
  const results = [];
  if (areas.includes("backend")) {
    console.log("\n== backend (dotnet test) ==");
    const trx = join(tmp, "backend.trx");
    run("dotnet", ["test", `"${join(backendDir, "iucs.meettomanage.tests")}"`, "--logger", `"trx;LogFileName=${trx}"`], backendDir);
    if (existsSync(trx)) results.push(...parseTrx(readFileSync(trx, "utf8")));
    else console.error("backend: no TRX produced (build failure?)");
  }
  if (areas.includes("web")) {
    console.log("\n== web (vitest) ==");
    const out = join(tmp, "web.json");
    run("npx", ["vitest", "run", "--reporter=dot", "--reporter=json", `--outputFile.json="${out}"`], webDir);
    if (existsSync(out)) results.push(...parseVitestJson(JSON.parse(readFileSync(out, "utf8")), webDir));
    else console.error("web: no report produced");
  }
  if (areas.includes("mobile")) {
    console.log("\n== mobile (node --test) ==");
    const libDir = join(mobileDir, "src", "lib");
    for (const file of existsSync(libDir) ? readdirSync(libDir).filter((f) => f.endsWith(".test.ts")) : []) {
      const out = join(tmp, `mobile-${file}.xml`);
      run("node", ["--test", "--experimental-strip-types", "--test-reporter=junit", `--test-reporter-destination="${out}"`, `"${join(libDir, file)}"`], mobileDir);
      if (existsSync(out)) results.push(...parseJUnit(readFileSync(out, "utf8"), "mobile", mobileModule(file)));
    }
  }
  if (areas.includes("live")) {
    // The live suites (smoke, regression, UAT) drive the deployed site and create QA-TEST data in a TEST tenant, then clean up.
    // Needs QA_ADMIN_EMAIL / QA_ADMIN_PIN (and optionally QA_BASE_URL / QA_TENANT). Never point this at a customer tenant.
    console.log("\n== live UI (playwright: smoke, regression, uat) ==");
    const out = join(tmp, "live.json");
    const grep = opt("level") ? ["--grep", `"@${opt("level")}"`] : [];
    run("npx", ["playwright", "test", "-c", "playwright.live.config.ts", "--project=desktop", "--reporter=json", ...grep], webDir, { PLAYWRIGHT_JSON_OUTPUT_NAME: out });
    if (!opt("level") || opt("level") !== "smoke") run("npx", ["playwright", "test", "-c", "playwright.live.config.ts", "--project=desktop", "e2e-live/99-cleanup.spec.ts", "--reporter=line"], webDir, { QA_CLEANUP_APPLY: "1" });
    if (existsSync(out)) results.push(...parsePlaywrightJson(JSON.parse(readFileSync(out, "utf8"))));
  }
  if (areas.includes("modules")) {
    // One Playwright script per module (generated from the menus): every module of every portal, read-only. --module <text> filters by file name.
    console.log("\n== modules (one script per module) ==");
    const out = join(tmp, "modules.json");
    const filter = opt("module") ? [`"${opt("module")}"`] : [];
    run("npx", ["playwright", "test", "-c", "playwright.modules.config.ts", "--reporter=json", ...filter], webDir, { PLAYWRIGHT_JSON_OUTPUT_NAME: out });
    if (existsSync(out)) results.push(...parsePlaywrightJson(JSON.parse(readFileSync(out, "utf8"))));
  }
  if (areas.includes("e2e")) {
    console.log("\n== e2e (playwright) ==");
    const out = join(tmp, "e2e.json");
    run("npx", ["playwright", "test", "--reporter=json"], webDir, { PLAYWRIGHT_JSON_OUTPUT_NAME: out });
    if (existsSync(out)) results.push(...parsePlaywrightJson(JSON.parse(readFileSync(out, "utf8"))));
  }
  return results;
}

async function submit(payload) {
  const base = process.env.QA_API_URL?.replace(/\/+$/, "");
  const email = process.env.QA_PLATFORM_EMAIL, password = process.env.QA_PLATFORM_PASSWORD;
  if (!base || !email || !password) throw new Error("--submit needs QA_API_URL, QA_PLATFORM_EMAIL and QA_PLATFORM_PASSWORD.");
  const login = await fetch(`${base}/api/platform/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!login.ok) throw new Error(`Platform login failed (${login.status}).`);
  const { accessToken } = await login.json();
  const res = await fetch(`${base}/api/platform/test-runs`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` }, body: JSON.stringify(payload) });
  if (!res.ok) throw new Error(`Submit failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  const run = await res.json();
  console.log(`Submitted run ${run.id} to ${base}.`);
}

const startedAtUtc = new Date().toISOString();
let payload;
if (opt("from")) payload = JSON.parse(readFileSync(resolve(opt("from")), "utf8"));
else {
  const results = await collect();
  payload = buildPayload(results, { source: process.env.QA_SOURCE ?? "qa-run", environment: process.env.QA_ENVIRONMENT, commit: process.env.QA_COMMIT || git() || undefined, startedAtUtc });
  mkdirSync(join(webDir, "qa-report"), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(payload, null, 2));
}

const t = payload.suites.reduce((a, s) => ({ total: a.total + s.total, passed: a.passed + s.passed, failed: a.failed + s.failed, skipped: a.skipped + s.skipped }), { total: 0, passed: 0, failed: 0, skipped: 0 });
console.log(`\nModules: ${payload.suites.length}  Tests: ${t.total}  Passed: ${t.passed}  Failed: ${t.failed}  Skipped: ${t.skipped}`);
for (const s of payload.suites.filter((x) => x.failed > 0)) console.log(`  FAIL ${s.area}/${s.module}: ${s.failed} failing`);
if (!opt("from")) console.log(`Report written to ${reportPath}`);
if (payload.suites.length === 0) { console.error("No test results were collected."); process.exit(2); }
if (flag("submit")) await submit(payload);
process.exit(t.failed > 0 ? 1 : 0);
