import { useCallback, useEffect, useRef, useState } from "react";
import { AlertOctagon, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Download, Info, Lightbulb, RefreshCw, Radio } from "lucide-react";
import { PageHeader, SectionHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, setVisibleInterval } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAcademyHealth, type AcademyCheckStatus, type AcademyHealth as Health, type AcademyHealthOverall, type AcademyIncident, type AcademyIncidentType, type AcademyRange, type AcademyTeacherStat } from "@/api/academyHealth";
import AcademyEngagement from "./AcademyEngagement";
import { useEngagementAvailable } from "./useEngagementAvailable";
import AcademySetupHealth from "./AcademySetupHealth";
import AcademyHealthDiagnostics from "./AcademyHealthDiagnostics";
import AcademyHealthAlerts from "./AcademyHealthAlerts";
import AcademyHealthAlerts from "./AcademyHealthAlerts";
import { TimelineDialog, TrendChart, downloadCsv } from "./academyHealthParts";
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

const RANGES: { value: AcademyRange; label: string; long: string }[] = [
  { value: "24h", label: "24 h", long: "last 24 hours" },
  { value: "7d", label: "7 days", long: "last 7 days" },
  { value: "30d", label: "30 days", long: "last 30 days" },
];

const INCIDENT_TYPES: Record<AcademyIncidentType, string> = {
  teacher_no_show: "Teacher no-show", student_no_show: "Student no-show", connection_drop: "Connection drop",
  late_start: "Late start", missing_recording: "Missing recording", class_ended_early: "Ended early",
};
const SEVERITY: Record<AcademyIncident["severity"], AcademyCheckStatus> = { bad: "bad", warn: "warn", info: "info" };

function classTone(status: string): AcademyCheckStatus {
  if (/no.?show|cancel|miss|fail/i.test(status)) return "bad";
  if (/late|short|early/i.test(status)) return "warn";
  if (/complet|held|done/i.test(status)) return "ok";
  return "info";
}

const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";

function Kpi({ label, value, hint, status }: { label: string; value: string; hint?: string; status: AcademyCheckStatus }) {
  const c = CHECK[status];
  return (
    <div className={cn("min-w-0 rounded-xl border bg-card p-3", status !== "info" && c.pill.split(" ")[0])} data-testid="kpi" data-status={status}>
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>
      <p className={cn("mt-1 flex items-center gap-1 text-xs font-medium", c.pill.split(" ").find((x) => x.startsWith("text-")))}><c.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{hint ?? c.label}</span></p>
    </div>
  );
}

type TeacherKey = "name" | "scheduled" | "teacherNoShows" | "lateStarts" | "avgLateMinutes" | "drops" | "reliabilityPct";

const time = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—");

export function StatusPill({ status, label }: { status: AcademyCheckStatus; label?: string }) {
  const c = CHECK[status] ?? CHECK.info;
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", c.pill)}><c.Icon className="h-3.5 w-3.5" aria-hidden />{label ?? c.label}</span>;
}

export default function AcademyHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [live, setLive] = useState<LiveClassSession[]>([]);
  const [today, setToday] = useState<SessionHistoryEntry[]>([]);
  const [platform, setPlatform] = useState<PublicStatusSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [range, setRange] = useState<AcademyRange>("24h");
  const [timelineId, setTimelineId] = useState<string | null>(null);
  const [sevFilter, setSevFilter] = useState("all");
  const engagementOk = useEngagementAvailable() === true;
  const [typeFilter, setTypeFilter] = useState("all");
  const [sort, setSort] = useState<{ key: TeacherKey; dir: "asc" | "desc" }>({ key: "reliabilityPct", dir: "asc" });
  const [setupGone, setSetupGone] = useState(false);
  const [diagGone, setDiagGone] = useState(false);
  const alive = useRef(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    setRefreshing(true);
    const mine = ++seq.current;
    try {
      const h = await getAcademyHealth(range);
      if (!alive.current || mine !== seq.current) return;
      setHealth(h);
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error && e.message ? e.message : "Couldn't load academy health.");
    }
    // Secondary sections never block the page: each degrades to empty on its own.
    const [l, t, p] = await Promise.allSettled([getLiveUsers(), getTodaySessions(), getPublicStatus()]);
    if (!alive.current || mine !== seq.current) return;
    if (l.status === "fulfilled") setLive(toFrontendLiveUsers(l.value));
    if (t.status === "fulfilled") setToday(toFrontendSessionHistory(t.value));
    if (p.status === "fulfilled") setPlatform(p.value);
    setLoading(false);
    setRefreshing(false);
  }, [range]);

  useEffect(() => {
    alive.current = true;
    void load();
    const id = setVisibleInterval(() => void load(), REFRESH_MS);
    return () => { alive.current = false; clearInterval(id); };
  }, [load]);

  const rangeInfo = RANGES.find((r) => r.value === range) ?? RANGES[0];
  const incidents = [...(health?.incidents ?? [])]
    .filter((i) => (sevFilter === "all" || i.severity === sevFilter) && (typeFilter === "all" || i.type === typeFilter))
    .sort((a, b) => b.atUtc.localeCompare(a.atUtc));
  const teachers = [...(health?.teachers ?? [])].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    const r = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y);
    return sort.dir === "asc" ? r : -r;
  });
  const students = [...(health?.students ?? [])].sort((a, b) => b.drops - a.drops || b.rejoins - a.rejoins);
  const classes = [...(health?.classes ?? [])].sort((a, b) => b.scheduledStartUtc.localeCompare(a.scheduledStartUtc));
  const buckets = health?.trends?.buckets ?? [];
  const cap = health?.capacity ?? null;
  const noShows = buckets.length ? buckets.reduce((n, b) => n + b.teacherNoShows + b.studentNoShows, 0) : null;
  const dropTotal = buckets.length ? buckets.reduce((n, b) => n + b.drops, 0) : null;
  const held = classes.filter((c) => c.heldMinutes > 0);
  const recPct = held.length ? Math.round((held.filter((c) => c.hasRecording).length / held.length) * 100) : null;
  const hasAnalytics = !!(cap || buckets.length || health?.incidents || health?.teachers || health?.students || health?.classes);
  const typesPresent = Array.from(new Set((health?.incidents ?? []).map((i) => i.type)));

  const sortBy = (key: TeacherKey) => setSort((p) => ({ key, dir: p.key === key ? (p.dir === "asc" ? "desc" : "asc") : key === "name" ? "asc" : "desc" }));
  const SortHead = ({ k, children, right }: { k: TeacherKey; children: string; right?: boolean }) => (
    <TableHead scope="col" aria-sort={sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn(right && "text-right")}>
      <button type="button" onClick={() => sortBy(k)} className={cn("inline-flex items-center gap-1 rounded font-medium", focusRing)}>{children}{sort.key === k && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}</button>
    </TableHead>
  );

  const exportIncidents = () => downloadCsv(`incidents-${range}.csv`, [["When (UTC)", "Severity", "Type", "Title", "Detail", "Session"], ...incidents.map((i) => [i.atUtc, i.severity, INCIDENT_TYPES[i.type] ?? i.type, i.title, i.detail, i.sessionId])]);
  const exportClasses = () => downloadCsv(`classes-${range}.csv`, [["Class", "Teacher", "Scheduled start (UTC)", "Status", "Actual start (UTC)", "Actual end (UTC)", "Scheduled min", "Held min", "Late start min", "Student joins", "Drops", "Recording"], ...classes.map((c) => [c.className, c.teacher, c.scheduledStartUtc, c.status, c.actualStartUtc, c.actualEndUtc, c.scheduledMinutes, c.heldMinutes, c.lateStartMinutes, c.studentJoins, c.drops, c.hasRecording ? "Yes" : "No"])]);

  const drops = [...(health?.drops ?? [])].sort((a, b) => b.drops - a.drops || b.lastDropAtUtc.localeCompare(a.lastDropAtUtc));
  const overall = health ? OVERALL[health.overall] ?? OVERALL.attention : null;

  return (
    <div>
      <PageHeader
        title="Academy health"
        description="How your classes, connections and recordings are doing right now."
        actions={<>
          <div role="group" aria-label="Time range" className="inline-flex rounded-md border p-0.5">
            {RANGES.map((r) => <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => setRange(r.value)} className={cn("rounded px-2.5 py-1 text-xs font-medium", focusRing, range === r.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{r.label}</button>)}
          </div>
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

          {hasAnalytics && (cap || noShows !== null || dropTotal !== null || recPct !== null) && (
            <section className="mb-6" aria-label="Key numbers">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {cap && <Kpi label="Classes held" value={String(cap.classesHeld)} status="info" hint={rangeInfo.long} />}
                {cap && <Kpi label="Hours taught" value={(cap.totalHeldMinutes / 60).toFixed(1)} status="info" hint={`${cap.totalHeldMinutes} min`} />}
                {cap && <Kpi label="Peak at once" value={String(cap.peakConcurrentClasses)} status="info" hint={cap.peakAtUtc ? `at ${dateTime(cap.peakAtUtc)}` : "classes together"} />}
                {noShows !== null && <Kpi label="No-shows" value={String(noShows)} status={noShows === 0 ? "ok" : (buckets.some((b) => b.teacherNoShows > 0) ? "bad" : "warn")} hint={noShows === 0 ? "None" : buckets.some((b) => b.teacherNoShows > 0) ? "Teacher missed" : "Students missed"} />}
                {dropTotal !== null && <Kpi label="Connection drops" value={String(dropTotal)} status={dropTotal === 0 ? "ok" : dropTotal >= 10 ? "bad" : "warn"} hint={dropTotal === 0 ? "None" : dropTotal >= 10 ? "Many drops" : "Some drops"} />}
                {recPct !== null && <Kpi label="Recorded" value={`${recPct}%`} status={recPct >= 95 ? "ok" : recPct >= 80 ? "warn" : "bad"} hint={recPct >= 95 ? "On track" : recPct >= 80 ? "Some missing" : "Many missing"} />}
              </div>
            </section>
          )}

          {buckets.length > 0 && (
            <section className="mb-6" aria-label="Trends">
              <SectionHeader title={`Trends — ${rangeInfo.long}`} />
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="min-w-0 p-4"><TrendChart id="classes" title="Classes held and no-shows" buckets={buckets} series={[{ key: "classesHeld", name: "Classes held", color: "hsl(var(--primary))" }, { key: "teacherNoShows", name: "Teacher no-shows", color: "hsl(var(--destructive))" }, { key: "studentNoShows", name: "Student no-shows", color: "hsl(var(--warning))" }]} /></Card>
                <Card className="min-w-0 p-4"><TrendChart id="drops" title="Connection drops" buckets={buckets} series={[{ key: "drops", name: "Drops", color: "hsl(var(--destructive))" }, { key: "uniqueStudents", name: "Students attending", color: "hsl(var(--success))" }]} /></Card>
              </div>
            </section>
          )}

          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {health.checks.map((c) => (
              <Card key={c.key} className="min-w-0 p-4" data-testid={`check-${c.key}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{c.title}</h3>
                  <StatusPill status={c.status} />
                </div>
                <p className="mt-2 text-sm text-foreground">{c.summary}</p>
                {(c.metrics?.length ?? 0) > 0 && (
                  <dl className="mt-3 grid grid-cols-2 gap-2">
                    {c.metrics.map((m) => <div key={m.label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2"><dt className="truncate text-xs text-muted-foreground">{m.label}</dt><dd className="break-words text-sm font-semibold">{m.value}</dd></div>)}
                  </dl>
                )}
                {c.hint && <div className="mt-3 flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><p><span className="font-semibold">What to do: </span>{c.hint}</p></div>}
              </Card>
            ))}
          </div>

          {(health.incidents || health.teachers || health.students || health.classes || engagementOk) && (
            <section className="mb-6" aria-label="Details">
              <Tabs defaultValue={health.incidents ? "incidents" : health.teachers ? "teachers" : health.students ? "students" : health.classes ? "classes" : "engagement"}>
                <TabsList className="mb-3">
                  {health.incidents && <TabsTrigger value="incidents">Incidents ({health.incidents.length})</TabsTrigger>}
                  {health.teachers && <TabsTrigger value="teachers">Teachers</TabsTrigger>}
                  {health.students && <TabsTrigger value="students">Students</TabsTrigger>}
                  {health.classes && <TabsTrigger value="classes">Classes ({health.classes.length})</TabsTrigger>}
                  <TabsTrigger value="alerts">Alerts</TabsTrigger>
                  {engagementOk && <TabsTrigger value="engagement">Engagement</TabsTrigger>}
                  {!setupGone && <TabsTrigger value="setup">Setup</TabsTrigger>}
                  {!diagGone && <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>}
                  <TabsTrigger value="alerts">Alerts</TabsTrigger>
                </TabsList>

                {health.incidents && (
                  <TabsContent value="incidents">
                    <div className="mb-3 flex flex-wrap items-end gap-3">
                      <label className="text-xs text-muted-foreground">Severity
                        <select className={cn("mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm text-foreground", focusRing)} value={sevFilter} onChange={(e) => setSevFilter(e.target.value)}>
                          <option value="all">All</option><option value="bad">Problem</option><option value="warn">Warning</option><option value="info">Info</option>
                        </select>
                      </label>
                      <label className="text-xs text-muted-foreground">Type
                        <select className={cn("mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm text-foreground", focusRing)} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                          <option value="all">All types</option>
                          {typesPresent.map((t) => <option key={t} value={t}>{INCIDENT_TYPES[t] ?? t}</option>)}
                        </select>
                      </label>
                      <Button variant="outline" size="sm" className="ml-auto" onClick={exportIncidents} disabled={incidents.length === 0}><Download className="mr-1.5 h-4 w-4" />Export CSV</Button>
                    </div>
                    {incidents.length === 0 ? <EmptyState icon={CheckCircle2} title="No incidents" description="Nothing matches these filters in this period." /> : (
                      <Card className="overflow-x-auto">
                        <Table>
                          <caption className="sr-only">Incidents, newest first. Select one to open its class timeline.</caption>
                          <TableHeader><TableRow><TableHead scope="col">When</TableHead><TableHead scope="col">Severity</TableHead><TableHead scope="col">What happened</TableHead><TableHead scope="col">Type</TableHead></TableRow></TableHeader>
                          <TableBody>
                            {incidents.map((i, n) => (
                              <TableRow key={`${i.sessionId}-${i.atUtc}-${n}`} data-testid="incident-row" className="cursor-pointer" onClick={() => setTimelineId(i.sessionId)}>
                                <TableCell className="whitespace-nowrap text-sm">{dateTime(i.atUtc)}</TableCell>
                                <TableCell><StatusPill status={SEVERITY[i.severity] ?? "info"} /></TableCell>
                                <TableCell className="min-w-[14rem]"><button type="button" onClick={(e) => { e.stopPropagation(); setTimelineId(i.sessionId); }} className={cn("rounded text-left font-medium underline-offset-2 hover:underline", focusRing)}>{i.title}</button><p className="text-xs text-muted-foreground">{i.detail}</p></TableCell>
                                <TableCell className="whitespace-nowrap text-sm">{INCIDENT_TYPES[i.type] ?? i.type}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </Card>
                    )}
                  </TabsContent>
                )}

                {health.teachers && (
                  <TabsContent value="teachers">
                    {teachers.length === 0 ? <EmptyState icon={Info} title="No teacher activity" description="Teachers appear here once they have scheduled classes." /> : (
                      <Card className="overflow-x-auto">
                        <Table>
                          <caption className="sr-only">Teacher reliability. Select a column heading to sort.</caption>
                          <TableHeader><TableRow>
                            <SortHead k="name">Teacher</SortHead><SortHead k="scheduled" right>Started / scheduled</SortHead><SortHead k="teacherNoShows" right>No-shows</SortHead><SortHead k="lateStarts" right>Late starts</SortHead><SortHead k="avgLateMinutes" right>Avg late (min)</SortHead><SortHead k="drops" right>Drops</SortHead><SortHead k="reliabilityPct">Reliability</SortHead>
                          </TableRow></TableHeader>
                          <TableBody>
                            {teachers.map((t: AcademyTeacherStat) => {
                              const tone = t.reliabilityPct >= 90 ? "bg-success" : t.reliabilityPct >= 70 ? "bg-warning" : "bg-destructive";
                              return (
                                <TableRow key={t.teacherId} data-testid="teacher-row">
                                  <TableCell className="font-medium">{t.name}</TableCell>
                                  <TableCell className="text-right tabular-nums">{t.started}/{t.scheduled}</TableCell>
                                  <TableCell className={cn("text-right tabular-nums", t.teacherNoShows > 0 && "font-semibold text-destructive")}>{t.teacherNoShows}</TableCell>
                                  <TableCell className="text-right tabular-nums">{t.lateStarts}</TableCell>
                                  <TableCell className="text-right tabular-nums">{t.avgLateMinutes.toFixed(1)}</TableCell>
                                  <TableCell className="text-right tabular-nums">{t.drops}</TableCell>
                                  <TableCell className="min-w-[9rem]"><div className="flex items-center gap-2"><div className="h-2 w-20 overflow-hidden rounded-full bg-muted" aria-hidden><div className={cn("h-full", tone)} style={{ width: `${Math.max(0, Math.min(100, t.reliabilityPct))}%` }} /></div><span className="text-sm font-semibold tabular-nums">{Math.round(t.reliabilityPct)}%</span><span className="text-xs text-muted-foreground">{t.reliabilityPct >= 90 ? "Reliable" : t.reliabilityPct >= 70 ? "Watch" : "Low"}</span></div></TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </Card>
                    )}
                  </TabsContent>
                )}

                {health.students && (
                  <TabsContent value="students">
                    {students.length === 0 ? <EmptyState icon={Info} title="No student activity" /> : (
                      <Card className="overflow-x-auto">
                        <Table>
                          <caption className="sr-only">Student connection quality, most drops first.</caption>
                          <TableHeader><TableRow><TableHead scope="col">Student</TableHead><TableHead scope="col" className="text-right">Classes joined</TableHead><TableHead scope="col" className="text-right">Drops</TableHead><TableHead scope="col" className="text-right">Rejoins</TableHead><TableHead scope="col">Most affected class</TableHead></TableRow></TableHeader>
                          <TableBody>
                            {students.map((st) => (
                              <TableRow key={st.name} data-testid="student-row" className={cn(st.drops >= 3 && "bg-destructive/5")}>
                                <TableCell className="font-medium">{st.name}</TableCell>
                                <TableCell className="text-right tabular-nums">{st.classesJoined}</TableCell>
                                <TableCell className={cn("text-right tabular-nums", st.drops >= 3 && "font-semibold text-destructive")}>{st.drops}{st.drops >= 3 && <span className="ml-1 text-xs">Frequent</span>}</TableCell>
                                <TableCell className="text-right tabular-nums">{st.rejoins}</TableCell>
                                <TableCell>{st.worstClass || "—"}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </Card>
                    )}
                  </TabsContent>
                )}

                {health.classes && (
                  <TabsContent value="classes">
                    <div className="mb-3 flex justify-end"><Button variant="outline" size="sm" onClick={exportClasses} disabled={classes.length === 0}><Download className="mr-1.5 h-4 w-4" />Export CSV</Button></div>
                    {classes.length === 0 ? <EmptyState icon={Info} title="No classes in this period" /> : (
                      <Card className="overflow-x-auto">
                        <Table>
                          <caption className="sr-only">Classes in this period, newest first. Select a class to open its timeline.</caption>
                          <TableHeader><TableRow><TableHead scope="col">Class</TableHead><TableHead scope="col">Teacher</TableHead><TableHead scope="col">Scheduled</TableHead><TableHead scope="col">Status</TableHead><TableHead scope="col" className="text-right">Late (min)</TableHead><TableHead scope="col" className="text-right">Held / planned (min)</TableHead><TableHead scope="col" className="text-right">Students</TableHead><TableHead scope="col" className="text-right">Drops</TableHead><TableHead scope="col">Recording</TableHead></TableRow></TableHeader>
                          <TableBody>
                            {classes.map((c) => (
                              <TableRow key={c.sessionId} data-testid="class-row" className="cursor-pointer" onClick={() => setTimelineId(c.sessionId)}>
                                <TableCell className="min-w-[10rem]"><button type="button" onClick={(e) => { e.stopPropagation(); setTimelineId(c.sessionId); }} className={cn("rounded text-left font-medium underline-offset-2 hover:underline", focusRing)}>{c.className}</button></TableCell>
                                <TableCell>{c.teacher}</TableCell>
                                <TableCell className="whitespace-nowrap text-sm">{dateTime(c.scheduledStartUtc)}</TableCell>
                                <TableCell><StatusPill status={classTone(c.status)} label={c.status} /></TableCell>
                                <TableCell className={cn("text-right tabular-nums", c.lateStartMinutes >= 5 && "font-semibold text-warning-foreground")}>{c.lateStartMinutes}</TableCell>
                                <TableCell className="text-right tabular-nums">{c.heldMinutes}/{c.scheduledMinutes}</TableCell>
                                <TableCell className="text-right tabular-nums">{c.studentJoins}</TableCell>
                                <TableCell className={cn("text-right tabular-nums", c.drops >= 3 && "font-semibold text-destructive")}>{c.drops}</TableCell>
                                <TableCell>{c.hasRecording ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />Yes</span> : <span className={cn("inline-flex items-center gap-1", c.heldMinutes > 0 ? "text-destructive" : "text-muted-foreground")}><AlertOctagon className="h-3.5 w-3.5" aria-hidden />No</span>}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </Card>
                    )}
                  </TabsContent>
                )}
                {engagementOk && <TabsContent value="engagement"><AcademyEngagement /></TabsContent>}
                {!setupGone && <TabsContent value="setup"><AcademySetupHealth onUnavailable={() => setSetupGone(true)} /></TabsContent>}
                {!diagGone && <TabsContent value="diagnostics"><AcademyHealthDiagnostics onUnavailable={() => setDiagGone(true)} /></TabsContent>}
                <TabsContent value="alerts"><AcademyHealthAlerts /></TabsContent>
                <TabsContent value="alerts"><AcademyHealthAlerts /></TabsContent>
              </Tabs>
            </section>
          )}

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
            <SectionHeader title={`Connection drops (${rangeInfo.long})`} description="People whose connection dropped during a class, most drops first." />
            {drops.length === 0 ? <EmptyState icon={CheckCircle2} title="No connection drops" description="Nobody lost their connection in this period." /> : (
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
          <TimelineDialog sessionId={timelineId} onClose={() => setTimelineId(null)} />
        </>
      )}
    </div>
  );
}
