import { useEffect, useRef, useState } from "react";
import { Volume2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { stopSpeaking, Owl, say } from "@/features/classroom/KidsGame";
import type { QuestAnswer } from "@/api/quest";
import type { Question } from "./content";

const NEXT_MS = 1200;
const COLOURS = [
  "border-sky-600 bg-sky-100 text-sky-950",
  "border-amber-600 bg-amber-100 text-amber-950",
  "border-violet-600 bg-violet-100 text-violet-950",
  "border-rose-600 bg-rose-100 text-rose-950",
  "border-emerald-600 bg-emerald-100 text-emerald-950",
];
const tile = "min-h-20 min-w-20 rounded-3xl border-b-8 px-4 text-3xl font-extrabold transition enabled:hover:-translate-y-1 enabled:active:translate-y-1 enabled:active:border-b-2";

interface QuestStepProps {
  title: string;
  questions: Question[];
  onFinish: (answers: QuestAnswer[]) => void;
  onLeave: () => void;
}

/** Plays one step: a wrong try is gentle, and after two the right tile glows, so every child finishes. */
export default function QuestStep({ title, questions, onFinish, onLeave }: QuestStepProps) {
  const [index, setIndex] = useState(0);
  const [wrong, setWrong] = useState<string[]>([]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [missed, setMissed] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const answers = useRef<QuestAnswer[]>([]);
  const question = questions[index];
  const nextPart = question.kind === "build" ? question.parts[placed.length] : question.answer;
  const hint = wrong.length >= 2;

  useEffect(() => { say(question.say); }, [question]);
  useEffect(() => () => stopSpeaking(), []);

  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  useEffect(() => {
    if (!solved) return;
    const timer = window.setTimeout(() => {
      answers.current.push({ sounds: question.sounds, missed });
      if (index === questions.length - 1) return finishRef.current(answers.current);
      setIndex(index + 1); setWrong([]); setPlaced([]); setMissed([]); setSolved(false);
    }, NEXT_MS);
    return () => window.clearTimeout(timer);
  }, [solved]); // eslint-disable-line react-hooks/exhaustive-deps

  function slip(value: string) {
    setWrong((current) => [...current, value]);
    // A spelling slip is charged to the sound that belonged there; any other to everything asked.
    const lost = question.kind === "build" && !question.sounds[0].startsWith("word:") ? [nextPart] : question.sounds;
    setMissed((current) => [...new Set([...current, ...lost])]);
    say(`Oops, almost! ${question.say}`);
  }

  function choose(value: string) {
    if (question.kind !== "pick") return;
    if (value !== question.answer) return slip(value);
    setSolved(true); say("Wonderful! You found it.");
  }

  function place(tileIndex: number) {
    if (question.kind !== "build") return;
    const value = question.tiles[tileIndex];
    if (value !== nextPart) return slip(value);
    const next = [...placed, tileIndex];
    setPlaced(next); setWrong([]);
    if (next.length === question.parts.length) { setSolved(true); say("Wonderful spelling!"); }
  }

  return (
    <div className="overflow-hidden rounded-3xl bg-gradient-to-b from-indigo-950 via-indigo-800 to-sky-600 p-4 text-center text-white">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onLeave} aria-label="Back to the map" className="grid h-11 w-11 place-items-center rounded-full bg-white/15"><X className="h-6 w-6" /></button>
        <p className="text-sm font-extrabold">{title}</p>
        <p className="text-sm font-bold" aria-label={`Question ${index + 1} of ${questions.length}`}>{index + 1}/{questions.length}</p>
      </div>

      <div className="mx-auto mt-3 flex max-w-xl items-center gap-2">
        <Owl happy={solved} className={cn("h-16 w-16 shrink-0", solved && "motion-safe:animate-bounce")} />
        <h2 className="min-w-0 flex-1 rounded-2xl bg-white px-3 py-2 text-left text-base font-extrabold text-indigo-950">{question.prompt}</h2>
        <button type="button" onClick={() => say(question.say)} aria-label="Listen" className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-b-4 border-amber-600 bg-amber-400 text-indigo-950">
          <Volume2 className="h-7 w-7" />
        </button>
      </div>

      {question.show && <p data-testid="quest-show" className="mx-auto mt-3 max-w-md rounded-3xl bg-white p-5 text-5xl font-extrabold tracking-wide text-indigo-950">{question.show}</p>}

      {question.kind === "build" && (
        <div className="mt-3 flex justify-center gap-2" aria-label="Your word">
          {question.parts.map((part, i) => (
            <span key={i} className={cn("grid h-16 min-w-14 place-items-center rounded-2xl border-4 border-dashed px-2 text-3xl font-extrabold", i < placed.length ? "border-emerald-300 bg-emerald-300 text-emerald-950" : "border-white/60")}>
              {i < placed.length ? part : ""}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap justify-center gap-3">
        {question.kind === "pick"
          ? question.choices.map((choice, i) => (
            <button key={choice.value} type="button" aria-label={choice.label} disabled={solved || wrong.includes(choice.value)} onClick={() => choose(choice.value)}
              className={cn(tile, COLOURS[i % COLOURS.length], wrong.includes(choice.value) && "opacity-30", hint && choice.value === question.answer && "ring-4 ring-yellow-300 motion-safe:animate-pulse", solved && choice.value === question.answer && "scale-110 !bg-emerald-300")}>
              {choice.label}
            </button>
          ))
          : question.tiles.map((value, i) => (
            <button key={i} type="button" disabled={solved || placed.includes(i)} onClick={() => place(i)}
              className={cn(tile, COLOURS[i % COLOURS.length], placed.includes(i) && "invisible", hint && value === nextPart && "ring-4 ring-yellow-300 motion-safe:animate-pulse")}>
              {value}
            </button>
          ))}
      </div>
      <p role="status" className="mt-3 min-h-6 text-base font-extrabold">
        {solved ? "Wonderful! ⭐" : hint ? "Tap the glowing one." : wrong.length ? "Oops, almost! Listen and try again." : ""}
      </p>
    </div>
  );
}
