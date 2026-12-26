import { useCallback, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addMonths, financeApi, type FinanceEntry, type FinanceForecast, type FinanceForecastItem, type FinanceOverview } from "@/api/finance";
import { formatDay, formatMoney } from "@/api/saas";
import { InlineAlert } from "@/components/InlineAlert";
import { Notices, Pill, Segmented, StatCard, inputClass, panel, smallButton, tableHead, td, th, useLoader } from "@/features/platform/saasUi";
import type { Run } from "./CrmFinance";

type Horizon = "3" | "6" | "12";
const HORIZONS: { id: Horizon; label: string }[] = [{ id: "3", label: "3 months" }, { id: "6", label: "6 months" }, { id: "12", label: "12 months" }];
const num = "text-right tabular-nums";
const monthName = (ym: string) => new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" }).format(new Date(`${ym}-01T00:00:00`));
const compact = (v: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(v);

/** Finance -> Forecast: money expected in and out by month, worked out by the API from dated entries and subscriptions. */
export default function FinanceForecastView({ data, run, busy }: { data: FinanceOverview; run: Run; busy: boolean }) {
  const [horizon, setHorizon] = useState<Horizon>("6");
  // `data` changes after every saved edit, which is exactly when the forecast must be read again.
  const forecast = useLoader(useCallback(() => { void data; return financeApi.forecast(Number(horizon)); }, [horizon, data]), null as FinanceForecast | null);
  const entries = new Map([...data.projects.flatMap(p => p.entries), ...data.companyEntries].map(e => [e.id, e]));

  const setDate = (e: FinanceEntry, date: string | null) => { const { id, ...body } = e; return financeApi.updateEntry(id, { ...body, date }); };
  const f = forecast.data;
  if (!f) return forecast.error ? <Notices error={forecast.error} notice="" /> : <Loader2 aria-label="Loading forecast" className="h-5 w-5 animate-spin text-muted-foreground" />;

  const sum = (pick: (m: FinanceForecast["months"][number]) => number) => f.months.reduce((s, m) => s + pick(m), 0);
  const income = sum(m => m.income), profit = sum(m => m.profit);
  const undated = f.items.filter(i => !i.date);
  const dated = f.items.filter(i => i.date);
  const undatedIncome = undated.filter(i => i.kind === "Income").reduce((s, i) => s + i.amount, 0) + f.gaps.reduce((s, g) => s + g.amount, 0);
  const undatedCosts = undated.filter(i => i.kind === "Expense").reduce((s, i) => s + i.amount, 0);
  const chart = f.months.map(m => ({ month: monthName(m.month), "Money in": m.income, "Money out": m.tax + m.expenses + m.vendorCommission }));
  const end = f.months[f.months.length - 1];
  const groups = [...new Set(undated.map(i => i.projectId))].map(id => ({ id, name: undated.find(i => i.projectId === id)?.project ?? "Company", items: undated.filter(i => i.projectId === id) }));
  const row = (i: FinanceForecastItem) => <DateRow key={`${i.entryId}-${i.date ?? ""}`} item={i} busy={busy}
    onSave={date => { const e = entries.get(i.entryId); if (e) void run(() => setDate(e, date), date ? `${i.title} set for ${formatDay(date)}.` : `${i.title} date removed.`); }}
    onPaid={() => { const e = entries.get(i.entryId); if (e) { const { id, ...body } = e; void run(() => financeApi.updateEntry(id, { ...body, status: "Paid" }), `${i.title} marked as paid.`); } }} />;

  return <div className="space-y-6">
    <Segmented label="Forecast length" options={HORIZONS} value={horizon} onChange={setHorizon} />
    {undatedIncome + undatedCosts > 0 && <InlineAlert variant="warning">
      {[undatedIncome > 0 && `${formatMoney(undatedIncome)} to receive`, undatedCosts > 0 && `${formatMoney(undatedCosts)} of costs`].filter(Boolean).join(" and ")} has no date, so it is not in the forecast. Set dates below.
    </InlineAlert>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Expected income" value={formatMoney(income)} hint={`Projects ${formatMoney(sum(m => m.projectIncome))} · Subscriptions ${formatMoney(sum(m => m.subscriptions))} · Other ${formatMoney(sum(m => m.otherIncome))}`} />
      <StatCard label="Expected GST and expenses" value={formatMoney(sum(m => m.tax + m.expenses))} hint={`GST ${formatMoney(sum(m => m.tax))} · Expenses ${formatMoney(sum(m => m.expenses))}`} />
      <StatCard label="Expected commission" value={formatMoney(sum(m => m.vendorCommission))} hint="Vendor share of the new profit" />
      <StatCard label="Expected profit" value={formatMoney(profit)} tone={profit < 0 ? "text-destructive" : "text-success"} hint="After GST, expenses and commission" />
    </div>

    <section className={`${panel} p-5`}>
      <h2 className="console-heading text-lg font-semibold">Money in and out</h2>
      <p className="mb-4 mt-1 text-sm text-muted-foreground">Money out is GST, expenses and vendor commission.</p>
      {chart.some(m => m["Money in"] || m["Money out"]) ? <div className="h-64 [--fc-in:#257de0] [--fc-out:#f47230] dark:[--fc-in:#338ced] dark:[--fc-out:#e76624]"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={chart} barGap={2} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={compact} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} formatter={(v: number) => formatMoney(v)} itemStyle={{ color: "hsl(var(--foreground))" }}
            contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--foreground))" }} />
          <Legend iconType="square" formatter={v => <span className="text-sm text-foreground">{v}</span>} />
          <Bar dataKey="Money in" fill="var(--fc-in)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="Money out" fill="var(--fc-out)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart></ResponsiveContainer></div>
        : <p className="py-10 text-center text-sm text-muted-foreground">Nothing dated in these months yet.</p>}
    </section>

    <section className={`${panel} overflow-hidden`}>
      <div className="px-5 py-4"><h2 className="console-heading text-lg font-semibold">Month by month</h2>
        <p className="mt-1 text-sm text-muted-foreground">Likely from leads is a chance, not agreed money. It uses each lead's value and stage, and is not in the profit.</p></div>
      <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
        <thead className={tableHead}><tr>{["Month", "Income", "GST", "Expenses", "Commission", "Profit", "Running profit", "Likely from leads"].map((h, i) => <th key={h} className={`${th} ${i ? num : ""}`}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{f.months.map(m => <tr key={m.month}><td className={`${td} font-medium`}>{monthName(m.month)}</td>
          {[m.income, m.tax, m.expenses, m.vendorCommission].map((v, i) => <td key={i} className={`${td} ${num}`}>{formatMoney(v)}</td>)}
          <td className={`${td} ${num} font-semibold ${m.profit < 0 ? "text-destructive" : ""}`}>{formatMoney(m.profit)}</td><td className={`${td} ${num}`}>{formatMoney(m.runningProfit)}</td><td className={`${td} ${num} text-muted-foreground`}>{formatMoney(m.likelyFromLeads)}</td></tr>)}</tbody>
        <tfoot className="border-t border-border bg-muted/40 font-semibold"><tr><td className={td}>Total</td>
          {[income, sum(m => m.tax), sum(m => m.expenses), sum(m => m.vendorCommission), profit, end.runningProfit, sum(m => m.likelyFromLeads)].map((v, i) => <td key={i} className={`${td} ${num}`}>{formatMoney(v)}</td>)}</tr></tfoot>
      </table></div>
    </section>

    {(groups.length > 0 || f.gaps.length > 0) && <section className={`${panel} overflow-hidden`}>
      <div className="px-5 py-4"><h2 className="console-heading text-lg font-semibold">Needs a date</h2></div>
      {groups.map(g => <div key={g.id ?? "company"} className="border-t border-border">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 px-5 py-3"><h3 className="text-sm font-semibold">{g.name}</h3>
          {g.items.filter(i => i.kind === "Income").length > 1 && <SpaceMonthly name={g.name} busy={busy} count={g.items.filter(i => i.kind === "Income").length} onApply={start => {
            const targets = g.items.filter(i => i.kind === "Income").flatMap(i => entries.get(i.entryId) ?? []);
            void run(async () => { for (const [n, e] of targets.entries()) await setDate(e, addMonths(start, n)); }, `${targets.length} ${g.name} payments dated, one a month.`);
          }} />}</div>
        <ItemTable>{g.items.map(row)}</ItemTable></div>)}
      {f.gaps.map(g => <p key={g.projectId} className="border-t border-border px-5 py-4 text-sm">{g.project}: {formatMoney(g.amount)} of the agreed price has no payment entry. Add it under Projects and expenses.</p>)}
    </section>}

    <section className={`${panel} overflow-hidden`}>
      <div className="px-5 py-4"><h2 className="console-heading text-lg font-semibold">Coming up</h2><p className="mt-1 text-sm text-muted-foreground">Change a date to move it in the forecast. Overdue items count in this month.</p></div>
      {dated.length ? <ItemTable>{dated.map(row)}</ItemTable> : <p className="border-t border-border p-8 text-center text-sm text-muted-foreground">No dated payments or costs yet.</p>}
    </section>
  </div>;
}

function ItemTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className={tableHead}><tr><th className={th}>Description</th><th className={th}>Type</th><th className={`${th} ${num}`}>Amount</th><th className={th}>Date</th><th className={th} aria-label="Actions" /></tr></thead>
    <tbody className="divide-y divide-border">{children}</tbody></table></div>;
}

function DateRow({ item: i, busy, onSave, onPaid }: { item: FinanceForecastItem; busy: boolean; onSave: (date: string | null) => void; onPaid: () => void }) {
  const [date, setDate] = useState(i.date ?? "");
  return <tr><td className={td}><span className="font-medium">{i.title}</span>{i.project && <div className="text-xs text-muted-foreground">{i.project}</div>}</td>
    <td className={td}>{i.kind}</td><td className={`${td} ${num}`}>{formatMoney(i.amount)}</td>
    <td className={td}><div className="flex items-center gap-2"><input type="date" aria-label={`Date for ${i.title}`} className={`${inputClass} w-40`} value={date} onChange={e => setDate(e.target.value)} />{i.overdue && <Pill value="Overdue" />}</div></td>
    <td className={td}><div className="flex justify-end gap-2">{date !== (i.date ?? "") && <button className={smallButton} aria-label={`Save date for ${i.title}`} disabled={busy} onClick={() => onSave(date || null)}>Save date</button>}
      <button className={`${smallButton} whitespace-nowrap`} disabled={busy} onClick={onPaid}>Mark paid</button></div></td></tr>;
}

function SpaceMonthly({ name, count, busy, onApply }: { name: string; count: number; busy: boolean; onApply: (start: string) => void }) {
  const [start, setStart] = useState("");
  return <div className="flex flex-wrap items-center gap-2 text-sm"><label className="flex items-center gap-2">First payment<input type="date" aria-label={`First payment date for ${name}`} className={`${inputClass} w-40`} value={start} onChange={e => setStart(e.target.value)} /></label>
    <button className={smallButton} disabled={busy || !start} onClick={() => onApply(start)}>Date all {count}, one a month</button></div>;
}
