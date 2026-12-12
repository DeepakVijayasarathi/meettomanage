import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { saasPlatform, type TestArea, type TestRunDetail, type TestRunSummary, type TestSuiteResult } from "@/api/saas";
import { formatDuration, passRate } from "./testRunMetrics";
import { ConsoleHeader, Notices, Pill, StatStrip, panel, smallButton, td, th, useLoader } from "./saasUi";

const AREA_LABEL: Record<TestArea, string> = { backend: "Backend API", web: "Web app", mobile: "Mobile app", e2e: "End-to-end" };
const AREAS = Object.keys(AREA_LABEL) as TestArea[];

const suiteStatus = (s: TestSuiteResult) => (s.failed > 0 ? "Failed" : s.total === 0 || s.skipped === s.total ? "Skipped" : "Active");
const suiteLabel = (s: TestSuiteResult) => (s.failed > 0 ? "Failing" : s.total === 0 || s.skipped === s.total ? "Skipped" : "Passing");

const none: TestRunSummary[] = [];

export default function TestRuns() {
  return <PlatformShell><TestRunsPage /></PlatformShell>;
}

function TestRunsPage() {
  const { token } = usePlatformAdmin();
  const runs = useLoader(useCallback(() => saasPlatform.testRuns(token), [token]), none);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TestRunDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [area, setArea] = useState<TestArea | "all">("all");
  const [failingOnly, setFailingOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const activeId = selectedId ?? runs.data[0]?.id ?? null;
  useEffect(() => {
    if (!activeId) { setDetail(null); return; }
    let cancelled = false;
    setDetailError("");
    saasPlatform.testRun(token, activeId)
      .then(d => { if (!cancelled) setDetail(d); })
      .catch(err => { if (!cancelled) setDetailError(err instanceof Error ? err.message : "Could not load the test run."); });
    return () => { cancelled = true; };
  }, [token, activeId]);

  const suites = useMemo(() => (detail?.suites ?? []).filter(s => (area === "all" || s.area === area) && (!failingOnly || s.failed > 0)), [detail, area, failingOnly]);
  const totals = detail?.totals;
  const byArea = useMemo(() => AREAS.map(a => {
    const rows = (detail?.suites ?? []).filter(s => s.area === a);
    return { area: a, modules: rows.length, total: rows.reduce((n, r) => n + r.total, 0), passed: rows.reduce((n, r) => n + r.passed, 0), failed: rows.reduce((n, r) => n + r.failed, 0) };
  }).filter(r => r.modules > 0), [detail]);

  return <div className="space-y-6">
    <ConsoleHeader
      title="Test runs"
      description="Automated test results for every module of the platform: backend API, web app and mobile app. Runs are submitted by the QA runner (scripts/qa-run.mjs) after a build or release."
      actions={<button className={smallButton} onClick={() => void runs.reload()}>Refresh</button>} />
    <Notices error={runs.error || detailError} notice="" />

    {runs.loaded && runs.data.length === 0 && <section className={`${panel} p-8 text-center text-sm text-muted-foreground`}>
      No test runs have been submitted yet. Run <code className="rounded bg-muted px-1.5 py-0.5 text-xs">node scripts/qa-run.mjs --submit</code> from the web repo to record one.
    </section>}

    {runs.data.length > 0 && <>
      <section className={`${panel} flex flex-wrap items-center gap-3 p-4 sm:px-6`}>
        <label className="text-sm font-medium" htmlFor="test-run-select">Run</label>
        <select id="test-run-select" className="rounded-lg border border-input bg-card px-3 py-2 text-sm" value={activeId ?? ""} onChange={e => { setSelectedId(e.target.value); setOpen(null); }}>
          {runs.data.map(r => <option key={r.id} value={r.id}>
            {new Date(r.createdAtUtc).toLocaleString("en-IN")} · {r.source}{r.environment ? ` · ${r.environment}` : ""} · {r.totals.failed > 0 ? `${r.totals.failed} failing` : "all passing"}
          </option>)}
        </select>
        {detail?.commit && <span className="font-mono text-xs text-muted-foreground">commit {detail.commit.slice(0, 10)}</span>}
      </section>

      {totals && <StatStrip items={[
        { label: "Modules", value: detail?.suites.length ?? 0, hint: `${byArea.length} area${byArea.length === 1 ? "" : "s"}` },
        { label: "Test cases", value: totals.total.toLocaleString("en-IN"), hint: formatDuration(totals.durationMs) },
        { label: "Passed", value: totals.passed.toLocaleString("en-IN"), tone: "good", hint: `${passRate(totals.passed, totals.total)}% pass rate` },
        { label: "Failed", value: totals.failed.toLocaleString("en-IN"), tone: totals.failed > 0 ? "bad" : "default", hint: totals.skipped ? `${totals.skipped} skipped` : undefined },
      ]} />}

      {byArea.length > 0 && <section className="grid gap-3 sm:grid-cols-3">
        {byArea.map(a => <div key={a.area} className={`${panel} p-4`}>
          <p className="text-xs font-medium text-muted-foreground">{AREA_LABEL[a.area]}</p>
          <p className="mt-1 text-lg font-semibold">{a.passed}/{a.total} <span className="text-sm font-normal text-muted-foreground">passed · {a.modules} modules</span></p>
          {a.failed > 0 && <p className="text-xs font-medium text-destructive">{a.failed} failing</p>}
        </div>)}
      </section>}

      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4 sm:px-6">
          <label className="text-sm font-medium" htmlFor="test-area">Area</label>
          <select id="test-area" className="rounded-lg border border-input bg-card px-3 py-2 text-sm" value={area} onChange={e => setArea(e.target.value as TestArea | "all")}>
            <option value="all">All areas</option>
            {AREAS.map(a => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={failingOnly} onChange={e => setFailingOnly(e.target.checked)} />Failing only</label>
          <span className="ml-auto text-xs text-muted-foreground">{suites.length} module{suites.length === 1 ? "" : "s"}</span>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-[0.12em] text-muted-foreground"><tr>
            <th className={th}>Module</th><th className={th}>Area</th><th className={th}>Status</th><th className={th}>Passed</th><th className={th}>Failed</th><th className={th}>Skipped</th><th className={th}>Pass rate</th><th className={th}>Time</th></tr></thead>
          <tbody className="divide-y divide-border">{suites.map(s => {
            const key = `${s.area}/${s.module}`;
            const rate = passRate(s.passed, s.total);
            return <Fragment key={key}>
              <tr>
                <td className={`${td} font-medium`}>{s.failed > 0
                  ? <button className="text-left underline decoration-dotted underline-offset-4" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{s.module}</button>
                  : s.module}</td>
                <td className={`${td} text-xs text-muted-foreground`}>{AREA_LABEL[s.area]}</td>
                <td className={td}><Pill value={suiteStatus(s)} label={suiteLabel(s)} /></td>
                <td className={td}>{s.passed}</td>
                <td className={`${td} ${s.failed > 0 ? "font-semibold text-destructive" : ""}`}>{s.failed}</td>
                <td className={td}>{s.skipped}</td>
                <td className={td}><div className="flex items-center gap-2" title={`${rate}%`}>
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><div className={`h-full ${s.failed > 0 ? "bg-destructive" : "bg-success"}`} style={{ width: `${rate}%` }} /></div>
                  <span className="text-xs text-muted-foreground">{rate}%</span></div></td>
                <td className={`${td} whitespace-nowrap text-xs text-muted-foreground`}>{formatDuration(s.durationMs)}</td>
              </tr>
              {open === key && <tr><td colSpan={8} className="bg-red-50/60 px-5 py-4">
                <ul className="space-y-2 text-xs">{s.failures.map((f, i) => <li key={i}>
                  <span className="font-semibold text-red-800">{f.name}</span>
                  {f.message && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-card p-2 font-mono text-[11px] text-muted-foreground">{f.message}</pre>}
                </li>)}
                {s.failures.length === 0 && <li className="text-muted-foreground">No failure details were recorded.</li>}</ul>
              </td></tr>}
            </Fragment>;
          })}</tbody></table></div>
        {detail && suites.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No modules match.</p>}
      </section>
    </>}
  </div>;
}
