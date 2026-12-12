import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { buildOperationalSignals, type OperationalSignalInput } from "./adminOperationalSignals";
import { useTenantAiEnabled } from "@/lib/tenantAi";

const priorityStyle = {
  high: "bg-destructive/10 text-destructive ring-destructive/15",
  medium: "bg-warning/15 text-warning-foreground ring-warning/20",
  low: "bg-primary/10 text-primary ring-primary/15",
};

export function AdminAttentionCenter({ metrics, loading }: { metrics: OperationalSignalInput; loading?: boolean }) {
  const aiEnabled = useTenantAiEnabled();
  const signals = loading ? [] : buildOperationalSignals(metrics);

  return (
    <section className="mb-6 overflow-hidden rounded-xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-3"><h2 className="font-display text-base font-semibold tracking-[-0.01em]">Needs your attention</h2></div>
        {aiEnabled && <Link to="/admin/ai-insights" className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"><Sparkles className="h-3.5 w-3.5" />AI brief</Link>}
      </div>

      {loading ? (
        <div className="grid gap-3 p-5 md:grid-cols-2">{[0, 1].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-muted/60" />)}</div>
      ) : signals.length === 0 ? (
        <div className="flex items-center gap-3 p-5"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-success/10 text-success"><CheckCircle2 className="h-4 w-4" /></span><div><p className="text-sm font-semibold">All clear</p><p className="mt-0.5 text-xs text-muted-foreground">Activity, conversion, refunds, occupancy and collections are all within their normal range.</p></div></div>
      ) : (
        <div className="grid md:grid-cols-2">
          {signals.map((signal, index) => (
            <Link key={signal.id} to={signal.to} className={`group flex min-w-0 gap-3 p-5 transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${index > 0 ? "border-t border-border/60" : ""} ${index % 2 === 1 ? "md:border-l" : ""} ${index === 1 ? "md:border-t-0" : ""}`}>
              <span className={`mt-0.5 h-fit rounded-full px-2 py-1 text-2xs font-semibold capitalize ring-1 ring-inset ${priorityStyle[signal.priority]}`}>{signal.priority}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-foreground">{signal.title}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{signal.detail}</span><span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">{signal.action}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span></span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
