import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getQuest } from "@/api/quest";

/** The way into the quest from the games page; nothing shows unless the academy has it switched on. */
export default function QuestCard({ childId }: { childId: string }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let current = true;
    setEnabled(false);
    getQuest(childId).then((value) => { if (current) setEnabled(value.enabled); }).catch(() => undefined);
    return () => { current = false; };
  }, [childId]);
  if (!enabled) return null;
  return (
    <Link to="/student/quest" className="mb-6 flex items-center gap-4 rounded-3xl bg-gradient-to-r from-indigo-950 to-sky-600 p-5 text-white shadow-card">
      <span className="text-5xl" aria-hidden="true">🗺️</span>
      <span className="min-w-0 flex-1"><b className="block text-xl">Phonics Quest</b><span className="text-sm opacity-90">Learn the sounds, win stars and set Ollie's friends free.</span></span>
      <span className="rounded-2xl bg-amber-400 px-5 py-3 font-extrabold text-indigo-950">Play ▶</span>
    </Link>
  );
}
