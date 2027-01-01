import { useEffect, useRef, useState } from "react";
import { PartyPopper, Star, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LearningGame } from "@/features/shared/learningGameCatalog";
import { playCelebration } from "@/lib/sounds";
import { say } from "./KidsGame";

/* The game screens for an academy that doesn't have "Give turn" switched on. */

export function ClassicGamePlayer({ game, onComplete }: { game: LearningGame; onComplete?: () => void }) {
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

export function Complete({ message }: { message: string }) {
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
