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

export interface AcademyHealth {
  generatedAtUtc: string;
  overall: AcademyHealthOverall;
  headline: string;
  checks: AcademyHealthCheck[];
  drops: AcademyConnectionDrop[];
}

/** Health of the signed-in academy only: classes, connections and recordings. Never shared infrastructure. */
export async function getAcademyHealth(): Promise<AcademyHealth> {
  return apiFetch<AcademyHealth>("/api/academy-health");
}
