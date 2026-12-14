import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { saasPlatform, type BrowserRunStatus, type TestLevel, type TestRunDetail, type TestRunSummary, type TestSuiteResult } from "@/api/saas";
import { formatDuration, passRate } from "./testRunMetrics";
import { ConsoleHeader, Notices, Pill, StatStrip, panel, primaryButton, smallButton, td, th, useLoader } from "./saasUi";

const LEVELS: { id: TestLevel; label: string; question: string; description: string; command: string }[] = [
  { id: "smoke", label: "Smoke", question: "Is it alive?", command: "--only live --level smoke",
    description: "A minute-long, read-only check after every deploy: the API answers, sign-in works, public pages load and the admin dashboard opens. If this is red, stop and fix before anything else." },
  { id: "regression", label: "Regression", question: "Did anything break?", command: "--only live --level regression",
    description: "Every portal's menus, role isolation, form validation and the admin set-up journeys (departments, courses, plans, batches, sessions, users), plus the backend, web and mobile unit suites. Run before each release." },
  { id: "uat", label: "UAT", question: "Does it work the way a user needs?", command: "--only live --level uat",
    description: "Business scenarios from start to finish across roles: a parent adds a child, the admin approves it and the child appears in the student portal; the admin schedules a class and the teacher sees it. Run before sign-off." },
];

const none: TestRunSummary[] = [];
const noBrowser: BrowserRunStatus | null = null;
const levelOf = (s: TestSuiteResult): TestLevel => s.level ?? "regression";

export default function QaMonitor() {
  return <PlatformShell><QaMonitorPage /></PlatformShell>;
}

/** Latest result per level, plus its trend over the recent runs. */
function QaMonitorPage() {
  const { token } = usePlatformAdmin();
  const runs = useLoader(useCallback(() => saasPlatform.testRuns(token), [token]), none);
  const [level, setLevel] = useState<TestLevel>("smoke");
  const [detail, setDetail] = useState<TestRunDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [failingOnly, setFailingOnly] = useState(false);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState(false);
  const browser = useLoader(useCallback(() => saasPlatform.browserStatus(token), [token]), noBrowser);
  const browserActive = !!(browser.data?.queued || browser.data?.running);
  const wasActive = useRef(false);

  // While Jenkins is working, check on it; when it finishes, show the new results.
  const { reload: reloadBrowser } = browser;
  const { reload: reloadRuns } = runs;
  useEffect(() => {
    if (!browserActive) return;
    const timer = setInterval(() => void reloadBrowser(), 8000);
    return () => clearInterval(timer);
  }, [browserActive, reloadBrowser]);
  useEffect(() => {
    if (wasActive.current && !browserActive) {
      void reloadRuns();
      setNotice(browser.data?.lastResult === "SUCCESS" ? "Browser run finished: all checks passed." : `Browser run finished (${(browser.data?.lastResult ?? "unknown").toLowerCase()}). The results are below.`);
    }
    wasActive.current = browserActive;
  }, [browserActive, browser.data?.lastResult, reloadRuns]);

  // The run shown for a level is the newest run that actually contains that level.
  const latestFor = useMemo(() => {
    const m: Partial<Record<TestLevel, TestRunSummary>> = {};
    for (const l of LEVELS) m[l.id] = runs.data.find(r => (r.levels?.[l.id]?.total ?? (l.id === "regression" ? r.totals.total : 0)) > 0);
    return m;
  }, [runs.data]);
  const current = latestFor[level];
  const currentId = current?.id;

  useEffect(() => {
    if (!currentId) { setDetail(null); return; }
    let cancelled = false;
    setDetailError("");
    saasPlatform.testRun(token, currentId)
      .then(d => { if (!cancelled) setDetail(d); })
      .catch(err => { if (!cancelled) setDetailError(err instanceof Error ? err.message : "Could not load the test run."); });
    return () => { cancelled = true; };
  }, [token, currentId]);

  const suites = useMemo(() => (detail?.suites ?? []).filter(s => levelOf(s) === level && (!failingOnly || s.failed > 0)), [detail, level, failingOnly]);
  const totals = current?.levels?.[level] ?? (level === "regression" ? current?.totals : undefined);
  const trend = useMemo(() => runs.data.filter(r => (r.levels?.[level]?.total ?? (level === "regression" ? r.totals.total : 0)) > 0).slice(0, 12).reverse()
    .map(r => { const t = r.levels?.[level] ?? r.totals; return { id: r.id, at: r.createdAtUtc, rate: passRate(t.passed, t.total), failed: t.failed }; }), [runs.data, level]);
  const meta = LEVELS.find(l => l.id === level)!;

  const runBrowser = async () => {
    setStarting(true); setRunError(""); setNotice("");
    try {
      const res = await saasPlatform.runBrowser(token, level);
      setNotice(res.message);
      await reloadBrowser();
    } catch (err) { setRunError(err instanceof Error ? err.message : "The browser run could not be started."); }
    finally { setStarting(false); }
  };

  const runSmoke = async () => {
    setRunning(true); setRunError(""); setNotice("");
    try {
      const run = await saasPlatform.runSmoke(token);
      setNotice(run.totals.failed > 0 ? `Smoke finished: ${run.totals.failed} of ${run.totals.total} checks failed.` : `Smoke finished: all ${run.totals.passed} checks passed.`);
      await runs.reload();
    } catch (err) { setRunError(err instanceof Error ? err.message : "The smoke run could not be completed."); }
    finally { setRunning(false); }
  };

  return <div className="space-y-6">
    <ConsoleHeader
      title="QA Monitor"
      description="The three levels of UI quality assurance, run with Playwright against the live site: Smoke, Regression and UAT. Every test case is listed with its latest result."
      actions={<button className={smallButton} onClick={() => void runs.reload()}>Refresh</button>} />
    <Notices error={runs.error || detailError || runError} notice={notice} />

    <section className="grid gap-3 sm:grid-cols-3" role="tablist" aria-label="QA level">
      {LEVELS.map(l => {
        const run = latestFor[l.id];
        const t = run?.levels?.[l.id] ?? (l.id === "regression" ? run?.totals : undefined);
        const status = !t ? "none" : t.failed > 0 ? "bad" : "good";
        return <button key={l.id} role="tab" aria-selected={level === l.id} onClick={() => { setLevel(l.id); setOpen(null); }}
          className={`${panel} p-4 text-left transition-colors ${level === l.id ? "ring-2 ring-primary" : "hover:bg-muted/40"}`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">{l.label}</span>
            <span className={`h-2.5 w-2.5 rounded-full ${status === "good" ? "bg-success" : status === "bad" ? "bg-destructive" : "bg-muted-foreground/40"}`} aria-label={status === "good" ? "passing" : status === "bad" ? "failing" : "no runs yet"} />
          </div>
          <p className="text-xs text-muted-foreground">{l.question}</p>
          <p className="mt-2 text-lg font-semibold">{t ? `${t.passed}/${t.total}` : "—"} <span className="text-sm font-normal text-muted-foreground">{t ? `passed · ${passRate(t.passed, t.total)}%` : "not run yet"}</span></p>
          {t && t.failed > 0 && <p className="text-xs font-medium text-destructive">{t.failed} failing</p>}
        </button>;
      })}
    </section>

    <section className={`${panel} p-4 sm:px-6`}>
      <h2 className="text-sm font-semibold">{meta.label} — {meta.question}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{meta.description}</p>
      {level === "smoke" && <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={primaryButton} disabled={running} onClick={() => void runSmoke()}>{running ? "Running smoke…" : "Run smoke now"}</button>
        <span className="text-xs text-muted-foreground">Checks the API, access protection and public pages from the server in a few seconds, with no sign-in and no data changes.</span>
      </div>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className={level === "smoke" ? smallButton : primaryButton} disabled={starting || browserActive || browser.data?.configured === false} onClick={() => void runBrowser()}>
          {browserActive ? (browser.data?.queued ? "Queued in Jenkins…" : "Running in browser…") : `Run ${meta.label} in browser`}
        </button>
        <span className="text-xs text-muted-foreground">
          {browser.data?.configured === false
            ? "Browser runs are not set up yet (see Docs/QA_MONITOR_SETUP.md)."
            : browserActive ? "A real browser is working through the live site. Results appear here when it finishes."
            : `A real browser signs in to the test academy${level === "smoke" ? " and opens the admin dashboard" : ""}; it takes a few minutes.`}
        </span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">From a terminal: <code className="rounded bg-muted px-1.5 py-0.5">node scripts/qa-run.mjs {meta.command} --submit</code></p>
    </section>

    {runs.loaded && !current && <section className={`${panel} p-8 text-center text-sm text-muted-foreground`}>
      No {meta.label} run has been submitted yet.
    </section>}

    {current && <>
      {totals && <StatStrip items={[
        { label: "Test cases", value: totals.total.toLocaleString("en-IN"), hint: formatDuration(totals.durationMs) },
        { label: "Passed", value: totals.passed.toLocaleString("en-IN"), tone: "good", hint: `${passRate(totals.passed, totals.total)}% pass rate` },
        { label: "Failed", value: totals.failed.toLocaleString("en-IN"), tone: totals.failed > 0 ? "bad" : "default" },
        { label: "Last run", value: new Date(current.createdAtUtc).toLocaleDateString("en-IN"), hint: `${new Date(current.createdAtUtc).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}${current.environment ? ` · ${current.environment}` : ""}` },
      ]} />}

      {trend.length > 1 && <section className={`${panel} p-4 sm:px-6`}>
        <p className="mb-2 text-xs font-medium text-muted-foreground">Pass rate over the last {trend.length} runs</p>
        <div className="flex h-16 items-end gap-1.5" role="img" aria-label={`Pass rate trend: ${trend.map(t => `${t.rate}%`).join(", ")}`}>
          {trend.map(t => <div key={t.id} title={`${new Date(t.at).toLocaleString("en-IN")} — ${t.rate}%${t.failed ? `, ${t.failed} failing` : ""}`}
            className={`flex-1 rounded-t ${t.failed > 0 ? "bg-destructive" : "bg-success"}`} style={{ height: `${Math.max(t.rate, 4)}%` }} />)}
        </div>
      </section>}

      <section className={`${panel} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4 sm:px-6">
          <span className="text-sm font-medium">{meta.label} test cases</span>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={failingOnly} onChange={e => setFailingOnly(e.target.checked)} />Failing only</label>
          <span className="ml-auto text-xs text-muted-foreground">{suites.length} group{suites.length === 1 ? "" : "s"}</span>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-[0.12em] text-muted-foreground"><tr>
            <th className={th}>Group</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Passed</th><th className={th}>Failed</th><th className={th}>Skipped</th><th className={th}>Time</th></tr></thead>
          <tbody className="divide-y divide-border">{suites.map(s => {
            const key = `${s.area}/${s.module}`;
            const expandable = (s.cases?.length ?? 0) > 0 || s.failures.length > 0;
            return <Fragment key={key}>
              <tr>
                <td className={`${td} font-medium`}>{expandable
                  ? <button className="text-left underline decoration-dotted underline-offset-4" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{s.module}</button>
                  : s.module}</td>
                <td className={`${td} text-xs text-muted-foreground`}>{s.area === "e2e" ? "UI (Playwright)" : s.area === "backend" ? "Backend API" : s.area === "web" ? "Web unit" : "Mobile unit"}</td>
                <td className={td}><Pill value={s.failed > 0 ? "Failed" : "Active"} label={s.failed > 0 ? "Failing" : "Passing"} /></td>
                <td className={td}>{s.passed}</td>
                <td className={`${td} ${s.failed > 0 ? "font-semibold text-destructive" : ""}`}>{s.failed}</td>
                <td className={td}>{s.skipped}</td>
                <td className={`${td} whitespace-nowrap text-xs text-muted-foreground`}>{formatDuration(s.durationMs)}</td>
              </tr>
              {open === key && <tr><td colSpan={7} className="bg-muted/30 px-5 py-4">
                {s.cases && s.cases.length > 0
                  ? <ul className="space-y-1.5 text-xs">{s.cases.map((c, i) => <li key={i} className="flex flex-wrap items-start gap-2">
                      <span className={`mt-0.5 inline-block w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase ${c.status === "passed" ? "bg-success/15 text-success" : c.status === "failed" ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground"}`}>{c.status}</span>
                      <span className="min-w-0 flex-1">{c.name}{c.message && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-card p-2 font-mono text-[11px] text-muted-foreground">{c.message}</pre>}</span>
                      <span className="shrink-0 text-muted-foreground">{formatDuration(c.durationMs)}</span>
                    </li>)}</ul>
                  : <ul className="space-y-2 text-xs">{s.failures.map((f, i) => <li key={i}><span className="font-semibold text-destructive">{f.name}</span>
                      {f.message && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-card p-2 font-mono text-[11px] text-muted-foreground">{f.message}</pre>}</li>)}</ul>}
              </td></tr>}
            </Fragment>;
          })}</tbody></table></div>
        {detail && suites.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No groups match.</p>}
      </section>
    </>}
  </div>;
}
