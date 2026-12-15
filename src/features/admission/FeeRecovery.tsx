import { useMemo, useState } from "react";
import { CalendarCheck2, Link2, Mail, MessageCircle, PhoneCall, TrendingUp, Wallet } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { KpiCard } from "@/components/KpiCard";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiData } from "@/api/hooks";
import { apiEnabled, userMessage } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";
import { createPaymentLink, listInvoices, updateInvoiceRecovery, type ApiInvoice } from "@/api/billing";
import { MoneyIcon } from "@/components/MoneyIcon";

function balanceOf(invoice: ApiInvoice) { return Math.max(0, invoice.amount - invoice.amountPaid); }
function daysOverdue(date: string) { return Math.max(0, Math.floor((Date.now() - new Date(`${date}T00:00:00`).getTime()) / 86_400_000)); }

export default function FeeRecovery() {
  const { data, loading, error, reload } = useApiData(() => listInvoices({ pageSize: 200 }), { items: [], totalCount: 0, page: 1, pageSize: 200 });
  const queue = useMemo(() => data.items.filter((i) => !["Paid", "Cancelled"].includes(i.status) && balanceOf(i) > 0).sort((a, b) => daysOverdue(b.dueDate) - daysOverdue(a.dueDate)), [data]);
  const [selected, setSelected] = useState<ApiInvoice | null>(null);
  const [promiseDate, setPromiseDate] = useState("");
  const [promiseAmount, setPromiseAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [paymentUrl, setPaymentUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const in7 = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const outstanding = queue.reduce((sum, i) => sum + balanceOf(i), 0);
    const forecast = queue.filter((i) => i.promiseToPayOn && i.promiseToPayOn >= today && i.promiseToPayOn <= in7).reduce((sum, i) => sum + Math.min(i.promisedAmount ?? balanceOf(i), balanceOf(i)), 0);
    const monthAgo = Date.now() - 30 * 86_400_000;
    const recovered = data.items.filter((i) => i.paidAtUtc && new Date(i.paidAtUtc).getTime() >= monthAgo).reduce((sum, i) => sum + i.amountPaid, 0);
    return { outstanding, forecast, recovered, promises: queue.filter((i) => Boolean(i.promiseToPayOn)).length };
  }, [queue, data]);

  async function openInvoice(invoice: ApiInvoice) {
    setSelected(invoice); setPromiseDate(invoice.promiseToPayOn ?? ""); setPromiseAmount(String(invoice.promisedAmount ?? balanceOf(invoice))); setNotes(invoice.recoveryNotes ?? ""); setPaymentUrl(""); setActionError(null);
    const first = invoice.parentName?.split(" ")[0] || "there";
    setMessage(`Hi ${first}, a friendly reminder that ${formatCurrency(balanceOf(invoice), invoice.currency)} is outstanding on invoice ${invoice.invoiceNumber}, due ${formatDate(invoice.dueDate)}. You can pay securely using this link: {{payment_link}}. Please reply if you need any help.`);
  }

  async function ensurePaymentLink() {
    if (!selected) return "";
    if (paymentUrl) return paymentUrl;
    const result = await createPaymentLink(selected.id); setPaymentUrl(result.url); return result.url;
  }

  async function send(channel: "whatsapp" | "email" | "sms") {
    if (!selected) return;
    setBusy(true); setActionError(null);
    try {
      const url = await ensurePaymentLink();
      const ready = message.replace("{{payment_link}}", url);
      await updateInvoiceRecovery(selected.id, { promiseToPayOn: promiseDate || null, promisedAmount: promiseDate ? Number(promiseAmount) || null : null, notes, contacted: true });
      if (channel === "whatsapp") window.open(`https://wa.me/${selected.parentPhone?.replace(/\D/g, "")}?text=${encodeURIComponent(ready)}`, "_blank", "noopener,noreferrer");
      else if (channel === "email") window.location.href = `mailto:${selected.parentEmail}?subject=${encodeURIComponent(`Payment reminder: ${selected.invoiceNumber}`)}&body=${encodeURIComponent(ready)}`;
      else { await navigator.clipboard?.writeText(ready); }
      reload();
    } catch (e) { setActionError(userMessage(e, "Could not prepare this reminder.")); }
    finally { setBusy(false); }
  }

  async function savePromise() {
    if (!selected) return;
    setBusy(true); setActionError(null);
    try { await updateInvoiceRecovery(selected.id, { promiseToPayOn: promiseDate || null, promisedAmount: promiseDate ? Number(promiseAmount) || null : null, notes }); reload(); }
    catch (e) { setActionError(userMessage(e, "Could not save the payment promise.")); }
    finally { setBusy(false); }
  }

  return <div>
    <PageHeader title="Fee Recovery Workspace" description="Work the daily overdue queue, record payment promises, share secure payment links and measure recovered revenue. Existing invoice reminders continue automatically from notification settings." />
    {error && <InlineAlert variant="warning" className="mb-4">Could not load invoices ({error}). Figures are unavailable. <button className="underline" onClick={reload}>Retry</button></InlineAlert>}
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <KpiCard label="Open balance" value={formatCurrency(metrics.outstanding)} icon={Wallet} tone="destructive" loading={loading} />
      <KpiCard label="Promises tracked" value={String(metrics.promises)} icon={CalendarCheck2} tone="primary" loading={loading} />
      <KpiCard label="7-day promise forecast" value={formatCurrency(metrics.forecast)} icon={TrendingUp} tone="warning" loading={loading} />
      <KpiCard label="Recovered (30 days)" value={formatCurrency(metrics.recovered)} icon={MoneyIcon} tone="success" loading={loading} />
    </div>
    <p className="mt-2 text-xs text-muted-foreground">Forecast includes only explicit promise-to-pay amounts due in the next 7 days; it is not an AI estimate.</p>

    <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,.85fr)]">
      <Card><CardHeader><CardTitle className="text-base">Today’s recovery queue</CardTitle></CardHeader><CardContent className="space-y-3">
        {queue.length === 0 ? <p className="text-sm text-muted-foreground">No open invoices need recovery.</p> : queue.map((invoice) => <button type="button" key={invoice.id} onClick={() => openInvoice(invoice)} className="flex w-full flex-col gap-3 rounded-xl border p-4 text-left transition hover:border-primary/40 hover:bg-muted/20 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{invoice.parentName || "Parent"}</p><Badge variant={daysOverdue(invoice.dueDate) ? "destructive" : "secondary"}>{daysOverdue(invoice.dueDate) ? `${daysOverdue(invoice.dueDate)} days overdue` : "Due now"}</Badge></div><p className="text-sm text-muted-foreground">{invoice.childName || invoice.courseName || invoice.invoiceNumber} · {invoice.invoiceNumber}</p><p className="mt-1 text-xs text-muted-foreground">{invoice.promiseToPayOn ? `Promise: ${formatDate(invoice.promiseToPayOn)}` : invoice.lastRecoveryContactAtUtc ? `Last contact: ${formatDate(invoice.lastRecoveryContactAtUtc)}` : "No recovery contact logged"}</p></div>
          <div className="sm:text-right"><p className="font-bold">{formatCurrency(balanceOf(invoice), invoice.currency)}</p><p className="text-xs text-muted-foreground">of {formatCurrency(invoice.amount, invoice.currency)}</p></div>
        </button>)}
      </CardContent></Card>

      <Card className="h-fit xl:sticky xl:top-20"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><PhoneCall className="h-4 w-4 text-primary" /> Recovery action</CardTitle></CardHeader><CardContent className="space-y-4">
        {!selected ? <p className="text-sm text-muted-foreground">Choose an invoice from the queue to record a promise, create its secure payment link, and contact the parent.</p> : <>
          <div><p className="font-semibold">{selected.parentName}</p><p className="text-sm text-muted-foreground">Balance {formatCurrency(balanceOf(selected), selected.currency)} · due {formatDate(selected.dueDate)}</p></div>
          <div className="grid grid-cols-2 gap-2"><div><label className="text-xs font-medium">Promise date</label><Input type="date" value={promiseDate} onChange={(e) => setPromiseDate(e.target.value)} /></div><div><label className="text-xs font-medium">Promised amount</label><Input type="number" min="0" max={balanceOf(selected)} value={promiseAmount} onChange={(e) => setPromiseAmount(e.target.value)} /></div></div>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Internal collection notes" />
          <Button variant="outline" className="w-full" disabled={busy} onClick={savePromise}><CalendarCheck2 className="h-4 w-4" /> Save promise & notes</Button>
          <div className="border-t pt-4"><label className="text-xs font-medium">Editable reminder</label><Textarea className="mt-1" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">The secure link replaces {"{{payment_link}}"} when you choose a channel.</p></div>
          <div className="grid grid-cols-3 gap-2"><Button variant="outline" size="sm" disabled={busy || !selected.parentPhone} onClick={() => send("whatsapp")}><MessageCircle className="h-4 w-4" /> WhatsApp</Button><Button variant="outline" size="sm" disabled={busy || !selected.parentEmail} onClick={() => send("email")}><Mail className="h-4 w-4" /> Email</Button><Button variant="outline" size="sm" disabled={busy || !selected.parentPhone} onClick={() => send("sms")}><Link2 className="h-4 w-4" /> SMS copy</Button></div>
          {paymentUrl && <a href={paymentUrl} target="_blank" rel="noreferrer" className="block truncate text-xs text-primary underline">{paymentUrl}</a>}
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
        </>}
      </CardContent></Card>
    </div>
    {apiEnabled() && data.totalCount > data.items.length && <p className="mt-3 text-xs text-muted-foreground">Queue covers the newest {data.items.length} of {data.totalCount} invoices.</p>}
  </div>;
}
