import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassSession } from "@/types";

vi.mock("@/lib/api", () => ({ apiEnabled: () => true }));
vi.mock("@/lib/datetime", () => ({ localToUtcIso: (date: string, time: string) => `${date}T${time}:00Z` }));

import { isCurrent, isJoinable, isTeacherJoinable, joinLabel, teacherJoinLabel } from "./utils";

const at = (patch: Partial<ClassSession>) =>
  ({ date: "2026-12-25", startTime: "10:00", duration: 30, status: "scheduled", ...patch }) as ClassSession;

describe("Rejoin after leaving or ending a class", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("offers Rejoin to both sides for a class the teacher ended, even early", () => {
    vi.setSystemTime(new Date("2026-12-25T10:10:00Z"));
    const ended = at({ status: "completed" });
    expect([isJoinable(ended), isTeacherJoinable(ended), isCurrent(ended)]).toEqual([true, true, true]);
    expect([joinLabel(ended), teacherJoinLabel(ended)]).toEqual(["Rejoin", "Rejoin"]);
  });

  it("says Rejoin for a running class and Join or Start for one not begun", () => {
    vi.setSystemTime(new Date("2026-12-25T09:55:00Z"));
    expect(joinLabel(at({ inProgress: true }))).toBe("Rejoin");
    expect([joinLabel(at({})), teacherJoinLabel(at({}))]).toEqual(["Join", "Start Class"]);
  });

  it("closes three hours after the scheduled end, and never opens a cancelled class", () => {
    vi.setSystemTime(new Date("2026-12-25T13:31:00Z"));
    const ended = at({ status: "completed" });
    expect([isJoinable(ended), isTeacherJoinable(ended), isCurrent(ended)]).toEqual([false, false, false]);
    vi.setSystemTime(new Date("2026-12-25T10:10:00Z"));
    expect(isTeacherJoinable(at({ status: "cancelled" }))).toBe(false);
  });
});
