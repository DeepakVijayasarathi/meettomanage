import { useState } from "react";
import { CheckCircle2, Circle, ListChecks, RefreshCw, Sparkles, Trash2 } from "lucide-react";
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

  return <Card className="mb-5 border-primary/25"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><ListChecks className="h-5 w-5 text-primary" />AI Daily Action Board</CardTitle><p className="mt-1 text-sm text-muted-foreground">Prioritized from live academy data. Completing an item only updates this private browser checklist.</p></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void generate()} disabled={loading}>{loading ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{actions.length ? "Refresh plan" : "Build today's plan"}</Button>{actions.length > 0 && <Button variant="ghost" size="sm" onClick={clear}><Trash2 className="mr-2 h-4 w-4" />Clear</Button>}</div></div></CardHeader><CardContent>
    {error && <InlineAlert variant="error" className="mb-3">{error}</InlineAlert>}
    {actions.length === 0 && !loading && <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">Generate a grounded daily plan when you are ready. No operational action runs automatically.</p>}
    <div className="space-y-2">{actions.map((action) => <button key={action.id} type="button" onClick={() => save(actions.map((item) => item.id === action.id ? { ...item, done: !item.done } : item))} className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition hover:border-primary/50 ${action.done ? "bg-muted/40 opacity-70" : "bg-background"}`}>{action.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />}<span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${action.priority === "High" ? "bg-destructive/10 text-destructive" : action.priority === "Medium" ? "bg-warning/15 text-warning-foreground" : "bg-muted text-muted-foreground"}`}>{action.priority}</span><span className={`text-sm font-semibold ${action.done ? "line-through" : ""}`}>{action.title}</span></span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{action.reason}</span></span></button>)}</div>
    {generatedAt && <p className="mt-3 text-[11px] text-muted-foreground">Generated {new Date(generatedAt).toLocaleString()} · Stored only in this browser · Review before acting</p>}
  </CardContent></Card>;
}
