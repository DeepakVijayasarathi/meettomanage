import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudUpload, Database, Loader2, Play, PlugZap, RefreshCw, Save, XCircle } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import {
  getBackupConfig, getBackupFiles, getBackupRunLog, getBackupStatus, saveBackupConfig, startBackupRun, testBackupDrive,
  type BackupConfig, type BackupFile, type BackupMode, type BackupLogLine, type BackupRun, type BackupStatus,
} from "@/api/platform";
import { ConsoleHeader, Notices, StatCard, inputClass, labelClass, panel, primaryButton, smallButton, td, th, tableHead } from "./saasUi";

const fmtDate = (value?: string | null) => value ? new Date(value).toLocaleString() : "—";
const fmtSize = (bytes?: number | null) => bytes ? (bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)} GB` : `${(bytes / 1048576).toFixed(2)} MB`) : "—";
const badge: Record<string, string> = {
  success: "bg-success/15 text-success", failed: "bg-destructive/15 text-destructive", partial: "bg-warning/15 text-warning-foreground",
  running: "bg-primary/15 text-primary", dumping: "bg-primary/15 text-primary", uploading: "bg-primary/15 text-primary", pending: "bg-muted text-muted-foreground",
};
const Badge = ({ value }: { value: string }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${badge[value] ?? "bg-muted text-muted-foreground"}`}>{value}</span>;

type Form = { mode: BackupMode; intervalMinutes: number; cron: string; enabled: boolean; timeZone: string; keep: number; pgDumpPath: string; driveFolderId: string; driveClientId: string; driveClientSecret: string; driveRefreshToken: string };
const toForm = (c: BackupConfig): Form => ({ mode: c.mode, intervalMinutes: c.intervalMinutes, cron: c.cron, enabled: c.enabled, timeZone: c.timeZone, keep: c.keep, pgDumpPath: c.pgDumpPath, driveFolderId: c.driveFolderId, driveClientId: c.driveClientId, driveClientSecret: "", driveRefreshToken: "" });

export default function Backups() { return <PlatformShell><BackupsPage /></PlatformShell>; }

function BackupsPage() {
  const { token } = usePlatformAdmin();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [config, setConfig] = useState<BackupConfig | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [log, setLog] = useState<BackupLogLine[]>([]);
  const [logRun, setLogRun] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const logBox = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => f && { ...f, [key]: value });

  const loadFiles = useCallback(async () => {
    try { setFiles(await getBackupFiles(token)); } catch (err) { setError(err instanceof Error ? err.message : "Could not load the Drive files."); }
  }, [token]);

  const refresh = useCallback(async () => {
    try {
      const s = await getBackupStatus(token);
      setStatus(s);
      const id = s.current?.id ?? logRun ?? s.runs[0]?.id ?? null;
      if (id) { setLogRun(id); setLog(await getBackupRunLog(token, id)); }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load the backup status."); }
    finally { setLoaded(true); }
  }, [token, logRun]);

  useEffect(() => {
    getBackupConfig(token).then(c => { setConfig(c); setForm(toForm(c)); if (c.driveConfigured) void loadFiles(); })
      .catch(err => setError(err instanceof Error ? err.message : "Could not load the backup settings."));
    void refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Poll quickly while a backup runs (live progress), slowly otherwise.
  useEffect(() => {
    const id = window.setInterval(() => void refresh(), status?.running ? 2000 : 15000);
    return () => window.clearInterval(id);
  }, [refresh, status?.running]);
  const wasRunning = useRef(false);
  useEffect(() => { if (wasRunning.current && status && !status.running) void loadFiles(); wasRunning.current = !!status?.running; }, [status, loadFiles]);
  useEffect(() => { logBox.current?.scrollTo({ top: logBox.current.scrollHeight }); }, [log]);

  async function save(): Promise<boolean> {
    if (!form) return false;
    if (form.mode === "interval" && !(Number.isInteger(form.intervalMinutes) && form.intervalMinutes >= 5 && form.intervalMinutes <= 10080)) { setError("Enter a whole number of minutes between 5 and 10080."); return false; }
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await saveBackupConfig(token, { ...form, keep: Number(form.keep), intervalMinutes: Number(form.intervalMinutes), driveClientSecret: form.driveClientSecret || undefined, driveRefreshToken: form.driveRefreshToken || undefined });
      setConfig(saved); setForm(toForm(saved)); // secrets never stay in the page after they are submitted
      setNotice(saved.driveConfigured ? "Settings saved. The Google secrets are stored encrypted." : "Settings saved. Add the remaining Google Drive details to finish.");
      return true;
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the settings."); return false; }
    finally { setBusy(false); }
  }
  async function testDrive() {
    if (!(await save())) return;
    setBusy(true); setError(""); setNotice("");
    try { const r = await testBackupDrive(token); setNotice(`Google Drive connected. Backups will go to the folder “${r.folder}”.`); void loadFiles(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not reach Google Drive."); }
    finally { setBusy(false); }
  }
  async function runNow() {
    setBusy(true); setError(""); setNotice(""); setLog([]); setLogRun(null);
    try { await startBackupRun(token); setNotice("Backup started."); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not start the backup."); }
    finally { setBusy(false); }
  }
  async function showLog(run: BackupRun) {
    setLogRun(run.id);
    try { setLog(await getBackupRunLog(token, run.id)); } catch (err) { setError(err instanceof Error ? err.message : "Could not load the log."); }
  }

  const current = status?.current ?? status?.runs[0] ?? null;
  const last = status?.runs.find(r => r.status !== "running") ?? null;
  const byDb = files.reduce<Record<string, BackupFile[]>>((acc, f) => { (acc[f.db ?? "other"] ??= []).push(f); return acc; }, {});

  return <div className="space-y-6">
    <ConsoleHeader title="Database backups"
      description={`Backs up every tenant database to Google Drive on a schedule and keeps the latest ${config?.keep ?? 3} backups per database. Everything runs inside this platform.`}
      actions={<>
        <button className={smallButton} onClick={() => { void refresh(); void loadFiles(); }}><RefreshCw className="h-4 w-4" />Refresh</button>
        <button className={primaryButton} disabled={busy || !!status?.running || !config?.driveConfigured} onClick={() => void runNow()}>
          {status?.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{status?.running ? "Backup running…" : "Run backup now"}
        </button>
      </>} />
    <Notices error={error} notice={notice} />

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Last backup" value={last ? <span className="capitalize">{last.status}</span> : "—"} hint={last ? fmtDate(last.startedAt) : loaded ? "No runs yet" : "Loading…"}
        tone={last?.status === "success" ? "text-success" : last ? "text-destructive" : "text-foreground"} icon={last?.status === "success" ? CheckCircle2 : XCircle} />
      <StatCard label="Next scheduled run" value={config ? (config.enabled && config.driveConfigured ? "Scheduled" : "Paused") : "—"}
        hint={config?.enabled && config.driveConfigured ? (config.mode === "interval" ? `Every ${config.intervalMinutes} min · next ${fmtDate(config.nextRunUtc)}` : `${fmtDate(config.nextRunUtc)} (${config.timeZone})`) : "Enable it below once Drive is configured"} icon={Database} />
      <StatCard label="Databases (last run)" value={last ? last.total : "—"} hint={last ? `${last.ok} succeeded, ${last.failed} failed` : ""} icon={Database} />
      <StatCard label="Files on Drive" value={files.length} hint={`${Object.keys(byDb).length} database(s), ${fmtSize(files.reduce((a, f) => a + (f.size || 0), 0))}`} icon={CloudUpload} />
    </div>

    {form && config && <section className={panel}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="font-semibold">Settings</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${config.driveConfigured ? "bg-success/15 text-success" : "bg-warning/15 text-warning-foreground"}`}>{config.driveConfigured ? "Google Drive configured" : "Google Drive not configured"}</span>
      </div>
      <form className="space-y-6 p-5" autoComplete="off" onSubmit={e => { e.preventDefault(); void save(); }}>
        <div>
          <h3 className="mb-3 text-sm font-semibold">Schedule</h3>
          <fieldset className="flex flex-wrap gap-3" aria-label="Schedule type">
            {([["time", "Time based", "Run at set times (cron), e.g. every day at 02:30"], ["interval", "Interval based", "Run every N minutes, e.g. every 30 minutes"]] as const).map(([id, title, hint]) =>
              <label key={id} className={`flex min-w-64 cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-sm transition ${form.mode === id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:bg-muted/50"}`}>
                <input type="radio" name="backup-schedule-type" value={id} checked={form.mode === id} onChange={() => set("mode", id)} className="mt-1" />
                <span><span className="block font-semibold">{title}</span><span className="text-xs text-muted-foreground">{hint}</span></span>
              </label>)}
          </fieldset>
          <div className="mt-4 grid gap-4 md:grid-cols-4">
            {form.mode === "time" ? <>
              <label className={labelClass}>Cron expression<input className={`${inputClass} font-mono`} value={form.cron} maxLength={100} placeholder="30 2 * * *" onChange={e => set("cron", e.target.value)} /></label>
              <label className={labelClass}>Time zone<input className={inputClass} value={form.timeZone} maxLength={60} placeholder="Asia/Kolkata" onChange={e => set("timeZone", e.target.value)} /></label>
            </> : <label className={labelClass}>Duration (minutes)<input className={inputClass} type="number" min={5} max={10080} step={1} value={form.intervalMinutes || ""} placeholder="30" onChange={e => set("intervalMinutes", e.target.value === "" ? 0 : Number(e.target.value))} /></label>}
            <label className={labelClass}>Backups to keep per database<input className={inputClass} type="number" min={1} max={30} value={form.keep} onChange={e => set("keep", Number(e.target.value))} /></label>
            <label className="flex items-end gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={form.enabled} onChange={e => set("enabled", e.target.checked)} />Scheduled backups enabled</label>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{form.mode === "time"
            ? <>Cron is minute hour day month weekday in the chosen time zone. <code>30 2 * * *</code> = every day at 02:30.</>
            : <>A backup runs every <b>{form.intervalMinutes || "N"}</b> minutes, counted from the last backup (or from when you save this). Minimum 5, maximum 10080 (7 days).</>} Older backups beyond the number to keep are deleted from Drive after each successful upload.</p>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold">Google Drive</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <label className={`${labelClass} md:col-span-2`}>Drive folder (link or ID)<input className={inputClass} value={form.driveFolderId} maxLength={300} spellCheck={false} placeholder="https://drive.google.com/drive/folders/…" onChange={e => set("driveFolderId", e.target.value)} /></label>
            <label className={labelClass}>OAuth client ID<input className={inputClass} value={form.driveClientId} maxLength={250} spellCheck={false} onChange={e => set("driveClientId", e.target.value)} /></label>
            <label className={labelClass}>OAuth client secret
              <input className={inputClass} type="password" value={form.driveClientSecret} maxLength={250} autoComplete="new-password" spellCheck={false}
                placeholder={config.hasDriveClientSecret ? "•••••••• saved — leave blank to keep" : "Paste the client secret"} onChange={e => set("driveClientSecret", e.target.value)} /></label>
            <label className={`${labelClass} md:col-span-2`}>Refresh token
              <input className={inputClass} type="password" value={form.driveRefreshToken} maxLength={600} autoComplete="new-password" spellCheck={false}
                placeholder={config.hasDriveRefreshToken ? "•••••••• saved — leave blank to keep" : "Paste the refresh token for the Google account that owns the folder"} onChange={e => set("driveRefreshToken", e.target.value)} /></label>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">The client secret and refresh token are encrypted before they are stored and are never shown again, here or through the API. Create an OAuth client (type “Desktop app”) in Google Cloud with the Drive API enabled, and authorise the Google account that owns the folder to obtain the refresh token.</p>
        </div>
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Advanced</summary>
          <label className={`${labelClass} mt-3 block max-w-xl`}>pg_dump path (optional)<input className={`${inputClass} font-mono`} value={form.pgDumpPath} maxLength={400} spellCheck={false} placeholder="Leave blank to use pg_dump from the server's PATH" onChange={e => set("pgDumpPath", e.target.value)} /></label>
          <p className="mt-2 text-xs text-muted-foreground">Needed only when the server hosting this API has no pg_dump on its PATH. The deployed image already includes it. Databases are reached with the platform's own PostgreSQL connection.</p>
        </details>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={primaryButton} disabled={busy}><Save className="h-4 w-4" />Save settings</button>
          <button type="button" className={smallButton} disabled={busy} onClick={() => void testDrive()}><PlugZap className="h-4 w-4" />Save &amp; test Drive connection</button>
        </div>
      </form>
    </section>}

    <section className={`${panel} p-5`}>
      <div className="flex items-center justify-between"><h2 className="font-semibold">{status?.running ? "Current run" : "Latest run"}</h2>{current && <Badge value={current.status} />}</div>
      {current ? <>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${current.total ? current.done / current.total * 100 : 0}%` }} /></div>
        <p className="mt-2 text-xs text-muted-foreground">{current.done}/{current.total} databases · {current.ok} ok · {current.failed} failed · started {fmtDate(current.startedAt)}</p>
        {current.error && <p className="mt-2 text-sm text-destructive">{current.error}</p>}
        <div className="mt-3 max-h-56 overflow-auto rounded-lg border"><table className="w-full text-left text-xs"><tbody>
          {current.items.map(i => <tr key={i.db} className="border-t first:border-t-0"><td className="px-3 py-2 font-medium">{i.code}</td><td className="px-3 py-2"><Badge value={i.status} /></td><td className="px-3 py-2">{fmtSize(i.size)}</td><td className="px-3 py-2 text-destructive">{i.error}</td></tr>)}
        </tbody></table></div>
      </> : <p className="mt-4 text-sm text-muted-foreground">{loaded ? "No backup has run yet." : "Loading…"}</p>}
    </section>

    <section className={panel}>
      <div className="border-b border-border px-5 py-4"><h2 className="font-semibold">Live log</h2></div>
      <div ref={logBox} className="h-64 overflow-auto rounded-b-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
        {log.length === 0 ? <span className="text-slate-500">No log to show. Start a backup or pick a run from the history.</span>
          : log.map((l, i) => <div key={i} className={l.level === "error" ? "text-red-400" : ""}>{new Date(l.t).toLocaleTimeString()}  {l.msg}</div>)}
      </div>
    </section>

    <div className="grid gap-5 xl:grid-cols-2">
      <section className={`${panel} overflow-hidden`}>
        <div className="border-b border-border px-5 py-4"><h2 className="font-semibold">Run history</h2></div>
        <div className="max-h-96 overflow-auto"><table className="w-full text-left text-sm">
          <thead className={tableHead}><tr><th className={th}>Started</th><th className={th}>Trigger</th><th className={th}>Result</th><th className={th} /></tr></thead>
          <tbody>{(status?.runs ?? []).map(r => <tr key={r.id} className="border-t border-border"><td className={td}>{fmtDate(r.startedAt)}</td><td className={`${td} capitalize`}>{r.trigger}</td>
            <td className={td}><Badge value={r.status} /> <span className="text-xs text-muted-foreground">{r.ok}/{r.total}</span></td><td className={td}><button className={smallButton} onClick={() => void showLog(r)}>Log</button></td></tr>)}
            {loaded && !status?.runs.length && <tr><td className={`${td} text-muted-foreground`} colSpan={4}>No runs yet.</td></tr>}</tbody>
        </table></div>
      </section>
      <section className={`${panel} overflow-hidden`}>
        <div className="border-b border-border px-5 py-4"><h2 className="font-semibold">Backups on Google Drive</h2></div>
        <div className="max-h-96 overflow-auto"><table className="w-full text-left text-sm">
          <thead className={tableHead}><tr><th className={th}>File</th><th className={th}>Size</th><th className={th}>Created</th></tr></thead>
          <tbody>{Object.entries(byDb).map(([db, list]) => <Fragment key={db}>
            <tr className="border-t border-border bg-muted/40"><td className={`${td} font-semibold`} colSpan={3}>{db} <span className="font-normal text-muted-foreground">({list.length})</span></td></tr>
            {list.map(f => <tr key={f.id} className="border-t border-border"><td className={`${td} break-all font-mono text-xs`}>{f.name}</td><td className={td}>{fmtSize(f.size)}</td><td className={td}>{fmtDate(f.createdTime)}</td></tr>)}
          </Fragment>)}
            {!files.length && <tr><td className={`${td} text-muted-foreground`} colSpan={3}>No backups on Drive yet.</td></tr>}</tbody>
        </table></div>
      </section>
    </div>
  </div>;
}
