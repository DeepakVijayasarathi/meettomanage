import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudUpload, Database, KeyRound, Loader2, Play, RefreshCw, Save, XCircle } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import {
  getBackupConfig, getBackupFiles, getBackupRunLog, getBackupStatus, saveBackupConfig, saveBackupSettings, startBackupRun,
  type BackupConfig, type BackupFile, type BackupLogLine, type BackupRun, type BackupStatus,
} from "@/api/platform";
import { ConsoleHeader, Notices, StatCard, inputClass, labelClass, panel, primaryButton, smallButton, td, th, tableHead } from "./saasUi";

const fmtDate = (value?: string | null) => value ? new Date(value).toLocaleString() : "—";
const fmtSize = (bytes?: number) => bytes ? (bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)} GB` : `${(bytes / 1048576).toFixed(2)} MB`) : "—";
const badge: Record<string, string> = {
  success: "bg-success/15 text-success", failed: "bg-destructive/15 text-destructive", partial: "bg-warning/15 text-warning-foreground",
  running: "bg-primary/15 text-primary", dumping: "bg-primary/15 text-primary", uploading: "bg-primary/15 text-primary", pending: "bg-muted text-muted-foreground",
};
const Badge = ({ value }: { value: string }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${badge[value] ?? "bg-muted text-muted-foreground"}`}>{value}</span>;

export default function Backups() { return <PlatformShell><BackupsPage /></PlatformShell>; }

function BackupsPage() {
  const { token } = usePlatformAdmin();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [log, setLog] = useState<BackupLogLine[]>([]);
  const [logRun, setLogRun] = useState<string | null>(null);
  const [cron, setCron] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [config, setConfig] = useState<BackupConfig | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const configured = useRef(false);
  const formTouched = useRef(false);
  const logBox = useRef<HTMLDivElement>(null);

  const loadFiles = useCallback(async () => {
    if (!configured.current) return;
    try { setFiles(await getBackupFiles(token)); } catch (err) { setError(err instanceof Error ? err.message : "Could not load Drive files."); }
  }, [token]);

  const refresh = useCallback(async () => {
    if (!configured.current) { setLoaded(true); return; }
    try {
      const s = await getBackupStatus(token);
      setStatus(s); setError("");
      if (!formTouched.current) { setCron(s.settings.cron); setEnabled(s.settings.enabled); }
      const id = s.current?.id ?? logRun;
      if (id) { setLogRun(id); setLog(await getBackupRunLog(token, id)); }
      return s;
    } catch (err) { setError(err instanceof Error ? err.message : "Could not reach the backup service."); }
    finally { setLoaded(true); }
  }, [token, logRun]);

  useEffect(() => {
    getBackupConfig(token)
      .then(c => { setConfig(c); setBaseUrl(c.baseUrl); configured.current = c.configured; })
      .catch(err => setError(err instanceof Error ? err.message : "Could not load the connection settings."))
      .then(() => refresh()).then(() => loadFiles());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Poll quickly while a backup is running (live progress), slowly otherwise.
  useEffect(() => {
    const id = window.setInterval(() => { void refresh(); }, status?.running ? 2000 : 15000);
    return () => window.clearInterval(id);
  }, [refresh, status?.running]);
  const wasRunning = useRef(false);
  useEffect(() => { if (wasRunning.current && status && !status.running) void loadFiles(); wasRunning.current = !!status?.running; }, [status, loadFiles]);
  useEffect(() => { logBox.current?.scrollTo({ top: logBox.current.scrollHeight }); }, [log]);

  async function saveConnection() {
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await saveBackupConfig(token, { baseUrl: baseUrl.trim(), apiKey: apiKey || undefined });
      setApiKey(""); // the secret never stays in the page after it is submitted
      setConfig(saved); setBaseUrl(saved.baseUrl); configured.current = saved.configured;
      setNotice(saved.configured ? "Connection saved. The API key is stored encrypted." : "Address saved. Enter the API key to finish.");
      await refresh(); await loadFiles();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the connection."); }
    finally { setBusy(false); }
  }
  async function runNow() {
    setBusy(true); setError(""); setNotice(""); setLog([]);
    try { await startBackupRun(token); setNotice("Backup started."); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not start the backup."); }
    finally { setBusy(false); }
  }
  async function saveSchedule() {
    setBusy(true); setError(""); setNotice("");
    try { await saveBackupSettings(token, { cron: cron.trim(), enabled }); formTouched.current = false; setNotice("Schedule saved."); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not save the schedule."); }
    finally { setBusy(false); }
  }
  async function showLog(run: BackupRun) {
    setLogRun(run.id);
    try { setLog(await getBackupRunLog(token, run.id)); } catch (err) { setError(err instanceof Error ? err.message : "Could not load the log."); }
  }

  const current = status?.current ?? status?.runs[0] ?? null;
  const last = status?.runs.find(r => r.status !== "running") ?? null;
  const byDb = files.reduce<Record<string, BackupFile[]>>((acc, f) => { (acc[f.db] ??= []).push(f); return acc; }, {});

  return <div className="space-y-6">
    <ConsoleHeader title="Database backups"
      description={`Backs up every tenant database to Google Drive on a schedule and keeps the latest ${status?.keep ?? 3} backups per database.`}
      actions={<>
        <button className={smallButton} onClick={() => { void refresh(); void loadFiles(); }}><RefreshCw className="h-4 w-4" />Refresh</button>
        <button className={primaryButton} disabled={busy || !!status?.running || !status || !config?.configured} onClick={() => void runNow()}>
          {status?.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{status?.running ? "Backup running…" : "Run backup now"}
        </button>
      </>} />
    <Notices error={error} notice={notice} />
    <section className={panel}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4" />Connection</h2>
        {config && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${config.configured ? "bg-success/15 text-success" : "bg-warning/15 text-warning-foreground"}`}>{config.configured ? "Configured" : "Not configured"}</span>}
      </div>
      <form className="grid gap-4 p-5 md:grid-cols-2" autoComplete="off" onSubmit={e => { e.preventDefault(); void saveConnection(); }}>
        <label className={labelClass}>Backup service address
          <input className={inputClass} value={baseUrl} placeholder="http://localhost:4400" maxLength={300} inputMode="url" spellCheck={false} onChange={e => setBaseUrl(e.target.value)} />
        </label>
        <label className={labelClass}>API key
          <input className={inputClass} type="password" value={apiKey} maxLength={256} autoComplete="new-password" spellCheck={false}
            placeholder={config?.hasApiKey ? "•••••••• saved — leave blank to keep" : "Paste the key from the backup tool's .env"} onChange={e => setApiKey(e.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground md:col-span-2">The key is encrypted before it is stored and is never shown again, here or through the API. Plain http is accepted only for localhost and private networks; use https for anything else.</p>
        <div className="md:col-span-2"><button type="submit" className={primaryButton} disabled={busy || !baseUrl.trim() || (!config?.hasApiKey && !apiKey)}><Save className="h-4 w-4" />Save connection</button></div>
      </form>
    </section>
    {status && !status.driveConfigured && <section className={`${panel} border-warning/40 p-4 text-sm text-warning-foreground`}>Google Drive is not configured on the backup service, so backups will fail until it is.</section>}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Last backup" value={last ? <span className="capitalize">{last.status}</span> : "—"} hint={last ? fmtDate(last.startedAt) : loaded ? "No runs yet" : "Loading…"}
        tone={last?.status === "success" ? "text-success" : last ? "text-destructive" : "text-foreground"} icon={last?.status === "success" ? CheckCircle2 : XCircle} />
      <StatCard label="Schedule" value={status ? (status.settings.enabled ? "Active" : "Paused") : "—"} hint={status ? `${status.settings.cron} (${status.timezone})` : ""} icon={Database} />
      <StatCard label="Databases (last run)" value={last ? last.total : "—"} hint={last ? `${last.ok} succeeded, ${last.failed} failed` : ""} icon={Database} />
      <StatCard label="Files on Drive" value={files.length} hint={`${Object.keys(byDb).length} database(s), ${fmtSize(files.reduce((a, f) => a + (f.size || 0), 0))}`} icon={CloudUpload} />
    </div>

    <div className="grid gap-5 xl:grid-cols-5">
      <section className={`${panel} p-5 xl:col-span-2`}>
        <h2 className="font-semibold">Schedule</h2>
        <div className="mt-4 space-y-4">
          <label className={labelClass}>Cron expression
            <input className={`${inputClass} font-mono`} value={cron} placeholder="30 2 * * *" onChange={e => { formTouched.current = true; setCron(e.target.value); }} />
          </label>
          <p className="text-xs text-muted-foreground">minute hour day month weekday, in {status?.timezone ?? "server"} time. Example: <code>30 2 * * *</code> = every day at 02:30.</p>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={enabled} onChange={e => { formTouched.current = true; setEnabled(e.target.checked); }} />Scheduled backups enabled</label>
          <button className={primaryButton} disabled={busy || !cron.trim()} onClick={() => void saveSchedule()}><Save className="h-4 w-4" />Save schedule</button>
        </div>
      </section>

      <section className={`${panel} p-5 xl:col-span-3`}>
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
    </div>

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
