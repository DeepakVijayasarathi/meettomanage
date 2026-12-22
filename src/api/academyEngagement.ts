import { apiFetch } from "@/lib/api";

export type EngagementRange = "7d" | "30d" | "90d";

export interface EngagementOverall { attendanceRatePct: number; classesHeld: number; studentSlots: number; present: number; absent: number; late?: number }
export interface EngagementBatch {
  batchId: string; name: string; course: string; enrolled: number; attendanceRatePct: number;
  /** Percentage points versus the previous period of equal length. */
  trendVsPrevious: number;
  lowestStudents: { childFirstName: string; ratePct: number }[];
}
export interface EngagementAtRisk {
  childId: string; firstName: string; batch: string; consecutiveAbsences: number; ratePct: number;
  lastAttendedUtc: string | null; risk: "high" | "medium"; reason: string;
}
export interface EngagementBucket { label: string; startUtc: string; attendanceRatePct: number; classesHeld: number }
export interface AcademyEngagement {
  range: EngagementRange; overall: EngagementOverall; batches: EngagementBatch[]; atRisk: EngagementAtRisk[];
  trend: { granularity: "day" | "week"; buckets: EngagementBucket[] };
}

const inflight = new Map<string, Promise<AcademyEngagement>>();

/** Concurrent callers for the same range (the tab probe and the panel) share one request. */
export function getAcademyEngagement(range: EngagementRange = "30d"): Promise<AcademyEngagement> {
  const existing = inflight.get(range);
  if (existing) return existing;
  const p = apiFetch<AcademyEngagement>(`/api/academy-health/engagement?range=${range}`).finally(() => { inflight.delete(range); });
  inflight.set(range, p);
  return p;
}

