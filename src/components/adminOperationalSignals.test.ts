import { describe, expect, it } from "vitest";
import { buildOperationalSignals } from "./adminOperationalSignals";

describe("buildOperationalSignals", () => {
  it("shows onboarding alone for a fresh academy", () => {
    expect(buildOperationalSignals({ sessionsToday: 0, totalStudents: 0, activeStudents: 0, revenueThisMonth: 0, conversionRate: 0, refundRate: 0, batchOccupancy: 0 })).toEqual([expect.objectContaining({ id: "onboarding" })]);
  });

  it("orders live risks by priority and limits noise", () => {
    const signals = buildOperationalSignals({ sessionsToday: 0, totalStudents: 100, activeStudents: 60, revenueThisMonth: 0, conversionRate: 10, refundRate: 8, batchOccupancy: 40 });
    expect(signals).toHaveLength(4);
    expect(signals.slice(0, 2).map((signal) => signal.priority)).toEqual(["high", "high"]);
    expect(signals.map((signal) => signal.id)).toEqual(["refunds", "inactive", "occupancy", "conversion"]);
  });

  it("returns no warning when measured operations are healthy", () => {
    expect(buildOperationalSignals({ sessionsToday: 4, totalStudents: 100, activeStudents: 95, revenueThisMonth: 100000, conversionRate: 45, refundRate: 1, batchOccupancy: 85 })).toEqual([]);
  });
});
