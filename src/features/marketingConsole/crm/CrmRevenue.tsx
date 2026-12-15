import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { InlineAlert } from "@/components/InlineAlert";
import { useApiData } from "@/api/hooks";
import { getCrmReport, inr, listCrmCustomers, type CrmCustomer, type CrmReport } from "@/api/crm";
import { usePortalBase } from "@/features/marketingConsole/portalBase";

const EMPTY_REPORT: CrmReport = { days: 90, owners: [], forecast: [], weightedPipeline: 0, openWithoutValue: 0, wonMonthlyValue: 0, byMonth: [] };
const EMPTY_CUSTOMERS = { available: true, items: [] as CrmCustomer[] };
const RENEWAL_WINDOW_DAYS = 60;
const monthName = (ym: string) => new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(new Date(`${ym}-01T00:00:00`));
const day = (iso?: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "—");

function Kpi({ label, value, hint, danger }: { label: string; value: string; hint?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={danger ? "text-2xl font-bold text-destructive" : "text-2xl font-bold"}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Sales portal → Revenue: recurring revenue from customers, new revenue won, and what the pipeline is expected to add. */
export default function CrmRevenue() {
  const base = usePortalBase();
  const [days, setDays] = useState(90);
  const report = useApiData(() => getCrmReport(days), EMPTY_REPORT, EMPTY_REPORT, { cacheKey: `crm-revenue-report-${days}`, ttlMs: 30_000 });
  const customers = useApiData(() => listCrmCustomers({}), EMPTY_CUSTOMERS, EMPTY_CUSTOMERS, { cacheKey: "crm-revenue-customers", ttlMs: 30_000 });
  const loading = report.loading || customers.loading;
  const error = report.error ?? customers.error;

  const { mrr, atRiskMrr, trialMrr, byPlan, renewals, top } = useMemo(() => {
    const paying = customers.data.items.filter((c) => c.health !== "Churned");
    const plan = new Map<string, { customers: number; mrr: number }>();
    for (const c of paying) {
      const key = c.plan ?? "No plan";
      const row = plan.get(key) ?? { customers: 0, mrr: 0 };
      row.customers += 1; row.mrr += c.monthlyValue; plan.set(key, row);
    }
    const horizon = Date.now() + RENEWAL_WINDOW_DAYS * 86_400_000;
    return {
      mrr: paying.filter((c) => c.health !== "Trial").reduce((s, c) => s + c.monthlyValue, 0),
      atRiskMrr: paying.filter((c) => c.health === "AtRisk").reduce((s, c) => s + c.monthlyValue, 0),
      trialMrr: paying.filter((c) => c.health === "Trial").reduce((s, c) => s + c.monthlyValue, 0),
      byPlan: [...plan.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.mrr - a.mrr),
      renewals: paying.filter((c) => c.renewsAtUtc && new Date(c.renewsAtUtc).getTime() <= horizon).sort((a, b) => (a.renewsAtUtc ?? "").localeCompare(b.renewsAtUtc ?? "")),
      top: [...paying].sort((a, b) => b.monthlyValue - a.monthlyValue).slice(0, 8),
    };
  }, [customers.data.items]);

  const maxMonth = Math.max(1, ...report.data.byMonth.map((m) => m.weighted));
  const maxPlan = Math.max(1, ...byPlan.map((p) => p.mrr));
  const reload = () => { report.reload(); customers.reload(); };

  return (
    <div>
      <PageHeader
        title="Revenue"
        description="Recurring revenue from your customers, new revenue won, and what the open pipeline is expected to add. Amounts are monthly and exclude GST."
        actions={<select aria-label="Period" className="h-10 rounded-md border bg-background px-3 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option></select>}
      />
      {error && <InlineAlert variant="warning" className="mb-4">Couldn't load revenue ({error}). <button type="button" className="underline" onClick={reload}>Retry</button></InlineAlert>}
      {customers.data.available === false && <InlineAlert variant="warning" className="mb-4">Customer billing data isn't available, so recurring revenue below may be zero.</InlineAlert>}
      {loading && <div className="mb-4 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Monthly recurring revenue" value={inr(mrr)} hint="paying customers" />
        <Kpi label="Annual run rate" value={inr(mrr * 12)} hint="monthly × 12" />
        <Kpi label={`New monthly revenue won`} value={inr(report.data.wonMonthlyValue)} hint={`last ${days} days`} />
        <Kpi label="Weighted pipeline" value={inr(report.data.weightedPipeline)} hint={report.data.openWithoutValue ? `${report.data.openWithoutValue} open leads have no value` : "expected from open leads"} />
        <Kpi label="Revenue at risk" value={inr(atRiskMrr)} hint="at-risk customers" danger={atRiskMrr > 0} />
        <Kpi label="On trial" value={inr(trialMrr)} hint="not yet paying" />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Revenue by plan</h2>
          {byPlan.length === 0 ? <p className="text-sm text-muted-foreground">No customers yet.</p> : (
            <ul className="space-y-2.5 text-sm">
              {byPlan.map((p) => (
                <li key={p.name}>
                  <div className="mb-1 flex justify-between gap-3"><span className="font-medium">{p.name} <span className="font-normal text-muted-foreground">· {p.customers} customer{p.customers === 1 ? "" : "s"}</span></span><span className="tabular-nums">{inr(p.mrr)}</span></div>
                  <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.round((100 * p.mrr) / maxPlan)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Expected from the pipeline, by month</h2>
          {report.data.byMonth.length === 0 ? <p className="text-sm text-muted-foreground">No expected close dates set on open leads yet.</p> : (
            <ul className="space-y-2.5 text-sm">
              {report.data.byMonth.map((m) => (
                <li key={m.month}>
                  <div className="mb-1 flex justify-between gap-3"><span className="font-medium">{monthName(m.month)} <span className="font-normal text-muted-foreground">· {m.deals} deal{m.deals === 1 ? "" : "s"}</span></span><span className="tabular-nums">{inr(m.weighted)}</span></div>
                  <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary/70" style={{ width: `${Math.round((100 * m.weighted) / maxMonth)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Renewals in the next {RENEWAL_WINDOW_DAYS} days</h2>
          {renewals.length === 0 ? <p className="text-sm text-muted-foreground">No renewals due.</p> : (
            <ul className="divide-y text-sm">{renewals.map((c) => (
              <li key={c.tenantId} className="flex justify-between gap-3 py-2"><Link to={`${base}/customers?open=${c.tenantId}`} className="font-semibold hover:underline">{c.name}</Link><span className="shrink-0 text-xs text-muted-foreground">{day(c.renewsAtUtc)} · {inr(c.monthlyValue)}/mo</span></li>
            ))}</ul>
          )}
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Top customers by revenue</h2>
          {top.length === 0 ? <p className="text-sm text-muted-foreground">No customers yet.</p> : (
            <ul className="divide-y text-sm">{top.map((c) => (
              <li key={c.tenantId} className="flex justify-between gap-3 py-2"><Link to={`${base}/customers?open=${c.tenantId}`} className="font-semibold hover:underline">{c.name}</Link><span className="shrink-0 text-xs text-muted-foreground">{c.plan ?? "No plan"} · {inr(c.monthlyValue)}/mo</span></li>
            ))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
