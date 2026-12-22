import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Minus, RefreshCw, UserX } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getAcademyEngagement, type AcademyEngagement as Engagement, type EngagementBatch, type EngagementBucket, type EngagementRange } from "@/api/academyEngagement";
import { downloadCsv } from "./academyHealthParts";

const RANGES: { value: EngagementRange; label: string; long: string }[] = [
  { value: "7d", label: "7 days", long: "last 7 days" },
  { value: "30d", label: "30 days", long: "last 30 days" },
  { value: "90d", label: "90 days", long: "last 90 days" },
];
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";
const pct = (n: number) => `${Math.round(n * 10) / 10}%`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }) : "No class attended");

function Trend({ delta }: { delta: number }) {
  if (Math.abs(delta) < 0.5) return <span className="inline-flex items-center gap-1 text-muted-foreground"><Minus className="h-3 w-3" aria-hidden />Steady</span>;
  const up = delta > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return <span className={cn("inline-flex items-center gap-1 font-medium", up ? "text-success" : "text-destructive")}><Icon className="h-3 w-3" aria-hidden />{up ? "Up" : "Down"} {Math.abs(Math.round(delta * 10) / 10)} pts</span>;
}

export function AttendanceChart({ buckets }: { buckets: EngagementBucket[] }) {
  const W = 640, H = 180, L = 34, B = 26, T = 8, R = 6;
  const plotW = W - L - R, plotH = H - T - B;
  const held = buckets.some((b) => b.classesHeld > 0);
  const slot = plotW / Math.max(buckets.length, 1);
  const step = Math.max(1, Math.ceil(buckets.length / 8));
  const summary = held
    ? `Attendance by ${buckets.length > 14 ? "week" : "day"}: ${buckets.filter((b) => b.classesHeld > 0).map((b) => `${b.label} ${pct(b.attendanceRatePct)}`).join(", ")}.`
    : "No classes were held in this period.";
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={summary}>
        {[0, 50, 100].map((v) => {
          const y = T + plotH * (1 - v / 100);
          return <g key={v}><line x1={L} x2={W - R} y1={y} y2={y} className="stroke-border" strokeDasharray={v === 0 ? undefined : "3 3"} /><text x={L - 4} y={y + 3} textAnchor="end" className="fill-muted-foreground" fontSize="10">{v}%</text></g>;
        })}
        {buckets.map((b, i) => {
          const h = (plotH * b.attendanceRatePct) / 100;
          const x = L + i * slot + slot * 0.15;
          return (
            <g key={b.startUtc}>
              {b.classesHeld > 0 && <rect x={x} y={T + plotH - h} width={slot * 0.7} height={Math.max(h, 1)} rx={2} className="fill-primary"><title>{`${b.label}: ${pct(b.attendanceRatePct)} attendance, ${b.classesHeld} classes`}</title></rect>}
              {i % step === 0 && <text x={x + slot * 0.35} y={H - 8} textAnchor="middle" className="fill-muted-foreground" fontSize="10">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      {!held && <p className="text-center text-sm text-muted-foreground">No classes held in this period, so there is nothing to chart yet.</p>}
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  );
}

type SortKey = "name" | "enrolled" | "rate" | "trend";

export default function AcademyEngagement() {
  const [range, setRange] = useState<EngagementRange>("30d");
  const [data, setData] = useState<Engagement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "rate", dir: "asc" });

  const load = useCallback(async (r: EngagementRange) => {
    setLoading(true); setError(null);
    try {
      const d = await getAcademyEngagement(r);
      if (!d || typeof d.overall !== "object" || !Array.isArray(d.atRisk) || !Array.isArray(d.batches) || !Array.isArray(d.trend?.buckets)) throw new Error("bad shape");
      setData(d);
    }
    catch { setError("We couldn't load student engagement. Please try again."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(range); }, [load, range]);

  const batches = useMemo(() => {
    const val = (b: EngagementBatch) => sort.key === "name" ? b.name.toLowerCase() : sort.key === "enrolled" ? b.enrolled : sort.key === "rate" ? b.attendanceRatePct : b.trendVsPrevious;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...(data?.batches ?? [])].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * dir);
  }, [data, sort]);

  const sortBy = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none";
  const SortHead = ({ k, children }: { k: SortKey; children: string }) => (
    <TableHead aria-sort={ariaSort(k)}>
      <button type="button" onClick={() => sortBy(k)} className={cn("inline-flex items-center gap-1 rounded font-medium", focusRing)}>
        {children}{sort.key === k && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
      </button>
    </TableHead>
  );

  const exportAtRisk = () => {
    if (!data) return;
    downloadCsv(`at-risk-students-${range}.csv`, [
      ["First name", "Batch", "Risk", "Consecutive absences", "Attendance %", "Last attended", "Reason"],
      ...data.atRisk.map((r) => [r.firstName, r.batch, r.risk, r.consecutiveAbsences, r.ratePct, r.lastAttendedUtc ?? "", r.reason]),
    ]);
  };

  const high = data?.atRisk.filter((r) => r.risk === "high").length ?? 0;
  const medium = (data?.atRisk.length ?? 0) - high;

  return (
    <div className="space-y-4" aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Time range" className="inline-flex rounded-lg border p-0.5">
          {RANGES.map((r) => (
            <button key={r.value} type="button" aria-pressed={range === r.value} onClick={() => setRange(r.value)}
              className={cn("rounded-md px-3 py-1.5 text-sm", focusRing, range === r.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{r.label}</button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => void load(range)} disabled={loading}><RefreshCw className={cn("mr-1 h-4 w-4", loading && "animate-spin")} aria-hidden />Refresh</Button>
      </div>

      {error && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => void load(range)}>Retry</Button></div>}

      {loading && !data && <div className="space-y-3" role="status" aria-label="Loading engagement"><Skeleton className="h-20 w-full" /><Skeleton className="h-44 w-full" /></div>}

      {data && data.overall.studentSlots === 0 && data.batches.length === 0 && (
        <EmptyState icon={UserX} title="No attendance to report yet" description={`No classes with recorded attendance in the ${RANGES.find((r) => r.value === range)?.long}.`} />
      )}

      {data && !(data.overall.studentSlots === 0 && data.batches.length === 0) && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Engagement summary">
            <Card className="p-3"><dt className="text-xs text-muted-foreground">Attendance</dt><dd className="text-2xl font-semibold">{pct(data.overall.attendanceRatePct)}</dd><p className="text-xs text-muted-foreground">{data.overall.present} of {data.overall.studentSlots} places filled</p></Card>
            <Card className="p-3"><dt className="text-xs text-muted-foreground">Classes held</dt><dd className="text-2xl font-semibold">{data.overall.classesHeld}</dd><p className="text-xs text-muted-foreground">{data.overall.absent} absences{data.overall.late ? `, ${data.overall.late} late` : ""}</p></Card>
            <Card className="p-3"><dt className="text-xs text-muted-foreground">High risk students</dt><dd className="text-2xl font-semibold">{high}</dd><p className="text-xs text-muted-foreground">3+ missed in a row or under 50%</p></Card>
            <Card className="p-3"><dt className="text-xs text-muted-foreground">Medium risk students</dt><dd className="text-2xl font-semibold">{medium}</dd><p className="text-xs text-muted-foreground">2 missed in a row or under 70%</p></Card>
          </dl>

          <Card className="p-3">
            <h3 className="mb-2 text-sm font-semibold">Attendance over time ({data.trend.granularity === "week" ? "by week" : "by day"})</h3>
            <AttendanceChart buckets={data.trend.buckets} />
          </Card>

          <section aria-label="Batches">
            <h3 className="mb-2 text-sm font-semibold">Batches, lowest attendance first</h3>
            {batches.length === 0 ? <p className="text-sm text-muted-foreground">No batch had a class in this period.</p> : (
              <Card className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow>
                    <SortHead k="name">Batch</SortHead><SortHead k="enrolled">Students</SortHead><SortHead k="rate">Attendance</SortHead><SortHead k="trend">Trend vs previous</SortHead>
                    <TableHead>Lowest attendance</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {batches.map((b) => (
                      <TableRow key={b.batchId}>
                        <TableCell><div className="font-medium">{b.name}</div><div className="text-xs text-muted-foreground">{b.course}</div></TableCell>
                        <TableCell>{b.enrolled}</TableCell>
                        <TableCell className="font-medium">{pct(b.attendanceRatePct)}</TableCell>
                        <TableCell><Trend delta={b.trendVsPrevious} /></TableCell>
                        <TableCell className="text-sm">{b.lowestStudents.map((s) => `${s.childFirstName} ${pct(s.ratePct)}`).join(", ") || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </section>

          <section aria-label="Students at risk">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Students at risk ({data.atRisk.length})</h3>
              {data.atRisk.length > 0 && <Button variant="outline" size="sm" onClick={exportAtRisk}><Download className="mr-1 h-4 w-4" aria-hidden />Export CSV</Button>}
            </div>
            {data.atRisk.length === 0 ? <p className="text-sm text-muted-foreground">No students are at risk. Everyone is attending regularly.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {data.atRisk.map((r) => (
                  <li key={`${r.childId}-${r.batch}`}>
                    <Card className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{r.firstName}</span>
                        <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", r.risk === "high" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-warning/40 bg-warning/10 text-warning-foreground")}>{r.risk === "high" ? "High risk" : "Medium risk"}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{r.batch}</p>
                      <p className="mt-1 text-sm">{r.reason}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Last attended: {day(r.lastAttendedUtc)} · Attendance {pct(r.ratePct)}</p>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
