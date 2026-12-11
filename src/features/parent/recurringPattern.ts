import type { ClassSession } from "@/types";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * The child's regular class days and usual time, from their own classes in the schedule window.
 *
 * Live, 4 Nov 2026 (Tanvik, Mon/Wed/Fri): this used to look at upcoming classes only, so with a
 * Diwali break and a short remaining schedule it showed "Fri" alone and the parent thought Monday
 * and Wednesday had been dropped. It now also counts classes that already ran (completed, or the
 * teacher/student missed them) and only lists a weekday that appears at least twice, so a holiday
 * week or a one-off make-up class on another day doesn't change the pattern.
 */
export function recurringPattern(sessions: ClassSession[]): { days: string; time: string } | undefined {
  const regular = sessions.filter((s) => ["scheduled", "completed", "noshow"].includes(s.status));
  if (regular.length === 0) return undefined;

  const dayCounts = new Map<number, number>();
  const timeCounts = new Map<string, number>();
  for (const s of regular) {
    const day = new Date(`${s.date}T00:00:00`).getDay();
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
    timeCounts.set(s.startTime, (timeCounts.get(s.startTime) ?? 0) + 1);
  }

  let days = [...dayCounts.entries()].filter(([, n]) => n >= 2).map(([d]) => d);
  // A brand-new batch with one class per weekday so far: show what there is rather than nothing.
  if (days.length === 0) days = [...dayCounts.keys()];

  const time = [...timeCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { days: days.sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]).join(", "), time };
}
