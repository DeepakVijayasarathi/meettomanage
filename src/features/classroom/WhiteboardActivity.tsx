import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Gamepad2, Music2, PartyPopper, Search, Sparkles, Star, Volume2, VolumeX, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ApiWhiteboardActivity, ApiWhiteboardActivityItem } from "@/api/whiteboardActivities";
import { useLearningCatalog } from "@/features/shared/useLearningCatalog";
import type { GameCategory, LearningGame } from "@/features/shared/learningGameCatalog";
import { bestVoice } from "@/lib/speech";
import { playCelebration, primeAudioUnlock, startGameMusic } from "@/lib/sounds";

const SUBJECT_STYLES: Record<GameCategory, { tile: string; chip: string; emoji: string }> = {
  Phonics: { tile: "bg-sky-100", chip: "bg-sky-100 text-sky-800", emoji: "🔤" },
  Grammar: { tile: "bg-violet-100", chip: "bg-violet-100 text-violet-800", emoji: "✏️" },
  English: { tile: "bg-emerald-100", chip: "bg-emerald-100 text-emerald-800", emoji: "📚" },
  Abacus: { tile: "bg-orange-100", chip: "bg-orange-100 text-orange-800", emoji: "🧮" },
};
const roundsIn = (game: LearningGame) => game.gameType === "abacus" ? game.content.targets?.length ?? 0 : game.content.rounds?.length ?? 0;
const emojiOf = (game: LearningGame) => game.gameType === "abacus" ? "🧮" : game.content.rounds?.find((round) => round.emoji)?.emoji ?? SUBJECT_STYLES[game.category].emoji;

interface WhiteboardActivityProps {
  /** This class's resolved activity bank — the admin-authored Activity Bank for its course
   *  (falling back to the department-wide set), fetched once by InteractivePanel. Empty when
   *  nothing has been configured yet for this course/department. */
  activities: ApiWhiteboardActivity[];
  mode: "teacher" | "student";
  onClose: () => void;
  onAllMatched?: () => void;
  selection?: WhiteboardActivitySelection;
  onSelectionChange?: (selection: WhiteboardActivitySelection) => void;
}

export interface WhiteboardActivitySelection {
  source: "class" | "plugins";
  /** The slug of the learning game the teacher is presenting. */
  pluginId?: string;
}

/**
 * Interactive activity layer over the whiteboard: drag & drop, tap-to-pair tag & match, and
 * hotspot click — each fires the celebration on completion. Content is entirely admin-authored
 * (Admin → Academics → Activity Bank), scoped by department/course, replacing what used to be
 * one hardcoded fruit/letter set (and a fixed "sh" sound hotspot game) every class shared
 * regardless of subject or grade.
 */
export default function WhiteboardActivity({ activities, mode, onClose, onAllMatched, selection, onSelectionChange }: WhiteboardActivityProps) {
  const [activeId, setActiveId] = useState(activities[0]?.id);
  const { games, subjects } = useLearningCatalog();
  const [source, setSource] = useState<"class" | "plugins">("class");
  const [plugin, setPlugin] = useState<LearningGame | null>(null);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<GameCategory | "All">("All");
  const [gameMusicEnabled, setGameMusicEnabled] = useState(true);
  const active = activities.find((a) => a.id === activeId) ?? activities[0];

  useEffect(() => primeAudioUnlock(), []);
  useEffect(() => {
    if (source !== "plugins" || !plugin || !gameMusicEnabled) return;
    return startGameMusic();
  }, [source, plugin, gameMusicEnabled]);

  useEffect(() => {
    if (!selection) return;
    // An older client may still send "h5p"; that source is gone, so it falls back to the class activities.
    setSource(selection.source === "plugins" ? "plugins" : "class");
    setPlugin(selection.pluginId ? games.find((item) => item.slug === selection.pluginId) ?? null : null);
  }, [selection, games]);

  function chooseSource(next: "class" | "plugins") {
    setSource(next); setPlugin(null);
    onSelectionChange?.({ source: next });
  }

  function choosePlugin(next: LearningGame | null) {
    setPlugin(next);
    onSelectionChange?.({ source: "plugins", pluginId: next?.slug });
  }

  const shown = games.filter((game) => (subject === "All" || game.category === subject)
    && `${game.title} ${game.skill} ${game.category}`.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    // The bank can arrive after this panel is already open (a slow fetch) — pick the first
    // activity once it lands instead of staying stuck on an undefined selection forever.
    if (!activeId && activities.length > 0) setActiveId(activities[0].id);
  }, [activities, activeId]);

  return (
    <div className="absolute inset-3 z-20 flex flex-col overflow-hidden rounded-2xl border border-border bg-card/95 p-4 shadow-pop backdrop-blur animate-pop-in sm:inset-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1">
          {(["class", "plugins"] as const).map((item) => (
            <button key={item} onClick={() => chooseSource(item)} className={cn("shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold capitalize", source === item ? "bg-card text-primary shadow-soft" : "text-muted-foreground hover:text-foreground")}>
              {item === "class" ? "Class activities" : `Learning games (${games.length})`}
            </button>
          ))}
        </div>
        <button onClick={onClose} aria-label="Close activity" className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
      {source === "class" && <>
        {activities.length > 1 ? (
          <div className="flex flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1">
            {activities.map((a) => (
              <button
                key={a.id}
                onClick={() => setActiveId(a.id)}
                aria-pressed={active?.id === a.id}
                className={cn(
                  "shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active?.id === a.id ? "bg-card text-primary shadow-soft" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {a.prompt}
              </button>
            ))}
          </div>
        ) : (
          <p className="flex-1 truncate text-sm font-semibold text-foreground">{active?.prompt}</p>
        )}

      {!active ? (
        <div className="flex flex-col items-center justify-center gap-3 py-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Sparkles className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-foreground">No activities yet</p>
          <p className="max-w-[220px] text-xs text-muted-foreground">
            {mode === "teacher"
              ? "This course has no whiteboard activities configured — add some in Admin → Academics → Activity Bank."
              : "Your teacher hasn't set up any whiteboard activities for this class yet."}
          </p>
        </div>
      ) : active.mode === "DragDrop" ? (
        <DragDropActivity key={active.id} items={active.items} onComplete={onAllMatched} />
      ) : active.mode === "TagMatch" ? (
        <TagMatchActivity key={active.id} items={active.items} onComplete={onAllMatched} />
      ) : (
        <HotspotActivity key={active.id} prompt={active.prompt} items={active.items} onComplete={onAllMatched} />
      )}
      </>}

      {source === "plugins" && (plugin ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <button onClick={() => choosePlugin(null)} className="flex items-center gap-1 text-xs font-semibold text-primary"><ArrowLeft className="h-3.5 w-3.5" /> All learning games</button>
            <button onClick={() => setGameMusicEnabled((value) => !value)} aria-pressed={gameMusicEnabled} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-semibold hover:bg-muted">{gameMusicEnabled ? <Music2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />}{gameMusicEnabled ? "Music on" : "Music off"}</button>
          </div>
          <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">Presented to the whole meeting. Students can listen and choose their own answers.</p>
          <GamePlayer key={plugin.slug} game={plugin} onComplete={onAllMatched} />
        </div>
      ) : (
        <div>
          <div className="mb-4 flex items-start gap-3 rounded-2xl border bg-primary/5 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Gamepad2 className="h-5 w-5" /></span>
            <div><p className="text-sm font-bold">{mode === "teacher" ? "Present a learning game" : "Learning games"}</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{mode === "teacher" ? "Your pick opens for everyone in the meeting. Students hear the prompts and tap their answers, or move the abacus beads." : "Your teacher picks a game and it opens here for everyone."}</p></div>
          </div>
          <label className="relative mb-3 block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games, e.g. plurals or sounds" aria-label="Search learning games" className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" /></label>
          <div role="tablist" aria-label="Subject" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
            {(["All", ...subjects] as const).map((name) => <button key={name} role="tab" aria-selected={subject === name} onClick={() => setSubject(name)} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition", subject === name ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}>{name}{name !== "All" && <span className="ml-1 opacity-70">{games.filter((game) => game.category === name).length}</span>}</button>)}
          </div>
          {shown.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No games match. Try another subject or search.</p> : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3">
              {shown.map((game) => (
                <button key={game.slug} onClick={() => mode === "teacher" ? choosePlugin(game) : undefined} disabled={mode !== "teacher"} className="group flex flex-col gap-3 rounded-2xl border bg-background p-4 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md disabled:cursor-default disabled:hover:translate-y-0 disabled:hover:border-border disabled:hover:shadow-none">
                  <span className="flex items-start justify-between gap-2"><span className={cn("grid h-12 w-12 place-items-center rounded-xl text-2xl", SUBJECT_STYLES[game.category].tile)} aria-hidden="true">{emojiOf(game)}</span><span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", SUBJECT_STYLES[game.category].chip)}>{game.category}</span></span>
                  <span><b className="line-clamp-2 text-sm leading-snug">{game.title}</b><span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{game.skill || game.description}</span></span>
                  <span className="mt-auto text-[11px] text-muted-foreground">{roundsIn(game)} rounds{game.ageLabel ? ` · ${game.ageLabel}` : ""}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      </div>

      <style>{`
        @keyframes wiggle { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
      `}</style>
    </div>
  );
}

function say(text: string) {
  if (!("speechSynthesis" in window)) return;
  const synthesizer = window.speechSynthesis;
  synthesizer.cancel();
  synthesizer.resume();
  const selected = bestVoice(synthesizer.getVoices(), "en-IN", "", "female");
  window.setTimeout(() => {
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en-IN"; speech.voice = selected ?? null; speech.rate = .9; speech.pitch = 1.03; speech.volume = 1;
    speech.onerror = (event) => {
      if (event.error === "canceled" || event.error === "interrupted") return;
      const fallback = new SpeechSynthesisUtterance(text); fallback.lang = "en-US"; fallback.rate = .9; fallback.pitch = 1.02;
      synthesizer.speak(fallback);
    };
    synthesizer.speak(speech);
  }, 60);
}

function GamePlayer({ game, onComplete }: { game: LearningGame; onComplete?: () => void }) {
  return game.gameType === "abacus" ? <AbacusRounds game={game} onComplete={onComplete} /> : <ChoiceRounds game={game} onComplete={onComplete} />;
}

/** The score for a game is how many rounds were right the first time. */
function Progress({ game, round, total, score }: { game: LearningGame; round: number; total: number; score: number }) {
  return <div className="mb-4 flex items-center justify-between gap-3 text-xs font-semibold"><span className="min-w-0 truncate text-primary">{game.title}</span><span className="flex shrink-0 items-center gap-3"><span>Round {Math.min(round + 1, total)}/{total}</span><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-800"><Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />{score}</span></span></div>;
}

function ChoiceRounds({ game, onComplete }: { game: LearningGame; onComplete?: () => void }) {
  const rounds = game.content.rounds ?? [];
  const [round, setRound] = useState(0); const [score, setScore] = useState(0); const [slipped, setSlipped] = useState(false); const [message, setMessage] = useState(""); const [done, setDone] = useState(false);
  const item = rounds[round];
  if (done || !item) return <Complete message={`${game.title} complete — ${score} of ${rounds.length} right first time!`} />;
  const spoken = item.speech || `${item.prompt} ${item.visual}`;
  function answer(choice: string) {
    if (choice.toLowerCase() !== item.answer.toLowerCase()) { setSlipped(true); setMessage("Oops, almost! Listen and try again."); say(`Oops, not that one, dear. Listen again. ${spoken}`); return; }
    if (!slipped) setScore((value) => value + 1);
    setMessage("Wonderful! You found it. ⭐"); say("Wonderful! You found it.");
    if (round === rounds.length - 1) { playCelebration(); setDone(true); onComplete?.(); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setSlipped(false); setMessage(""); }, 650);
  }
  return <div className="mx-auto max-w-xl text-center">
    <Progress game={game} round={round} total={rounds.length} score={score} />
    <h3 className="text-xl font-bold">{item.prompt}</h3>
    <div className="mx-auto my-4 grid max-w-xs place-items-center rounded-2xl border bg-background p-5">{item.emoji && <span className="text-5xl" aria-hidden="true">{item.emoji}</span>}<strong className="mt-2 text-3xl tracking-wide">{item.visual}</strong></div>
    <button onClick={() => say(spoken)} className="mx-auto mb-5 flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"><Volume2 className="h-4 w-4" /> Listen</button>
    <div className="flex flex-wrap justify-center gap-3">{item.choices.map((choice) => <button key={choice} onClick={() => answer(choice)} className="min-h-16 min-w-20 rounded-2xl border-2 bg-background px-5 text-xl font-bold shadow-sm transition hover:border-primary hover:bg-primary/5">{choice}</button>)}</div>
    <p role="status" className="mt-4 min-h-5 text-sm font-semibold">{message}</p>
  </div>;
}

function AbacusRounds({ game, onComplete }: { game: LearningGame; onComplete?: () => void }) {
  const targets = (game.content.targets ?? []).map((n) => Math.min(10, Math.max(0, n)));
  const [round, setRound] = useState(0); const [score, setScore] = useState(0); const [slipped, setSlipped] = useState(false); const [moved, setMoved] = useState<Set<number>>(new Set()); const [message, setMessage] = useState(""); const [done, setDone] = useState(false);
  const target = targets[round];
  if (done || target === undefined) return <Complete message={`${game.title} complete — ${score} of ${targets.length} right first time!`} />;
  function toggle(index: number) { setMoved((current) => { const next = new Set(current); if (next.has(index)) next.delete(index); else next.add(index); return next; }); }
  function check() {
    if (moved.size !== target) { setSlipped(true); setMessage(`You moved ${moved.size}. Try showing ${target}.`); say(`Oops, not quite, dear. You moved ${moved.size} beads. Let us try ${target}.`); return; }
    if (!slipped) setScore((value) => value + 1);
    setMessage("Wonderful counting! ⭐"); say("Wonderful counting! You found it.");
    if (round === targets.length - 1) { playCelebration(); setDone(true); onComplete?.(); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setSlipped(false); setMoved(new Set()); setMessage(""); }, 650);
  }
  const colours = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-emerald-500", "bg-sky-500"];
  return <div className="mx-auto max-w-xl text-center">
    <Progress game={game} round={round} total={targets.length} score={score} />
    <h3 className="text-xl font-bold">Move {target} beads</h3>
    <button onClick={() => say(`Move ${target} beads`)} className="mb-3 mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary"><Volume2 className="h-4 w-4" /> Hear number</button>
    <div className="space-y-2 rounded-2xl border-8 border-[#8B4513] bg-[#F8E7BF] p-3">{colours.map((colour, row) => <div key={row} className={cn("relative flex h-10 items-center gap-1 rounded-lg px-1", row === 0 && "bg-amber-100 ring-2 ring-amber-400")}><span aria-hidden="true" className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#9A4F17]" />{Array.from({ length: 10 }, (_, index) => row === 0
      ? <button key={index} onClick={() => toggle(index)} aria-label={`Bead ${index + 1}`} aria-pressed={moved.has(index)} className={cn("relative z-10 h-8 w-6 rounded-[45%] transition-transform", colour, moved.has(index) && "translate-x-4")} />
      : <span key={index} aria-hidden="true" className={cn("relative z-10 h-7 w-5 rounded-[45%]", colour)} />)}</div>)}</div>
    <p className="mt-3 text-sm font-semibold">Moved: {moved.size} of {target}</p>
    <button onClick={check} className="mt-3 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground">Check answer</button>
    <p role="status" className="mt-3 min-h-5 text-sm font-semibold">{message}</p>
  </div>;
}

function Complete({ message }: { message: string }) {
  // The button grid this replaces is gone the instant the last match completes — the
  // button a keyboard user just activated is unmounted with it, dropping focus to
  // <body> with no announcement of what happened. tabIndex + the focus-on-mount effect
  // land focus here instead; role="status" announces the text to a screen reader either way.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" className="flex items-center justify-center gap-2 py-4 text-success focus:outline-none">
      <PartyPopper className="h-5 w-5" />
      <p className="text-sm font-semibold">{message}</p>
    </div>
  );
}

interface ModeActivityProps {
  items: ApiWhiteboardActivityItem[];
  onComplete?: () => void;
}

/**
 * Pointer-events based drag & drop — native HTML5 DnD (draggable/onDragStart/onDrop)
 * has no touch equivalent and simply never fires on a tablet, which is this app's
 * plausible primary student device. Pointer events fire uniformly for mouse, touch
 * and pen, matching the pattern Whiteboard.tsx's own canvas already uses.
 */
function DragDropActivity({ items, onComplete }: ModeActivityProps) {
  const [matched, setMatched] = useState<Record<string, boolean>>({});
  const [shake, setShake] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Click/keyboard alternative to the pointer drag below — select an item, then pick its
  // match. Same underlying match logic, so both paths stay in sync.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const allMatched = items.every((item) => matched[item.id]);
  const draggingItem = items.find((i) => i.id === draggingId);

  useEffect(() => {
    if (allMatched && items.length > 0) onComplete?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMatched]);

  function resolveDropTarget(clientX: number, clientY: number): string | null {
    const el = document.elementFromPoint(clientX, clientY);
    return el?.closest<HTMLElement>("[data-drop-id]")?.dataset.dropId ?? null;
  }

  function attemptMatch(itemId: string, targetId: string | null) {
    if (!targetId || targetId !== itemId || matched[itemId]) {
      if (targetId && targetId !== itemId) {
        setShake(itemId);
        setTimeout(() => setShake(null), 450);
      }
      return;
    }
    setMatched((prev) => ({ ...prev, [itemId]: true }));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>, itemId: string) {
    if (matched[itemId]) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingId(itemId);
    setDragPos({ x: e.clientX, y: e.clientY });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingId) return;
    setDragPos({ x: e.clientX, y: e.clientY });
    setOverId(resolveDropTarget(e.clientX, e.clientY));
  }

  function endDrag(e: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingId) return;
    attemptMatch(draggingId, resolveDropTarget(e.clientX, e.clientY));
    setDraggingId(null);
    setDragPos(null);
    setOverId(null);
  }

  function selectForKeyboard(itemId: string) {
    setSelectedId((prev) => (prev === itemId ? null : itemId));
  }

  function chooseTarget(targetId: string) {
    if (!selectedId) return;
    attemptMatch(selectedId, targetId);
    setSelectedId(null);
  }

  if (items.length === 0) return null;
  if (allMatched) return <Complete message="All matched — great job!" />;

  return (
    <>
      <p className="mb-3 text-sm font-semibold">
        🎯 Drag each piece to its match — or tap a piece, then tap its match
      </p>
      <div className="mb-4 flex flex-wrap justify-center gap-3">
        {items.filter((item) => !matched[item.id]).map((item) => (
          <button
            key={item.id}
            type="button"
            onPointerDown={(e) => handlePointerDown(e, item.id)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClick={() => selectForKeyboard(item.id)}
            aria-pressed={selectedId === item.id}
            aria-label={`${item.emoji}, matches ${item.label}`}
            className={cn(
              "touch-none select-none rounded-xl bg-muted p-2.5 text-3xl leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing",
              draggingId === item.id ? "cursor-grabbing opacity-30" : "cursor-grab",
              selectedId === item.id && "ring-2 ring-primary scale-110",
              shake === item.id && "animate-[wiggle_0.45s_ease-in-out] ring-2 ring-destructive"
            )}
          >
            {item.emoji}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-drop-id={item.id}
            onClick={() => chooseTarget(item.id)}
            disabled={matched[item.id]}
            aria-label={`Match ${item.label}${matched[item.id] ? `, matched with ${item.emoji}` : ""}`}
            className={cn(
              "flex h-14 min-w-14 items-center justify-center rounded-xl border-2 border-dashed px-2 text-lg font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              matched[item.id]
                ? "border-success bg-success/10 text-success"
                : overId === item.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:border-primary"
            )}
          >
            {matched[item.id] ? item.emoji : item.label}
          </button>
        ))}
      </div>

      {draggingItem && dragPos && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 text-4xl leading-none drop-shadow-lg"
          style={{ left: dragPos.x - 22, top: dragPos.y - 22 }}
        >
          {draggingItem.emoji}
        </div>
      )}
    </>
  );
}

function TagMatchActivity({ items, onComplete }: ModeActivityProps) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [paired, setPaired] = useState<Record<string, boolean>>({});
  const [shake, setShake] = useState<string | null>(null);
  const allPaired = items.every((item) => paired[item.id]);

  useEffect(() => {
    if (allPaired && items.length > 0) onComplete?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPaired]);

  function tagTarget(targetId: string) {
    if (!selectedItemId) return;
    if (selectedItemId === targetId) {
      setPaired((prev) => ({ ...prev, [selectedItemId]: true }));
      setSelectedItemId(null);
    } else {
      setShake(targetId);
      setTimeout(() => setShake(null), 450);
    }
  }

  if (items.length === 0) return null;
  if (allPaired) return <Complete message="Every pair tagged — brilliant!" />;

  return (
    <>
      <p className="mb-3 text-sm font-semibold">🏷️ Tap a piece, then tap its matching pair</p>
      <div className="mb-4 flex flex-wrap justify-center gap-3">
        {items.filter((item) => !paired[item.id]).map((item) => (
          <button
            key={item.id}
            onClick={() => setSelectedItemId(item.id)}
            aria-pressed={selectedItemId === item.id}
            className={cn(
              "rounded-xl bg-muted p-2.5 text-3xl leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedItemId === item.id && "ring-2 ring-primary scale-110"
            )}
          >
            {item.emoji}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {items.map((item) => (
          <button
            key={item.id}
            onClick={() => tagTarget(item.id)}
            disabled={paired[item.id]}
            className={cn(
              "flex h-14 min-w-14 items-center justify-center rounded-xl border-2 px-2 text-lg font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              paired[item.id]
                ? "border-success bg-success/10 text-success"
                : "border-dashed border-border text-muted-foreground hover:border-primary",
              shake === item.id && "animate-[wiggle_0.45s_ease-in-out] border-destructive text-destructive"
            )}
          >
            {paired[item.id] ? item.emoji : item.label}
          </button>
        ))}
      </div>
    </>
  );
}

function HotspotActivity({ prompt, items, onComplete }: ModeActivityProps & { prompt: string }) {
  const [found, setFound] = useState<Record<string, boolean>>({});
  const [shake, setShake] = useState<string | null>(null);
  const targets = items.filter((h) => h.isTarget);
  const allFound = targets.length > 0 && targets.every((t) => found[t.id]);

  useEffect(() => {
    if (allFound) onComplete?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFound]);

  function clickSpot(id: string, isTarget: boolean) {
    if (found[id]) return;
    if (isTarget) {
      setFound((prev) => ({ ...prev, [id]: true }));
    } else {
      setShake(id);
      setTimeout(() => setShake(null), 450);
    }
  }

  if (items.length === 0) return null;
  if (allFound) return <Complete message="Found them all — amazing!" />;

  return (
    <>
      <p className="mb-3 text-sm font-semibold">
        🔍 {prompt} ({targets.filter((t) => found[t.id]).length}/{targets.length} found)
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {items.map((spot) => (
          <button
            key={spot.id}
            onClick={() => clickSpot(spot.id, spot.isTarget)}
            className={cn(
              "rounded-xl bg-muted p-2.5 text-3xl leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              found[spot.id] && "bg-success/15 ring-2 ring-success",
              shake === spot.id && "animate-[wiggle_0.45s_ease-in-out] ring-2 ring-destructive"
            )}
          >
            {spot.emoji}
          </button>
        ))}
      </div>
    </>
  );
}
