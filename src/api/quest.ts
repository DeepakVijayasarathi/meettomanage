import { apiFetch } from "@/lib/api";

export interface QuestProgress {
  /** False unless the platform switched the kids' games on for this academy. */
  enabled: boolean;
  steps: { level: number; step: number; stars: number }[];
  /** Stars left to spend. */
  stars: number;
  owned: string[];
  /** Weakest first. */
  sounds: { sound: string; right: number; total: number }[];
}

export interface QuestAnswer { sounds: string[]; missed: string[] }

export const getQuest = (childId: string) => apiFetch<QuestProgress>(`/api/quest?childId=${encodeURIComponent(childId)}`);

export const saveQuestStep = (childId: string, level: number, step: number, answers: QuestAnswer[]) =>
  apiFetch<QuestProgress>("/api/quest/attempts", { method: "POST", body: JSON.stringify({ childId, level, step, answers }) });

export const buyQuestItem = (childId: string, item: string) =>
  apiFetch<QuestProgress>("/api/quest/purchases", { method: "POST", body: JSON.stringify({ childId, item }) });
