import { apiFetch } from "@/lib/api";

export type SetupStatus = "ok" | "warn" | "bad" | "info";
export type SetupGrade = "good" | "needs_work" | "poor";

export interface SetupItem {
  key: string;
  title: string;
  status: SetupStatus;
  summary: string;
  count: number;
  hint?: string | null;
  /** In-app path, e.g. /admin/batches. */
  link?: string | null;
  examples: string[];
}

export interface AcademySetupHealth {
  generatedAtUtc: string;
  score: number;
  grade: SetupGrade;
  items: SetupItem[];
}

/** Setup gaps in the signed-in academy (batches without classes, unavailable teachers, expiring recordings...). */
export function getAcademySetupHealth(): Promise<AcademySetupHealth> {
  return apiFetch<AcademySetupHealth>("/api/academy-health/setup");
}
