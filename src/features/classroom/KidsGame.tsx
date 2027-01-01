import { useEffect, useRef } from "react";
import { ArrowRight, Check, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LearningGame } from "@/features/shared/learningGameCatalog";
import { bestVoice } from "@/lib/speech";
import { playCelebration } from "@/lib/sounds";
import { checkBeads, chooseAnswer, nextRound, targetsOf, toggleBead, totalRounds, type GameShare, type GameState } from "./gameTurn";

/*
 * The learning games as a young child sees them: Ollie the owl says what to do out loud, every
 * target is big, a wrong try is gentle, and after two of them the right answer glows.
 * The player holds no state of its own, so a shared game looks the same on every screen.
 */

let waiting: number | undefined;
let muted = false;

/** Cuts off whatever is being read out, including a line that has not started yet. */
export function stopSpeaking() {
  window.clearTimeout(waiting);
  window.speechSynthesis?.cancel();
}

/** While muted, nothing new is read out: for a game that is still open behind a closed panel. */
export function muteSpeech(value: boolean) {
  muted = value;
  if (value) stopSpeaking();
}

export function say(text: string) {
  if (muted || !("speechSynthesis" in window)) return;
  const synthesizer = window.speechSynthesis;
  window.clearTimeout(waiting);
  synthesizer.cancel();
  synthesizer.resume();
  const selected = bestVoice(synthesizer.getVoices(), "en-IN", "", "female");
  waiting = window.setTimeout(() => {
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

const NEXT_ROUND_MS = 1200;
const CHOICE_COLOURS = [
  "border-sky-600 bg-sky-100 text-sky-950",
  "border-amber-600 bg-amber-100 text-amber-950",
  "border-violet-600 bg-violet-100 text-violet-950",
  "border-rose-600 bg-rose-100 text-rose-950",
];
const BEAD_COLOURS = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-emerald-500", "bg-sky-500"];

export function Owl({ happy, className }: { happy?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <path d="M12 8l10 8h20l10-8v30a20 20 0 0 1-40 0z" fill="#8a5a2b" />
      <ellipse cx="32" cy="45" rx="13" ry="12" fill="#f3d9a4" />
      <circle cx="23" cy="27" r="10" fill="#fff" />
      <circle cx="41" cy="27" r="10" fill="#fff" />
      {happy ? (
        <path d="M18 28q5-7 10 0M36 28q5-7 10 0" fill="none" stroke="#2b1c10" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <>
          <circle cx="24" cy="28" r="4.5" fill="#2b1c10" />
          <circle cx="40" cy="28" r="4.5" fill="#2b1c10" />
        </>
      )}
      <path d="M32 31l-5 5 5 6 5-6z" fill="#f59e0b" />
      <path d="M22 58h8M34 58h8" stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** One lantern for each round: the ones already answered are lit. */
function Lanterns({ total, lit }: { total: number; lit: number }) {
  return (
    <div role="img" aria-label={`${lit} of ${total} lanterns lit`} className="flex flex-wrap justify-center gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("grid h-7 w-7 place-items-center rounded-full text-base transition", i < lit ? "bg-amber-300 shadow-[0_0_12px_#fcd34d]" : "bg-white/15 opacity-50 grayscale")}>🏮</span>
      ))}
    </div>
  );
}

interface PlayerProps {
  game: LearningGame;
  state: GameState;
  onChange: (state: GameState) => void;
  /** False while this screen is only watching someone else's turn. */
  canPlay: boolean;
  /** Fired once when this screen's own player finishes. */
  onComplete?: () => void;
}

export function GamePlayer({ game, state, onChange, canPlay, onComplete }: PlayerProps) {
  const abacus = game.gameType === "abacus";
  const total = totalRounds(game);
  const item = game.content.rounds?.[state.round];
  const target = targetsOf(game)[state.round];
  const finished = state.done || (abacus ? target === undefined : !item);
  const instruction = abacus ? `Move ${target} beads, then press the green button.` : item ? item.speech || `${item.prompt} ${item.visual}` : "";
  const hint = !abacus && state.wrong.length >= 2;
  // "sun" printed above the letter S would answer itself: show the picture, and the word once solved.
  const hideWord = !!item?.emoji && item.answer.length <= 2 && !item.visual.includes("_")
    && item.visual.toLowerCase().includes(item.answer.toLowerCase()) && !state.solved;

  const message = state.solved ? (abacus ? "Wonderful counting! ⭐" : "Wonderful! You found it. ⭐")
    : abacus && state.missed !== null ? `You moved ${state.missed}. Try showing ${target}.`
    : hint ? "Tap the glowing one."
    : state.wrong.length > 0 ? "Oops, almost! Listen and try again."
    : "";

  // Read the question aloud as it appears: many of these children cannot read it yet.
  useEffect(() => {
    if (!finished) say(instruction);
  }, [game.slug, state.round]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (message && !finished) say(state.solved ? message : `${message} ${instruction}`);
  }, [message]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whoever may play moves the game on; two screens doing it arrive at the same next round.
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  useEffect(() => {
    if (!canPlay || !state.solved || state.done) return;
    const timer = window.setTimeout(() => changeRef.current(nextRound(state)), NEXT_ROUND_MS);
    return () => window.clearTimeout(timer);
  }, [canPlay, state]);

  if (finished) return <Finished message={`${game.title} complete — ${state.score} of ${total} right first time!`} stars={state.score} onComplete={onComplete} />;

  return (
    <div className="overflow-hidden rounded-3xl bg-gradient-to-b from-indigo-950 via-indigo-800 to-sky-600 p-3 text-center text-white">
      <Lanterns total={total} lit={state.round + (state.solved ? 1 : 0)} />
      <p className="mt-1 text-xs font-bold opacity-90">Round {state.round + 1}/{total}</p>

      <div className="mx-auto mt-2 flex max-w-xl items-center gap-2">
        <Owl happy={state.solved} className={cn("h-16 w-16 shrink-0", state.solved && "motion-safe:animate-bounce")} />
        <div className="min-w-0 flex-1 rounded-2xl bg-white px-3 py-2 text-left text-indigo-950">
          <h3 className="text-base font-extrabold leading-snug">{abacus ? `Move ${target} beads` : item!.prompt}</h3>
        </div>
        <button type="button" onClick={() => say(instruction)} aria-label="Listen" className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-b-4 border-amber-600 bg-amber-400 text-indigo-950 active:translate-y-0.5 active:border-b-2">
          <Volume2 className="h-7 w-7" />
        </button>
      </div>

      {abacus ? (
        <>
          <div className="mx-auto mt-3 max-w-xl space-y-2 rounded-2xl border-8 border-[#8B4513] bg-[#F8E7BF] p-3">
            {BEAD_COLOURS.map((colour, row) => (
              <div key={row} className={cn("relative flex h-11 items-center gap-1 rounded-lg px-1", row === 0 && "bg-amber-100 ring-2 ring-amber-500")}>
                <span aria-hidden="true" className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#9A4F17]" />
                {Array.from({ length: 10 }, (_, index) => row === 0 ? (
                  <button key={index} type="button" disabled={!canPlay} onClick={() => onChange(toggleBead(state, index))} aria-label={`Bead ${index + 1}`} aria-pressed={state.moved.includes(index)} className={cn("relative z-10 h-10 w-6 rounded-[45%] transition-transform", colour, state.moved.includes(index) && "translate-x-4")} />
                ) : (
                  <span key={index} aria-hidden="true" className={cn("relative z-10 h-7 w-5 rounded-[45%]", colour)} />
                ))}
              </div>
            ))}
          </div>
          <p className="mt-2 text-lg font-extrabold">Moved: {state.moved.length}</p>
          <button type="button" disabled={!canPlay || state.solved} onClick={() => onChange(checkBeads(game, state))} className="mt-2 inline-flex min-h-14 items-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-8 text-lg font-extrabold text-emerald-950 disabled:opacity-60">
            <Check className="h-6 w-6" /> Check
          </button>
        </>
      ) : (
        <>
          <div className="mx-auto mt-3 grid max-w-xs place-items-center rounded-3xl bg-white p-4 text-indigo-950">
            {item!.emoji && <span className="text-6xl" aria-hidden="true">{item!.emoji}</span>}
            {!hideWord && <strong className="mt-1 text-4xl tracking-wide">{item!.visual}</strong>}
          </div>
          {canPlay && !state.solved && <p aria-hidden="true" className="mt-2 text-sm font-extrabold">👇 Tap your answer</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {item!.choices.map((choice, i) => {
              const right = choice.toLowerCase() === item!.answer.toLowerCase();
              const tried = state.wrong.includes(choice);
              return (
                <button
                  key={choice}
                  type="button"
                  disabled={!canPlay || tried || state.solved}
                  onClick={() => onChange(chooseAnswer(game, state, choice))}
                  className={cn(
                    "min-h-20 min-w-24 rounded-3xl border-b-8 px-5 text-3xl font-extrabold transition enabled:hover:-translate-y-1 enabled:active:translate-y-1 enabled:active:border-b-2",
                    CHOICE_COLOURS[i % CHOICE_COLOURS.length],
                    tried && "opacity-30",
                    hint && right && !state.solved && "ring-4 ring-yellow-300 motion-safe:animate-pulse",
                    state.solved && right && "scale-110 !border-emerald-700 !bg-emerald-300",
                  )}
                >
                  {choice}
                </button>
              );
            })}
          </div>
        </>
      )}
      <p role="status" className="mt-3 min-h-6 text-base font-extrabold">{message}</p>
    </div>
  );
}

function Finished({ message, stars, onComplete }: { message: string; stars: number; onComplete?: () => void }) {
  // The answer button just pressed is gone, so focus and the announcement land here.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    playCelebration();
    say("You lit all the lanterns! Well done!");
    onComplete?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} tabIndex={-1} role="status" className="flex flex-col items-center gap-2 rounded-3xl bg-gradient-to-b from-indigo-950 to-sky-600 p-6 text-center text-white focus:outline-none">
      <Owl happy className="h-24 w-24 motion-safe:animate-bounce" />
      <p className="text-2xl font-extrabold">You did it! 🎉</p>
      <p aria-hidden="true" className="text-3xl">{"⭐".repeat(Math.min(stars, 10))}</p>
      <p className="text-sm font-semibold">{message}</p>
    </div>
  );
}

/** Says, in one glance, whether to tap or to watch. */
export function TurnBanner({ share, mode }: { share: GameShare; mode: "teacher" | "student" }) {
  if (!share.turn || (mode === "teacher" && share.turn.name)) return null;
  const name = share.turn.name;
  const text = share.myTurn ? `🖐️ Your turn${name ? `, ${name}` : ""}!`
    : name ? `👀 Watch! ${name} is playing`
    : mode === "teacher" ? "Choose who plays next" : "👀 Watch! Your teacher will pick who plays next";
  return <p className={cn("mb-2 rounded-2xl px-4 py-3 text-center text-lg font-extrabold", share.myTurn ? "bg-emerald-400 text-emerald-950" : "bg-indigo-100 text-indigo-950")}>{text}</p>;
}

/** Teacher's row of names: one tap gives that child the turn. */
export function TurnPicker({ share, state }: { share: GameShare; state: GameState }) {
  const holder = share.turn?.connectionId;
  const index = share.players.findIndex((p) => p.connectionId === holder);
  const next = share.players.length > 1 && index >= 0 ? share.players[(index + 1) % share.players.length] : null;
  return (
    <div className="mb-3 rounded-2xl border-2 border-dashed p-3">
      <p className="mb-2 text-sm font-bold">{index >= 0 ? `${share.players[index].name} is playing. You can tap to help.` : "Give turn to:"}</p>
      {share.players.length === 0 ? (
        <p className="text-xs text-muted-foreground">No students have joined yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {share.players.map((player) => (
            <button
              key={player.connectionId}
              type="button"
              disabled={!share.connected}
              aria-pressed={holder === player.connectionId}
              onClick={() => share.give(player.connectionId, state)}
              className={cn("rounded-full border-2 px-4 py-2 text-sm font-bold disabled:opacity-50", holder === player.connectionId ? "border-emerald-600 bg-emerald-400 text-emerald-950" : "bg-background hover:border-primary")}
            >
              {player.handRaised && <span aria-label="hand raised">✋ </span>}{player.name}
            </button>
          ))}
        </div>
      )}
      {share.turn && (
        <div className="mt-2 flex flex-wrap gap-2">
          {next && (
            <button type="button" onClick={() => share.give(next.connectionId, state)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
              Next child <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={share.stop} className="rounded-full border-2 px-3 py-1.5 text-xs font-bold">Everyone plays their own</button>
        </div>
      )}
    </div>
  );
}
