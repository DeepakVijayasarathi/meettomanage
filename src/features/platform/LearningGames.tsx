import { useCallback, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { ConsoleHeader, Notices, Pill, inputClass, labelClass, panel, primaryButton, smallButton, td, th, tableHead, useLoader } from "./saasUi";
import { platformLearningGames, type SubjectAccessRow } from "@/api/learningGames";
import { BUILT_IN_GAMES, GAME_CATEGORIES, type ChoiceRound, type LearningGame } from "@/features/shared/learningGameCatalog";

export default function LearningGames() {
  return <PlatformShell><Manager /></PlatformShell>;
}

const blankRound = (): ChoiceRound => ({ prompt: "", visual: "", emoji: "", speech: "", answer: "", choices: [] });
const blankGame = (): LearningGame => ({ slug: "", title: "", description: "", category: "Grammar", ageLabel: "Ages 6–9", durationLabel: "3–5 min", skill: "", gameType: "choice", content: { rounds: [blankRound()] }, isActive: true, sortOrder: 500 });
const countOf = (g: LearningGame) => g.gameType === "abacus" ? g.content.targets?.length ?? 0 : g.content.rounds?.length ?? 0;
const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Operators manage the one catalogue every academy's Learning Game Centre plays. */
function Manager() {
  const { token } = usePlatformAdmin();
  const list = useLoader(useCallback(() => platformLearningGames.list(token), [token]), [] as LearningGame[]);
  const [editing, setEditing] = useState<LearningGame | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(done); await list.reload(); return true; }
    catch (err) { setError(err instanceof Error ? err.message : "Could not save the game."); return false; }
    finally { setBusy(false); }
  }

  async function addStarters() {
    const have = new Set(list.data.map((g) => g.slug));
    const missing = BUILT_IN_GAMES.filter((g) => !have.has(g.slug));
    if (missing.length === 0) { setNotice("All starter games are already in the catalogue."); return; }
    await run(async () => { for (const game of missing) await platformLearningGames.create(token, game); }, `Added ${missing.length} starter games. Academies now play this catalogue.`);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const problem = validate(editing);
    if (problem) { setError(problem); return; }
    const game = editing;
    const ok = await run(() => game.id ? platformLearningGames.update(token, game.id, game) : platformLearningGames.create(token, game), `${game.title} saved.`);
    if (ok) setEditing(null);
  }

  const sorted = [...list.data].sort((a, b) => a.sortOrder - b.sortOrder);
  return <div className="min-w-0 space-y-6">
    <ConsoleHeader title="Learning games" description="Manage the Learning Game Centre for every academy: grammar, English, phonics and abacus games. Until you add games here, academies play a built-in starter set; once the catalogue has games, it replaces that set."
      actions={<><button type="button" className={smallButton} disabled={busy} onClick={() => void addStarters()}><Sparkles className="h-3.5 w-3.5" />Add starter games</button>
        <button type="button" className={primaryButton} onClick={() => { setEditing(blankGame()); setIsNew(true); setError(""); setNotice(""); }}><Plus className="h-4 w-4" />New game</button></>} />
    <Notices error={error || list.error} notice={notice} />
    {!editing && <SubjectAccess token={token} onError={setError} onNotice={setNotice} />}
    {editing ? <GameForm game={editing} isNew={isNew} busy={busy} onChange={setEditing} onCancel={() => setEditing(null)} onSubmit={save} /> : (
      <div className={`${panel} relative overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className={tableHead}><tr><th className={th}>Game</th><th className={th}>Subject</th><th className={th}>Type</th><th className={th}>Rounds</th><th className={th}>Order</th><th className={th}>Status</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-border">
            {sorted.map((g) => <tr key={g.id}>
              <td className={td}><p className="font-semibold">{g.title}</p><p className="text-xs text-muted-foreground">{g.skill || g.slug}</p></td>
              <td className={td}>{g.category}</td><td className={td}>{g.gameType === "abacus" ? "Abacus beads" : "Multiple choice"}</td><td className={td}>{countOf(g)}</td><td className={td}>{g.sortOrder}</td>
              <td className={td}><button type="button" disabled={busy} aria-label={`${g.isActive ? "Hide" : "Show"} ${g.title}`} onClick={() => void run(() => platformLearningGames.update(token, g.id!, { ...g, isActive: !g.isActive }), `${g.title} ${g.isActive ? "hidden from" : "shown to"} academies.`)}><Pill value={g.isActive ? "Active" : "Inactive"} label={g.isActive ? "Live" : "Hidden"} /></button></td>
              <td className={`${td} whitespace-nowrap text-right`}>
                <button type="button" className={smallButton} onClick={() => { setEditing(structuredClone(g)); setIsNew(false); setError(""); setNotice(""); }}><Pencil className="h-3.5 w-3.5" />Edit</button>{" "}
                <button type="button" className={smallButton} aria-label={`Delete ${g.title}`} disabled={busy} onClick={() => { if (window.confirm(`Delete ${g.title}? Academies will stop seeing it.`)) void run(() => platformLearningGames.remove(token, g.id!), `${g.title} deleted.`); }}><Trash2 className="h-3.5 w-3.5" /></button>
              </td>
            </tr>)}
            {sorted.length === 0 && <tr><td className={`${td} text-muted-foreground`} colSpan={7}>{list.loaded ? "No games yet. Academies are playing the built-in starter set. Use “Add starter games” to copy it here and edit it, or create your own." : "Loading…"}</td></tr>}
          </tbody>
        </table>
      </div>)}
  </div>;
}

/** Which subjects each academy sees: some use phonics, some grammar, some several. Saved as per-academy overrides on top of the plan. */
function SubjectAccess({ token, onError, onNotice }: { token: string; onError: (m: string) => void; onNotice: (m: string) => void }) {
  const access = useLoader(useCallback(() => platformLearningGames.access(token), [token]), { subjects: [] as string[], tenants: [] as SubjectAccessRow[] });
  const [saving, setSaving] = useState("");
  async function toggle(row: SubjectAccessRow, subject: string, enabled: boolean) {
    setSaving(row.tenantId); onError(""); onNotice("");
    try {
      await platformLearningGames.setAccess(token, row.tenantId, { [subject]: enabled });
      onNotice(`${row.name}: ${subject} ${enabled ? "switched on" : "switched off"}. It applies within a minute.`);
      await access.reload();
    } catch (err) { onError(err instanceof Error ? err.message : "Could not change the subjects."); }
    finally { setSaving(""); }
  }
  return <section className={`${panel} relative overflow-x-auto`} aria-labelledby="subject-access-title">
    <div className="border-b border-border px-5 py-4"><h2 id="subject-access-title" className="text-base font-semibold">Subjects by academy</h2><p className="mt-1 text-sm text-muted-foreground">Choose what each academy sees in its Learning Game Centre. A new academy gets every subject. You can also switch a subject off for a whole plan under Plans, in Modules.</p></div>
    <table className="w-full text-left text-sm">
      <thead className={tableHead}><tr><th className={th}>Academy</th>{access.data.subjects.map((s) => <th key={s} className={th}>{s}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">
        {access.data.tenants.map((row) => <tr key={row.tenantId}>
          <td className={td}><p className="font-semibold">{row.name}</p><p className="text-xs text-muted-foreground">{row.code}{row.plan ? ` · ${row.plan}` : ""}</p></td>
          {access.data.subjects.map((s) => <td key={s} className={td}>
            <input type="checkbox" className="h-4 w-4 accent-orange-600" aria-label={`${row.name}: ${s}`} checked={row.subjects[s] ?? false} disabled={!row.managed || saving === row.tenantId} title={row.managed ? undefined : "Assign this academy a plan first"} onChange={(e) => void toggle(row, s, e.target.checked)} />
          </td>)}
        </tr>)}
        {access.data.tenants.length === 0 && <tr><td className={`${td} text-muted-foreground`} colSpan={5}>{access.loaded ? "No academies yet." : "Loading…"}</td></tr>}
      </tbody>
    </table>
  </section>;
}

function validate(g: LearningGame): string {
  if (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(g.slug)) return "The game ID must be 3–60 lowercase letters, numbers or hyphens.";
  if (!g.title.trim()) return "Give the game a title.";
  if (g.gameType === "abacus") {
    const t = g.content.targets ?? [];
    return t.length === 0 || t.some((n) => !Number.isInteger(n) || n < 0 || n > 10) ? "Abacus targets must be 1–30 whole numbers from 0 to 10." : "";
  }
  const rounds = g.content.rounds ?? [];
  if (rounds.length === 0) return "Add at least one round.";
  for (const [i, r] of rounds.entries()) {
    const label = `Round ${i + 1}`;
    if (!r.prompt.trim() || !r.visual.trim() || !r.answer.trim()) return `${label}: the question, the word or sum shown, and the answer are required.`;
    if (r.choices.length < 2 || r.choices.length > 5) return `${label}: give 2 to 5 choices.`;
    if (!r.choices.some((c) => c.toLowerCase() === r.answer.trim().toLowerCase())) return `${label}: the answer must be one of the choices.`;
  }
  return "";
}

function GameForm({ game, isNew, busy, onChange, onCancel, onSubmit }: { game: LearningGame; isNew: boolean; busy: boolean; onChange: (g: LearningGame) => void; onCancel: () => void; onSubmit: (e: FormEvent) => void }) {
  const set = (patch: Partial<LearningGame>) => onChange({ ...game, ...patch });
  const rounds = game.content.rounds ?? [];
  const setRound = (i: number, patch: Partial<ChoiceRound>) => set({ content: { rounds: rounds.map((r, j) => j === i ? { ...r, ...patch } : r) } });
  return <form onSubmit={onSubmit} className={`${panel} space-y-6 p-6 sm:p-7`}>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className={labelClass}>Title<input required maxLength={120} className={inputClass} placeholder="e.g. Noun or Verb?" value={game.title} onChange={(e) => set({ title: e.target.value, ...(isNew ? { slug: slugify(e.target.value) } : {}) })} /></label>
      <label className={labelClass}>Game ID<input required readOnly={!isNew} className={inputClass} placeholder="noun-or-verb" value={game.slug} onChange={(e) => set({ slug: e.target.value })} /></label>
      <label className={labelClass}>Subject<select className={inputClass} value={game.category} onChange={(e) => set({ category: e.target.value as LearningGame["category"] })}>{GAME_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className={labelClass}>Game type<select className={inputClass} value={game.gameType} onChange={(e) => { const gameType = e.target.value as LearningGame["gameType"]; set({ gameType, content: gameType === "abacus" ? { targets: [3, 5, 7] } : { rounds: rounds.length ? rounds : [blankRound()] } }); }}><option value="choice">Multiple choice</option><option value="abacus">Abacus beads</option></select></label>
      <label className={`${labelClass} sm:col-span-2`}>Description<input maxLength={400} className={inputClass} placeholder="One sentence a teacher can read aloud" value={game.description} onChange={(e) => set({ description: e.target.value })} /></label>
      <label className={labelClass}>Skill<input maxLength={80} className={inputClass} placeholder="e.g. Past tense" value={game.skill} onChange={(e) => set({ skill: e.target.value })} /></label>
      <label className={labelClass}>Age group<input maxLength={40} className={inputClass} placeholder="e.g. Ages 6–9" value={game.ageLabel} onChange={(e) => set({ ageLabel: e.target.value })} /></label>
      <label className={labelClass}>Duration<input maxLength={40} className={inputClass} placeholder="e.g. 3–5 min" value={game.durationLabel} onChange={(e) => set({ durationLabel: e.target.value })} /></label>
      <label className={labelClass}>Order<input type="number" className={inputClass} placeholder="Lower numbers show first" value={game.sortOrder} onChange={(e) => set({ sortOrder: Number(e.target.value) || 0 })} /></label>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-orange-600" checked={game.isActive} onChange={(e) => set({ isActive: e.target.checked })} />Show to academies</label>
    </div>
    {game.gameType === "abacus" ? (
      <label className={labelClass}>Target numbers (0 to 10, separated by commas)
        <input className={inputClass} placeholder="3, 7, 5, 9, 4" value={(game.content.targets ?? []).join(", ")} onChange={(e) => set({ content: { targets: e.target.value.split(",").map((x) => x.trim()).filter(Boolean).map(Number) } })} /></label>
    ) : (
      <div className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Rounds ({rounds.length})</h2><button type="button" className={smallButton} disabled={rounds.length >= 50} onClick={() => set({ content: { rounds: [...rounds, blankRound()] } })}><Plus className="h-3.5 w-3.5" />Add round</button></div>
        {rounds.map((r, i) => <fieldset key={i} className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
          <legend className="px-1 text-xs font-semibold text-muted-foreground">Round {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>Question<input className={inputClass} maxLength={200} placeholder="e.g. Which word means the same?" value={r.prompt} onChange={(e) => setRound(i, { prompt: e.target.value })} /></label>
            <label className={labelClass}>Word or sum shown<input className={inputClass} maxLength={60} placeholder="e.g. quick" value={r.visual} onChange={(e) => setRound(i, { visual: e.target.value })} /></label>
            <label className={labelClass}>Picture (emoji, optional)<input className={inputClass} maxLength={16} placeholder="e.g. ⚡" value={r.emoji} onChange={(e) => setRound(i, { emoji: e.target.value })} /></label>
            <label className={labelClass}>Spoken aloud (optional)<input className={inputClass} maxLength={240} placeholder="Leave blank to speak the question" value={r.speech} onChange={(e) => setRound(i, { speech: e.target.value })} /></label>
            <label className={labelClass}>Correct answer<input className={inputClass} maxLength={60} placeholder="e.g. fast" value={r.answer} onChange={(e) => setRound(i, { answer: e.target.value })} /></label>
            <label className={labelClass}>All choices (separated by commas)<input className={inputClass} placeholder="slow, fast, soft" value={r.choices.join(", ")} onChange={(e) => setRound(i, { choices: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></label>
          </div>
          {rounds.length > 1 && <button type="button" className={smallButton} onClick={() => set({ content: { rounds: rounds.filter((_, j) => j !== i) } })}><Trash2 className="h-3.5 w-3.5" />Remove round</button>}
        </fieldset>)}
      </div>
    )}
    <div className="flex flex-wrap gap-3"><button type="submit" disabled={busy} className={primaryButton}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save game</button><button type="button" className={smallButton} onClick={onCancel}>Cancel</button></div>
  </form>;
}
