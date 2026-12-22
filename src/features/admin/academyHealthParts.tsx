import { useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, CircleDot, Clock, LogOut, PhoneOff, Play, Square, UserCheck, UserMinus, Video, WifiOff } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getAcademyTimeline, type AcademyTimeline, type AcademyTrendBucket } from "@/api/academyHealth";

/** RFC 4180 CSV. Cells that a spreadsheet would run as a formula get a leading apostrophe. */
export function toCsv(rows: (string | number | boolean | null | undefined)[][]): string {
  const cell = (v: string | number | boolean | null | undefined) => {
    let t = v == null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export function downloadCsv(filename: string, rows: Parameters<typeof toCsv>[0]) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${toCsv(rows)}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const MAX_LABELS = 8;

interface Series { key: keyof AcademyTrendBucket; name: string; color: string }

/** Plain SVG column chart: grouped columns per bucket, axis labels, native tooltips, legend. */
export function TrendChart({ id, title, buckets, series }: { id: string; title: string; buckets: AcademyTrendBucket[]; series: Series[] }) {
  const W = 640, H = 200, L = 34, B = 26, T = 8, R = 6;
  const max = Math.max(0, ...buckets.flatMap((b) => series.map((s) => Number(b[s.key]) || 0)));
  const top = Math.max(max, 1);
  const ticks = [0, Math.ceil(top / 2), top].filter((v, i, a) => a.indexOf(v) === i);
  const plotW = W - L - R, plotH = H - T - B;
  const group = plotW / Math.max(buckets.length, 1);
  const bw = Math.max(1.5, Math.min(18, (group * 0.8) / series.length));
  const step = Math.ceil(buckets.length / MAX_LABELS);
  const totals = series.map((s) => `${buckets.reduce((n, b) => n + (Number(b[s.key]) || 0), 0)} ${s.name.toLowerCase()}`).join(", ");
  const summary = `${title}: ${totals} across ${buckets.length} periods${max === 0 ? ". Nothing to show yet." : ""}`;
  return (
    <figure className="min-w-0" data-testid={`chart-${id}`}>
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="Legend">
          {series.map((s) => <li key={s.name} className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />{s.name}</li>)}
        </ul>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto w-full max-w-full">
        {ticks.map((t) => {
          const y = T + plotH - (t / top) * plotH;
          return <g key={t}><line x1={L} x2={W - R} y1={y} y2={y} stroke="currentColor" className="text-border" strokeWidth="1" /><text x={L - 6} y={y + 3} textAnchor="end" fontSize="10" className="fill-muted-foreground">{t}</text></g>;
        })}
        {buckets.map((b, i) => {
          const gx = L + i * group + (group - bw * series.length) / 2;
          const tip = `${b.label}: ${series.map((s) => `${Number(b[s.key]) || 0} ${s.name.toLowerCase()}`).join(", ")}`;
          return (
            <g key={b.startUtc || i} data-testid={`bar-${id}`}>
              <title>{tip}</title>
              <rect x={L + i * group} y={T} width={group} height={plotH} fill="transparent" />
              {series.map((s, j) => {
                const v = Number(b[s.key]) || 0;
                const h = (v / top) * plotH;
                return <rect key={s.name} x={gx + j * bw} y={T + plotH - h} width={bw} height={h} rx="1.5" fill={s.color} />;
              })}
              {i % step === 0 && <text x={L + i * group + group / 2} y={H - 8} textAnchor="middle" fontSize="10" className="fill-muted-foreground">{b.label}</text>}
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={T + plotH} y2={T + plotH} stroke="currentColor" className="text-border" />
      </svg>
      {max === 0 && <p className="mt-1 text-xs text-muted-foreground">Nothing recorded in this period.</p>}
    </figure>
  );
}

const EVENT: Record<string, { label: string; Icon: typeof Clock; tone: string }> = {
  class_started: { label: "Class started", Icon: Play, tone: "text-success border-success/40 bg-success/10" },
  class_ended: { label: "Class ended", Icon: Square, tone: "text-muted-foreground border-border bg-muted" },
  teacher_joined: { label: "Teacher joined", Icon: UserCheck, tone: "text-success border-success/40 bg-success/10" },
  teacher_left: { label: "Teacher left", Icon: LogOut, tone: "text-warning-foreground border-warning/40 bg-warning/10" },
  student_joined: { label: "Student joined", Icon: UserCheck, tone: "text-primary border-primary/30 bg-primary/10" },
  student_left: { label: "Student left", Icon: UserMinus, tone: "text-muted-foreground border-border bg-muted" },
  connection_drop: { label: "Connection dropped", Icon: WifiOff, tone: "text-destructive border-destructive/30 bg-destructive/10" },
  rejoin: { label: "Rejoined", Icon: CheckCircle2, tone: "text-success border-success/40 bg-success/10" },
  no_show: { label: "Did not join", Icon: PhoneOff, tone: "text-destructive border-destructive/30 bg-destructive/10" },
  recording_started: { label: "Recording started", Icon: Video, tone: "text-primary border-primary/30 bg-primary/10" },
  recording_saved: { label: "Recording saved", Icon: Video, tone: "text-success border-success/40 bg-success/10" },
  recording_failed: { label: "Recording failed", Icon: AlertOctagon, tone: "text-destructive border-destructive/30 bg-destructive/10" },
};

export function offsetLabel(atUtc: string, scheduledUtc: string): string {
  const m = Math.round((new Date(atUtc).getTime() - new Date(scheduledUtc).getTime()) / 60000);
  if (Number.isNaN(m)) return "";
  return `${m >= 0 ? "+" : "−"}${Math.abs(m)} min`;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function TimelineDialog({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const [data, setData] = useState<AcademyTimeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    setData(null); setError(null);
    getAcademyTimeline(sessionId)
      .then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(e instanceof Error && e.message ? e.message : "Couldn't load this class."); });
    return () => { live = false; };
  }, [sessionId, tick]);
  const events = [...(data?.events ?? [])].sort((a, b) => a.atUtc.localeCompare(b.atUtc));
  return (
    <Dialog open={!!sessionId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{data?.className ?? "Class timeline"}</DialogTitle>
          <DialogDescription>{data ? `${data.teacher} · ${data.status} · scheduled ${clock(data.scheduledStartUtc)}` : "What happened, minute by minute."}</DialogDescription>
        </DialogHeader>
        {!data && !error && <div role="status" aria-label="Loading timeline" className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
        {error && <div role="alert" className="text-center"><p className="text-sm text-destructive">{error}</p><Button className="mt-3" size="sm" onClick={() => setTick((t) => t + 1)}>Retry</Button></div>}
        {data && events.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No events were recorded for this class.</p>}
        {data && events.length > 0 && (
          <ol className="relative ml-3 border-l pl-6" aria-label="Class timeline">
            {events.map((e, i) => {
              const m = EVENT[e.type] ?? { label: e.type.replace(/_/g, " "), Icon: CircleDot, tone: "text-muted-foreground border-border bg-muted" };
              return (
                <li key={`${e.atUtc}-${i}`} className="relative pb-4 last:pb-0" data-testid="timeline-event">
                  <span className={cn("absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full border", m.tone)}><m.Icon className="h-3.5 w-3.5" aria-hidden /></span>
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm"><span className="font-semibold">{m.label}</span><span className="rounded bg-muted px-1.5 text-xs font-medium tabular-nums">{offsetLabel(e.atUtc, data.scheduledStartUtc)}</span><span className="text-xs text-muted-foreground tabular-nums">{clock(e.atUtc)}</span></p>
                  {(e.participant || e.detail) && <p className="text-sm text-muted-foreground">{[e.participant && `${e.participant}${e.role ? ` (${e.role})` : ""}`, e.detail].filter(Boolean).join(" — ")}</p>}
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
