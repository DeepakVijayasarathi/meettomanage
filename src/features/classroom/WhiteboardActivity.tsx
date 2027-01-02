import { useEffect, useState } from "react";
import { ArrowLeft, Gamepad2, Music2, Search, Sparkles, VolumeX, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ApiWhiteboardActivity, ApiWhiteboardActivityItem } from "@/api/whiteboardActivities";
import { useLearningCatalog } from "@/features/shared/useLearningCatalog";
import type { GameCategory, LearningGame } from "@/features/shared/learningGameCatalog";
import { primeAudioUnlock, startGameMusic } from "@/lib/sounds";
import { muteSpeech, stopSpeaking, Owl, GamePlayer, TurnBanner, TurnPicker } from "./KidsGame";
import { freshState, type GameShare, type GameState } from "./gameTurn";
import { ClassicGamePlayer, Complete } from "./ClassicGame";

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
  /** Set only when the academy has "Give turn" switched on; without it the classic game screens show. */
  share?: GameShare;
  /** True while an activity wants the whole screen. Only for academies with the kids' games on. */
  onStageChange?: (stage: boolean) => void;
  /** Still mounted but not on screen, so it must stay silent. */
  hidden?: boolean;
  /** Not joined to the call yet, so it may not take the whole screen. */
  inPanel?: boolean;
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
export default function WhiteboardActivity({ activities, mode, onClose, onAllMatched, selection, onSelectionChange, share, onStageChange, hidden, inPanel }: WhiteboardActivityProps) {
  const [activeId, setActiveId] = useState(activities[0]?.id);
  const { games, subjects } = useLearningCatalog();
  const [source, setSource] = useState<"class" | "plugins">("class");
  const [plugin, setPlugin] = useState<LearningGame | null>(null);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<GameCategory | "All">("All");
  const [gameMusicEnabled, setGameMusicEnabled] = useState(true);
  const [ownState, setOwnState] = useState<GameState | null>(null);
  // A shared game overrides whatever this screen had open.
  const shared = share?.turn && share.state ? share.state : null;
  const playing = shared ? games.find((item) => item.slug === shared.slug) ?? null : plugin;
  const shownSource = shared ? "plugins" : source;
  const state = shared ?? (playing && ownState?.slug === playing.slug ? ownState : playing ? freshState(playing.slug) : null);
  const active = activities.find((a) => a.id === activeId) ?? activities[0];
  const stage = !!share && !inPanel;
  useEffect(() => {
    onStageChange?.(stage);
    return () => onStageChange?.(false);
  }, [stage, onStageChange]);

  useEffect(() => primeAudioUnlock(), []);
  useEffect(() => {
    if (source !== "plugins" || !plugin || !gameMusicEnabled || hidden) return;
    return startGameMusic();
  }, [source, plugin, gameMusicEnabled, hidden]);
  // Reading aloud carries on by itself: stop it when the game is closed, changed or hidden.
  useEffect(() => () => stopSpeaking(), [playing?.slug]);
  useEffect(() => {
    muteSpeech(!!hidden);
    return () => muteSpeech(false);
  }, [hidden]);

  useEffect(() => {
    if (!selection) return;
    // An older client may still send "h5p"; that source is gone, so it falls back to the class activities.
    setSource(selection.source === "plugins" ? "plugins" : "class");
    setPlugin(selection.pluginId ? games.find((item) => item.slug === selection.pluginId) ?? null : null);
  }, [selection, games]);

  /** Only the teacher's closing or switching ends the shared game for everyone. */
  function leaveShared() {
    if (mode === "teacher" && share?.turn) share.stop();
  }

  function chooseSource(next: "class" | "plugins") {
    leaveShared(); setSource(next); setPlugin(null);
    onSelectionChange?.({ source: next });
  }

  function choosePlugin(next: LearningGame | null) {
    leaveShared(); setPlugin(next); setOwnState(null);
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
    // On the stage, wide screens keep the right-hand side free for the floating class video.
    <div className={cn("absolute z-20 flex flex-col overflow-hidden border-border p-4", stage ? "inset-0 bg-card lg:pr-[392px]" : "inset-3 rounded-2xl border bg-card/95 shadow-pop backdrop-blur animate-pop-in sm:inset-6")}>
      {/* A child only follows the teacher: no tabs or close button to get lost with. */}
      {!(share && mode === "student") && <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1">
          {(["class", "plugins"] as const).map((item) => (
            <button key={item} onClick={() => chooseSource(item)} className={cn("shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold capitalize", shownSource === item ? "bg-card text-primary shadow-soft" : "text-muted-foreground hover:text-foreground")}>
              {item === "class" ? "Class activities" : mode === "teacher" ? `Learning games (${games.length})` : "Learning games"}
            </button>
          ))}
        </div>
        <button onClick={() => { leaveShared(); onClose(); }} disabled={mode !== "teacher" && !!shared} aria-label="Close activity" className={cn("rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:hidden", stage ? "inline-flex shrink-0 items-center gap-1.5 border-2 px-4 py-2 text-sm font-bold text-foreground" : "p-1")}><X className="h-4 w-4" />{stage && "Back to class"}</button>
      </div>}

      <div className="min-h-0 flex-1 overflow-y-auto">
      {shownSource === "class" && <div className={cn(stage && "mx-auto max-w-3xl")}>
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
      </div>}

      {shownSource === "plugins" && (playing && state ? (
        <div className={cn(stage && "mx-auto max-w-3xl [@media(min-width:1700px)_and_(min-height:860px)]:[zoom:1.3]")}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {mode === "teacher" || !shared
              ? <button onClick={() => choosePlugin(null)} className="flex items-center gap-1 text-xs font-semibold text-primary"><ArrowLeft className="h-3.5 w-3.5" /> All learning games</button>
              : <span />}
            <button onClick={() => setGameMusicEnabled((value) => !value)} aria-pressed={gameMusicEnabled} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-semibold hover:bg-muted">{gameMusicEnabled ? <Music2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />}{gameMusicEnabled ? "Music on" : "Music off"}</button>
          </div>
          {share && mode === "teacher" && <TurnPicker share={share} state={state} />}
          {share && <TurnBanner share={share} mode={mode} />}
          {!share ? <ClassicGamePlayer key={playing.slug} game={playing} onComplete={onAllMatched} /> : <GamePlayer
            key={playing.slug}
            game={playing}
            state={state}
            onChange={shared ? share!.update : setOwnState}
            canPlay={!shared || mode === "teacher" || share!.myTurn}
            // In a shared game the star goes to the child who had the turn, not to everyone watching.
            onComplete={!shared || share!.myTurn ? onAllMatched : undefined}
          />}
        </div>
      ) : mode === "student" ? (
        // Only the teacher picks, so a child gets one clear message instead of a list they can't tap.
        <div role="status" className="flex h-full flex-col items-center justify-center gap-3 text-center">
          <Owl className="h-32 w-32 motion-safe:animate-bounce" />
          <p className="text-2xl font-extrabold">Get ready! 🎈</p>
          <p className="text-base font-semibold text-muted-foreground">Your teacher is choosing a game.</p>
        </div>
      ) : (
        <div>
          <div className="mb-4 flex items-start gap-3 rounded-2xl border bg-primary/5 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Gamepad2 className="h-5 w-5" /></span>
            <div><p className="text-sm font-bold">Present a learning game</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{share ? "Pick a game. It opens for everyone. Then let each child play their own, or give one child the turn while the others watch." : "Your pick opens for everyone in the meeting. Students hear the prompts and tap their answers, or move the abacus beads."}</p></div>
          </div>
          <label className="relative mb-3 block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search games, e.g. plurals or sounds" aria-label="Search learning games" className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" /></label>
          <div role="tablist" aria-label="Subject" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
            {(["All", ...subjects] as const).map((name) => <button key={name} role="tab" aria-selected={subject === name} onClick={() => setSubject(name)} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition", subject === name ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}>{name}{name !== "All" && <span className="ml-1 opacity-70">{games.filter((game) => game.category === name).length}</span>}</button>)}
          </div>
          {shown.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No games match. Try another subject or search.</p> : (
            <div className={cn("grid gap-3", stage ? "grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]")}>
              {shown.map((game) => (
                <button key={game.slug} onClick={() => mode === "teacher" ? choosePlugin(game) : undefined} disabled={mode !== "teacher"} className="group flex flex-col gap-3 rounded-2xl border bg-background p-4 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md disabled:cursor-default disabled:hover:translate-y-0 disabled:hover:border-border disabled:hover:shadow-none">
                  <span className="flex items-start justify-between gap-2"><span className={cn("grid h-12 w-12 place-items-center rounded-xl text-2xl", SUBJECT_STYLES[game.category].tile)} aria-hidden="true">{emojiOf(game)}</span><span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", SUBJECT_STYLES[game.category].chip)}>{game.category}</span></span>
                  <span><b className={cn("line-clamp-2 leading-snug", stage ? "text-base" : "text-sm")}>{game.title}</b><span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{game.skill || game.description}</span></span>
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
