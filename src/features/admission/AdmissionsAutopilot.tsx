import { useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Mail, MessageCircle, PhoneCall, Sparkles, Target, UserRound } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { KpiCard } from "@/components/KpiCard";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useApiData } from "@/api/hooks";
import { apiEnabled, userMessage } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { listDemoBookings, listDemoFollowUpNotes, updateConversionStatus, type ApiDemoBooking, type ApiDemoBookingFollowUp } from "@/api/demoBookings";

type RankedLead = ApiDemoBooking & { priority: number; reason: string; nextAction: string; overdue: boolean };

function rankLead(lead: ApiDemoBooking): RankedLead {
  const today = new Date().toISOString().slice(0, 10);
  const overdue = Boolean(lead.nextFollowUpOn && lead.nextFollowUpOn < today);
  let priority = 25;
  let reason = "Active enquiry";
  let nextAction = "Review and schedule the next follow-up";
  if (lead.conversionStatus === "PaymentReceived") { priority = 100; reason = "Payment received"; nextAction = "Verify payment and enrol"; }
  else if (lead.conversionStatus === "PartiallyPaid") { priority = 92; reason = "Part payment received"; nextAction = "Collect the remaining balance"; }
  else if (lead.conversionStatus === "PaymentPending") { priority = 84; reason = "Payment link awaiting action"; nextAction = "Confirm the parent received the payment link"; }
  else if (overdue) { priority = 78; reason = "Follow-up is overdue"; nextAction = "Contact the parent now"; }
  else if (lead.conversionStatus === "DemoCompleted") { priority = 70; reason = "Demo completed"; nextAction = "Discuss feedback and recommend the right plan"; }
  else if (lead.conversionStatus === "FollowUpInProgress") { priority = 62; reason = "Follow-up in progress"; nextAction = "Complete the scheduled follow-up"; }
  else if (lead.conversionStatus === "DemoScheduled") { priority = 48; reason = "Demo scheduled"; nextAction = "Confirm attendance before the demo"; }
  if (!lead.nextFollowUpOn && !["Enrolled", "NotInterested", "DemoScheduled"].includes(lead.conversionStatus)) {
    priority += 8; reason += " · no next follow-up";
  }
  return { ...lead, priority: Math.min(priority, 100), reason, nextAction, overdue };
}

function draftFor(lead: RankedLead) {
  const firstName = lead.parentName.split(" ")[0] || lead.parentName;
  const course = lead.courseName || lead.departmentName || "the recommended programme";
  return `Hi ${firstName}, this is the admissions team from Meet to Manage. I’m following up about ${lead.childName}'s ${course} enquiry. ${lead.nextAction}. Please reply here with a convenient time, and I’ll help you with the next step.`;
}

export default function AdmissionsAutopilot() {
  const { data: leads, loading, error, reload } = useApiData<ApiDemoBooking[]>(() => listDemoBookings(), []);
  const ranked = useMemo(() => leads.map(rankLead).filter((l) => !["Enrolled", "NotInterested"].includes(l.conversionStatus)).sort((a, b) => b.priority - a.priority), [leads]);
  const [selected, setSelected] = useState<RankedLead | null>(null);
  const [history, setHistory] = useState<ApiDemoBookingFollowUp[]>([]);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function openLead(lead: RankedLead) {
    setSelected(lead); setDraft(draftFor(lead)); setNote(""); setNextDate(lead.nextFollowUpOn ?? ""); setActionError(null);
    if (apiEnabled()) setHistory(await listDemoFollowUpNotes(lead.id).catch(() => []));
  }

  async function saveFollowUp() {
    if (!selected || !note.trim()) return;
    setBusy(true); setActionError(null);
    try {
      await updateConversionStatus(selected.id, "FollowUpInProgress", note.trim(), nextDate || undefined);
      await reload();
      setHistory(apiEnabled() ? await listDemoFollowUpNotes(selected.id) : history);
      setNote("");
    } catch (e) { setActionError(userMessage(e, "Could not save this follow-up.")); }
    finally { setBusy(false); }
  }

  const counts = useMemo(() => ({
    overdue: ranked.filter((l) => l.overdue).length,
    unattended: ranked.filter((l) => !l.nextFollowUpOn && l.conversionStatus !== "DemoScheduled").length,
    demos: leads.filter((l) => l.conversionStatus === "DemoCompleted").length,
    enrolled: leads.filter((l) => l.conversionStatus === "Enrolled").length,
  }), [ranked, leads]);

  return <div>
    <PageHeader eyebrow="Admissions" title="Conversion Autopilot" description="A transparent, action-first queue using live enquiry, demo, follow-up and payment signals. Priority is rule-based—not an invented AI probability." />
    {error && <InlineAlert variant="warning" className="mb-4">Could not load the admissions queue ({error}). <button className="underline" onClick={reload}>Retry</button></InlineAlert>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Open opportunities" value={String(ranked.length)} icon={Target} tone="primary" loading={loading} />
      <KpiCard label="Follow-up overdue" value={String(counts.overdue)} icon={AlertTriangle} tone="destructive" loading={loading} />
      <KpiCard label="No next follow-up" value={String(counts.unattended)} icon={CalendarClock} tone="warning" loading={loading} />
      <KpiCard label="Enrolled" value={String(counts.enrolled)} icon={CheckCircle2} tone="success" loading={loading} />
    </div>

    <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,.8fr)]">
      <div className="space-y-3">
        {ranked.map((lead) => <Card key={lead.id} className="transition hover:border-primary/40 hover:shadow-sm">
          <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 text-primary"><strong>{lead.priority}</strong><span className="text-[9px] uppercase">priority</span></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{lead.childName}</p><Badge variant={lead.overdue ? "destructive" : "secondary"}>{lead.conversionStatus.replace(/([A-Z])/g, " $1").trim()}</Badge></div>
              <p className="text-sm text-muted-foreground">Parent: {lead.parentName} · Owner: You</p>
              <p className="mt-1 text-sm font-medium">{lead.nextAction}</p>
              <p className="text-xs text-muted-foreground">{lead.reason} · Due {lead.nextFollowUpOn ? formatDate(lead.nextFollowUpOn) : "not scheduled"}</p>
            </div>
            <Button variant="outline" onClick={() => openLead(lead)}>Open action</Button>
          </CardContent>
        </Card>)}
      </div>

      <Card className="h-fit xl:sticky xl:top-20">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-primary" /> Action desk</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {!selected ? <p className="text-sm text-muted-foreground">Open a lead to see the next action, editable message, contact channels and full follow-up history.</p> : <>
            <div><p className="font-semibold">{selected.parentName}</p><p className="text-sm text-muted-foreground">{selected.childName} · {selected.parentPhone || selected.parentEmail}</p></div>
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={6} aria-label="Editable follow-up message" />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" disabled={!selected.parentPhone} onClick={() => window.open(`https://wa.me/${selected.parentPhone?.replace(/\D/g, "")}?text=${encodeURIComponent(draft)}`, "_blank", "noopener,noreferrer")}><MessageCircle className="h-4 w-4" /> WhatsApp</Button>
              <Button variant="outline" disabled={!selected.parentEmail} onClick={() => window.location.href = `mailto:${selected.parentEmail}?subject=${encodeURIComponent(`Next step for ${selected.childName}`)}&body=${encodeURIComponent(draft)}`}><Mail className="h-4 w-4" /> Email</Button>
            </div>
            <div className="space-y-2 border-t pt-4"><p className="text-sm font-semibold">Log outcome</p><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened on the call or message?" /><Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} aria-label="Next follow-up date" /><Button className="w-full" disabled={busy || !note.trim()} onClick={saveFollowUp}><PhoneCall className="h-4 w-4" /> {busy ? "Saving…" : "Save follow-up"}</Button>{actionError && <p className="text-sm text-destructive">{actionError}</p>}</div>
            <div className="border-t pt-4"><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><UserRound className="h-4 w-4" /> Conversation history</p>{history.length ? <div className="max-h-48 space-y-2 overflow-y-auto">{history.map((item) => <div key={item.id} className="rounded-lg bg-muted/50 p-2 text-xs"><p>{item.note}</p><p className="mt-1 text-muted-foreground">{item.loggedByName || "Team"} · {formatDate(item.atUtc)}</p></div>)}</div> : <p className="text-xs text-muted-foreground">No follow-up notes logged yet.</p>}</div>
          </>}
        </CardContent>
      </Card>
    </div>

    <Card className="mt-6"><CardHeader><CardTitle className="text-base">Live conversion funnel</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-4">{[
      ["Enquiries", leads.length], ["Demo completed", counts.demos], ["Payment started", leads.filter((l) => ["PaymentPending", "PartiallyPaid", "PaymentReceived", "Enrolled"].includes(l.conversionStatus)).length], ["Enrolled", counts.enrolled]
    ].map(([label, value]) => <div key={String(label)} className="rounded-xl border bg-muted/20 p-4"><p className="text-2xl font-bold">{value}</p><p className="text-sm text-muted-foreground">{label}</p></div>)}</CardContent></Card>
  </div>;
}
