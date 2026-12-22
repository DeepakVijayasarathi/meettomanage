import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/EmptyState";
import { ApiError } from "@/lib/api";
import { getAcademyAlerts, saveAcademyAlerts, type AcademyAlerts, type AcademyAlertSettings } from "@/api/academyAlerts";

type RuleKey = "teacherNoShow" | "repeatedDrops" | "missingRecording" | "lateStarts";

const RULES: { key: RuleKey; label: string; help: string }[] = [
  { key: "teacherNoShow", label: "Teacher did not join", help: "A class is marked as a teacher no-show." },
  { key: "repeatedDrops", label: "Repeated dropped connections", help: "One person drops 3 or more times in a class (6 or more is marked urgent)." },
  { key: "missingRecording", label: "Class finished without a recording", help: "Checked 15 minutes after the class ends." },
  { key: "lateStarts", label: "Several late starts today", help: "3 or more classes start more than 5 minutes late in one day." },
];

const RULE_LABEL: Record<string, string> = {
  teacher_no_show: "Teacher no-show", repeated_drops: "Dropped connections", missing_recording: "No recording", late_starts: "Late starts",
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** "Alerts" tab of the academy health page: opt-in alerts to the academy's admins, off until switched on here. */
export default function AcademyHealthAlerts() {
  const [saved, setSaved] = useState<AcademyAlerts | null>(null);
  const [form, setForm] = useState<AcademyAlertSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const d = await getAcademyAlerts();
      if (!alive.current) return;
      setSaved(d);
      setForm(d.settings);
    } catch (e) {
      if (alive.current) setLoadError(e instanceof ApiError && e.status === 403 ? "You do not have access to alert settings." : "Could not load alert settings.");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const set = <K extends keyof AcademyAlertSettings>(k: K, v: AcademyAlertSettings[K]) => {
    setSaveMsg(null);
    setForm((f) => (f ? { ...f, [k]: v } : f));
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const d = await saveAcademyAlerts(form);
      if (!alive.current) return;
      setSaved(d);
      setForm(d.settings);
      setSaveMsg({ ok: true, text: d.settings.enabled ? "Saved. Alerts are on." : "Saved. Alerts are off." });
    } catch (e) {
      if (alive.current) setSaveMsg({ ok: false, text: e instanceof ApiError && e.message ? e.message : "Could not save. Please try again." });
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-64 w-full" data-testid="alerts-loading" />;
  if (loadError || !form || !saved) {
    return (
      <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <p className="mb-2 text-destructive">{loadError ?? "Could not load alert settings."}</p>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" aria-hidden />Try again</Button>
      </div>
    );
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(saved.settings);
  const off = !form.enabled;

  return (
    <div className="space-y-4" data-testid="alerts-panel">
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor="alerts-master" className="flex items-center gap-2 font-semibold"><BellRing className="h-4 w-4 shrink-0" aria-hidden />Send me alerts about problems</label>
            <p className="mt-1 text-sm text-muted-foreground">
              When this is on, your academy's admins get a notification (and an email) as soon as something below happens, so you do not have to open this page. It is off until you turn it on.
            </p>
          </div>
          <Switch id="alerts-master" checked={form.enabled} onCheckedChange={(v) => set("enabled", v)} aria-label="Send alerts" />
        </div>
      </Card>

      <Card className={off ? "p-4 opacity-60" : "p-4"} aria-disabled={off}>
        <h3 className="mb-3 text-sm font-semibold">What to alert about</h3>
        <ul className="divide-y">
          {RULES.map((r) => (
            <li key={r.key} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <label htmlFor={`rule-${r.key}`} className="text-sm font-medium">{r.label}</label>
                <p className="text-xs text-muted-foreground">{r.help}</p>
              </div>
              <Switch id={`rule-${r.key}`} checked={form[r.key]} disabled={off} onCheckedChange={(v) => set(r.key, v)} aria-label={r.label} />
            </li>
          ))}
        </ul>
      </Card>

      <Card className={off ? "p-4 opacity-60" : "p-4"}>
        <h3 className="mb-3 text-sm font-semibold">How and when</h3>
        <div className="flex items-start justify-between gap-3 pb-3">
          <div className="min-w-0">
            <label htmlFor="alerts-email" className="text-sm font-medium">Also send an email</label>
            <p className="text-xs text-muted-foreground">The in-app notification is always sent. Email goes to real addresses only.</p>
          </div>
          <Switch id="alerts-email" checked={form.emailEnabled} disabled={off} onCheckedChange={(v) => set("emailEnabled", v)} aria-label="Also send an email" />
        </div>
        <div className="flex items-start justify-between gap-3 border-t pt-3">
          <div className="min-w-0">
            <label htmlFor="alerts-quiet" className="text-sm font-medium">Quiet hours</label>
            <p className="text-xs text-muted-foreground">No alerts are sent during this time (India time). If a problem is still recent afterwards, you will hear about it then.</p>
          </div>
          <Switch id="alerts-quiet" checked={form.quietHoursEnabled} disabled={off} onCheckedChange={(v) => set("quietHoursEnabled", v)} aria-label="Quiet hours" />
        </div>
        {form.quietHoursEnabled && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="quiet-start" className="mb-1 block text-xs text-muted-foreground">From</label>
              <input id="quiet-start" type="time" value={form.quietStart} disabled={off} onChange={(e) => set("quietStart", e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="quiet-end" className="mb-1 block text-xs text-muted-foreground">Until</label>
              <input id="quiet-end" type="time" value={form.quietEnd} disabled={off} onChange={(e) => set("quietEnd", e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" />
            </div>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void save()} disabled={!dirty || saving} className="min-h-11 w-full sm:w-auto">{saving ? "Saving…" : "Save alert settings"}</Button>
        {saveMsg && <p role={saveMsg.ok ? "status" : "alert"} className={saveMsg.ok ? "text-sm text-success" : "text-sm text-destructive"}>{saveMsg.text}</p>}
      </div>

      <section aria-label="Recent alerts">
        <h3 className="mb-2 text-sm font-semibold">Recent alerts</h3>
        {saved.recent.length === 0 ? (
          <EmptyState icon={BellRing} title="No alerts sent yet" description="When something needs your attention it will be listed here." />
        ) : (
          <ul className="space-y-2">
            {saved.recent.map((a, n) => (
              <li key={`${a.sentAtUtc}-${n}`} data-testid="recent-alert" className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-sm font-medium">{a.title}</span>
                  <span className="text-xs text-muted-foreground">{RULE_LABEL[a.rule] ?? a.rule} · {when(a.sentAtUtc)}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{a.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
