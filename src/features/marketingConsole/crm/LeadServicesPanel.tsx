/* eslint-disable react-refresh/only-export-components -- the service-list parser is exported for tests */
import { useMemo, useState } from "react";
import { FileText, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr } from "@/api/crm";
import { logMarketingLeadActivity, type ApiMarketingLeadActivity } from "@/api/marketing";

/** "pass-through" is money the client pays a third party (e.g. the Meta ad budget); listed, never counted as our revenue. */
type Billing = "monthly" | "one-time" | "pass-through";
export interface LeadService { name: string; billing: Billing; amount: number }

/** Quick picks for the services we sell on top of the platform; price and billing stay editable. */
const SERVICE_PRESETS: (LeadService & { custom?: boolean })[] = [
  { name: "SEO & Meta Ads management", billing: "monthly", amount: 4000 },
  { name: "MeetToManage software", billing: "monthly", amount: 2500 },
  { name: "React landing page", billing: "one-time", amount: 3500 },
  { name: "Meta ad budget (paid to Meta)", billing: "pass-through", amount: 3000 },
  { name: "Setup & training", billing: "one-time", amount: 0 },
  { name: "Custom service", billing: "monthly", amount: 0, custom: true },
];
const ADDED = "Service added: ";
const REMOVED = "Service removed: ";
const REVIEW = "Review period: ";

/** Latest "Review period: N months" note, if any. */
export function reviewMonths(activity: ApiMarketingLeadActivity[]): number | null {
  const latest = [...activity].filter((a) => a.detail.startsWith(REVIEW)).sort((x, y) => y.createdAtUtc.localeCompare(x.createdAtUtc))[0];
  const n = latest ? parseInt(latest.detail.slice(REVIEW.length), 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const label = (b: Billing) => (b === "monthly" ? "per month" : b === "one-time" ? "one-time" : "paid directly to the platform, not a fee");

/** A printable quote (opens in a new tab; use Print > Save as PDF). Standard terms are fixed text; review before sending. */
export function buildQuoteHtml(client: { academy: string; contact: string }, services: LeadService[], review: number | null): string {
  const our = services.filter((s) => s.billing !== "pass-through");
  const monthly = our.filter((s) => s.billing === "monthly").reduce((t, s) => t + s.amount, 0);
  const oneTime = our.filter((s) => s.billing === "one-time").reduce((t, s) => t + s.amount, 0);
  const rows = services.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(label(s.billing))}</td><td class="n">${esc(inr(s.amount))}</td></tr>`).join("");
  const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Proposal for ${esc(client.academy)}</title><style>
body{font:15px/1.5 Calibri,Arial,sans-serif;color:#1d2532;max-width:760px;margin:32px auto;padding:0 20px}
h1{font-size:26px;margin:0}h2{font-size:15px;margin:26px 0 6px;color:#ea580c;text-transform:uppercase;letter-spacing:.04em}
table{width:100%;border-collapse:collapse}td,th{padding:8px 6px;border-bottom:1px solid #dde1e7;text-align:left}.n{text-align:right;white-space:nowrap}
.tot td{font-weight:700;border-bottom:0}.muted{color:#5b6472;font-size:13px}li{margin:3px 0}</style></head><body>
<p class="muted">Meet to Manage &middot; Proposal &middot; ${esc(date)}</p><h1>${esc(client.academy)}</h1><p class="muted">Prepared for ${esc(client.contact)}</p>
<h2>Your investment</h2><table><tr><th>Service</th><th>Billing</th><th class="n">Amount</th></tr>${rows || '<tr><td colspan="3">No services added yet.</td></tr>'}
<tr class="tot"><td>First month</td><td></td><td class="n">${esc(inr(monthly + oneTime))}</td></tr>
<tr class="tot"><td>Recurring from month two</td><td></td><td class="n">${esc(inr(monthly))} / month</td></tr></table>
<p class="muted">All amounts exclude GST. Items marked as paid directly to the platform are not included in our fees.</p>
${review ? `<h2>Review</h2><p>Results build over time. Performance will be reviewed together at the end of month ${review}.</p>` : ""}
<h2>Terms</h2><ul><li>Domain and hosting charges are excluded.</li><li>Additional third-party integrations will be quoted separately.</li><li>The client provides programme details, images, videos and other content.</li><li>Rankings, ad performance and conversion results are not guaranteed.</li><li>Pricing is valid for 30 days from the date of issue.</li></ul>
</body></html>`;
}

/**
 * The backend has no field for add-on services, so each change is a note on the lead's timeline
 * ("Service added: name | monthly | 4000" / "Service removed: name"); the current list is
 * rebuilt by replaying those notes oldest first.
 */
export function currentServices(activity: ApiMarketingLeadActivity[]): LeadService[] {
  const services: LeadService[] = [];
  for (const a of [...activity].sort((x, y) => x.createdAtUtc.localeCompare(y.createdAtUtc))) {
    if (a.detail.startsWith(ADDED)) {
      const [name, billing, amount] = a.detail.slice(ADDED.length).split(" | ");
      const value = Number(amount);
      if (name && (billing === "monthly" || billing === "one-time" || billing === "pass-through") && Number.isFinite(value)) services.push({ name, billing, amount: value });
    } else if (a.detail.startsWith(REMOVED)) {
      const name = a.detail.slice(REMOVED.length).trim();
      const at = services.map((s) => s.name).lastIndexOf(name);
      if (at >= 0) services.splice(at, 1);
    }
  }
  return services;
}

export function LeadServicesPanel({ leadId, client, activity, canWrite, run }: { leadId: string; client: { academy: string; contact: string }; activity: ApiMarketingLeadActivity[]; canWrite: boolean; run: (work: () => Promise<unknown>, success: string) => Promise<boolean> }) {
  const services = useMemo(() => currentServices(activity), [activity]);
  const [preset, setPreset] = useState(0);
  const [name, setName] = useState(SERVICE_PRESETS[0].name);
  const [billing, setBilling] = useState<Billing>(SERVICE_PRESETS[0].billing);
  const [amount, setAmount] = useState(String(SERVICE_PRESETS[0].amount));
  const review = useMemo(() => reviewMonths(activity), [activity]);
  const [reviewInput, setReviewInput] = useState("");
  const monthly = services.filter((s) => s.billing === "monthly").reduce((t, s) => t + s.amount, 0);
  const oneTime = services.filter((s) => s.billing === "one-time").reduce((t, s) => t + s.amount, 0);
  const value = Number(amount);
  const valid = name.trim().length > 0 && !name.includes("|") && Number.isFinite(value) && value >= 0 && !services.some((s) => s.name === name.trim());

  function choose(i: number) {
    const p = SERVICE_PRESETS[i];
    setPreset(i); setName(p.custom ? "" : p.name); setBilling(p.billing); setAmount(String(p.amount));
  }
  async function add() {
    const ok = await run(() => logMarketingLeadActivity(leadId, { type: "Note", detail: `${ADDED}${name.trim()} | ${billing} | ${value}` }), "Service added");
    if (ok) choose(0);
  }

  return (
    <section className="mt-4 rounded-xl border bg-card p-4" aria-label="Additional services">
      <h3 className="font-semibold">Additional services</h3>
      <p className="mb-3 text-xs text-muted-foreground">Extra services quoted on top of the platform. Saved on the lead's timeline.</p>
      {services.length === 0 ? <p className="mb-3 text-sm text-muted-foreground">None added.</p> : (
        <>
          <ul className="mb-2 divide-y text-sm">
            {services.map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-medium">{s.name}</span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">{inr(s.amount)}<span className="text-xs text-muted-foreground">{s.billing === "monthly" ? "/mo" : s.billing === "one-time" ? "one-time" : "to platform"}</span>
                  {canWrite && <button type="button" aria-label={`Remove ${s.name}`} className="rounded p-1 text-muted-foreground hover:bg-muted" onClick={() => void run(() => logMarketingLeadActivity(leadId, { type: "Note", detail: `${REMOVED}${s.name}` }), "Service removed")}><X className="h-4 w-4" /></button>}
                </span>
              </li>
            ))}
          </ul>
          <div className="mb-3 space-y-0.5 text-sm">
            <p className="font-semibold">First month: {inr(monthly + oneTime)} <span className="font-normal text-muted-foreground">· from month two: {inr(monthly)}/mo (excl. GST)</span></p>
            {services.some((s) => s.billing === "pass-through") && <p className="text-xs text-muted-foreground">Pass-through items are paid to the platform and are not part of our fees or revenue.</p>}
          </div>
        </>
      )}
      {canWrite && (
        <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
          <div className="space-y-1">
            <select aria-label="Service" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={preset} onChange={(e) => choose(Number(e.target.value))}>
              {SERVICE_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
            {SERVICE_PRESETS[preset].custom && <Input aria-label="Service name" placeholder="Service name" value={name} onChange={(e) => setName(e.target.value)} />}
          </div>
          <select aria-label="Billing" className="h-10 rounded-md border bg-background px-3 text-sm" value={billing} onChange={(e) => setBilling(e.target.value as Billing)}><option value="monthly">Monthly</option><option value="one-time">One-time</option><option value="pass-through">Paid to platform</option></select>
          <Input aria-label="Amount in rupees" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Button disabled={!valid} onClick={() => void add()}><Plus className="h-4 w-4" />Add</Button>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
        <span className="text-muted-foreground">Review after:</span>
        <span className="font-medium">{review ? `${review} months` : "not set"}</span>
        {canWrite && <>
          <Input aria-label="Review after months" className="h-9 w-20" type="number" min={1} max={24} placeholder="months" value={reviewInput} onChange={(e) => setReviewInput(e.target.value)} />
          <Button size="sm" variant="outline" disabled={!(Number(reviewInput) >= 1)} onClick={() => void run(() => logMarketingLeadActivity(leadId, { type: "Note", detail: `${REVIEW}${Math.round(Number(reviewInput))} months` }), "Review period saved").then((ok) => ok && setReviewInput(""))}>Save</Button>
        </>}
        <Button size="sm" className="ml-auto" disabled={services.length === 0} onClick={() => {
          const w = window.open("", "_blank");
          if (!w) return;
          w.document.write(buildQuoteHtml(client, services, review)); w.document.close(); w.focus();
        }}><FileText className="h-4 w-4" />Open quote</Button>
      </div>
    </section>
  );
}
