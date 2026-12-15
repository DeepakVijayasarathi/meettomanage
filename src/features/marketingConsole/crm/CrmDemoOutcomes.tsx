import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertOctagon, CalendarCheck2, Loader2, Trophy, XCircle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiEnabled } from "@/lib/api";
import { useApiData } from "@/api/hooks";
import { getMarketingLead, LEAD_STAGE_LABEL, listPlatformDemoRequestsPaged, logMarketingLeadActivity, type ApiLeadStage, type ApiPlatformDemoRequest } from "@/api/marketing";
import { usePortalBase } from "@/features/marketingConsole/portalBase";
import { StageMoveDialog } from "./StagePipeline";
import { useCrmMe } from "./hooks";

/** Stages where the demo has happened but the deal isn't decided yet. */
const UNDECIDED: ApiLeadStage[] = ["DemoDone", "Trial", "ActiveTrial"];
const PAGE_SIZE = 100;
const BLOCKERS = ["Waiting on the owner / decision maker", "Price or budget", "Comparing another tool", "Needs a feature we lack", "Needs data migration help", "Timing: not ready yet", "No response after the demo"];
/** Blockers are saved on the lead's timeline as a note starting with this prefix, so no backend change is needed. */
const BLOCKER_PREFIX = "Blocker: ";
const MAX_BLOCKER_LOOKUPS = 60;

interface Outcomes { toConfirm: ApiPlatformDemoRequest[]; blockers: Record<string, string>; undecided: ApiPlatformDemoRequest[]; won: ApiPlatformDemoRequest[]; lost: ApiPlatformDemoRequest[]; wonTotal: number; lostTotal: number }
const EMPTY: Outcomes = { toConfirm: [], blockers: {}, undecided: [], won: [], lost: [], wonTotal: 0, lostTotal: 0 };

async function loadOutcomes(): Promise<Outcomes> {
  const [booked, pending, won, lost] = await Promise.all([
    listPlatformDemoRequestsPaged({ page: 1, pageSize: PAGE_SIZE, stage: "DemoBooked" }),
    Promise.all(UNDECIDED.map((stage) => listPlatformDemoRequestsPaged({ page: 1, pageSize: PAGE_SIZE, stage }))),
    listPlatformDemoRequestsPaged({ page: 1, pageSize: PAGE_SIZE, stage: "Customer" }),
    listPlatformDemoRequestsPaged({ page: 1, pageSize: PAGE_SIZE, stage: "Lost" }),
  ]);
  // Won/Lost only count when the lead actually had a demo; a lead lost before any demo isn't a demo loss.
  const demoed = (l: ApiPlatformDemoRequest) => !!l.demoAtUtc;
  const wonDemoed = won.items.filter(demoed);
  const lostDemoed = lost.items.filter(demoed);
  const undecided = pending.flatMap((p) => p.items).sort((a, b) => (b.demoAtUtc ?? "").localeCompare(a.demoAtUtc ?? ""));
  const blockers: Record<string, string> = {};
  await Promise.all(undecided.slice(0, MAX_BLOCKER_LOOKUPS).map(async (l) => {
    try {
      const { activity } = await getMarketingLead(l.id);
      const latest = activity.filter((a) => a.detail.startsWith(BLOCKER_PREFIX)).sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc))[0];
      if (latest) blockers[l.id] = latest.detail.slice(BLOCKER_PREFIX.length);
    } catch { /* a lead whose timeline can't load just shows no blocker */ }
  }));
  // Demo time has passed but nobody marked it conducted yet.
  const toConfirm = booked.items.filter((l) => l.demoAtUtc && new Date(l.demoAtUtc).getTime() < Date.now()).sort((a, b) => (a.demoAtUtc ?? "").localeCompare(b.demoAtUtc ?? ""));
  return {
    toConfirm, blockers, undecided,
    won: wonDemoed, lost: lostDemoed,
    wonTotal: wonDemoed.length, lostTotal: lostDemoed.length,
  };
}

const day = (iso?: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(iso)) : "—");

/** Sales portal → Demo outcomes: every demoed lead, with a Won or Lost call on each undecided one. */
export default function CrmDemoOutcomes() {
  const base = usePortalBase();
  const me = useCrmMe();
  const { data, loading, error, reload } = useApiData(loadOutcomes, EMPTY, EMPTY);
  const { toast } = useToast();
  const [blockerFor, setBlockerFor] = useState<ApiPlatformDemoRequest | null>(null);
  const [blockerKind, setBlockerKind] = useState("");
  const [blockerNote, setBlockerNote] = useState("");
  const [savingBlocker, setSavingBlocker] = useState(false);
  async function saveBlocker() {
    if (!blockerFor || !blockerKind) return;
    if (!apiEnabled()) { toast({ variant: "error", title: "Demo mode", description: "Nothing was changed." }); return; }
    setSavingBlocker(true);
    try {
      await logMarketingLeadActivity(blockerFor.id, { type: "Note", detail: `${BLOCKER_PREFIX}${blockerKind}${blockerNote.trim() ? ` – ${blockerNote.trim()}` : ""}` });
      toast({ variant: "success", title: `Blocker saved for ${blockerFor.academyName}` });
      setBlockerFor(null); setBlockerKind(""); setBlockerNote(""); reload();
    } catch (err) {
      toast({ variant: "error", title: "Couldn't save the blocker", description: err instanceof Error ? err.message : undefined });
    } finally { setSavingBlocker(false); }
  }
  const [move, setMove] = useState<{ lead: ApiPlatformDemoRequest; to: ApiLeadStage } | null>(null);
  const conducted = data.undecided.length + data.wonTotal + data.lostTotal;
  const decided = data.wonTotal + data.lostTotal;
  const winRate = decided > 0 ? Math.round((data.wonTotal / decided) * 100) : null;

  return (
    <div>
      <PageHeader title="Demo outcomes" description="Every lead that has had a demo. Mark each one Won (becomes a customer) or Lost (with a reason)." />
      {error && <InlineAlert variant="warning" className="mb-4">Couldn't load demo outcomes ({error}). <button type="button" className="underline" onClick={() => reload()}>Retry</button></InlineAlert>}
      {loading && <div className="mb-4 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {[
          { label: "Demos conducted", value: conducted },
          { label: "Awaiting decision", value: data.undecided.length },
          { label: "Blocked", value: Object.keys(data.blockers).length },
          { label: "Won after demo", value: data.wonTotal },
          { label: "Lost after demo", value: data.lostTotal },
          { label: "Win rate", value: winRate === null ? "—" : `${winRate}%` },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{k.label}</p><p className="text-2xl font-bold">{k.value}</p></div>
        ))}
      </div>

      {data.toConfirm.length > 0 && (
        <section className="mb-6 rounded-xl border border-warning/40 bg-card p-5">
          <h2 className="mb-1 font-semibold">Demo time has passed: was it conducted?</h2>
          <p className="mb-3 text-xs text-muted-foreground">Marking a demo conducted moves the lead to Demo done and sends the thank-you e-mail with the trial link.</p>
          <ul className="divide-y text-sm">
            {data.toConfirm.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link to={`${base}/leads/${l.id}`} className="font-semibold hover:underline">{l.academyName}</Link>
                  <p className="truncate text-xs text-muted-foreground">{l.fullName} · demo was {day(l.demoAtUtc)}{l.assignedTo ? ` · ${l.assignedTo}` : ""}</p>
                </div>
                {me.canWrite && <Button size="sm" onClick={() => setMove({ lead: l, to: "DemoDone" })}><CalendarCheck2 className="h-4 w-4" />Mark conducted</Button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mb-6 rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold">Awaiting decision</h2>
        {data.undecided.length === 0 ? <p className="text-sm text-muted-foreground">No demoed leads waiting. Every demo has an outcome.</p> : (
          <ul className="divide-y text-sm">
            {data.undecided.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link to={`${base}/leads/${l.id}`} className="font-semibold hover:underline">{l.academyName}</Link>
                  <p className="truncate text-xs text-muted-foreground">{l.fullName} · {LEAD_STAGE_LABEL[l.stage ?? "DemoDone"]} · demo {day(l.demoAtUtc)}{l.assignedTo ? ` · ${l.assignedTo}` : ""}</p>
                  {data.blockers[l.id] && <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-warning"><AlertOctagon className="h-3.5 w-3.5 shrink-0" /><span className="truncate">Blocked: {data.blockers[l.id]}</span></p>}
                </div>
                {me.canWrite && (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setBlockerFor(l); setBlockerKind(""); setBlockerNote(""); }}><AlertOctagon className="h-4 w-4" />Blocker</Button>
                    <Button size="sm" onClick={() => setMove({ lead: l, to: "Customer" })}><Trophy className="h-4 w-4" />Won</Button>
                    <Button size="sm" variant="outline" onClick={() => setMove({ lead: l, to: "Lost" })}><XCircle className="h-4 w-4" />Lost</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Won after demo</h2>
          {data.won.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
            <ul className="divide-y text-sm">{data.won.map((l) => <li key={l.id} className="flex justify-between gap-3 py-2"><Link to={`${base}/leads/${l.id}`} className="font-semibold hover:underline">{l.academyName}</Link><span className="shrink-0 text-xs text-muted-foreground">{day(l.stageChangedAtUtc)}</span></li>)}</ul>
          )}
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-3 font-semibold">Lost after demo</h2>
          {data.lost.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
            <ul className="divide-y text-sm">{data.lost.map((l) => <li key={l.id} className="flex justify-between gap-3 py-2"><div className="min-w-0"><Link to={`${base}/leads/${l.id}`} className="font-semibold hover:underline">{l.academyName}</Link><p className="truncate text-xs text-muted-foreground">{l.lostReason ?? "No reason recorded"}</p></div><span className="shrink-0 text-xs text-muted-foreground">{day(l.stageChangedAtUtc)}</span></li>)}</ul>
          )}
        </section>
      </div>

      <Dialog open={blockerFor !== null} onOpenChange={(v) => { if (!v) setBlockerFor(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>What is blocking this deal?</DialogTitle>
            <DialogDescription>{blockerFor ? `${blockerFor.academyName} · ${blockerFor.fullName}` : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1 text-sm"><span className="font-medium">Blocker</span>
              <select className="h-10 w-full rounded-md border bg-background px-3" value={blockerKind} onChange={(e) => setBlockerKind(e.target.value)}>
                <option value="">Choose a blocker…</option>{BLOCKERS.map((b) => <option key={b}>{b}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-sm"><span className="font-medium">Detail (optional)</span><Textarea rows={2} value={blockerNote} onChange={(e) => setBlockerNote(e.target.value)} /></label>
            <p className="text-xs text-muted-foreground">Saved on the lead's timeline for the team. A newer blocker replaces this one on this page.</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setBlockerFor(null)}>Cancel</Button>
              <Button disabled={savingBlocker || !blockerKind} onClick={() => void saveBlocker()}>{savingBlocker && <Loader2 className="h-4 w-4 animate-spin" />}Save blocker</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <StageMoveDialog move={move} onClose={() => setMove(null)} onMoved={() => reload()} />
    </div>
  );
}
