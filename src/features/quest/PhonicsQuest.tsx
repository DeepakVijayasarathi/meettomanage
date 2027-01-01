import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Lock, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/state/session";
import { Owl, say } from "@/features/classroom/KidsGame";
import { playCelebration } from "@/lib/sounds";
import { buyQuestItem, getQuest, saveQuestStep, type QuestAnswer, type QuestProgress } from "@/api/quest";
import QuestStep from "./QuestStep";
import { LEVELS, SHOP, STEPS, TOTAL_STEPS, questionsFor, stepIndex } from "./content";

type Tab = "map" | "shop" | "report";

/** The phonics quest in a family's student view: free each forest friend by finishing their level's six steps. */
export default function PhonicsQuest() {
  const { children, activeChildId } = useSession();
  const child = children.find((c) => c.id === activeChildId) ?? children[0];
  const [progress, setProgress] = useState<QuestProgress | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("map");
  const [playing, setPlaying] = useState<{ level: number; step: number; run: number } | null>(null);
  const [won, setWon] = useState<{ level: number; step: number; stars: number } | null>(null);
  const [unsaved, setUnsaved] = useState<QuestAnswer[] | null>(null);

  useEffect(() => {
    setProgress(null); setError(""); setPlaying(null); setWon(null); setUnsaved(null);
    if (!child?.id) return;
    let current = true;
    getQuest(child.id)
      .then((value) => { if (current) setProgress(value); })
      .catch(() => { if (current) setError("The quest could not be loaded. Please try again."); });
    return () => { current = false; };
  }, [child?.id]);

  // A fresh shuffle for each play, steady while it is being played.
  const questions = useMemo(() => (playing ? questionsFor(playing.level, playing.step) : []), [playing]);

  if (!child) return <Notice text="Pick a child to start the quest." />;
  if (error && !progress) return <Notice text={error} />;
  if (!progress) return <Notice text="Opening the map…" />;
  if (!progress.enabled) return <Notice text="The Phonics Quest isn't switched on for your academy." />;

  const starsOf = (level: number, step: number) => progress.steps.find((s) => s.level === level && s.step === step)?.stars ?? 0;
  // Steps finish in order, so the number finished is also the next one open.
  const open = progress.steps.length;
  const freed = LEVELS.filter((_, i) => starsOf(i + 1, STEPS.length) > 0).length;

  async function finish(answers: QuestAnswer[]) {
    const { level, step } = playing!;
    try {
      const next = await saveQuestStep(child!.id, level, step, answers);
      setProgress(next); setUnsaved(null); setError(""); setPlaying(null);
      setWon({ level, step, stars: next.steps.find((s) => s.level === level && s.step === step)?.stars ?? 1 });
      playCelebration();
      say(step === STEPS.length ? `You set ${LEVELS[level - 1].friend} free!` : "Well done! The next step is open.");
    } catch {
      setUnsaved(answers); setError("Your stars could not be saved.");
    }
  }

  async function buy(item: string) {
    try { setProgress(await buyQuestItem(child!.id, item)); setError(""); say("It's yours!"); }
    catch { setError("That could not be bought. Please try again."); }
  }

  if (unsaved) return (
    <div className="rounded-3xl border bg-card p-8 text-center">
      <p role="alert" className="text-lg font-extrabold">{error}</p>
      <button type="button" onClick={() => void finish(unsaved)} className="mt-4 rounded-2xl bg-primary px-6 py-3 font-bold text-primary-foreground">Try again</button>
    </div>
  );

  if (playing) return (
    <QuestStep
      key={playing.run}
      title={`Level ${playing.level} · ${STEPS[playing.step - 1].name}`}
      questions={questions}
      onFinish={(answers) => void finish(answers)}
      onLeave={() => setPlaying(null)}
    />
  );

  const play = (level: number, step: number) => { setWon(null); setPlaying({ level, step, run: Date.now() }); };
  const rescued = won && won.step === STEPS.length ? LEVELS[won.level - 1] : null;
  const wearing = SHOP.filter((item) => progress.owned.includes(item.key));

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-gradient-to-b from-indigo-950 to-sky-600 p-4 text-white">
        <div className="flex items-center gap-3">
          <Owl happy={!!won} className="h-20 w-20 shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold">{child.name ? `${child.name}'s quest` : "Phonics Quest"}</h1>
            <p className="text-sm font-semibold opacity-90">
              {freed === LEVELS.length ? "Every friend is free. You are a reading champion! 🏆" : "The Grumble Cloud hid Ollie's friends. Finish a level to set one free."}
            </p>
            {wearing.length > 0 && <p aria-label={`Ollie has: ${wearing.map((i) => i.name).join(", ")}`} className="text-2xl">{wearing.map((i) => i.picture).join(" ")}</p>}
          </div>
          <p className="flex shrink-0 items-center gap-1 rounded-full bg-amber-300 px-3 py-1.5 text-lg font-extrabold text-amber-950" aria-label={`${progress.stars} stars`}>
            <Star className="h-5 w-5 fill-current" /> {progress.stars}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {([["map", "🗺️ Map"], ["shop", "🛍️ Shop"], ["report", "👨‍👩‍👧 Grown-ups"]] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={cn("rounded-full px-4 py-2 text-sm font-extrabold", tab === key ? "bg-white text-indigo-950" : "bg-white/15")}>{label}</button>
          ))}
          <Link to="/student/games" className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/15 px-4 py-2 text-sm font-bold"><ArrowLeft className="h-4 w-4" /> All games</Link>
        </div>
      </div>

      {error && <p role="alert" className="rounded-2xl border border-destructive p-3 text-sm font-bold text-destructive">{error}</p>}

      {won && (
        <div role="status" className="rounded-3xl border-4 border-amber-400 bg-amber-50 p-5 text-center text-amber-950">
          <p className="text-5xl motion-safe:animate-bounce" aria-hidden="true">{rescued ? rescued.face : "⭐".repeat(won.stars)}</p>
          <p className="mt-2 text-xl font-extrabold">{rescued ? `You set ${rescued.friend} free!` : "Well done! The next step is open."}</p>
          {stepIndex(won.level, won.step) + 1 < TOTAL_STEPS && (
            <button type="button" onClick={() => play(won.step === STEPS.length ? won.level + 1 : won.level, won.step === STEPS.length ? 1 : won.step + 1)}
              className="mt-3 rounded-2xl border-b-4 border-emerald-700 bg-emerald-400 px-8 py-3 text-lg font-extrabold text-emerald-950">Next ▶</button>
          )}
        </div>
      )}

      {tab === "map" && LEVELS.map((level, i) => {
        const number = i + 1;
        const done = starsOf(number, STEPS.length) > 0;
        const locked = stepIndex(number, 1) > open;
        return (
          <section key={level.friend} aria-label={`Level ${number}`} className={cn("rounded-3xl border-2 bg-card p-4", locked && "opacity-60")}>
            <h2 className="flex flex-wrap items-center gap-2 text-base font-extrabold">
              <span className={cn("text-3xl", !done && "grayscale")} aria-hidden="true">{level.face}</span>
              Level {number} · {done ? `${level.friend} is free!` : `Free ${level.friend}`}
              <span className="text-xs font-bold text-muted-foreground">{level.sounds.join("  ")}</span>
            </h2>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {STEPS.map((step, j) => {
                const position = stepIndex(number, j + 1);
                const stars = starsOf(number, j + 1);
                const shut = position > open;
                return (
                  <button key={step.name} type="button" disabled={shut} onClick={() => play(number, j + 1)}
                    aria-label={`Level ${number} ${step.name}, ${shut ? "locked" : stars ? `${stars} stars` : "ready to play"}`}
                    className={cn("flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border-b-4 p-2 text-xs font-extrabold",
                      stars ? "border-emerald-600 bg-emerald-100 text-emerald-950" : shut ? "border-border bg-muted text-muted-foreground" : "border-amber-600 bg-amber-200 text-amber-950 ring-4 ring-amber-400")}>
                    <span className="text-2xl" aria-hidden="true">{shut ? <Lock className="h-6 w-6" /> : step.icon}</span>
                    {step.name}
                    <span aria-hidden="true">{stars ? "⭐".repeat(stars) : ""}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}

      {tab === "shop" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SHOP.map((item) => {
            const owned = progress.owned.includes(item.key);
            return (
              <button key={item.key} type="button" disabled={owned || progress.stars < item.cost} onClick={() => void buy(item.key)}
                className={cn("flex flex-col items-center gap-1 rounded-3xl border-b-4 border-2 p-4 font-extrabold", owned ? "border-emerald-600 bg-emerald-100 text-emerald-950" : "bg-card disabled:opacity-50")}>
                <span className="text-5xl" aria-hidden="true">{item.picture}</span>
                {item.name}
                <span className="text-sm">{owned ? "Yours ✓" : `⭐ ${item.cost}`}</span>
              </button>
            );
          })}
        </div>
      )}

      {tab === "report" && <Report progress={progress} />}
    </div>
  );
}

function Report({ progress }: { progress: QuestProgress }) {
  const label = (sound: string) => sound === "sentences" ? "Reading sentences" : sound.startsWith("word:") ? `Word “${sound.slice(5)}”` : `Sound “${sound}”`;
  return (
    <div className="rounded-3xl border bg-card p-4">
      <h2 className="text-base font-extrabold">Progress by sound</h2>
      <p className="text-sm text-muted-foreground">{progress.steps.length} of {TOTAL_STEPS} steps finished. Share of questions answered right first time, hardest first.</p>
      {progress.sounds.length === 0 ? <p className="mt-3 text-sm">Nothing to show yet. Play a step first.</p> : (
        <ul className="mt-3 space-y-2">
          {progress.sounds.map((row) => {
            const percent = Math.round((row.right / row.total) * 100);
            const status = percent >= 80 ? "Secure" : percent >= 50 ? "Getting there" : "Needs practice";
            return (
              <li key={row.sound} className="rounded-2xl border p-3">
                <div className="flex justify-between gap-2 text-sm font-bold"><span>{label(row.sound)}</span><span>{percent}% · {status}</span></div>
                <div className="mt-1 h-2 rounded-full bg-muted"><div className={cn("h-2 rounded-full", percent >= 80 ? "bg-emerald-500" : percent >= 50 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${percent}%` }} /></div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <div className="rounded-3xl border bg-card p-8 text-center">
      <p className="text-base font-bold">{text}</p>
      <Link to="/student/games" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Back to games</Link>
    </div>
  );
}
