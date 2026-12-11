import { describe, expect, it } from "vitest";
import type { ClassSession } from "@/types";
import { recurringPattern } from "./recurringPattern";

const cls = (date: string, status: ClassSession["status"], startTime = "17:30"): ClassSession =>
  ({ id: date + status, title: "c", teacherId: "t", teacherName: "T", childIds: [], date, startTime, duration: 45, status, type: "individual" }) as unknown as ClassSession;

describe("recurringPattern (parent 'Regular class days')", () => {
  it("keeps Mon/Wed/Fri when only a Friday is upcoming after a holiday week (Tanvik, 4 Nov)", () => {
    const sessions = [
      cls("2026-10-26", "completed"), cls("2026-10-28", "completed"), cls("2026-10-30", "completed"),
      cls("2026-11-02", "completed"), cls("2026-11-04", "completed"),
      cls("2026-11-13", "scheduled"), cls("2026-11-20", "scheduled"),
    ];
    expect(recurringPattern(sessions)?.days).toBe("Mon, Wed, Fri");
  });

  it("ignores a one-off make-up on another weekday (Riya's Wednesday, 4 Nov)", () => {
    const sessions = [
      cls("2026-11-02", "completed"), cls("2026-11-03", "completed"), cls("2026-11-04", "completed"),
      cls("2026-11-06", "scheduled"), cls("2026-11-09", "scheduled"), cls("2026-11-10", "scheduled"), cls("2026-11-13", "scheduled"),
    ];
    expect(recurringPattern(sessions)?.days).toBe("Mon, Tue, Fri");
  });

  it("ignores cancelled classes and reports the usual time", () => {
    const sessions = [cls("2026-11-02", "completed"), cls("2026-11-09", "scheduled"), cls("2026-11-04", "cancelled", "09:00")];
    expect(recurringPattern(sessions)).toEqual({ days: "Mon", time: "17:30" });
  });
});
