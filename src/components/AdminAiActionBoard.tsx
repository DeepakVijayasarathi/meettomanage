import { useState } from "react";
import { CheckCircle2, Circle, ListChecks, RefreshCw, Sparkles, Target, Trash2 } from "lucide-react";
import { askBusinessCopilot } from "@/api/chatbot";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InlineAlert } from "@/components/InlineAlert";
import { parseAdminActions, type AdminAction } from "@/components/adminActionParser";

interface SavedBoard { generatedAt: string; actions: AdminAction[]; }
const STORAGE_KEY = "m2m.admin.ai-action-board.v1";

function loadBoard(): SavedBoard | null {
  try { const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as SavedBoard | null; return value && Array.isArray(value.actions) ? value : null; }
  catch { return null; }
}

export function AdminAiActionBoard() {
  const initial = loadBoard();
  const [actions, setActions] = useState<AdminAction[]>(initial?.actions ?? []);
  const [generatedAt, setGeneratedAt] = useState(initial?.generatedAt ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = actions.filter((action) => action.done).length;
  const progress = actions.length ? Math.round((completed / actions.length) * 100) : 0;

  function save(next: AdminAction[], at = generatedAt) { setActions(next); if (at) localStorage.setItem(STORAGE_KEY, JSON.stringify({ generatedAt: at, actions: next })); }
  async function generate() {
    setLoading(true); setError(null);
    try {
      const result = await askBusinessCopilot("Create today's admin action board from live academy data. Return 3 to 7 actions only, one per line, exactly as ACTION|High/Medium/Low|short action title|evidence-based reason. Prioritize cash collection, student risk, class delivery, and data gaps. Never invent figures or causes. Do not include actions unsupported by live data.", []);
      const next = parseAdminActions(result.answer);
      const at = result.generatedAtUtc || new Date().toISOString();
      setGeneratedAt(at); save(next, at);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "The action board could not be generated."); }
    finally { setLoading(false); }
  }
  function clear() { setActions([]); setGeneratedAt(""); localStorage.removeItem(STORAGE_KEY); }

  return <Card className="mb-5 overflow-hidden border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.045] shadow-sm">
    <div className="h-1 bg-gradient-to-r from-primary via-primary/60 to-transparent" />
    <CardHeader className="pb-4"><div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15"><ListChecks className="h-5 w-5" /></span><div><div className="flex flex-wrap items-center gap-2"><CardTitle>Today's AI action plan</CardTitle><span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">Live academy data</span></div><p className="mt-1 max-w-2xl text-sm leading-5 text-muted-foreground">Turn operational signals into a focused, reviewable checklist for your team.</p></div></div>
      <div className="flex w-full gap-2 sm:w-auto"><Button className="flex-1 shadow-sm sm:flex-none" size="sm" onClick={() => void generate()} disabled={loading}>{loading ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{actions.length ? "Refresh plan" : "Build today's plan"}</Button>{actions.length > 0 && <Button variant="ghost" size="icon" onClick={clear} aria-label="Clear action plan"><Trash2 className="h-4 w-4" /></Button>}</div>
    </div></CardHeader>
    <CardContent className="pt-0">
      {error && <InlineAlert variant="error" className="mb-3">{error}</InlineAlert>}
      {loading && actions.length === 0 && <div className="space-y-2" aria-label="Building action plan"><div className="h-20 animate-pulse rounded-xl bg-muted/70" /><div className="h-20 animate-pulse rounded-xl bg-muted/50" /><div className="h-20 animate-pulse rounded-xl bg-muted/30" /></div>}
      {actions.length === 0 && !loading && <div className="rounded-2xl border border-dashed border-primary/25 bg-background/70 px-5 py-8 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><Target className="h-5 w-5" /></span><p className="mt-3 text-sm font-semibold">Start with the work that matters most</p><p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">AI reviews cash collection, student risk, class delivery, and data gaps. Nothing is changed automatically.</p></div>}
      {actions.length > 0 && <div className="mb-4 rounded-xl border bg-background/75 p-3"><div className="flex items-center justify-between text-xs"><span className="font-semibold">Daily progress</span><span className="tabular-nums text-muted-foreground">{completed} of {actions.length} complete · {progress}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-primary to-success transition-all duration-500" style={{ width: `${progress}%` }} /></div></div>}
      <div className="space-y-2">{actions.map((action, index) => <button key={action.id} type="button" onClick={() => save(actions.map((item) => item.id === action.id ? { ...item, done: !item.done } : item))} className={`group flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${action.done ? "bg-muted/35 opacity-70" : "bg-background/90"}`}>
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted/70 text-xs font-bold text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">{action.done ? <CheckCircle2 className="h-5 w-5 text-success" /> : index + 1}</span>
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${action.priority === "High" ? "bg-destructive/10 text-destructive" : action.priority === "Medium" ? "bg-warning/15 text-warning-foreground" : "bg-muted text-muted-foreground"}`}>{action.priority}</span><span className={`text-sm font-semibold ${action.done ? "line-through" : ""}`}>{action.title}</span></span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{action.reason}</span></span>
        <Circle className={`mt-1 h-4 w-4 shrink-0 transition-colors ${action.done ? "text-success" : "text-muted-foreground/40 group-hover:text-primary"}`} />
      </button>)}</div>
      {generatedAt && <p className="mt-3 text-[11px] text-muted-foreground">Generated {new Date(generatedAt).toLocaleString()} · Stored only in this browser · Review before acting</p>}
    </CardContent>
  </Card>;
}
