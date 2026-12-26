import { Fragment, useCallback, useId, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { InlineAlert } from "@/components/InlineAlert";
import { PageHeader } from "@/components/PageHeader";
import { formatDay, formatMoney } from "@/api/saas";
import {
  financeApi, type FinanceEntry, type FinanceKind, type FinanceOverview, type NewFinanceEntry,
  type FinanceProject, type FinanceProjectInput, type FinanceStatus,
} from "@/api/finance";
import { Notices, Pill, StatCard, TabBar, inputClass, labelClass, panel, primaryButton, smallButton, tableHead, td, th, useLoader } from "@/features/platform/saasUi";
import FinanceForecastView from "./FinanceForecastView";
import { useCrmMe } from "./hooks";

/** Sales portal → Finance: project income, expenses, vendor commission and profit. Managers only, enforced by the API. */
export default function CrmFinance() {
  const me = useCrmMe();
  if (!me.isManager) return <div><PageHeader title="Finance" /><InlineAlert variant="info">Only a CRM manager can see finance.</InlineAlert></div>;
  return <FinanceBoard />;
}

type View = "books" | "forecast";
const VIEWS: { id: View; label: string }[] = [{ id: "books", label: "Projects and expenses" }, { id: "forecast", label: "Forecast" }];

export type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;
const num = "text-right tabular-nums";
const emptyProject: FinanceProjectInput = {
  name: "", agreedAmount: 0, taxPercent: 18, vendorName: null, vendorPercent: 0, ownerName: null, ownerPercent: 100, termsConfirmed: true, notes: null, isArchived: false,
};

function FinanceBoard() {
  const finance = useLoader(useCallback(() => financeApi.get(), []), null as FinanceOverview | null);
  const [view, setView] = useState<View>("books");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const run: Run = async (action, done) => {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(done); await finance.reload(); return true; }
    catch (err) { setError(err instanceof Error ? err.message : "That did not work."); return false; }
    finally { setBusy(false); }
  };

  const data = finance.data;
  const project = data?.projects.find(p => p.id === openId);
  const notices = <Notices error={error || finance.error} notice={notice} />;
  if (project) return <ProjectDetail key={project.id} project={project} run={run} busy={busy} notices={notices} onBack={() => { setOpenId(null); setNotice(""); setError(""); }} />;

  return <div className="space-y-6">
    <PageHeader title="Finance" description="Project income, expenses, vendor commission and profit. Only CRM managers can see this page."
      actions={view === "books" && <button className={primaryButton} onClick={() => setAdding(a => !a)}><Plus className="h-4 w-4" />Add project</button>} />
    <TabBar tabs={VIEWS} value={view} onChange={v => { setView(v); setNotice(""); setError(""); }} />
    {notices}
    {view === "forecast" && data && <FinanceForecastView data={data} run={run} busy={busy} />}
    {!finance.loaded && <Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-muted-foreground" />}
    {view === "books" && adding && <section className={`${panel} p-6`}><h2 className="console-heading mb-4 text-lg font-semibold">New project</h2>
      <ProjectForm initial={emptyProject} busy={busy} onCancel={() => setAdding(false)}
        onSave={async body => { if (await run(() => financeApi.createProject(body), `${body.name} added.`)) setAdding(false); }} /></section>}

    {view === "books" && data && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue received" value={formatMoney(data.totals.totalIncome)}
          hint={`Projects ${formatMoney(data.totals.projectIncome)} · Subscriptions ${formatMoney(data.totals.subscriptionIncome)} · Other ${formatMoney(data.totals.otherIncome)}`} />
        <StatCard label="GST and expenses" value={formatMoney(data.totals.tax + data.totals.expenses)} hint={`GST ${formatMoney(data.totals.tax)} · Expenses paid ${formatMoney(data.totals.expenses)}`} />
        <StatCard label="Vendor commission" value={formatMoney(data.totals.vendorCommission)} hint="On profit from money received so far" />
        <StatCard label="Profit" value={formatMoney(data.totals.profit)} tone={data.totals.profit < 0 ? "text-destructive" : "text-success"}
          hint={`After GST, expenses and commission · ${formatMoney(data.totals.outstanding)} still to receive`} />
      </div>

      <section className={`${panel} overflow-hidden`}>
        <h2 className="console-heading px-5 py-4 text-lg font-semibold">Projects</h2>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className={tableHead}><tr><th className={th}>Project</th><th className={`${th} ${num}`}>Agreed</th><th className={`${th} ${num}`}>Received</th><th className={`${th} ${num}`}>Still to receive</th><th className={`${th} ${num}`}>Expenses paid</th><th className={`${th} ${num}`}>Commission so far</th><th className={`${th} ${num}`}>Profit so far</th><th className={th} aria-label="Actions" /></tr></thead>
          <tbody className="divide-y divide-border">{data.projects.map(p => <Fragment key={p.id}><tr className="hover:bg-muted/30">
            <td className={td}><button className="font-semibold text-primary underline-offset-4 hover:underline" onClick={() => { setOpenId(p.id); setNotice(""); setError(""); }}>{p.name}</button>
              <div className="mt-1 flex gap-1.5">{!p.termsConfirmed && <Pill value="PastDue" label="To confirm" />}{p.isArchived && <Pill value="Closed" label="Archived" />}</div></td>
            <td className={`${td} ${num}`}>{formatMoney(p.agreedAmount)}</td><td className={`${td} ${num}`}>{formatMoney(p.figures.received)}</td>
            <td className={`${td} ${num}`}>{formatMoney(p.figures.outstanding)}</td><td className={`${td} ${num}`}>{formatMoney(p.figures.expensesPaid)}</td>
            <td className={`${td} ${num}`}>{formatMoney(p.figures.soFar.vendorShare)}</td><td className={`${td} ${num} font-semibold`}>{formatMoney(p.figures.soFar.profitAfterVendor)}</td>
            <td className={td}><div className="flex justify-end gap-2"><button className={smallButton} aria-label={`Edit ${p.name}`} onClick={() => setEditId(editId === p.id ? null : p.id)}><Pencil className="h-3.5 w-3.5" />Edit</button>
              {p.entries.length === 0 && <DeleteProject project={p} run={run} busy={busy} />}</div></td>
          </tr>
          {editId === p.id && <tr><td colSpan={8} className="bg-muted/20 p-5"><ProjectForm initial={p} busy={busy} onCancel={() => setEditId(null)}
            onSave={async body => { if (await run(() => financeApi.updateProject(p.id, body), `${body.name} saved.`)) setEditId(null); }} /></td></tr>}
          </Fragment>)}</tbody></table></div>
        {data.projects.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No projects yet. Add one to start recording its payments and expenses.</p>}
      </section>

      <Entries title="Company income and expenses" description="Anything that does not belong to one project, such as office costs or software." entries={data.companyEntries} projectId={null}
        kinds={[{ id: "Expense", label: "Expense" }, { id: "Income", label: "Income" }]} run={run} busy={busy} />
    </>}
  </div>;
}

function ProjectDetail({ project: p, run, busy, notices, onBack }: { project: FinanceProject; run: Run; busy: boolean; notices: ReactNode; onBack: () => void }) {
  const [editing, setEditing] = useState(false);
  const f = p.figures;
  const vendor = p.vendorName || "Vendor";
  const owner = p.ownerName || "Owner";
  const unassignedPercent = Math.round((100 - p.vendorPercent - p.ownerPercent) * 100) / 100;
  const rows: { label: string; soFar: number; full: number; strong?: boolean }[] = [
    { label: "Income, including GST", soFar: f.soFar.income, full: f.fullProject.income },
    { label: `GST (${p.taxPercent}%)`, soFar: -f.soFar.tax, full: -f.fullProject.tax },
    { label: "Expenses", soFar: -f.soFar.expenses, full: -f.fullProject.expenses },
    { label: "Profit before commission", soFar: f.soFar.profit, full: f.fullProject.profit, strong: true },
    { label: `${vendor} commission (${p.vendorPercent}%)`, soFar: -f.soFar.vendorShare, full: -f.fullProject.vendorShare },
    { label: "Profit after commission", soFar: f.soFar.profitAfterVendor, full: f.fullProject.profitAfterVendor, strong: true },
    { label: `${owner} share (${p.ownerPercent}%)`, soFar: f.soFar.ownerShare, full: f.fullProject.ownerShare },
    ...(unassignedPercent > 0 ? [{ label: `Not assigned (${unassignedPercent}%)`, soFar: f.soFar.unassigned, full: f.fullProject.unassigned }] : []),
  ];

  return <div className="space-y-6">
    <button className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={onBack}><ArrowLeft className="h-4 w-4" />All projects</button>
    <PageHeader title={p.name} description={p.notes ?? undefined} actions={<>
      {!p.termsConfirmed && <Pill value="PastDue" label="GST and split to confirm" />}
      <button className={smallButton} onClick={() => setEditing(e => !e)}><Pencil className="h-3.5 w-3.5" />Edit project</button>
      {p.entries.length === 0 && <DeleteProject project={p} run={run} busy={busy} />}
    </>} />
    {notices}
    {editing && <section className={`${panel} p-6`}><ProjectForm initial={p} busy={busy} onCancel={() => setEditing(false)}
      onSave={async body => { if (await run(() => financeApi.updateProject(p.id, body), "Project saved.")) setEditing(false); }} /></section>}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Received" value={formatMoney(f.received)} hint={`of ${formatMoney(f.fullProject.income)}`} />
      <StatCard label="Still to receive" value={formatMoney(f.outstanding)} />
      <DueCard name={vendor} due={f.vendorDue} paid={f.vendorPaid} />
      <DueCard name={owner} due={f.ownerDue} paid={f.ownerPaid} />
    </div>

    <section className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><h2 className="console-heading text-lg font-semibold">Profit and shares</h2>
        <p className="mt-1 text-sm text-muted-foreground">So far uses only money received and expenses paid. Full project also counts what is still pending.</p></div>
        <button className={smallButton} onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" />Edit GST and shares</button></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className={tableHead}><tr><th className={th}>Item</th><th className={`${th} ${num}`}>So far</th><th className={`${th} ${num}`}>Full project</th></tr></thead>
        <tbody className="divide-y divide-border">{rows.map(r => <tr key={r.label} className={r.strong ? "bg-muted/40 font-semibold" : ""}>
          <td className="px-5 py-3">{r.label}</td><td className={`px-5 py-3 ${num}`}>{formatMoney(r.soFar || 0)}</td><td className={`px-5 py-3 ${num}`}>{formatMoney(r.full || 0)}</td></tr>)}</tbody></table></div>
    </section>

    <Entries title="Payments and expenses" entries={p.entries} projectId={p.id} run={run} busy={busy}
      kinds={[{ id: "Expense", label: "Expense" }, { id: "Income", label: "Income" }, { id: "VendorPayment", label: `Paid to ${vendor}` }, { id: "OwnerPayment", label: `Paid to ${owner}` }]} />
  </div>;
}

function DeleteProject({ project, run, busy }: { project: FinanceProject; run: Run; busy: boolean }) {
  return <button className={`${smallButton} text-destructive`} disabled={busy} aria-label={`Delete ${project.name}`}
    onClick={() => { if (window.confirm(`Delete ${project.name}?`)) void run(() => financeApi.removeProject(project.id), `${project.name} deleted.`); }}><Trash2 className="h-3.5 w-3.5" /></button>;
}

function DueCard({ name, due, paid }: { name: string; due: number; paid: number }) {
  return <StatCard label={due < 0 ? `${name}: taken in advance` : `Due to ${name}`} value={formatMoney(Math.abs(due))} hint={`Already paid ${formatMoney(paid)}`} />;
}

function ProjectForm({ initial, busy, onSave, onCancel }: { initial: FinanceProjectInput; busy: boolean; onSave: (body: FinanceProjectInput) => void; onCancel: () => void }) {
  const [d, setD] = useState({
    name: initial.name, agreed: String(initial.agreedAmount || ""), tax: String(initial.taxPercent), vendorName: initial.vendorName ?? "", vendor: String(initial.vendorPercent),
    ownerName: initial.ownerName ?? "", owner: String(initial.ownerPercent), confirmed: initial.termsConfirmed, archived: initial.isArchived, notes: initial.notes ?? "",
  });
  const tooMuch = Number(d.vendor) + Number(d.owner) > 100;
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({
      name: d.name.trim(), agreedAmount: Number(d.agreed), taxPercent: Number(d.tax), vendorName: d.vendorName.trim() || null, vendorPercent: Number(d.vendor),
      ownerName: d.ownerName.trim() || null, ownerPercent: Number(d.owner), termsConfirmed: d.confirmed, isArchived: d.archived, notes: d.notes.trim() || null,
    });
  }
  const percent = { type: "number", min: 0, max: 100, step: "0.01", className: inputClass } as const;
  return <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className={labelClass}><span>Project name</span><input required autoFocus maxLength={200} className={inputClass} value={d.name} onChange={e => setD({ ...d, name: e.target.value })} /></label>
      <label className={labelClass}><span>Agreed price, including GST (₹)</span><input type="number" min={0} step="0.01" className={inputClass} value={d.agreed} onChange={e => setD({ ...d, agreed: e.target.value })} /></label>
      <label className={labelClass}><span>GST %</span><input {...percent} value={d.tax} onChange={e => setD({ ...d, tax: e.target.value })} /></label>
      <label className={labelClass}><span>Vendor name</span><input maxLength={200} className={inputClass} value={d.vendorName} onChange={e => setD({ ...d, vendorName: e.target.value })} /></label>
      <label className={labelClass}><span>Vendor commission, % of profit</span><input {...percent} value={d.vendor} onChange={e => setD({ ...d, vendor: e.target.value })} /></label>
      <span className="hidden lg:block" />
      <label className={labelClass}><span>Owner name</span><input maxLength={200} className={inputClass} value={d.ownerName} onChange={e => setD({ ...d, ownerName: e.target.value })} /></label>
      <label className={labelClass}><span>Owner share, % of profit</span><input {...percent} value={d.owner} onChange={e => setD({ ...d, owner: e.target.value })} /></label>
      <label className={`${labelClass} sm:col-span-2 lg:col-span-3`}><span>Notes</span><textarea rows={2} maxLength={2000} className={inputClass} value={d.notes} onChange={e => setD({ ...d, notes: e.target.value })} /></label>
    </div>
    <div className="flex flex-wrap gap-6 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={d.confirmed} onChange={e => setD({ ...d, confirmed: e.target.checked })} />GST and split are confirmed</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={d.archived} onChange={e => setD({ ...d, archived: e.target.checked })} />Archived</label>
    </div>
    {tooMuch && <p role="alert" className="text-sm text-destructive">Vendor and owner shares cannot add up to more than 100%.</p>}
    <FormButtons busy={busy} disabled={tooMuch || !d.name.trim()} label="Save project" onCancel={onCancel} />
  </form>;
}

function FormButtons({ busy, disabled, label, onCancel }: { busy: boolean; disabled: boolean; label: string; onCancel: () => void }) {
  return <div className="flex gap-4"><button type="submit" disabled={busy || disabled} className={primaryButton}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{label}</button>
    <button type="button" className="text-sm font-medium text-muted-foreground underline-offset-4 hover:underline" onClick={onCancel}>Cancel</button></div>;
}

type KindOption = { id: FinanceKind; label: string };

/** Rows are edited where they are: click a row's Edit button, change any column, and Save (or press Enter). */
function Entries({ title, description, entries, projectId, kinds, run, busy }: {
  title: string; description?: string; entries: FinanceEntry[]; projectId: string | null; kinds: KindOption[]; run: Run; busy: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  async function save(id: string, body: NewFinanceEntry) {
    const ok = await run(() => id === "new" ? financeApi.createEntry(body) : financeApi.updateEntry(id, body), `${body.title} saved.`);
    if (ok) setEditing(null);
  }
  const markPaid = (e: FinanceEntry) => {
    const { id, ...body } = e;
    void run(() => financeApi.updateEntry(id, { ...body, status: "Paid" }), `${e.title} marked as paid.`);
  };
  const editor = (e: FinanceEntry | null) => <EntryEditor key={e?.id ?? "new"} initial={e} projectId={projectId} kinds={kinds} busy={busy}
    onSave={body => { void save(e?.id ?? "new", body); }} onCancel={() => setEditing(null)} />;

  return <section className={`${panel} overflow-hidden`}>
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div><h2 className="console-heading text-lg font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>
      <button className={smallButton} onClick={() => setEditing("new")}><Plus className="h-3.5 w-3.5" />Add entry</button>
    </div>
    {entries.length > 0 || editing === "new" ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className={tableHead}><tr><th className={th}>Description</th><th className={th}>Type</th><th className={th}>Date</th><th className={`${th} ${num}`}>Amount</th><th className={th}>Status</th><th className={th} aria-label="Actions" /></tr></thead>
      <tbody className="divide-y divide-border">
        {editing === "new" && editor(null)}
        {entries.map(e => editing === e.id ? editor(e) : <tr key={e.id} className="hover:bg-muted/30">
          <td className={td}><span className="font-medium">{e.title}</span>{e.notes && <div className="mt-0.5 max-w-md text-xs text-muted-foreground">{e.notes}</div>}</td>
          <td className={td}>{kinds.find(k => k.id === e.kind)?.label ?? e.kind}</td>
          <td className={`${td} whitespace-nowrap`}>{e.date ? formatDay(e.date) : "Not set"}</td>
          <td className={`${td} ${num}`}>{formatMoney(e.amount)}</td>
          <td className={td}><Pill value={e.status} /></td>
          <td className={td}><div className="flex justify-end gap-2">
            {e.status === "Pending" && <button className={`${smallButton} whitespace-nowrap`} disabled={busy} onClick={() => markPaid(e)}>Mark paid</button>}
            <button className={smallButton} disabled={busy} aria-label={`Edit ${e.title}`} onClick={() => setEditing(e.id)}><Pencil className="h-3.5 w-3.5" />Edit</button>
            <button className={`${smallButton} text-destructive`} disabled={busy} aria-label={`Delete ${e.title}`}
              onClick={() => { if (window.confirm(`Delete ${e.title} (${formatMoney(e.amount)})? This cannot be undone.`)) void run(() => financeApi.removeEntry(e.id), `${e.title} deleted.`); }}><Trash2 className="h-3.5 w-3.5" /></button>
          </div></td></tr>)}
      </tbody></table></div>
      : <p className="border-t border-border p-8 text-center text-sm text-muted-foreground">Nothing recorded yet.</p>}
  </section>;
}

function EntryEditor({ initial, projectId, kinds, busy, onSave, onCancel }: {
  initial: FinanceEntry | null; projectId: string | null; kinds: KindOption[]; busy: boolean; onSave: (body: NewFinanceEntry) => void; onCancel: () => void;
}) {
  const [repeat, setRepeat] = useState("1");
  const [d, setD] = useState({
    kind: initial?.kind ?? kinds[0].id, status: initial?.status ?? "Paid" as FinanceStatus, title: initial?.title ?? "", amount: initial ? String(initial.amount) : "", date: initial?.date ?? "", notes: initial?.notes ?? "",
  });
  // A <form> cannot wrap table cells, so the fields join it by id; that keeps Enter-to-save and the browser's checks.
  const form = useId();
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ projectId, kind: d.kind, status: d.status, title: d.title.trim(), amount: Number(d.amount), date: d.date || null, notes: d.notes.trim() || null, ...(Number(repeat) > 1 ? { repeatMonths: Number(repeat) } : {}) });
  }
  const cell = "px-3 py-3 align-top";
  return <tr className="bg-primary/5">
    <td className={`${cell} min-w-[220px] space-y-2`}>
      <input form={form} required autoFocus maxLength={200} aria-label="Description" placeholder="Description" className={inputClass} value={d.title} onChange={e => setD({ ...d, title: e.target.value })} />
      <input form={form} maxLength={1000} aria-label="Notes" placeholder="Notes (optional)" className={inputClass} value={d.notes} onChange={e => setD({ ...d, notes: e.target.value })} /></td>
    <td className={`${cell} min-w-[150px]`}><select form={form} aria-label="Type" className={inputClass} value={d.kind} onChange={e => setD({ ...d, kind: e.target.value as FinanceKind })}>{kinds.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</select></td>
    <td className={`${cell} space-y-2`}><input form={form} type="date" required={Number(repeat) > 1} aria-label="Date" className={inputClass} value={d.date} onChange={e => setD({ ...d, date: e.target.value })} />
      {!initial && <select form={form} aria-label="Repeat" className={inputClass} value={repeat} onChange={e => setRepeat(e.target.value)}><option value="1">Once</option>{[3, 6, 12].map(n => <option key={n} value={n}>Monthly, {n} times</option>)}</select>}</td>
    <td className={`${cell} min-w-[130px]`}><input form={form} required type="number" min="0.01" step="0.01" aria-label="Amount" placeholder="Amount" className={`${inputClass} text-right`} value={d.amount} onChange={e => setD({ ...d, amount: e.target.value })} /></td>
    <td className={`${cell} min-w-[120px]`}><select form={form} aria-label="Status" className={inputClass} value={d.status} onChange={e => setD({ ...d, status: e.target.value as FinanceStatus })}><option value="Paid">Paid</option><option value="Pending">Pending</option></select></td>
    <td className={cell}><form id={form} onSubmit={submit} className="flex justify-end gap-2">
      <button type="submit" disabled={busy || !d.title.trim()} className={`${smallButton} bg-primary text-primary-foreground hover:bg-primary/90`}>Save</button>
      <button type="button" className={smallButton} onClick={onCancel}>Cancel</button></form></td>
  </tr>;
}
