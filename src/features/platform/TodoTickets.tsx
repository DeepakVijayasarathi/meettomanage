import { useCallback, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { TicketImageGallery, TicketImagePicker } from "@/components/TicketImages";
import {
  IT_TICKET_PRIORITIES, IT_TICKET_STATUSES, IT_TICKET_TYPES, attachTicketImages, itTicketStatusLabel, itTicketTypeLabel, platformItTickets,
  type ItTicket, type ItTicketCounts, type ItTicketPriority, type ItTicketType, type ItTicketUpdate, type ItTicketStatus,
} from "@/api/itTickets";
import { ConsoleHeader, Notices, Pill, Segmented, StatStrip, inputClass, labelClass, panel, primaryButton, smallButton, td, th, useLoader } from "./saasUi";

export default function TodoTickets() {
  return <PlatformShell><Board /></PlatformShell>;
}

type TypeFilter = "" | ItTicketType;
type StatusFilter = "open" | "" | "Done";

const TYPE_FILTERS: { id: TypeFilter; label: string }[] = [
  { id: "", label: "All" }, { id: "Bug", label: "Bugs" }, { id: "ServiceRequest", label: "Service requests" }, { id: "Feedback", label: "Feedback" },
];
const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [{ id: "open", label: "Open" }, { id: "Done", label: "Done" }, { id: "", label: "Everything" }];
const emptyNew = { type: "Feedback" as ItTicketType, priority: "Medium" as ItTicketPriority, title: "", description: "", contactName: "", contactEmail: "" };

function Board() {
  const { token } = usePlatformAdmin();
  const [type, setType] = useState<TypeFilter>("");
  const [status, setStatus] = useState<StatusFilter>("open");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyNew);
  const [images, setImages] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const tickets = useLoader(useCallback(async () => {
    // "open" means To do + In progress, which the API has no single filter for, so fetch and trim here.
    const rows = await platformItTickets.list(token, { type, status: status === "Done" ? "Done" : "", search });
    return status === "open" ? rows.filter(r => r.status === "Todo" || r.status === "InProgress") : rows;
  }, [token, type, status, search]), [] as ItTicket[]);
  const counts = useLoader(useCallback(() => platformItTickets.counts(token), [token]), null as ItTicketCounts | null);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(done); await Promise.all([tickets.reload(), counts.reload()]); }
    catch (err) { setError(err instanceof Error ? err.message : "That did not work."); }
    finally { setBusy(false); }
  }

  const add = () => run(async () => {
    const created = await platformItTickets.create(token, { ...draft, contactName: draft.contactName || undefined, contactEmail: draft.contactEmail || undefined });
    const failed = await attachTicketImages(images, file => platformItTickets.addImage(token, created.id, file));
    setDraft(emptyNew); setImages([]); setAdding(false);
    if (failed) { await tickets.reload(); throw new Error(`${created.reference} was added, but ${failed} image(s) did not upload.`); }
  }, "Ticket added.");

  return <div className="space-y-6">
    <ConsoleHeader title="Todo tickets" description="Bugs, service requests (SR) and customer feedback from every tenant, raised from their “Raise Ticket to IT” menu, plus anything you log yourself."
      actions={<button className={primaryButton} onClick={() => setAdding(a => !a)}><Plus className="h-4 w-4" />Log a ticket</button>} />
    <Notices error={error || tickets.error} notice={notice} />
    {counts.data && <StatStrip items={[
      { label: "Open bugs", value: counts.data.bugs, tone: counts.data.bugs ? "bad" : "default" },
      { label: "Open service requests", value: counts.data.serviceRequests },
      { label: "Open feedback", value: counts.data.feedback },
      { label: "Done", value: counts.data.done, tone: "good" },
    ]} />}

    {adding && <section className={`${panel} space-y-4 p-6`}>
      <h2 className="console-heading text-lg font-semibold">Log a ticket</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}><span>Type</span><select className={inputClass} value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value as ItTicketType })}>{IT_TICKET_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        <label className={labelClass}><span>Priority</span><select className={inputClass} value={draft.priority} onChange={e => setDraft({ ...draft, priority: e.target.value as ItTicketPriority })}>{IT_TICKET_PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></label>
        <label className={`${labelClass} sm:col-span-2`}><span>Title</span><input className={inputClass} maxLength={200} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className={`${labelClass} sm:col-span-2`}><span>Details / customer feedback</span><textarea rows={4} maxLength={4000} className={inputClass} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
        <label className={labelClass}><span>Customer name (optional)</span><input className={inputClass} value={draft.contactName} onChange={e => setDraft({ ...draft, contactName: e.target.value })} /></label>
        <label className={labelClass}><span>Customer email (optional)</span><input className={inputClass} value={draft.contactEmail} onChange={e => setDraft({ ...draft, contactEmail: e.target.value })} /></label>
        <div className="sm:col-span-2"><TicketImagePicker files={images} onChange={setImages} /></div>
      </div>
      <div className="flex gap-4"><button disabled={busy || !draft.title.trim() || !draft.description.trim()} className={primaryButton} onClick={() => { void add(); }}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save ticket</button>
        <button className="text-sm font-medium text-muted-foreground underline-offset-4 hover:underline" onClick={() => setAdding(false)}>Cancel</button></div>
    </section>}

    <div className="flex flex-wrap items-center gap-3">
      <Segmented label="Type" options={TYPE_FILTERS} value={type} onChange={setType} />
      <Segmented label="Status" options={STATUS_FILTERS} value={status} onChange={setStatus} />
      <input className={`${inputClass} max-w-xs`} placeholder="Search title, details or tenant" value={search} onChange={e => setSearch(e.target.value)} />
    </div>

    <section className={`${panel} overflow-hidden`}><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className={th}>Ticket</th><th className={th}>Type</th><th className={th}>Priority</th><th className={th}>Tenant</th><th className={th}>Status</th><th className={th}>Raised</th></tr></thead>
      <tbody className="divide-y divide-border">{tickets.data.map(t => <TicketRows key={t.id} t={t} loadImage={(i) => platformItTickets.image(token, t.id, i)} expanded={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} busy={busy}
        onSave={(body) => run(() => platformItTickets.update(token, t.id, body), `${t.reference} updated.`)}
        onDelete={() => { if (window.confirm(`Delete ${t.reference}? This cannot be undone.`)) void run(() => platformItTickets.remove(token, t.id), `${t.reference} deleted.`); }} />)}</tbody></table></div>
      {tickets.loaded && tickets.data.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No tickets match.</p>}</section>
  </div>;
}

function TicketRows({ t, loadImage, expanded, onToggle, busy, onSave, onDelete }: {
  t: ItTicket; loadImage: (index: number) => Promise<Blob>; expanded: boolean; onToggle: () => void; busy: boolean; onSave: (body: ItTicketUpdate) => void; onDelete: () => void;
}) {
  const [resolution, setResolution] = useState(t.resolution ?? "");
  const [assignedTo, setAssignedTo] = useState(t.assignedTo ?? "");
  return <>
    <tr className="cursor-pointer hover:bg-muted/30" onClick={onToggle}>
      <td className={td}><span className="font-mono text-xs text-muted-foreground">{t.reference}</span><div className="font-medium">{t.title}</div></td>
      <td className={td}><Pill value={t.type} label={itTicketTypeLabel(t.type)} /></td>
      <td className={td}><Pill value={t.priority} /></td>
      <td className={`${td} text-xs`}>{t.tenantName ?? <span className="text-muted-foreground">General</span>}<div className="text-muted-foreground">{t.raisedByName}</div></td>
      <td className={td}><Pill value={t.status} label={itTicketStatusLabel(t.status)} /></td>
      <td className={`${td} text-xs text-muted-foreground`}>{new Date(t.createdAtUtc).toLocaleString("en-IN")}</td>
    </tr>
    {expanded && <tr><td colSpan={6} className="bg-muted/20 px-5 py-4"><div className="space-y-4">
      <p className="whitespace-pre-wrap text-sm">{t.description}</p>
      <TicketImageGallery count={t.imageCount ?? 0} load={loadImage} />
      {t.raisedByEmail && <p className="text-xs text-muted-foreground">Contact: {t.raisedByName} · {t.raisedByEmail}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={labelClass}><span>Status</span><select className={inputClass} value={t.status} disabled={busy} onChange={e => onSave({ status: e.target.value as ItTicketStatus })}>{IT_TICKET_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        <label className={labelClass}><span>Priority</span><select className={inputClass} value={t.priority} disabled={busy} onChange={e => onSave({ priority: e.target.value as ItTicketPriority })}>{IT_TICKET_PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></label>
        <label className={labelClass}><span>Assigned to</span><input className={inputClass} value={assignedTo} onChange={e => setAssignedTo(e.target.value)} onBlur={() => assignedTo !== (t.assignedTo ?? "") && onSave({ assignedTo })} /></label>
      </div>
      <label className={labelClass}><span>Reply to the tenant / resolution notes</span><textarea rows={3} maxLength={4000} className={inputClass} value={resolution} onChange={e => setResolution(e.target.value)} /></label>
      <div className="flex gap-3"><button className={smallButton} disabled={busy} onClick={() => onSave({ resolution })}>Save reply</button>
        <button className={`${smallButton} text-destructive`} disabled={busy} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />Delete</button></div>
    </div></td></tr>}
  </>;
}
