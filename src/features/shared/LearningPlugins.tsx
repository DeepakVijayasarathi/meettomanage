import { useEffect, useState } from "react";
import { ArrowLeft, AudioLines, Calculator, Cat, Check, Clock3, Gamepad2, Music2, Puzzle, RotateCcw, Sparkles, Star, Trophy, Volume2, VolumeX } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { apiEnabled } from "@/lib/api";
import { useSession } from "@/state/session";
import { bestVoice } from "@/lib/speech";
import { playCelebration, primeAudioUnlock, startGameMusic } from "@/lib/sounds";

type GameId = "sounds" | "builder" | "rhymes" | "abacus";

const GAMES = [
  { id: "sounds" as const, title: "Beginning Sound Hero", description: "Listen to a word and choose its first sound.", icon: AudioLines, age: "Ages 4–7", duration: "3–5 min", skill: "Sound recognition" },
  { id: "builder" as const, title: "Build the Word", description: "Find the missing first letter to complete each word.", icon: Puzzle, age: "Ages 5–8", duration: "4–6 min", skill: "Letter–sound mapping" },
  { id: "rhymes" as const, title: "Rhyme Time", description: "Hear the target word and find the word that rhymes.", icon: Cat, age: "Ages 5–8", duration: "4–6 min", skill: "Phonological awareness" },
  { id: "abacus" as const, title: "Abacus Number Builder", description: "Move beads to build the number shown in each round.", icon: Calculator, age: "Ages 5–9", duration: "4–6 min", skill: "Number sense" },
];

const GAME_STYLES = [
  { panel: "from-white via-white to-sky-50", icon: "border-sky-200 bg-white text-sky-600", accent: "text-sky-700", button: "bg-sky-600 hover:bg-sky-700", preview: ["S", "M", "F"] },
  { panel: "from-white via-white to-emerald-50", icon: "border-emerald-200 bg-white text-emerald-600", accent: "text-emerald-700", button: "bg-emerald-600 hover:bg-emerald-700", preview: ["_at", "_og", "_en"] },
  { panel: "from-white via-white to-violet-50", icon: "border-violet-200 bg-white text-violet-600", accent: "text-violet-700", button: "bg-violet-600 hover:bg-violet-700", preview: ["cat", "hat", "♪"] },
  { panel: "from-white via-white to-orange-50", icon: "border-orange-200 bg-white text-orange-600", accent: "text-orange-700", button: "bg-orange-600 hover:bg-orange-700", preview: ["●●●", "7", "●●"] },
];

const SOUND_ROUNDS = [
  { word: "sun", emoji: "☀️", answer: "S", choices: ["S", "M", "F"], speech: "Sun starts with the sss sound" },
  { word: "moon", emoji: "🌙", answer: "M", choices: ["N", "M", "B"], speech: "Moon starts with the mmm sound" },
  { word: "fish", emoji: "🐟", answer: "F", choices: ["V", "T", "F"], speech: "Fish starts with the fff sound" },
  { word: "ball", emoji: "⚽", answer: "B", choices: ["D", "B", "P"], speech: "Ball starts with the buh sound" },
  { word: "apple", emoji: "🍎", answer: "A", choices: ["E", "O", "A"], speech: "Apple starts with the short a sound" },
];

const BUILD_ROUNDS = [
  { word: "cat", display: "_at", emoji: "🐱", answer: "C", choices: ["C", "B", "H"] },
  { word: "dog", display: "_og", emoji: "🐶", answer: "D", choices: ["T", "D", "G"] },
  { word: "hen", display: "_en", emoji: "🐔", answer: "H", choices: ["M", "F", "H"] },
  { word: "pig", display: "_ig", emoji: "🐷", answer: "P", choices: ["P", "B", "R"] },
  { word: "van", display: "_an", emoji: "🚐", answer: "V", choices: ["W", "V", "F"] },
];

const RHYME_ROUNDS = [
  { word: "cat", emoji: "🐱", answer: "hat", choices: ["sun", "hat", "dog"] },
  { word: "log", emoji: "🪵", answer: "frog", choices: ["frog", "fish", "cake"] },
  { word: "bee", emoji: "🐝", answer: "tree", choices: ["moon", "tree", "book"] },
  { word: "star", emoji: "⭐", answer: "car", choices: ["cup", "car", "pen"] },
  { word: "cake", emoji: "🍰", answer: "snake", choices: ["snake", "ship", "ball"] },
];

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

function AbacusGame({ onExit }: { onExit: () => void }) {
  const TARGETS = [3, 7, 5, 9, 4];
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
    if (moved.size !== target) { setFeedback(`You moved ${moved.size}. Try showing ${target}.`); speak(`Oops, not quite, dear. You moved ${moved.size} beads. Let us try ${target}.`); return; }
    setScore((value) => value + 1); setFeedback("Excellent counting!");
    speak("Wonderful counting! You found it.");
    if (round === TARGETS.length - 1) { playCelebration(); setComplete(true); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setMoved(new Set()); setFeedback(""); }, 650);
  }
  function restart() { setRound(0); setScore(0); setMoved(new Set()); setFeedback(""); setComplete(false); }

  if (complete) return <section className="grid min-h-[520px] place-items-center rounded-[30px] border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-emerald-50 p-6 text-center shadow-sm"><div><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-amber-400 text-white shadow-xl"><Trophy className="h-10 w-10" /></span><h2 className="mt-5 text-3xl font-black">Abacus Number Builder complete!</h2><p className="mt-3 text-muted-foreground">Five numbers built correctly.</p><div className="mt-6 flex justify-center gap-3"><Button onClick={restart}><RotateCcw className="h-4 w-4" /> Play again</Button><Button variant="outline" onClick={onExit}><ArrowLeft className="h-4 w-4" /> Game centre</Button></div></div></section>;

  const beadColours = ["from-red-400 to-red-600", "from-orange-400 to-orange-600", "from-amber-400 to-amber-600", "from-emerald-400 to-emerald-600", "from-sky-400 to-sky-600"];
  return (
    <section className="overflow-hidden rounded-[30px] border border-orange-200 bg-gradient-to-br from-amber-50 via-white to-emerald-50 shadow-sm">
      <header className="flex items-center justify-between border-b border-orange-100 bg-white/80 px-5 py-4 sm:px-7">
        <button onClick={onExit} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground"><ArrowLeft className="h-4 w-4" /> All games</button>
        <div className="flex items-center gap-3"><b>Round {round + 1}/5</b><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-black text-amber-800"><Star className="h-4 w-4 fill-amber-500 text-amber-500" /> {score}</span></div>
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

function WordGame({ game, onExit }: { game: Exclude<GameId, "abacus">; onExit: () => void }) {
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [complete, setComplete] = useState(false);
  const definition = GAMES.find((item) => item.id === game)!;
  const rounds: Array<{ word: string; emoji: string; answer: string; choices: string[]; speech?: string; display?: string }> = game === "sounds" ? SOUND_ROUNDS : game === "builder" ? BUILD_ROUNDS : RHYME_ROUNDS;
  const item = rounds[round];
  const restart = () => { setRound(0); setScore(0); setFeedback(""); setComplete(false); };

  function choose(choice: string) {
    if (choice.toLowerCase() !== item.answer.toLowerCase()) {
      setFeedback("Almost! Listen carefully and try again.");
      speak(`Oops, not that one, dear. Listen again. ${game === "rhymes" ? `${item.word}. Which word rhymes with ${item.word}?` : item.word}`);
      return;
    }
    setScore((value) => value + 1);
    setFeedback("Great work! That is correct.");
    speak("Wonderful! You found it.");
    if (round === rounds.length - 1) { playCelebration(); setComplete(true); return; }
    window.setTimeout(() => { setRound((value) => value + 1); setFeedback(""); }, 650);
  }

  if (complete) return <section className="grid min-h-[520px] place-items-center rounded-[30px] border border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-emerald-50 p-6 text-center shadow-sm"><div><span className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-amber-400 text-white shadow-xl"><Trophy className="h-10 w-10" /></span><p className="mt-6 text-xs font-black uppercase tracking-[.16em] text-amber-700">Five-star finish</p><h2 className="mt-2 text-3xl font-black tracking-tight">{definition.title} complete!</h2><p className="mt-3 text-muted-foreground">You answered all {rounds.length} rounds correctly.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Button onClick={restart}><RotateCcw className="h-4 w-4" /> Play again</Button><Button variant="outline" onClick={onExit}><ArrowLeft className="h-4 w-4" /> Game centre</Button></div></div></section>;

  const prompt = game === "sounds" ? "Which letter makes the first sound?" : game === "builder" ? "Which letter completes the word?" : `Which word rhymes with “${item.word}”?`;
  const visual = game === "builder" && item.display ? item.display : item.word;
  const spoken = game === "sounds" && item.speech ? item.speech : game === "rhymes" ? `${item.word}. Find the word that rhymes with ${item.word}.` : item.word;

  return <section className="overflow-hidden rounded-[30px] border border-orange-200 bg-gradient-to-br from-[#FFF9F0] via-white to-[#F3FBF5] shadow-sm"><header className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 bg-white/80 px-5 py-4 sm:px-7"><button onClick={onExit} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> All games</button><div className="flex items-center gap-3"><span className="text-sm font-black">Round {round + 1}/{rounds.length}</span><span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-black text-amber-800"><Star className="h-4 w-4 fill-amber-500 text-amber-500" /> {score}</span></div></header><div className="mx-auto max-w-2xl px-5 py-10 text-center sm:px-8 sm:py-14"><p className="text-xs font-black uppercase tracking-[.15em] text-orange-700">{definition.skill}</p><h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">{prompt}</h2><div className="mx-auto mt-7 grid min-h-40 max-w-xs place-items-center rounded-[30px] border border-orange-100 bg-white p-5 shadow-sm">{game === "rhymes" ? <div className="relative h-20 w-28" aria-label={`${item.word} dancing with music`}><span className="game-cat-dance absolute bottom-0 left-7 text-6xl">{item.emoji}</span><Music2 className="game-music-note game-music-note-one absolute right-1 top-0 h-6 w-6 text-violet-500" /><Music2 className="game-music-note game-music-note-two absolute left-0 top-4 h-5 w-5 text-fuchsia-500" /></div> : <span className="text-6xl">{item.emoji}</span>}<strong className="mt-3 text-3xl capitalize tracking-wide">{visual}</strong></div><button onClick={() => speak(spoken)} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-600 px-5 text-sm font-black text-white shadow-md hover:bg-orange-700"><Volume2 className="h-4 w-4" /> Listen</button><div className="mt-7 flex flex-wrap justify-center gap-3">{item.choices.map((choice) => <button key={choice} onClick={() => choose(choice)} className="min-h-16 min-w-20 rounded-2xl border-2 border-orange-100 bg-white px-5 text-xl font-black capitalize shadow-sm transition hover:-translate-y-1 hover:border-orange-500 hover:bg-orange-50">{choice}</button>)}</div><p role="status" aria-live="polite" className={`mt-5 min-h-6 text-sm font-bold ${feedback.startsWith("Great") ? "text-emerald-700" : "text-orange-700"}`}>{feedback}</p></div></section>;
}

function PlayGame({ game, onExit }: { game: GameId; onExit: () => void }) {
  return game === "abacus" ? <AbacusGame onExit={onExit} /> : <WordGame game={game} onExit={onExit} />;
}

export default function LearningPlugins() {
  const { hasPermission } = useSession();
  const [activeGame, setActiveGame] = useState<GameId | null>(null);
  const [musicEnabled, setMusicEnabled] = useState(true);
  useEffect(() => primeAudioUnlock(), []);
  useEffect(() => {
    if (!activeGame || !musicEnabled) return;
    return startGameMusic();
  }, [activeGame, musicEnabled]);
  if (apiEnabled() && !hasPermission("LearningPlugins", "View")) return <div className="rounded-2xl border bg-card p-8"><h1 className="text-xl font-semibold">Learning Game Centre</h1><p className="mt-2 text-sm text-muted-foreground">You do not have permission to open learning games. Ask an administrator to grant Learning Games view access in Roles &amp; Permissions.</p></div>;

  return <div><PageHeader eyebrow="Interactive learning" title="Learning Game Centre" description="Teacher-guided phonics and abacus games for sounds, words, rhymes and number sense. Choose a game and play it directly with your learner." />{activeGame ? <><div className="mb-3 flex justify-end"><button onClick={() => setMusicEnabled((value) => !value)} aria-pressed={musicEnabled} className="inline-flex min-h-10 items-center gap-2 rounded-full border bg-card px-4 text-xs font-bold shadow-sm hover:bg-muted">{musicEnabled ? <Music2 className="h-4 w-4 text-violet-600" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}{musicEnabled ? "Background music on" : "Background music off"}</button></div><PlayGame key={activeGame} game={activeGame} onExit={() => setActiveGame(null)} /></> : <>
    <section className="relative overflow-hidden rounded-[30px] border border-orange-200 bg-gradient-to-br from-[#FFF7E8] via-[#FFF0E4] to-[#EFFAF2] p-6 shadow-sm sm:p-9"><div aria-hidden="true" className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange-200/50 blur-3xl" /><div className="relative grid gap-8 lg:grid-cols-[1fr_.9fr] lg:items-center"><div><span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-black uppercase tracking-[.13em] text-orange-700 shadow-sm"><Sparkles className="h-4 w-4" /> Learn through play</span><h2 className="mt-5 text-4xl font-black leading-[1.02] tracking-[-.045em] text-slate-900 sm:text-5xl">Every sound is a<br /><span className="text-orange-600">new superpower.</span></h2><p className="mt-5 max-w-xl leading-7 text-slate-600">Short, focused games give children immediate audio guidance, gentle retry feedback and a clear finish—without distracting menus or advertisements.</p><Button size="lg" className="mt-7 bg-slate-900 font-black hover:bg-orange-700" onClick={() => setActiveGame("sounds")}><Gamepad2 className="h-5 w-5" /> Play Beginning Sound Hero</Button></div><div className="grid grid-cols-2 gap-3 rounded-[28px] border border-white/80 bg-white/65 p-4 shadow-xl backdrop-blur"><div className="col-span-2 rounded-2xl bg-orange-600 p-5 text-white"><Volume2 className="h-7 w-7" /><p className="mt-4 text-sm font-bold">Listen, choose and learn</p><p className="mt-1 text-xs text-orange-100">Clear spoken prompts with instant feedback</p></div>{["☀️ S", "🌙 M", "🐟 F", "🍎 A"].map((item) => <div key={item} className="grid min-h-24 place-items-center rounded-2xl border border-orange-100 bg-white text-2xl font-black shadow-sm">{item}</div>)}</div></div></section>
    <section className="mt-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-black uppercase tracking-[.14em] text-orange-700">Choose an activity</p><h2 className="mt-1 text-2xl font-black tracking-tight">Ready-to-play learning games</h2><p className="mt-1 text-sm text-muted-foreground">Friendly audio, large touch targets and no distracting advertisements.</p></div>
        <div className="flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full border bg-card px-3 py-2">4 games · 20 rounds</span><button onClick={() => speak("Hello! Choose a learning game, and let us play together.")} className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-2 text-orange-800 hover:bg-orange-100"><Volume2 className="h-3.5 w-3.5" /> Preview friendly voice</button></div>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {GAMES.map((game, index) => {
          const style = GAME_STYLES[index];
          const Icon = game.icon;
          return <article key={game.id} className="group relative flex min-h-[390px] flex-col overflow-hidden rounded-[28px] border border-border/80 bg-card shadow-[0_12px_35px_-28px_rgba(15,23,42,.5)] transition duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-30px_rgba(15,23,42,.55)]">
            <div className={`relative h-36 overflow-hidden bg-gradient-to-br ${style.panel} p-5`}>
              <span className="absolute right-4 top-4 rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-black text-slate-500 shadow-sm backdrop-blur">0{index + 1}</span>
              {game.id === "rhymes" ? <div className="relative h-20 w-24" aria-label="Animated cat dancing to music"><span className={`game-cat-dance absolute bottom-0 left-3 grid h-14 w-14 place-items-center rounded-2xl border ${style.icon} shadow-md`}><Cat className="h-8 w-8" /></span><Music2 className="game-music-note game-music-note-one absolute right-2 top-1 h-5 w-5 text-violet-500" /><Music2 className="game-music-note game-music-note-two absolute right-0 top-9 h-4 w-4 text-fuchsia-500" /></div> : <span className={`grid h-14 w-14 place-items-center rounded-2xl border ${style.icon} shadow-md transition duration-300 group-hover:-rotate-3 group-hover:scale-105`}><Icon className="h-8 w-8" /></span>}
              <div className="absolute bottom-4 right-4 flex items-end gap-1.5">{style.preview.map((item, itemIndex) => <span key={item} className={`grid min-h-9 min-w-9 place-items-center rounded-xl border border-white/80 bg-white/85 px-2 text-xs font-black ${style.accent} shadow-sm backdrop-blur ${itemIndex === 1 ? "-translate-y-2" : ""}`}>{item}</span>)}</div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <p className={`text-[10px] font-black uppercase tracking-[.14em] ${style.accent}`}>{game.skill}</p>
              <h3 className="mt-2 text-xl font-black tracking-[-.025em]">{game.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{game.description}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-muted-foreground"><span className="rounded-full bg-muted px-2.5 py-1">{game.age}</span><span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1"><Clock3 className="h-3 w-3" />{game.duration}</span></div>
              <button onClick={() => setActiveGame(game.id)} className={`mt-auto flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black text-white shadow-md transition ${style.button}`}><Gamepad2 className="h-4 w-4" /> Play {game.title}</button>
            </div>
          </article>;
        })}
      </div>
    </section>
    <section className="mt-8 grid gap-4 rounded-[26px] border bg-card p-6 sm:grid-cols-3"><div><Check className="h-5 w-5 text-emerald-600" /><p className="mt-2 font-black">Teacher guided</p><p className="mt-1 text-sm text-muted-foreground">Use in class, screen share or one-to-one practice.</p></div><div><Volume2 className="h-5 w-5 text-orange-600" /><p className="mt-2 font-black">Audio supported</p><p className="mt-1 text-sm text-muted-foreground">Learners can replay each spoken prompt.</p></div><div><Star className="h-5 w-5 text-amber-500" /><p className="mt-2 font-black">Positive feedback</p><p className="mt-1 text-sm text-muted-foreground">Gentle retries and a clear five-round goal.</p></div></section>
  </>}</div>;
}
