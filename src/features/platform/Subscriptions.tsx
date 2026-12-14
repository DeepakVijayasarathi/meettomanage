import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileText, Link2, Loader2, X } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import {
  saasPlatform, openPlatformInvoicePdf, formatDay, formatMoney,
  type EntitlementDef, type InvoiceRow, type PlanView, type SubscriptionDetail, type SubscriptionRow,
} from "@/api/saas";
import { Hero, Notices, Pill, TabBar, inputClass, labelClass, panel, smallButton, td, th, useLoader } from "./saasUi";

const STATUSES = ["", "Trialing", "Active", "PastDue", "Suspended", "Expired", "Cancelled"];

export default function Subscriptions() {
  return <PlatformShell><SubscriptionManagement /></PlatformShell>;
}

function SubscriptionManagement() {
  const { token } = usePlatformAdmin();
  const [tab, setTab] = useState<"subs" | "invoices">("subs");
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useSearchParams();
  // Deep links (Tenant operations, Tenant management) arrive as ?tenant=<id> and open that tenant's panel.
  const [selected, setSelected] = useState<string | null>(search.get("tenant"));
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (selected) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [selected]);
  const closeDetail = () => { setSelected(null); if (search.has("tenant")) { const next = new URLSearchParams(search); next.delete("tenant"); setSearch(next, { replace: true }); } };
  const [adjusting, setAdjusting] = useState<InvoiceRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const subs = useLoader(useCallback(() => saasPlatform.subscriptions(token, filter || undefined), [token, filter]), [] as SubscriptionRow[]);
  const invoices = useLoader(useCallback(() => saasPlatform.invoices(token), [token]), [] as InvoiceRow[]);
  const plans = useLoader(useCallback(() => saasPlatform.plans(token), [token]), [] as PlanView[]);
  const settings = useLoader(useCallback(() => saasPlatform.settings(token), [token]), null as { taxRatePercent: number } | null);

  async function run(work: () => Promise<unknown>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try { await work(); setNotice(success); await Promise.all([subs.reload(), invoices.reload()]); }
    catch (err) { setError(err instanceof Error ? err.message : "The action failed."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <Hero title="Subscriptions & invoices" text="See every tenant's plan, status and usage; extend trials, assign plans, override limits and settle invoices." />
    <Notices error={error || subs.error || invoices.error} notice={notice} />
    {selected && <div ref={detailRef} className="scroll-mt-24"><Detail tenantId={selected} token={token} plans={plans.data} busy={busy} run={run} onClose={closeDetail} /></div>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <TabBar tabs={[{ id: "subs", label: "Subscriptions" }, { id: "invoices", label: "Invoices" }]} value={tab} onChange={setTab} />
      {tab === "subs" && <select aria-label="Filter by status" className={`${inputClass} !w-52`} value={filter} onChange={e => setFilter(e.target.value)}>
        {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace(/([a-z])([A-Z])/g, "$1 $2") : "All statuses"}</option>)}</select>}
    </div>

    {tab === "subs" && <section className={`${panel} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-muted/40 text-xs text-muted-foreground"><tr>
        <th className={th}>Tenant</th><th className={th}>Plan</th><th className={th}>Status</th><th className={th}>Renews / ends</th><th className={th}>Usage</th><th className={th}>Open</th><th className={th} /></tr></thead>
      <tbody className="divide-y divide-border">{subs.data.map(s => <tr key={s.id} className="hover:bg-muted/40">
        <td className={td}><div className="font-medium">{s.tenantName}</div><div className="font-mono text-xs text-muted-foreground">{s.tenantCode}</div></td>
        <td className={td}>{s.planName}{s.price && <div className="text-xs text-muted-foreground">{formatMoney(s.price.amount, s.price.currency)}/{s.price.interval === "Month" ? "mo" : "yr"}</div>}</td>
        <td className={td}><Pill value={s.status} />{s.cancelAtPeriodEnd && <div className="mt-1 text-xs text-warning-foreground">ending</div>}{s.tenantStatus === "Suspended" && <div className="mt-1 text-xs text-destructive">tenant suspended</div>}</td>
        <td className={td}>{s.status === "Trialing" ? `Trial ends ${formatDay(s.trialEndsAtUtc)}` : s.status === "PastDue" ? `Grace until ${formatDay(s.graceEndsAtUtc)}` : s.currentPeriodEndUtc ? formatDay(s.currentPeriodEndUtc) : "No renewal"}</td>
        <td className={`${td} text-xs text-muted-foreground`}>{s.usage ? <>{s.usage.activeStudents} students · {s.usage.staffCount} staff<br />{s.usage.sessionsMonth} sessions · {s.usage.recordingsMonth} recordings<br />{s.usage.storageMb} MB · {s.usage.sessionMinutesMonth} live min<br /><span className="text-2xs" title="Daily snapshot. Run billing cycle on Revenue to refresh now.">as of {formatDay(s.usage.date)}</span></> : "-"}</td>
        <td className={td}>{s.openInvoices > 0 ? <span className="font-medium text-warning-foreground">{s.openInvoices} · {formatMoney(s.openAmount)}</span> : "-"}</td>
        <td className={td}><button className={smallButton} onClick={() => setSelected(s.tenantId)}>Manage</button></td></tr>)}</tbody>
    </table></div>
      {!subs.loaded && <p className="p-6 text-sm text-muted-foreground">Loading…</p>}
      {subs.loaded && subs.data.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No subscriptions match.</p>}</section>}

    {tab === "invoices" && adjusting && <AdjustInvoice key={adjusting.id} invoice={adjusting} taxRatePercent={settings.data?.taxRatePercent ?? 18} busy={busy}
      onCancel={() => setAdjusting(null)}
      onApply={(body) => { const i = adjusting; void run(() => saasPlatform.adjustInvoice(token, i.id, body), `${i.invoiceNumber} updated.`).then(() => setAdjusting(null)); }} />}

    {tab === "invoices" && <section className={`${panel} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-muted/40 text-xs text-muted-foreground"><tr>
        <th className={th}>Invoice</th><th className={th}>Tenant</th><th className={th}>Total</th><th className={th}>Status</th><th className={th}>Due</th><th className={th}>Actions</th></tr></thead>
      <tbody className="divide-y divide-border">{invoices.data.map(i => <tr key={i.id} className="hover:bg-muted/40">
        <td className={`${td} font-mono text-xs`}>{i.invoiceNumber}<div className="font-sans text-muted-foreground">{formatDay(i.periodStartUtc)} → {formatDay(i.periodEndUtc)}</div></td>
        <td className={td}>{i.tenantName}</td>
        <td className={td}>{formatMoney(i.total, i.currency)}
          {(i.discountAmount ?? 0) > 0 && <div className="text-xs text-muted-foreground">Discount −{formatMoney(i.discountAmount ?? 0, i.currency)}{i.discountType === "Percent" ? ` (${i.discountPercent}%)` : ""}</div>}
          <div className="text-xs text-muted-foreground">{i.taxAmount > 0 ? `GST ${formatMoney(i.taxAmount, i.currency)}` : "No GST"}</div></td>
        <td className={td}>{i.overdue ? <Pill value="Overdue" /> : <Pill value={i.status} />}{i.paidAtUtc && <div className="text-xs text-muted-foreground">{formatDay(i.paidAtUtc)}</div>}</td>
        <td className={td}>{formatDay(i.dueAtUtc)}</td>
        <td className={td}><div className="flex flex-wrap gap-2">
          <button className={smallButton} onClick={() => { void openPlatformInvoicePdf(token, i.id).catch(err => setError(err.message)); }}><FileText className="h-3 w-3" />PDF</button>
          {i.status === "Open" && <>
            <button disabled={busy} className={smallButton} onClick={() => { setAdjusting(i); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Discount / GST</button>
            <button disabled={busy} className={smallButton} onClick={() => { const ref = window.prompt("Payment reference (UPI/bank ref, optional):", ""); if (ref !== null) void run(() => saasPlatform.markPaid(token, i.id, ref || undefined), `${i.invoiceNumber} marked as paid.`); }}>Mark paid</button>
            <button disabled={busy} className={smallButton} onClick={() => { void run(async () => { const r = await saasPlatform.paymentLink(token, i.id); if (r.paymentUrl) await navigator.clipboard?.writeText(r.paymentUrl); }, "Payment link created and copied (when the gateway is enabled).") }}><Link2 className="h-3 w-3" />Link</button>
            <button disabled={busy} className={smallButton} onClick={() => { if (window.confirm(`Void ${i.invoiceNumber}? It can no longer be paid.`)) void run(() => saasPlatform.voidInvoice(token, i.id), `${i.invoiceNumber} voided.`); }}>Void</button></>}
        </div></td></tr>)}</tbody>
    </table></div>
      {invoices.loaded && invoices.data.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No invoices have been issued yet.</p>}</section>}

  </div>;
}

/** Sets the discount and GST of an open invoice. The new terms replace the old ones and apply to the original line items. */
function AdjustInvoice({ invoice, taxRatePercent, busy, onApply, onCancel }: {
  invoice: InvoiceRow; taxRatePercent: number; busy: boolean; onCancel: () => void;
  onApply: (body: { discountType?: "Percent" | "Amount"; discountValue?: number; applyGst: boolean }) => void;
}) {
  const [type, setType] = useState<"none" | "Percent" | "Amount">(invoice.discountType ?? "none");
  const [value, setValue] = useState(invoice.discountType === "Percent" ? String(invoice.discountPercent ?? "") : invoice.discountType === "Amount" ? String(invoice.discountAmount ?? "") : "");
  const [withGst, setWithGst] = useState((invoice.taxRatePercent ?? taxRatePercent) > 0 || invoice.taxAmount > 0);
  const n = Number(value) || 0;
  // Gross before any discount; this estimate ignores credit lines, so the server's figures are final.
  const gross = invoice.subtotal;
  const error = type === "Percent" && (n < 0 || n > 100) ? "A percentage discount must be between 0 and 100."
    : type === "Amount" && (n < 0 || n > gross) ? `The discount cannot exceed ${formatMoney(gross, invoice.currency)}.` : "";
  const round = (x: number) => Math.round(x * 100) / 100;
  const discount = error ? 0 : type === "Percent" ? round(gross * n / 100) : type === "Amount" ? round(n) : 0;
  const taxable = round(gross - discount); const gst = withGst ? round(taxable * taxRatePercent / 100) : 0;
  return <section className={`${panel} space-y-4 p-6`} aria-label="Adjust invoice">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="console-heading text-lg font-semibold">Discount &amp; GST · {invoice.invoiceNumber}</h2>
        <p className="text-sm text-muted-foreground">{invoice.tenantName}. The new terms replace any discount already on this invoice.</p></div>
      <button className={smallButton} onClick={onCancel} aria-label="Close"><X className="h-3 w-3" />Close</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={labelClass}><span>Discount</span>
        <select className={inputClass} value={type} onChange={e => { setType(e.target.value as typeof type); setValue(""); }}>
          <option value="none">No discount</option><option value="Percent">Percentage (%)</option><option value="Amount">Fixed amount</option></select></label>
      <label className={labelClass}><span>{type === "Percent" ? "Discount %" : "Discount amount"}</span>
        <input type="number" min={0} step="any" disabled={type === "none"} className={inputClass} value={value} onChange={e => setValue(e.target.value)} /></label>
      <label className={labelClass}><span>GST</span>
        <select className={inputClass} value={withGst ? "with" : "without"} onChange={e => setWithGst(e.target.value === "with")}>
          <option value="with">With GST ({taxRatePercent}%)</option><option value="without">Without GST</option></select></label>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <dl className="max-w-sm space-y-1 text-sm" aria-label="Invoice preview">
      <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(gross, invoice.currency)}</dd></div>
      {discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatMoney(discount, invoice.currency)}</dd></div>}
      <div className="flex justify-between"><dt>{withGst ? `GST (${taxRatePercent}%)` : "GST"}</dt><dd>{withGst ? formatMoney(gst, invoice.currency) : "Not charged"}</dd></div>
      <div className="flex justify-between font-semibold"><dt>New total</dt><dd>{formatMoney(taxable + gst, invoice.currency)}</dd></div>
    </dl>
    <p className="text-xs text-muted-foreground">If this invoice has an online payment link it is replaced by one for the new amount; an older link is not cancelled at the gateway, so share the new one.</p>
    <button disabled={busy || !!error} className={smallButton} onClick={() => onApply({ applyGst: withGst, ...(type !== "none" && n > 0 ? { discountType: type, discountValue: n } : {}) })}>
      {busy && <Loader2 className="h-3 w-3 animate-spin" />}Apply to invoice</button>
  </section>;
}

function Detail({ tenantId, token, plans, busy, run, onClose }: {
  tenantId: string; token: string; plans: PlanView[]; busy: boolean; onClose: () => void;
  run: (work: () => Promise<unknown>, success: string) => Promise<void>;
}) {
  const detail = useLoader(useCallback(() => saasPlatform.subscription(token, tenantId), [token, tenantId]), null as SubscriptionDetail | null);
  const catalog = useLoader(useCallback(() => saasPlatform.catalog(token), [token]), [] as EntitlementDef[]);
  const [mode, setMode] = useState<"invoice" | "complimentary" | "trial">("invoice");
  const [priceId, setPriceId] = useState("");
  const [planCode, setPlanCode] = useState("trial");
  const [days, setDays] = useState(14);
  const [discountType, setDiscountType] = useState<"none" | "Percent" | "Amount">("none");
  const [discountValue, setDiscountValue] = useState("");
  const [withGst, setWithGst] = useState(true);
  const settings = useLoader(useCallback(() => saasPlatform.settings(token), [token]), null as { taxRatePercent: number } | null);
  const [overrideKey, setOverrideKey] = useState("");
  const [overrideValue, setOverrideValue] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  const d = detail.data;
  const withReload = async (work: () => Promise<unknown>, success: string) => { await run(work, success); await detail.reload(); };
  const priced = plans.flatMap(p => p.prices.filter(x => x.isActive).map(x => ({ id: x.id, amount: x.amount, currency: x.currency, label: `${p.name} · ${formatMoney(x.amount, x.currency)}/${x.billingInterval === "Month" ? "mo" : "yr"}` })));
  const chosen = priced.find(p => p.id === priceId);
  const rawDiscount = Number(discountValue) || 0;
  const discountError = discountType === "Percent" && (rawDiscount < 0 || rawDiscount > 100) ? "A percentage discount must be between 0 and 100."
    : discountType === "Amount" && chosen && (rawDiscount < 0 || rawDiscount > chosen.amount) ? `The discount cannot exceed the plan price (${formatMoney(chosen.amount, chosen.currency)}).`
    : rawDiscount < 0 ? "A discount cannot be negative." : "";
  const gstRate = withGst ? settings.data?.taxRatePercent ?? 18 : 0;
  // Preview only: the invoice also credits any unused time on the current plan, and the server computes the final figures.
  const preview = chosen && mode === "invoice" && !discountError ? (() => {
    const round = (n: number) => Math.round(n * 100) / 100;
    const discount = discountType === "Percent" ? round(chosen.amount * rawDiscount / 100) : discountType === "Amount" ? Math.min(round(rawDiscount), chosen.amount) : 0;
    const taxable = round(chosen.amount - discount); const gst = round(taxable * gstRate / 100);
    return { discount, taxable, gst, total: round(taxable + gst) };
  })() : null;

  async function saveOverride() {
    if (!d || !overrideKey) return;
    const next = [...d.overrides.filter(o => o.key !== overrideKey).map(o => ({ key: o.key, value: o.value, expiresAtUtc: o.expiresAtUtc, reason: o.reason })),
      { key: overrideKey, value: Number(overrideValue), reason: overrideReason || null }];
    await withReload(() => saasPlatform.setOverrides(token, tenantId, next), "Override saved.");
    setOverrideKey(""); setOverrideValue(""); setOverrideReason("");
  }

  return <section className={`${panel} space-y-6 p-6`} aria-label="Subscription details">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="console-heading text-xl font-semibold">{d?.tenantName ?? "Loading…"}</h2>{d && <p className="text-sm text-muted-foreground">{d.planName} · <Pill value={d.status} /></p>}</div>
      <button className={smallButton} onClick={onClose} aria-label="Close"><X className="h-3 w-3" />Close</button>
    </div>
    {detail.error && <p role="alert" className="text-sm text-destructive">{detail.error}</p>}
    {d && <>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">Assign a plan</h3>
          <TabBar tabs={[{ id: "invoice", label: "Invoice" }, { id: "complimentary", label: "Complimentary" }, { id: "trial", label: "Trial" }]} value={mode} onChange={setMode} />
          {mode !== "trial" && <label className={labelClass}><span>Plan &amp; price</span>
            <select className={inputClass} value={priceId} onChange={e => setPriceId(e.target.value)}><option value="">{mode === "complimentary" ? "Choose a priced plan, or pick a plan code below" : "Choose…"}</option>{priced.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
          {mode !== "invoice" && <label className={labelClass}><span>Plan code{mode === "trial" ? " (trial plan)" : " (used when no price is chosen)"}</span>
            <select className={inputClass} value={planCode} onChange={e => setPlanCode(e.target.value)}>{plans.map(p => <option key={p.id} value={p.code}>{p.name} ({p.code})</option>)}</select></label>}
          {mode === "invoice" && <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={labelClass}><span>Discount</span>
                <select className={inputClass} value={discountType} onChange={e => { setDiscountType(e.target.value as typeof discountType); setDiscountValue(""); }}>
                  <option value="none">No discount</option><option value="Percent">Percentage (%)</option><option value="Amount">Fixed amount</option></select></label>
              <label className={labelClass}><span>{discountType === "Percent" ? "Discount %" : "Discount amount"}</span>
                <input type="number" min={0} max={discountType === "Percent" ? 100 : undefined} step="any" disabled={discountType === "none"} className={inputClass} value={discountValue} onChange={e => setDiscountValue(e.target.value)} /></label>
            </div>
            <label className={labelClass}><span>GST</span>
              <select className={inputClass} value={withGst ? "with" : "without"} onChange={e => setWithGst(e.target.value === "with")}>
                <option value="with">With GST ({settings.data?.taxRatePercent ?? 18}% added on the discounted price)</option><option value="without">Without GST</option></select></label>
            {discountError && <p role="alert" className="text-xs text-destructive">{discountError}</p>}
            {preview && chosen && <dl className="space-y-1 border-t border-border pt-2 text-sm" aria-label="Invoice preview">
              <div className="flex justify-between"><dt>Plan price</dt><dd>{formatMoney(chosen.amount, chosen.currency)}</dd></div>
              {preview.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatMoney(preview.discount, chosen.currency)}</dd></div>}
              <div className="flex justify-between"><dt>Taxable value</dt><dd>{formatMoney(preview.taxable, chosen.currency)}</dd></div>
              <div className="flex justify-between"><dt>{withGst ? `GST (${gstRate}%)` : "GST"}</dt><dd>{withGst ? formatMoney(preview.gst, chosen.currency) : "Not charged"}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{formatMoney(preview.total, chosen.currency)}</dd></div>
              <p className="pt-1 text-xs text-muted-foreground">Estimate. Any credit for unused time on the current plan is deducted when the invoice is issued.</p>
            </dl>}
          </div>}
          {mode === "trial" && <label className={labelClass}><span>Trial days</span><input type="number" min={1} max={365} className={inputClass} value={days} onChange={e => setDays(Math.min(365, Math.max(1, Number(e.target.value) || 1)))} /></label>}
          <p className="text-xs text-muted-foreground">{mode === "invoice" ? "Issues an invoice; the plan changes once it is paid." : mode === "complimentary" ? "Active immediately, never invoiced or renewed." : "Starts a fresh trial and reactivates a billing-suspended tenant."}</p>
          <button disabled={busy || (mode === "invoice" && (!priceId || !!discountError))} className={smallButton} onClick={() => { void withReload(() => saasPlatform.assign(token, tenantId, {
            mode, planCode: mode === "invoice" ? undefined : planCode, planPriceId: priceId || undefined, trialDays: mode === "trial" ? days : undefined,
            ...(mode === "invoice" ? { applyGst: withGst, ...(discountType !== "none" && rawDiscount > 0 ? { discountType, discountValue: rawDiscount } : {}) } : {}),
          }), "Plan assigned."); }}>
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}Apply</button>
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">Actions</h3>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className={smallButton} onClick={() => { const v = window.prompt("Extend the trial by how many days? (1-365)", "7"); const n = Number(v); if (v && (!Number.isInteger(n) || n < 1 || n > 365)) { window.alert("Enter a whole number of days between 1 and 365."); return; } if (v) void withReload(() => saasPlatform.extendTrial(token, tenantId, Number(v)), "Trial extended."); }}>Extend trial</button>
            <button disabled={busy} className={smallButton} onClick={() => { void withReload(() => saasPlatform.resume(token, tenantId), "Subscription resumed."); }}>Resume</button>
            <button disabled={busy} className={smallButton} onClick={() => { if (window.confirm("Cancel at the end of the current period?")) void withReload(() => saasPlatform.cancel(token, tenantId, false), "Cancellation scheduled."); }}>Cancel at period end</button>
            <button disabled={busy} className={smallButton} onClick={() => { if (window.confirm("Cancel NOW and suspend this tenant? Its data is kept.")) void withReload(() => saasPlatform.cancel(token, tenantId, true), "Subscription cancelled."); }}>Cancel now</button>
          </div>
          <h3 className="pt-2 text-sm font-semibold text-muted-foreground">Limit &amp; feature overrides</h3>
          <ul className="space-y-1 text-sm">{d.overrides.length === 0 && <li className="text-muted-foreground">None. The tenant gets exactly what its plan includes.</li>}
            {d.overrides.map(o => <li key={o.key} className="flex items-center justify-between gap-2"><span><b>{catalog.data.find(c => c.key === o.key)?.label ?? o.key}</b>: {o.value}{o.reason ? ` (${o.reason})` : ""}</span>
              <button className={smallButton} disabled={busy} onClick={() => { void withReload(() => saasPlatform.setOverrides(token, tenantId, d.overrides.filter(x => x.key !== o.key)), "Override removed."); }}>Remove</button></li>)}</ul>
          <div className="grid gap-2 sm:grid-cols-[1fr_90px_1fr_auto]">
            <select aria-label="Override entitlement" className={inputClass} value={overrideKey} onChange={e => setOverrideKey(e.target.value)}><option value="">Entitlement…</option>{catalog.data.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
            <input aria-label="Override value" type="number" min={-1} placeholder="Value" className={inputClass} value={overrideValue} onChange={e => setOverrideValue(e.target.value)} />
            <input aria-label="Override reason" placeholder="Reason" className={inputClass} value={overrideReason} onChange={e => setOverrideReason(e.target.value)} />
            <button disabled={busy || !overrideKey || overrideValue === ""} className={smallButton} onClick={() => { void saveOverride(); }}>Set</button>
          </div>
          <p className="text-xs text-muted-foreground">Features: 1 = on, 0 = off. Limits: -1 = unlimited.</p>
        </div>
      </div>
      <div><h3 className="mb-2 text-sm font-semibold text-muted-foreground">History</h3>
        <ul className="max-h-64 divide-y divide-border overflow-y-auto text-sm">{d.events.map((e, i) => <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
          <span><b>{e.eventType.replace(/_/g, " ")}</b>{e.detail ? <span className="text-muted-foreground"> · {e.detail}</span> : null}</span><span className="text-xs text-muted-foreground">{e.actor} · {new Date(e.createdAtUtc).toLocaleString("en-IN")}</span></li>)}</ul></div>
    </>}
  </section>;
}
