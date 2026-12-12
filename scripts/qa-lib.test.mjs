import { describe, expect, it } from "vitest";
import { backendModule, buildPayload, durationToMs, groupSuites, mobileModule, parseJUnit, parsePlaywrightJson, parseTrx, parseVitestJson, webModule } from "./qa-lib.mjs";

const trx = `<?xml version="1.0"?><TestRun><Results>
<UnitTestResult testId="a1" testName="Invoice_total" duration="00:00:01.5000000" outcome="Passed" />
<UnitTestResult testId="a2" testName="Pay &amp; refund" duration="00:00:00.0100000" outcome="Failed"><Output><ErrorInfo><Message>Expected &lt;118&gt;</Message></ErrorInfo></Output></UnitTestResult>
<UnitTestResult testId="a3" testName="Store_BookDemo_RejectsTooSoon" duration="00:00:00.0010000" outcome="Passed" />
<UnitTestResult testId="a4" testName="Skipped_one" duration="00:00:00" outcome="NotExecuted" />
</Results><TestDefinitions>
<UnitTest name="x" id="a1"><Execution id="e"/><TestMethod codeBase="d" className="iucs.meettomanage.tests.StaffPayoutTests" name="Invoice_total" /></UnitTest>
<UnitTest name="y" id="a2"><TestMethod className="iucs.meettomanage.tests.SmokeTests" name="Pay" /></UnitTest>
<UnitTest name="z" id="a3"><TestMethod className="iucs.meettomanage.tests.SmokeTests" name="s" /></UnitTest>
<UnitTest name="w" id="a4"><TestMethod className="iucs.meettomanage.tests.GameXpTests" name="s" /></UnitTest>
</TestDefinitions></TestRun>`;

describe("qa-lib", () => {
  it("parses TRX outcomes, durations, messages and module names", () => {
    const r = parseTrx(trx);
    expect(r.map((x) => [x.module, x.status])).toEqual([
      ["Staff Payout", "passed"], ["Billing, Fees & Payouts", "failed"], ["Admission, Demos & Store", "passed"], ["Game Xp", "skipped"],
    ]);
    expect(r[0].durationMs).toBe(1500);
    expect(r[1].message).toBe("Expected <118>");
    expect(r[1].name).toBe("Pay & refund");
  });

  it("falls back to a catch-all module for unmatched smoke tests", () => {
    expect(backendModule("ns.SmokeTests", "Zzz_Unknown")).toBe("Other (smoke)");
    expect(backendModule("ns.CrmTests", "x")).toBe("Crm");
  });

  it("parses durations", () => {
    expect(durationToMs("00:01:02.5000000")).toBe(62500);
    expect(durationToMs("1.00:00:00")).toBe(86_400_000);
    expect(durationToMs("bad")).toBe(0);
  });

  it("maps web test files to feature modules", () => {
    expect(webModule("C:\\p\\meettomanage\\src\\features\\platform\\Plans.test.tsx", "C:\\p\\meettomanage")).toBe("Platform");
    expect(webModule("C:/p/meettomanage/src/features/admin/A.test.tsx", "c:\\p\\meettomanage")).toBe("Admin");
    expect(webModule("/p/src/lib/api.test.ts", "/p")).toBe("Shared: Lib");
    expect(webModule("/p/scripts/qa-lib.test.mjs", "/p")).toBe("Build scripts");
  });

  it("parses Vitest JSON including whole-file failures", () => {
    const r = parseVitestJson({ testResults: [
      { name: "/p/src/features/admin/A.test.tsx", status: "failed", assertionResults: [
        { fullName: "a works", status: "passed", duration: 3 }, { fullName: "a breaks", status: "failed", failureMessages: ["boom"] }, { fullName: "todo", status: "todo" }] },
      { name: "/p/src/features/admin/B.test.tsx", status: "failed", assertionResults: [], message: "import error" },
    ] }, "/p");
    expect(r.map((x) => x.status)).toEqual(["passed", "failed", "skipped", "failed"]);
    expect(r[3].message).toBe("import error");
  });

  it("parses node:test JUnit and Playwright JSON", () => {
    const j = parseJUnit(`<testsuites><testcase name="ok" time="0.002"/><testcase name="bad" time="0.1"><failure message="nope"/></testcase><testcase name="s"><skipped/></testcase></testsuites>`, "mobile", mobileModule("src/lib/sessions.test.ts"));
    expect(j.map((x) => x.status)).toEqual(["passed", "failed", "skipped"]);
    expect(j[0].module).toBe("Sessions");
    expect(j[1].message).toBe("nope");
    const p = parsePlaywrightJson({ suites: [{ file: "critical-flows.spec.ts", specs: [
      { title: "login", tests: [{ status: "expected", results: [{ status: "passed", duration: 5 }] }] },
      { title: "pay", tests: [{ status: "unexpected", results: [{ status: "failed", duration: 9, error: { message: "timeout" } }] }] }] }] });
    expect(p.map((x) => [x.module, x.status])).toEqual([["Critical Flows", "passed"], ["Critical Flows", "failed"]]);
  });

  it("groups results per area+module and totals add up", () => {
    const suites = groupSuites([
      { area: "web", module: "A", name: "1", status: "passed", durationMs: 5 },
      { area: "web", module: "A", name: "2", status: "failed", durationMs: 5, message: "x" },
      { area: "backend", module: "A", name: "3", status: "skipped", durationMs: 0 },
    ]);
    expect(suites).toHaveLength(2);
    const web = suites.find((s) => s.area === "web");
    expect(web).toMatchObject({ total: 2, passed: 1, failed: 1, skipped: 0, durationMs: 10 });
    expect(web.failures).toEqual([{ name: "2", message: "x" }]);
    for (const s of suites) expect(s.passed + s.failed + s.skipped).toBe(s.total);
    expect(buildPayload([], { environment: "" }).environment).toBeNull();
  });
});
