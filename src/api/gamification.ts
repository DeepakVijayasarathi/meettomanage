import { apiEnabled, apiFetch } from "@/lib/api";

export type AwardKind = "Star" | "Badge" | "Milestone";

export interface ApiLeaderboardEntry {
  participantName: string;
  stars: number;
  badges: string[];
}

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fire-and-forget award persistence from the live classroom (stars auto-create
 * milestones server-side). Never throws — gamification must not disturb the class.
 */
export function postAward(
  sessionId: string | undefined,
  participantName: string,
  kind: AwardKind = "Star",
  points = 1,
  label?: string
): void {
  if (!apiEnabled() || !sessionId || !GUID_RE.test(sessionId)) return;
  apiFetch<void>("/api/gamification/awards", {
    method: "POST",
    body: JSON.stringify({ sessionId, participantName, kind, points, label }),
  }).catch(() => undefined);
}

/** Persisted leaderboard — session-scoped when a sessionId is given, all-time otherwise. */
export async function getLeaderboard(sessionId?: string, top = 10): Promise<ApiLeaderboardEntry[]> {
  const params = new URLSearchParams();
  if (sessionId) params.set("sessionId", sessionId);
  params.set("top", String(top));
  return apiFetch<ApiLeaderboardEntry[]>(`/api/gamification/leaderboard?${params}`);
}

export interface GameCompletionResult { xpEarned: number; dailyLimitReached: boolean; totalXp: number }

/** Reports a finished Learning Game for the signed-in family's child; the server works out the XP. */
export function completeLearningGame(childId: string, gameSlug: string, gameTitle: string, correct: number, total: number): Promise<GameCompletionResult> {
  return apiFetch<GameCompletionResult>("/api/gamification/game-xp", {
    method: "POST",
    body: JSON.stringify({ childId, gameSlug, gameTitle, correct, total }),
  });
}

export interface XpLeaderboardEntry { rank: number; displayName: string; xp: number; stars: number; gameXp: number; level: number; isMine: boolean }
export interface XpLeaderboard { entries: XpLeaderboardEntry[]; mine: XpLeaderboardEntry | null }

/** All-time XP ranking of every child (class stars at 10 XP each plus Learning Game XP). */
export function getXpLeaderboard(childId?: string, top = 20): Promise<XpLeaderboard> {
  const params = new URLSearchParams({ top: String(top) });
  if (childId) params.set("childId", childId);
  return apiFetch<XpLeaderboard>(`/api/gamification/xp-leaderboard?${params}`);
}
