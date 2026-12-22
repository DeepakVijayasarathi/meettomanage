import { apiFetch } from "@/lib/api";

export type AcademyHealthOverall = "healthy" | "attention" | "critical";
export type AcademyCheckStatus = "ok" | "warn" | "bad" | "info";

export interface AcademyHealthCheck {
  key: string;
  title: string;
  status: AcademyCheckStatus;
  summary: string;
  hint?: string | null;
  metrics: { label: string; value: string }[];
}

export interface AcademyConnectionDrop {
  sessionId: string;
  className: string;
  scheduledStartAtUtc: string;
  participant: string;
  role: "Teacher" | "Student";
  drops: number;
  lastDropAtUtc: string;
}

export type AcademyRange = "24h" | "7d" | "30d";
export type AcademyIncidentType = "teacher_no_show" | "student_no_show" | "connection_drop" | "late_start" | "missing_recording" | "class_ended_early";

export interface AcademyCapacity { peakConcurrentClasses: number; peakAtUtc?: string | null; classesHeld: number; totalHeldMinutes: number }
export interface AcademyTrendBucket { startUtc: string; label: string; classesHeld: number; teacherNoShows: number; studentNoShows: number; drops: number; uniqueStudents: number }
export interface AcademyTrends { granularity: "hour" | "day"; buckets: AcademyTrendBucket[] }
export interface AcademyTeacherStat { teacherId: string; name: string; scheduled: number; started: number; teacherNoShows: number; lateStarts: number; avgLateMinutes: number; drops: number; reliabilityPct: number }
export interface AcademyStudentStat { name: string; classesJoined: number; drops: number; rejoins: number; worstClass?: string | null }
export interface AcademyIncident { atUtc: string; severity: "bad" | "warn" | "info"; type: AcademyIncidentType; title: string; detail: string; sessionId: string }
export interface AcademyClassRow {
  sessionId: string; className: string; teacher: string; scheduledStartUtc: string; status: string;
  actualStartUtc?: string | null; actualEndUtc?: string | null; scheduledMinutes: number; heldMinutes: number;
  lateStartMinutes: number; studentJoins: number; drops: number; hasRecording: boolean;
}
export interface AcademyTimelineEvent { atUtc: string; type: string; participant?: string | null; role?: string | null; detail?: string | null }
export interface AcademyTimeline { sessionId: string; className: string; teacher: string; status: string; scheduledStartUtc: string; events: AcademyTimelineEvent[] }

export interface AcademyHealth {
  generatedAtUtc: string;
  range?: AcademyRange;
  capacity?: AcademyCapacity | null;
  trends?: AcademyTrends | null;
  teachers?: AcademyTeacherStat[] | null;
  students?: AcademyStudentStat[] | null;
  incidents?: AcademyIncident[] | null;
  classes?: AcademyClassRow[] | null;
  overall: AcademyHealthOverall;
  headline: string;
  checks: AcademyHealthCheck[];
  drops: AcademyConnectionDrop[];
}

/** Health of the signed-in academy only: classes, connections and recordings. Never shared infrastructure. */
export async function getAcademyHealth(range: AcademyRange = "24h"): Promise<AcademyHealth> {
  return apiFetch<AcademyHealth>(`/api/academy-health?range=${range}`);
}

export async function getAcademyTimeline(sessionId: string): Promise<AcademyTimeline> {
  return apiFetch<AcademyTimeline>(`/api/academy-health/sessions/${encodeURIComponent(sessionId)}/timeline`);
}
