import { Crown, Gamepad2, Medal, Star, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { useApiData } from "@/api/hooks";
import { apiEnabled } from "@/lib/api";
import { getXpLeaderboard, type XpLeaderboard, type XpLeaderboardEntry } from "@/api/gamification";
import { useSession } from "@/state/session";

const EMPTY: XpLeaderboard = { entries: [], mine: null };

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <Crown aria-label="First place" className="h-5 w-5 text-amber-500" />;
  if (rank <= 3) return <Medal aria-label={`Place ${rank}`} className={`h-5 w-5 ${rank === 2 ? "text-slate-400" : "text-orange-700"}`} />;
  return <span className="text-sm font-semibold text-muted-foreground">{rank}</span>;
}

function Row({ entry }: { entry: XpLeaderboardEntry }) {
  return <li className={`flex items-center gap-4 px-4 py-3 ${entry.isMine ? "bg-primary/10" : ""}`} aria-current={entry.isMine ? "true" : undefined}>
    <span className="grid h-8 w-8 shrink-0 place-items-center">{<RankBadge rank={entry.rank} />}</span>
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-semibold">{entry.displayName}{entry.isMine && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase text-primary-foreground">You</span>}</p>
      <p className="text-xs text-muted-foreground">Level {entry.level} · {entry.stars} class stars · {entry.gameXp} game XP</p>
    </div>
    <p className="text-right text-lg font-bold tabular-nums">{entry.xp.toLocaleString()}<span className="ml-1 text-xs font-medium text-muted-foreground">XP</span></p>
  </li>;
}

/** All-time XP ranking across every student: class stars (10 XP each) plus Learning Game XP. */
export default function Leaderboard() {
  const { children, activeChildId } = useSession();
  const child = children.find((c) => c.id === activeChildId) ?? children[0];
  const { data, loading, error } = useApiData<XpLeaderboard>(() => apiEnabled() ? getXpLeaderboard(child?.id, 20) : Promise.resolve(EMPTY), EMPTY);
  const outsideTop = data.mine && !data.entries.some((entry) => entry.isMine);

  return <div>
    <PageHeader eyebrow="All-time ranking" title="XP Leaderboard" description="Every student, ranked by experience points. Earn 10 XP for each star in a live class, and 5 XP for every right answer in a learning game, plus 10 bonus XP for a perfect score."
      actions={<Link to="/student/games" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"><Gamepad2 className="h-4 w-4" />Play and earn XP</Link>} />
    {error && <p role="alert" className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">The leaderboard could not be loaded. Try again in a moment.</p>}
    <section aria-label="XP ranking" className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      {data.entries.length === 0
        ? <div className="p-10 text-center"><Trophy className="mx-auto h-10 w-10 text-muted-foreground" /><p className="mt-3 font-semibold">{loading ? "Loading…" : "No XP yet"}</p><p className="mt-1 text-sm text-muted-foreground">{loading ? "" : "Finish a learning game to be the first on the board."}</p></div>
        : <ol className="divide-y">{data.entries.map((entry) => <Row key={entry.rank} entry={entry} />)}</ol>}
      {outsideTop && data.mine && <div className="border-t bg-muted/40"><p className="px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your place</p><ol><Row entry={data.mine} /></ol></div>}
    </section>
    <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><Star className="h-3.5 w-3.5" />Names are shortened to protect children's privacy. A new level starts every 100 XP, and game XP is capped at 150 a day.</p>
  </div>;
}
