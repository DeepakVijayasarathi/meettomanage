import { useCallback, useEffect, useRef, useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Lightbulb, RefreshCw, Radio } from "lucide-react";
import { PageHeader, SectionHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, setVisibleInterval } from "@/lib/utils";
import { getAcademyHealth, type AcademyCheckStatus, type AcademyHealth as Health, type AcademyHealthOverall } from "@/api/academyHealth";
import { getLiveUsers, getTodaySessions, toFrontendLiveUsers, toFrontendSessionHistory } from "@/api/monitoring";
import { getPublicStatus, type PublicStatus, type PublicStatusSummary } from "@/api/status";
import type { LiveClassSession, SessionHistoryEntry } from "@/types";

const REFRESH_MS = 30_000;

const OVERALL: Record<AcademyHealthOverall, { label: string; box: string; text: string; Icon: typeof CheckCircle2 }> = {
  healthy: { label: "All good", box: "border-success/30 bg-success/5", text: "text-success", Icon: CheckCircle2 },
  attention: { label: "Needs attention", box: "border-warning/40 bg-warning/10", text: "text-warning-foreground", Icon: AlertTriangle },
  critical: { label: "Action needed", box: "border-destructive/30 bg-destructive/5", text: "text-destructive", Icon: AlertOctagon },
};

const CHECK: Record<AcademyCheckStatus, { label: string; pill: string; Icon: typeof CheckCircle2 }> = {
  ok: { label: "OK", pill: "border-success/30 bg-success/10 text-success", Icon: CheckCircle2 },
  warn: { label: "Warning", pill: "border-warning/40 bg-warning/10 text-warning-foreground", Icon: AlertTriangle },
  bad: { label: "Problem", pill: "border-destructive/30 bg-destructive/10 text-destructive", Icon: AlertOctagon },
  info: { label: "Info", pill: "border-border bg-muted text-muted-foreground", Icon: Info },
};

const PLATFORM: Record<PublicStatus, { label: string; dot: string }> = {
  Operational: { label: "Operational", dot: "bg-success" },
  Degraded: { label: "Degraded", dot: "bg-warning" },
  Maintenance: { label: "Maintenance", dot: "bg-muted-foreground" },
  MajorOutage: { label: "Major outage", dot: "bg-destructive" },
};

const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—");

export function StatusPill({ status }: { status: AcademyCheckStatus }) {
  const c = CHECK[status] ?? CHECK.info;
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", c.pill)}><c.Icon className="h-3.5 w-3.5" aria-hidden />{c.label}</span>;
}

export default function AcademyHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [live, setLive] = useState<LiveClassSession[]>([]);
  const [today, setToday] = useState<SessionHistoryEntry[]>([]);
  const [platform, setPlatform] = useState<PublicStatusSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const h = await getAcademyHealth();
      if (!alive.current) return;
      setHealth(h);
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error && e.message ? e.message : "Couldn't load academy health.");
    }
    // Secondary sections never block the page: each degrades to empty on its own.
    const [l, t, p] = await Promise.allSettled([getLiveUsers(), getTodaySessions(), getPublicStatus()]);
    if (!alive.current) return;
    if (l.status === "fulfilled") setLive(toFrontendLiveUsers(l.value));
    if (t.status === "fulfilled") setToday(toFrontendSessionHistory(t.value));
    if (p.status === "fulfilled") setPlatform(p.value);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const id = setVisibleInterval(() => void load(), REFRESH_MS);
    return () => { alive.current = false; clearInterval(id); };
  }, [load]);

  const drops = [...(health?.drops ?? [])].sort((a, b) => b.drops - a.drops || b.lastDropAtUtc.localeCompare(a.lastDropAtUtc));
  const overall = health ? OVERALL[health.overall] ?? OVERALL.attention : null;

  return (
    <div>
      <PageHeader
        title="Academy health"
        description="How your classes, connections and recordings are doing right now."
        actions={<>
          {health && <span className="text-xs text-muted-foreground">Updated {time(health.generatedAtUtc)}</span>}
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={refreshing}><RefreshCw className={cn("mr-1.5 h-4 w-4", refreshing && "animate-spin")} />Refresh</Button>
        </>}
      />

      {loading && !health && !error && <div className="space-y-4" role="status" aria-label="Loading academy health"><Skeleton className="h-24 w-full" /><div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-44" /><Skeleton className="h-44" /></div></div>}

      {error && !health && (
        <Card className="p-6 text-center" role="alert">
          <AlertOctagon className="mx-auto h-8 w-8 text-destructive" aria-hidden />
          <p className="mt-2 font-semibold">Couldn't load academy health</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          <Button className="mt-4" onClick={() => void load()}>Retry</Button>
        </Card>
      )}

      {health && overall && (
        <>
          <div className={cn("mb-6 flex items-start gap-3 rounded-xl border px-4 py-4 sm:items-center", overall.box)} role="status" data-testid="overall-banner">
            <overall.Icon className={cn("h-8 w-8 shrink-0", overall.text)} aria-hidden />
            <div className="min-w-0">
              <p className={cn("text-xs font-bold uppercase tracking-wide", overall.text)}>{overall.label}</p>
              <p className="text-base font-semibold text-foreground sm:text-lg">{health.headline}</p>
            </div>
          </div>
          {error && <p className="mb-4 text-xs text-warning-foreground" role="alert">Couldn't refresh just now — showing the last update. <button type="button" className="font-medium underline" onClick={() => void load()}>Retry</button></p>}

          {platform && (
            <section className="mb-6" aria-label="Meet to Manage platform status">
              <SectionHeader title="Meet to Manage platform status" />
              <div className="flex flex-wrap gap-2">
                {platform.components.map((c) => {
                  const s = PLATFORM[c.status] ?? PLATFORM.Operational;
                  return <span key={c.key} className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs"><span className={cn("h-2 w-2 rounded-full", s.dot)} aria-hidden /><span className="font-medium">{c.name}</span><span className="text-muted-foreground">{s.label}</span></span>;
                })}
              </div>
            </section>
          )}

          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            {health.checks.map((c) => (
              <Card key={c.key} className="min-w-0 p-4" data-testid={`check-${c.key}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{c.title}</h3>
                  <StatusPill status={c.status} />
                </div>
                <p className="mt-2 text-sm text-foreground">{c.summary}</p>
                {c.metrics.length > 0 && (
                  <dl className="mt-3 grid grid-cols-2 gap-2">
                    {c.metrics.map((m) => <div key={m.label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2"><dt className="truncate text-xs text-muted-foreground">{m.label}</dt><dd className="break-words text-sm font-semibold">{m.value}</dd></div>)}
                  </dl>
                )}
                {c.hint && <div className="mt-3 flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><p><span className="font-semibold">What to do: </span>{c.hint}</p></div>}
              </Card>
            ))}
          </div>

          <section className="mb-6" aria-label="Live now">
            <SectionHeader title="Live now" />
            {live.length === 0 ? <EmptyState icon={Radio} title="No live classes right now" description="Classes appear here while they are running." /> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {live.map((s) => (
                  <Card key={s.sessionId} className="min-w-0 p-4">
                    <p className="truncate font-semibold">{s.courseName}{s.batchName ? ` · ${s.batchName}` : ""}</p>
                    <p className="text-sm text-muted-foreground">{s.teacherName} · started {time(s.startedAtUtc)}</p>
                    <p className="mt-1 text-sm"><span className="font-semibold">{s.participants.length}</span> connected</p>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section className="mb-6" aria-label="Today's classes">
            <SectionHeader title="Today's classes" />
            {today.length === 0 ? <EmptyState icon={Info} title="No classes scheduled today" /> : (
              <Card className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Course</TableHead><TableHead>Teacher</TableHead><TableHead>Time</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Attended</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {today.map((s) => (
                      <TableRow key={s.sessionId}>
                        <TableCell className="font-medium">{s.courseName}{s.batchName ? ` · ${s.batchName}` : ""}</TableCell>
                        <TableCell>{s.teacherName}</TableCell>
                        <TableCell className="whitespace-nowrap">{time(s.scheduledStartAtUtc)}–{time(s.scheduledEndAtUtc)}</TableCell>
                        <TableCell>{s.status}</TableCell>
                        <TableCell className="text-right">{s.attendedCount}/{s.expectedCount}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </section>

          <section aria-label="Connection drops">
            <SectionHeader title="Connection drops (last 24 h)" description="People whose connection dropped during a class, most drops first." />
            {drops.length === 0 ? <EmptyState icon={CheckCircle2} title="No connection drops" description="Nobody lost their connection in the last 24 hours." /> : (
              <Card className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Who</TableHead><TableHead>Role</TableHead><TableHead>Class</TableHead><TableHead className="text-right">Drops</TableHead><TableHead>Last drop</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {drops.map((d) => (
                      <TableRow key={`${d.sessionId}-${d.participant}`} data-testid="drop-row" data-high={d.drops >= 3} className={cn(d.drops >= 3 && "bg-destructive/5")}>
                        <TableCell className="font-medium">{d.participant}</TableCell>
                        <TableCell>{d.role}</TableCell>
                        <TableCell>{d.className} <span className="text-xs text-muted-foreground">{time(d.scheduledStartAtUtc)}</span></TableCell>
                        <TableCell className={cn("text-right font-semibold", d.drops >= 3 && "text-destructive")}>{d.drops}{d.drops >= 3 && <span className="ml-1 text-xs font-semibold">Frequent</span>}</TableCell>
                        <TableCell className="whitespace-nowrap">{time(d.lastDropAtUtc)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
