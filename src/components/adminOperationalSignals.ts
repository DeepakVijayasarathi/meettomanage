export type OperationalSignalPriority = "high" | "medium" | "low";

export interface OperationalSignal {
  id: string;
  title: string;
  detail: string;
  priority: OperationalSignalPriority;
  to: string;
  action: string;
}

export interface OperationalSignalInput {
  sessionsToday: number;
  totalStudents: number;
  activeStudents: number;
  revenueThisMonth: number;
  conversionRate: number;
  refundRate: number;
  batchOccupancy: number;
}

/** Explainable operational rules built only from values already returned by the dashboard API. */
export function buildOperationalSignals(input: OperationalSignalInput): OperationalSignal[] {
  if (input.totalStudents === 0) {
    return [{ id: "onboarding", title: "Complete your academy setup", detail: "Add students, courses, and a first class before performance signals can be calculated.", priority: "low", to: "/admin/users", action: "Start setup" }];
  }

  const signals: OperationalSignal[] = [];
  const activeShare = input.totalStudents > 0 ? (input.activeStudents / input.totalStudents) * 100 : 100;
  if (input.refundRate > 5) signals.push({ id: "refunds", title: "Refund rate needs review", detail: `${input.refundRate.toFixed(1)}% is above the 5% review threshold. Check recent refunds and payment issues.`, priority: "high", to: "/admin/billing", action: "Review billing" });
  if (activeShare < 80) signals.push({ id: "inactive", title: "Student activity is below target", detail: `${activeShare.toFixed(0)}% of students are active. Review inactive accounts, enrollment status, and follow-up needs.`, priority: "high", to: "/admin/users", action: "Review students" });
  if (input.batchOccupancy < 60) signals.push({ id: "occupancy", title: "Batch capacity is underused", detail: `${input.batchOccupancy.toFixed(0)}% occupancy suggests room to consolidate schedules or improve enrollment.`, priority: "medium", to: "/admin/batches", action: "Review batches" });
  if (input.conversionRate < 20) signals.push({ id: "conversion", title: "Admission conversion is low", detail: `${input.conversionRate.toFixed(1)}% of recorded demos convert to enrollment. Inspect the admission journey before increasing lead spend.`, priority: "medium", to: "/admin/reports?type=enrollments&generate=1", action: "Open funnel report" });
  if (input.sessionsToday === 0) signals.push({ id: "schedule", title: "No classes are scheduled today", detail: "Confirm this is intentional or add a session so teachers and families have an updated schedule.", priority: "low", to: "/admin/sessions", action: "Open schedule" });
  if (input.revenueThisMonth === 0 && input.activeStudents > 0) signals.push({ id: "collections", title: "No collections recorded this month", detail: "Active students exist, but the dashboard has no recorded payment revenue for this month.", priority: "medium", to: "/admin/billing", action: "Check collections" });

  const rank: Record<OperationalSignalPriority, number> = { high: 0, medium: 1, low: 2 };
  return signals.sort((a, b) => rank[a.priority] - rank[b.priority]).slice(0, 4);
}
