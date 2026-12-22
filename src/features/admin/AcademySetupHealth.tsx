import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2, Info, Lightbulb, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";
import { getAcademySetupHealth, type AcademySetupHealth as Setup, type SetupGrade, type SetupStatus } from "@/api/academySetup";

const STATUS: Record<SetupStatus, { label: string; pill: string; Icon: typeof CheckCircle2; rank: number }> = {
  bad: { label: "Problem", pill: "border-destructive/30 bg-destructive/10 text-destructive", Icon: AlertOctagon, rank: 0 },
  warn: { label: "Warning", pill: "border-warning/40 bg-warning/10 text-warning-foreground", Icon: AlertTriangle, rank: 1 },
  info: { label: "Info", pill: "border-border bg-muted text-muted-foreground", Icon: Info, rank: 2 },
  ok: { label: "OK", pill: "border-success/30 bg-success/10 text-success", Icon: CheckCircle2, rank: 3 },
};

const GRADE: Record<SetupGrade, { label: string; text: string; stroke: string }> = {
  good: { label: "Good", text: "text-success", stroke: "stroke-success" },
  needs_work: { label: "Needs work", text: "text-warning-foreground", stroke: "stroke-warning" },
  poor: { label: "Poor", text: "text-destructive", stroke: "stroke-destructive" },
};

/** Only offer a button for in-app admin paths (never an external or protocol-relative URL). */
const isInAppPath = (p?: string | null): p is string => !!p && /^\/(?!\/)[\w\-/]*$/.test(p);

function ScoreRing({ score, grade }: { score: number; grade: SetupGrade }) {
  const g = GRADE[grade] ?? GRADE.needs_work;
  const r = 42, c = 2 * Math.PI * r;
  return (
    <div className="relative h-28 w-28 shrink-0" role="img" aria-label={`Setup score ${score} out of 100, ${g.label}`}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-muted" />
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" strokeLinecap="round" className={g.stroke} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, Math.max(0, score)) / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold tabular-nums" data-testid="setup-score">{score}</span>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">of 100</span>
      </div>
    </div>
  );
}

/** "Setup" tab of the academy health page: gaps that would otherwise show up as a failed class. */
export default function AcademySetupHealth({ onUnavailable }: { onUnavailable?: () => void }) {
  const [data, setData] = useState<Setup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const alive = useRef(true);
  const unavailable = useRef(onUnavailable);
  useEffect(() => { unavailable.current = onUnavailable; });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await getAcademySetupHealth();
      if (!alive.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) { setMissing(true); unavailable.current?.(); }
      else setError(e instanceof Error && e.message ? e.message : "Couldn't load the setup checks.");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; };
  }, [load]);

  if (missing) return null;
  if (loading && !data) return <div className="space-y-3" aria-busy="true" aria-label="Loading setup checks"><Skeleton className="h-32 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>;
  if (error && !data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
        <p className="flex items-center gap-2 font-medium text-destructive"><AlertOctagon className="h-4 w-4 shrink-0" aria-hidden />{error}</p>
        <Button size="sm" variant="outline" onClick={() => void load()}><RefreshCw className="mr-1.5 h-4 w-4" aria-hidden />Try again</Button>
      </div>
    );
  }
  if (!data) return null;

  const items = [...data.items].sort((a, b) => (STATUS[a.status]?.rank ?? 9) - (STATUS[b.status]?.rank ?? 9));
  const todo = items.filter((i) => i.status === "bad" || i.status === "warn").length;
  const grade = GRADE[data.grade] ?? GRADE.needs_work;

  return (
    <div className="min-w-0 space-y-4" data-testid="setup-health">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <ScoreRing score={data.score} grade={data.grade} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">Setup health</p>
          <p className={cn("text-xl font-bold", grade.text)} data-testid="setup-grade">{grade.label}</p>
          <p className="mt-1 text-sm">{todo === 0 ? "Nothing needs fixing right now." : `${todo} thing${todo === 1 ? "" : "s"} to fix before ${todo === 1 ? "it causes" : "they cause"} a problem in class.`}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh setup checks">
          <RefreshCw className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")} aria-hidden />Refresh
        </Button>
      </Card>

      {error && <p role="alert" className="text-sm text-destructive">Couldn't refresh: {error}</p>}

      {items.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Everything is set up" description="No setup gaps were found in your academy." />
      ) : (
        <ol className="space-y-3" aria-label="Setup checklist">
          {items.map((i) => {
            const s = STATUS[i.status] ?? STATUS.info;
            return (
              <li key={i.key}>
                <Card className="min-w-0 p-4" data-testid={`setup-${i.key}`} data-status={i.status}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="min-w-0 break-words font-semibold">{i.title}</h3>
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", s.pill)}><s.Icon className="h-3.5 w-3.5" aria-hidden />{s.label}</span>
                  </div>
                  <p className="mt-2 break-words text-sm">{i.summary}{i.count > 0 && <span className="ml-1 font-semibold tabular-nums">({i.count})</span>}</p>
                  {i.examples.length > 0 && <p className="mt-2 break-words text-xs text-muted-foreground">e.g. {i.examples.join(", ")}</p>}
                  {i.hint && <div className="mt-3 flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><p className="min-w-0 break-words"><span className="font-semibold">What to do: </span>{i.hint}</p></div>}
                  {isInAppPath(i.link) && i.status !== "ok" && (
                    <Button asChild size="sm" variant="outline" className="mt-3">
                      <Link to={i.link}>Fix this<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden /><span className="sr-only"> — {i.title}</span></Link>
                    </Button>
                  )}
                </Card>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
