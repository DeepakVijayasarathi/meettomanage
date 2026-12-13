// Pure parsing/grouping helpers for qa-run.mjs (kept separate so they are unit-tested without running any suite).

const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const attr = (src, name) => { const m = src.match(new RegExp(`\\b${name}="([^"]*)"`)); return m ? decode(m[1]) : undefined; };
const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const titleCase = (s) => words(s).replace(/\b\w/g, (c) => c.toUpperCase());
const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function durationToMs(value) {
  const m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(value ?? "");
  if (!m) return 0;
  return Math.round(((Number(m[1] ?? 0) * 24 + Number(m[2])) * 3600 + Number(m[3]) * 60 + Number(m[4])) * 1000);
}

/** One normalised test result: { area, module, name, status: passed|failed|skipped, durationMs, message? } */

// ---- backend (.NET TRX) -------------------------------------------------------------------------

/** Keyword rules for the big SmokeTests class, whose tests span many modules. First match wins. */
export const BACKEND_MODULE_RULES = [
  [/store|demo|booking|waitlist|webinar|enrol|lead(?!er)/i, "Admission, Demos & Store"],
  [/invoice|payment|subscription|discount|gst|billing|refund|pdf|payout|salary|fee/i, "Billing, Fees & Payouts"],
  [/leave|attendance|noshow|login ?timing|teacherlogin/i, "Staff & Attendance"],
  [/session|class|batch|calendar|reschedul|recording|whiteboard|jitsi|room/i, "Sessions & Classes"],
  [/parent|child|student|reward|certificate/i, "Parents & Students"],
  [/user|pin|login|auth|role|permission|twofactor|password|account|access|department|tenant/i, "Users, Roles & Access"],
  [/marketing|crm|outreach|campaign|analytics|visitor/i, "Marketing & CRM"],
  [/support|ticket|notification|email|push|chat|bulkemail/i, "Support & Notifications"],
  [/mito|game|xp|quiz|homework|assignment|course|progress|learning|resource/i, "Learning, Games & Courses"],
  [/report|audit|monitor|crash|telemetry|setting|integration|storage|backup/i, "Reports, Audit & Operations"],
];

export function backendModule(className, testName) {
  const cls = className.split(".").pop().replace(/Tests?$/, "");
  if (cls && cls !== "Smoke") return titleCase(cls);
  const hay = testName;
  for (const [re, name] of BACKEND_MODULE_RULES) if (re.test(hay)) return name;
  return "Other (smoke)";
}

export function parseTrx(xml) {
  const classOf = new Map();
  for (const m of xml.matchAll(/<UnitTest\b([^>]*)>([\s\S]*?)<\/UnitTest>/g)) {
    const id = attr(m[1], "id");
    const cls = attr(m[2].match(/<TestMethod\b[^>]*>/)?.[0] ?? "", "className");
    if (id && cls) classOf.set(id, cls);
  }
  const results = [];
  for (const m of xml.matchAll(/<UnitTestResult\b([^>]*?)(?:\/>|>([\s\S]*?)<\/UnitTestResult>)/g)) {
    const name = attr(m[1], "testName") ?? "(unnamed)";
    const outcome = attr(m[1], "outcome");
    const status = outcome === "Passed" ? "passed" : outcome === "Failed" ? "failed" : "skipped";
    const message = m[2]?.match(/<Message>([\s\S]*?)<\/Message>/)?.[1];
    results.push({
      area: "backend", module: backendModule(classOf.get(attr(m[1], "testId")) ?? "", name), name, status,
      durationMs: durationToMs(attr(m[1], "duration")), message: message ? decode(message) : undefined,
    });
  }
  return results;
}

// ---- web (Vitest JSON) --------------------------------------------------------------------------

export function webModule(file, root = "") {
  const normal = file.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/?$/, "/");
  // Windows drive letters differ in case between process.cwd() and Vitest's absolute paths.
  const rel = root && normal.toLowerCase().startsWith(base.toLowerCase()) ? normal.slice(base.length) : normal;
  const parts = rel.split("/");
  if (parts[0] === "src" && parts[1] === "features" && parts[2]) return titleCase(parts[2]);
  if (parts[0] === "src" && parts[1]) return `Shared: ${titleCase(parts[1])}`;
  if (parts[0] === "scripts") return "Build scripts";
  return titleCase(parts[0] ?? "Other");
}

export function parseVitestJson(report, root = "") {
  const results = [];
  for (const file of report.testResults ?? []) {
    const module = webModule(file.name, root);
    if (!file.assertionResults?.length && file.status === "failed") {
      results.push({ area: "web", module, name: file.name.split(/[\\/]/).pop(), status: "failed", durationMs: 0, message: file.message });
      continue;
    }
    for (const t of file.assertionResults ?? []) {
      results.push({
        area: "web", module, name: t.fullName ?? t.title, durationMs: Math.round(t.duration ?? 0),
        status: t.status === "passed" ? "passed" : t.status === "failed" ? "failed" : "skipped",
        message: t.failureMessages?.join("\n") || undefined,
      });
    }
  }
  return results;
}

// ---- mobile (node:test JUnit, one file per run) -------------------------------------------------

export function parseJUnit(xml, area, module) {
  const results = [];
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const body = m[2] ?? "";
    const status = /<failure\b|<error\b/.test(body) ? "failed" : /<skipped\b/.test(body) ? "skipped" : "passed";
    results.push({
      area, module, name: attr(m[1], "name") ?? "(unnamed)", status, durationMs: Math.round(Number(attr(m[1], "time") ?? 0) * 1000),
      message: status === "failed" ? decode(body.match(/<(?:failure|error)\b[^>]*?message="([^"]*)"/)?.[1] ?? "Failed") : undefined,
    });
  }
  return results;
}

export const mobileModule = (file) => titleCase(file.replace(/\\/g, "/").split("/").pop().replace(/\.test\.[a-z]+$/, ""));

// ---- end-to-end (Playwright JSON) ---------------------------------------------------------------

export const LEVELS = ["smoke", "regression", "uat"];

/** The QA level of a Playwright test: its @smoke / @regression / @uat tag (spec.tags, or in the title); untagged = regression. */
export function playwrightLevel(spec) {
  const tags = [...(spec.tags ?? []), ...(spec.title.match(/@\w+/g) ?? [])].map((t) => t.replace(/^@/, "").toLowerCase());
  return tags.find((t) => LEVELS.includes(t)) ?? "regression";
}
const isMaintenance = (spec) => [...(spec.tags ?? []), ...(spec.title.match(/@\w+/g) ?? [])].some((t) => t.replace(/^@/, "").toLowerCase() === "maintenance");

export function parsePlaywrightJson(report) {
  const results = [];
  const walk = (suite, file) => {
    for (const spec of suite.specs ?? []) {
      if (isMaintenance(spec)) continue; // data cleanup is not a test case
      for (const test of spec.tests ?? []) {
        const last = test.results?.at(-1);
        const status = test.status === "skipped" ? "skipped" : last?.status === "passed" ? "passed" : test.status === "expected" ? "passed" : "failed";
        results.push({
          area: "e2e", module: titleCase((file ?? suite.file ?? "e2e").replace(/\\/g, "/").split("/").pop().replace(/\.spec\.[a-z]+$/, "").replace(/^\d+-/, "")), level: playwrightLevel(spec), name: spec.title.replace(/\s*@\w+/g, ""), status,
          durationMs: Math.round(last?.duration ?? 0), message: last?.error?.message,
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, child.file ?? file);
  };
  for (const s of report.suites ?? []) walk(s, s.file);
  return results;
}

// ---- grouping -----------------------------------------------------------------------------------

export function groupSuites(results) {
  const map = new Map();
  for (const r of results) {
    const level = r.level ?? "regression";
    const key = `${r.area}\u0000${level}\u0000${r.module}`;
    const s = map.get(key) ?? { area: r.area, module: r.module, level, total: 0, passed: 0, failed: 0, skipped: 0, durationMs: 0, failures: [], cases: r.area === "e2e" ? [] : undefined };
    s.total++; s.durationMs += r.durationMs ?? 0;
    s.cases?.push({ name: clip(r.name, 300), status: r.status, durationMs: r.durationMs ?? 0, message: r.status === "failed" ? clip(r.message ?? null, 2000) ?? null : null });
    if (r.status === "passed") s.passed++;
    else if (r.status === "failed") {
      s.failed++;
      if (s.failures.length < 50) s.failures.push({ name: clip(r.name, 300), message: clip(r.message ?? null, 2000) ?? null });
    } else s.skipped++;
    map.set(key, s);
  }
  // The API keeps at most 500 cases per suite; counts are always kept.
  for (const s of map.values()) if (s.cases && s.cases.length > 500) delete s.cases;
  return [...map.values()].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.area.localeCompare(b.area) || a.module.localeCompare(b.module));
}

export function buildPayload(results, meta) {
  return {
    source: meta.source ?? "qa-run", environment: meta.environment || null, commit: meta.commit || null,
    startedAtUtc: meta.startedAtUtc ?? null, suites: groupSuites(results),
  };
}
