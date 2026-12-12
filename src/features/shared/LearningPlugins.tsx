import { useEffect, useState } from "react";
import { ArrowLeft, AudioLines, BookOpen, Calculator, Cat, Check, Clock3, Gamepad2, Music2, Puzzle, RotateCcw, Sparkles, Star, Trophy, Volume2, VolumeX } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { apiEnabled } from "@/lib/api";
import { useSession } from "@/state/session";
import { bestVoice } from "@/lib/speech";
import { playCelebration, primeAudioUnlock, startGameMusic } from "@/lib/sounds";
import { listLearningGames } from "@/api/learningGames";
import { completeLearningGame, type GameCompletionResult } from "@/api/gamification";
import { BUILT_IN_GAMES, GAME_CATEGORIES, type GameCategory, type LearningGame } from "./learningGameCatalog";

const CATEGORY_STYLES: Record<GameCategory, { panel: string; icon: string; accent: string; button: string; Icon: typeof Cat }> = {
  Phonics: { panel: "from-white via-white to-sky-50", icon: "border-sky-200 bg-white text-sky-600", accent: "text-sky-700", button: "bg-sky-600 hover:bg-sky-700", Icon: AudioLines },
  Grammar: { panel: "from-white via-white to-violet-50", icon: "border-violet-200 bg-white text-violet-600", accent: "text-violet-700", button: "bg-violet-600 hover:bg-violet-700", Icon: Puzzle },
  English: { panel: "from-white via-white to-emerald-50", icon: "border-emerald-200 bg-white text-emerald-600", accent: "text-emerald-700", button: "bg-emerald-600 hover:bg-emerald-700", Icon: BookOpen },
  Abacus: { panel: "from-white via-white to-orange-50", icon: "border-orange-200 bg-white text-orange-600", accent: "text-orange-700", button: "bg-orange-600 hover:bg-orange-700", Icon: Calculator },
};
const previewOf = (game: LearningGame) => game.gameType === "abacus" ? ["●●●", String(game.content.targets?.[1] ?? 7), "●●"] : (game.content.rounds ?? []).slice(0, 3).map((item) => item.visual.length > 6 ? item.emoji || item.answer : item.visual);

type FinishHandler = (game: LearningGame, correct: number, total: number) => Promise<GameCompletionResult>;

/** The XP a family earns for a finished game; nothing is shown for staff, who play without a child. */
function RewardLine({ reward, enabled }: { reward: GameCompletionResult | "error" | null; enabled: boolean }) {
  if (!enabled) return null;
  if (reward === null) return <p className="mt-3 text-sm text-muted-foreground">Saving your XP…</p>;
  if (reward === "error") return <p className="mt-3 text-sm text-muted-foreground">Well played! Your XP could not be saved this time.</p>;
  if (reward.xpEarned > 0) return <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-100 px-4 py-2 text-sm font-black text-amber-800"><Star className="h-4 w-4 fill-amber-500 text-amber-500" /> +{reward.xpEarned} XP · {reward.totalXp} XP in total</p>;
  return <p className="mt-3 text-sm text-muted-foreground">You have reached today's game XP limit. Come back tomorrow for more!</p>;
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  const synthesizer = window.speechSynthesis;
  synthesizer.cancel();
  synthesizer.resume();
  window.setTimeout(() => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.voice = bestVoice(synthesizer.getVoices(), "en-IN", "", "female");
    utterance.rate = 0.9;
    utterance.pitch = 1.03;
    utterance.volume = 1;
    utterance.onerror = (event) => {
      if (event.error === "canceled" || event.error === "interrupted") return;
      const fallback = new SpeechSynthesisUtterance(text);
      fallback.lang = "en-US";
      fallback.rate = 0.9;
      fallback.pitch = 1.02;
      synthesizer.speak(fallback);
    };
    synthesizer.speak(utterance);
  }, 60);
}

function AbacusGame({ game, onExit, onFinish }: { game: LearningGame; onExit: () => void; onFinish?: FinishHandler }) {
  const [missed, setMissed] = useState<Set<number>>(new Set());
  const [reward, setReward] = useState<GameCompletionResult | "error" | null>(null);
  const TARGETS = (game.content.targets ?? []).map((n) => Math.min(10, Math.max(0, n)));
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [moved, setMoved] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState("");
  const [complete, setComplete] = useState(false);
  const target = TARGETS[round];

  function toggle(index: number) {
    setMoved((current) => { const next = new Set(current); if (next.has(index)) next.delete(index); else next.add(index); return next; });
    setFeedback("");
  }
  function check() {
    if (moved.size !== target) { setMissed((current) => new Set(current).add(round)); setFeedback(`You moved ${moved.size}. Try showing ${target}.`); speak(`Oops, not quite, dear. You moved ${moved.size} beads. Let us try ${target}.`); return; }
    setScore((value) => value + 1); setFeedback("Excellent counting!");
    speak("Wonderful counting! You found it.");
    if (round === TARGETS.length - 1) { playCelebration(); setComplete(true); if (onFinish) onFinish(game, TARGETS.length - missed.size, TARGETS.length).then(setReward).catch(() => setReward("error")); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setMoved(new Set()); setFeedback(""); }, 650);
  }
  function restart() { setRound(0); setScore(0); setMoved(new Set()); setFeedback(""); setComplete(false); setMissed(new Set()); setReward(null); }

  if (complete) return <section className="grid min-h-[520px] place-items-center rounded-[30px] border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-emerald-50 p-6 text-center shadow-sm"><div><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-amber-400 text-white shadow-xl"><Trophy className="h-10 w-10" /></span><h2 className="mt-5 text-3xl font-black">{game.title} complete!</h2><p className="mt-3 text-muted-foreground">You built {TARGETS.length - missed.size} of {TARGETS.length} numbers on the first try.</p><RewardLine reward={reward} enabled={!!onFinish} /><div className="mt-6 flex justify-center gap-3"><Button onClick={restart}><RotateCcw className="h-4 w-4" /> Play again</Button><Button variant="outline" onClick={onExit}><ArrowLeft className="h-4 w-4" /> Game centre</Button></div></div></section>;

  const beadColours = ["from-red-400 to-red-600", "from-orange-400 to-orange-600", "from-amber-400 to-amber-600", "from-emerald-400 to-emerald-600", "from-sky-400 to-sky-600"];
  return (
    <section className="overflow-hidden rounded-[30px] border border-orange-200 bg-gradient-to-br from-amber-50 via-white to-emerald-50 shadow-sm">
      <header className="flex items-center justify-between border-b border-orange-100 bg-white/80 px-5 py-4 sm:px-7">
        <button onClick={onExit} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground"><ArrowLeft className="h-4 w-4" /> All games</button>
        <div className="flex items-center gap-3"><b>Round {round + 1}/{TARGETS.length}</b><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-black text-amber-800"><Star className="h-4 w-4 fill-amber-500 text-amber-500" /> {score}</span></div>
      </header>
      <div className="mx-auto max-w-3xl p-5 py-10 text-center sm:p-10">
        <p className="text-xs font-black uppercase tracking-[.15em] text-orange-700">Number sense</p>
        <h2 className="mt-2 text-3xl font-black">Move {target} beads</h2>
        <button onClick={() => speak(`Move ${target} beads`)} className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-600 px-5 py-3 text-sm font-black text-white"><Volume2 className="h-4 w-4" /> Hear number</button>
        <p className="mt-5 text-xs font-bold text-amber-900">Use the highlighted top row</p>
        <div className="mx-auto mt-3 max-w-2xl rounded-[24px] border-[12px] border-[#8B4513] bg-[#F8E7BF] px-4 py-5 shadow-[inset_0_0_0_3px_#C77B30,0_18px_35px_-20px_rgba(91,45,10,.65)] sm:px-7">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className={`relative my-2 h-11 rounded-lg ${row === 0 ? "bg-amber-100/80 ring-2 ring-amber-400" : ""}`}>
              <span aria-hidden="true" className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#9A4F17] shadow-inner" />
              <div className="relative flex h-full items-center gap-1.5 px-2 sm:gap-2">
                {Array.from({ length: 10 }, (_, index) => row === 0 ? (
                  <button key={index} onClick={() => toggle(index)} aria-label={`Bead ${index + 1}`} aria-pressed={moved.has(index)} className={`relative z-10 h-9 w-7 shrink-0 rounded-[45%] bg-gradient-to-r ${beadColours[row]} shadow-[inset_-3px_-3px_4px_rgba(0,0,0,.16),inset_3px_3px_4px_rgba(255,255,255,.3),0_2px_3px_rgba(0,0,0,.2)] transition-transform duration-300 sm:h-10 sm:w-9 ${moved.has(index) ? "translate-x-5 sm:translate-x-8" : ""}`} />
                ) : <span key={index} aria-hidden="true" className={`relative z-10 h-8 w-6 shrink-0 rounded-[45%] bg-gradient-to-r ${beadColours[row]} shadow-[inset_-2px_-2px_3px_rgba(0,0,0,.16),inset_2px_2px_3px_rgba(255,255,255,.3),0_2px_3px_rgba(0,0,0,.18)] sm:h-9 sm:w-8`} />)}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-5 text-lg font-black">Moved: {moved.size} of {target}</p>
        <Button size="lg" className="mt-4" onClick={check}>Check answer</Button>
        <p role="status" className={`mt-4 min-h-6 text-sm font-bold ${feedback.startsWith("Excellent") ? "text-emerald-700" : "text-orange-700"}`}>{feedback}</p>
      </div>
    </section>
  );
}

function ChoiceGame({ game, onExit, onFinish }: { game: LearningGame; onExit: () => void; onFinish?: FinishHandler }) {
  const [missed, setMissed] = useState<Set<number>>(new Set());
  const [reward, setReward] = useState<GameCompletionResult | "error" | null>(null);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [complete, setComplete] = useState(false);
  const rounds = game.content.rounds ?? [];
  const item = rounds[round];
  const definition = game;
  const restart = () => { setRound(0); setScore(0); setFeedback(""); setComplete(false); setMissed(new Set()); setReward(null); };

  function choose(choice: string) {
    if (choice.toLowerCase() !== item.answer.toLowerCase()) {
      setMissed((current) => new Set(current).add(round));
      setFeedback("Almost! Listen carefully and try again.");
      speak(`Oops, not that one, dear. Listen again. ${item.speech || item.visual}`);
      return;
    }
    setScore((value) => value + 1);
    setFeedback("Great work! That is correct.");
    speak("Wonderful! You found it.");
    if (round === rounds.length - 1) { playCelebration(); setComplete(true); if (onFinish) onFinish(game, rounds.length - missed.size, rounds.length).then(setReward).catch(() => setReward("error")); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setFeedback(""); }, 650);
  }

  if (complete) return <section className="grid min-h-[520px] place-items-center rounded-[30px] border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-emerald-50 p-6 text-center shadow-sm"><div><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-amber-400 text-white shadow-xl"><Trophy className="h-10 w-10" /></span><p className="mt-6 text-xs font-black uppercase tracking-[.16em] text-amber-700">Five-star finish</p><h2 className="mt-2 text-3xl font-black tracking-tight">{definition.title} complete!</h2><p className="mt-3 text-muted-foreground">You got {rounds.length - missed.size} of {rounds.length} right first time.</p><RewardLine reward={reward} enabled={!!onFinish} /><div className="mt-6 flex flex-wrap justify-center gap-3"><Button onClick={restart}><RotateCcw className="h-4 w-4" /> Play again</Button><Button variant="outline" onClick={onExit}><ArrowLeft className="h-4 w-4" /> Game centre</Button></div></div></section>;

  const prompt = item.prompt;
  const visual = item.visual;
  const spoken = item.speech || `${item.prompt} ${item.visual}`;

  return <section className="overflow-hidden rounded-[30px] border border-orange-200 bg-gradient-to-br from-[#FFF9F0] via-white to-[#F3FBF5] shadow-sm"><header className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 bg-white/80 px-5 py-4 sm:px-7"><button onClick={onExit} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> All games</button><div className="flex items-center gap-3"><span className="text-sm font-black">Round {round + 1}/{rounds.length}</span><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-black text-amber-800"><Star className="h-4 w-4 fill-amber-500 text-amber-500" /> {score}</span></div></header><div className="mx-auto max-w-2xl px-5 py-10 text-center sm:px-8 sm:py-14"><p className="text-xs font-black uppercase tracking-[.15em] text-orange-700">{definition.skill}</p><h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{prompt}</h2><div className="mx-auto mt-7 grid min-h-40 max-w-xs place-items-center rounded-[30px] border border-orange-100 bg-white p-5 shadow-sm">{game.slug === "rhymes" ? <div className="relative h-20 w-28" aria-label={`${item.visual} dancing with music`}><span className="game-cat-dance absolute bottom-0 left-7 text-6xl">{item.emoji}</span><Music2 className="game-music-note game-music-note-one absolute right-1 top-0 h-6 w-6 text-violet-500" /><Music2 className="game-music-note game-music-note-two absolute left-0 top-4 h-5 w-5 text-fuchsia-500" /></div> : <span className="text-6xl">{item.emoji}</span>}<strong className="mt-3 text-3xl tracking-wide">{visual}</strong></div><button onClick={() => speak(spoken)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-600 px-5 text-sm font-black text-white shadow-md hover:bg-orange-700"><Volume2 className="h-4 w-4" /> Listen</button><div className="mt-7 flex flex-wrap justify-center gap-3">{item.choices.map((choice) => <button key={choice} onClick={() => choose(choice)} className="min-h-16 min-w-20 rounded-2xl border-2 border-orange-100 bg-white px-5 text-xl font-black shadow-sm transition hover:-translate-y-1 hover:border-orange-500 hover:bg-orange-50">{choice}</button>)}</div><p role="status" aria-live="polite" className={`mt-5 min-h-6 text-sm font-bold ${feedback.startsWith("Great") ? "text-emerald-700" : "text-orange-700"}`}>{feedback}</p></div></section>;
}

function PlayGame({ game, onExit, onFinish }: { game: LearningGame; onExit: () => void; onFinish?: FinishHandler }) {
  return game.gameType === "abacus" ? <AbacusGame game={game} onExit={onExit} onFinish={onFinish} /> : <ChoiceGame game={game} onExit={onExit} onFinish={onFinish} />;
}

/** Staff play from the admin and teacher portals; a family plays from the student view, where each game earns XP for the selected child. */
export default function LearningPlugins({ family = false }: { family?: boolean }) {
  const { hasPermission, children: familyChildren, activeChildId } = useSession();
  const childId = (familyChildren.find((child) => child.id === activeChildId) ?? familyChildren[0])?.id;
  const onFinish: FinishHandler | undefined = family && apiEnabled() && childId ? (played, correct, total) => completeLearningGame(childId, played.slug, played.title, correct, total) : undefined;
  const [catalog, setCatalog] = useState<LearningGame[]>(BUILT_IN_GAMES);
  // Subjects this academy's plan includes; the platform can switch any of them off per academy.
  const [subjects, setSubjects] = useState<GameCategory[]>(GAME_CATEGORIES);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [category, setCategory] = useState<GameCategory | "All">("All");
  useEffect(() => {
    if (!apiEnabled()) return;
    let live = true;
    // The platform's catalogue wins once it has games; until then the built-in starter set is played.
    listLearningGames().then((result) => { if (!live) return; setSubjects(result.subjects); if (result.games.length > 0) setCatalog(result.games); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const activeGame = catalog.find((item) => item.slug === activeSlug && subjects.includes(item.category)) ?? null;
  const playable = catalog.filter((item) => subjects.includes(item.category));
  const featured = playable.find((item) => item.slug === "sounds") ?? playable[0];
  const subjectText = subjects.length === 0 ? "learning" : subjects.map((name) => name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1");
  const visibleGames = playable.filter((item) => category === "All" || item.category === category);
  const roundCount = visibleGames.reduce((sum, item) => sum + (item.gameType === "abacus" ? item.content.targets?.length ?? 0 : item.content.rounds?.length ?? 0), 0);
  const [musicEnabled, setMusicEnabled] = useState(true);
  useEffect(() => primeAudioUnlock(), []);
  useEffect(() => {
    if (!activeSlug || !musicEnabled) return;
    return startGameMusic();
  }, [activeSlug, musicEnabled]);
  if (!family && apiEnabled() && !hasPermission("LearningPlugins", "View")) return <div className="rounded-2xl border bg-card p-8"><h1 className="text-xl font-semibold">Learning Game Centre</h1><p className="mt-2 text-sm text-muted-foreground">You do not have permission to open learning games. Ask an administrator to grant Learning Games view access in Roles &amp; Permissions.</p></div>;

  return <div><PageHeader eyebrow="Interactive learning" title="Learning Game Centre" description={`Teacher-guided ${subjectText} games. Choose a game and play it directly with your learner.`} />{activeGame ? <><div className="mb-3 flex justify-end"><button onClick={() => setMusicEnabled((value) => !value)} aria-pressed={musicEnabled} className="inline-flex min-h-10 items-center gap-2 rounded-full border bg-card px-4 text-xs font-bold shadow-sm hover:bg-muted">{musicEnabled ? <Music2 className="h-4 w-4 text-violet-600" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}{musicEnabled ? "Background music on" : "Background music off"}</button></div><PlayGame key={activeGame.slug} game={activeGame} onExit={() => setActiveSlug(null)} onFinish={onFinish} /></> : <>
    <section className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8"><div className="grid gap-8 lg:grid-cols-[1fr_.9fr] lg:items-center"><div><p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[.12em] text-orange-700"><Sparkles className="h-4 w-4" /> Learn through play</p><h2 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">{subjects.includes("Phonics") ? <>Every sound is a <span className="text-orange-600">new superpower.</span></> : <>Every lesson is a <span className="text-orange-600">new adventure.</span></>}</h2><p className="mt-4 max-w-xl leading-7 text-muted-foreground">Short, focused games give children immediate audio guidance, gentle retry feedback and a clear finish, without distracting menus or advertisements.</p><Button size="lg" className="mt-6 bg-orange-600 font-semibold hover:bg-orange-700" disabled={!featured} onClick={() => setActiveSlug(featured?.slug ?? null)}><Gamepad2 className="h-5 w-5" /> Play {featured?.title ?? "a game"}</Button></div><div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/40 p-4"><div className="col-span-2 flex items-center gap-3 rounded-lg bg-orange-600 p-4 text-white"><Volume2 className="h-6 w-6 shrink-0" /><div><p className="text-sm font-semibold">Listen, choose and learn</p><p className="text-xs text-orange-100">Clear spoken prompts with instant feedback</p></div></div>{["☀️ S", "🌙 M", "🐟 F", "🍎 A"].map((item) => <div key={item} className="grid min-h-20 place-items-center rounded-lg border border-border bg-card text-2xl font-bold">{item}</div>)}</div></div></section>
    <section className="mt-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-black uppercase tracking-[.14em] text-orange-700">Choose an activity</p><h2 className="mt-1 text-2xl font-black tracking-tight">Ready-to-play learning games</h2><p className="mt-1 text-sm text-muted-foreground">Friendly audio, large touch targets and no distracting advertisements.</p></div>
        <div className="flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full border bg-card px-3 py-2">{visibleGames.length} games · {roundCount} rounds</span><button onClick={() => speak("Hello! Choose a learning game, and let us play together.")} className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-2 text-orange-800 hover:bg-orange-100"><Volume2 className="h-3.5 w-3.5" /> Preview friendly voice</button></div>
      </div>
      <div role="tablist" aria-label="Game subject" className="mb-5 flex flex-wrap gap-2">{(["All", ...subjects] as const).map((name) => <button key={name} role="tab" aria-selected={category === name} onClick={() => setCategory(name)} className={`rounded-full border px-4 py-2 text-xs font-bold transition ${category === name ? "border-orange-600 bg-orange-600 text-white" : "bg-card text-muted-foreground hover:bg-muted"}`}>{name}</button>)}</div>
      {visibleGames.length === 0 && <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">No learning games are included in your plan yet. Ask the Meet to Manage team to switch on a subject for your academy.</p>}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {visibleGames.map((game, index) => {
          const style = CATEGORY_STYLES[game.category];
          const Icon = style.Icon;
          return <article key={game.slug} className="group relative flex min-h-[390px] flex-col overflow-hidden rounded-[28px] border border-border/80 bg-card shadow-[0_12px_35px_-28px_rgba(15,23,42,.5)] transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-30px_rgba(15,23,42,.55)]">
            <div className={`relative h-36 overflow-hidden bg-gradient-to-br ${style.panel} p-5`}>
              <span className="absolute right-4 top-4 rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-black text-slate-500 shadow-sm backdrop-blur">0{index + 1}</span>
              {game.slug === "rhymes" ? <div className="relative h-20 w-24" aria-label="Animated cat dancing to music"><span className={`game-cat-dance absolute bottom-0 left-3 grid h-14 w-14 place-items-center rounded-2xl border ${style.icon} shadow-md`}><Cat className="h-8 w-8" /></span><Music2 className="game-music-note game-music-note-one absolute right-2 top-1 h-5 w-5 text-violet-500" /><Music2 className="game-music-note game-music-note-two absolute right-0 top-9 h-4 w-4 text-fuchsia-500" /></div> : <span className={`grid h-14 w-14 place-items-center rounded-2xl border ${style.icon} shadow-md transition duration-300 group-hover:-rotate-3 group-hover:scale-105`}><Icon className="h-8 w-8" /></span>}
              <div className="absolute bottom-4 right-4 flex items-end gap-1.5">{previewOf(game).map((item, itemIndex) => <span key={`${itemIndex}-${item}`} className={`grid min-h-9 min-w-9 place-items-center rounded-xl border border-white/80 bg-white/85 px-2 text-xs font-black ${style.accent} shadow-sm backdrop-blur ${itemIndex === 1 ? "-translate-y-2" : ""}`}>{item}</span>)}</div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <p className={`text-[10px] font-black uppercase tracking-[.14em] ${style.accent}`}>{game.skill}</p>
              <h3 className="mt-2 text-xl font-black tracking-[-.025em]">{game.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{game.description}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-muted-foreground"><span className="rounded-full bg-muted px-2.5 py-1">{game.ageLabel}</span><span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1"><Clock3 className="h-3 w-3" />{game.durationLabel}</span></div>
              <button onClick={() => setActiveSlug(game.slug)} className={`mt-auto flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black text-white shadow-md transition ${style.button}`}><Gamepad2 className="h-4 w-4" /> Play {game.title}</button>
            </div>
          </article>;
        })}
      </div>
    </section>
    <section className="mt-8 grid gap-4 rounded-[26px] border bg-card p-6 sm:grid-cols-3"><div><Check className="h-5 w-5 text-emerald-600" /><p className="mt-2 font-black">Teacher guided</p><p className="mt-1 text-sm text-muted-foreground">Use in class, screen share or one-to-one practice.</p></div><div><Volume2 className="h-5 w-5 text-orange-600" /><p className="mt-2 font-black">Audio supported</p><p className="mt-1 text-sm text-muted-foreground">Learners can replay each spoken prompt.</p></div><div><Star className="h-5 w-5 text-amber-500" /><p className="mt-2 font-black">Positive feedback</p><p className="mt-1 text-sm text-muted-foreground">Gentle retries and a clear five-round goal.</p></div></section>
  </>}</div>;
}
