import { describe, expect, it } from "vitest";
import { approvedLeaveToCalendarEvents, holidaysToCalendarEvents } from "./calendarEvents";

describe("holidaysToCalendarEvents", () => {
  it("makes one all-staff holiday event per holiday, using the date part only", () => {
    const events = holidaysToCalendarEvents([{ id: "h1", name: "Diwali", date: "2026-11-08T00:00:00Z" } as never]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: "holiday-h1", title: "Diwali", date: "2026-11-08", status: "holiday", teacherName: "All Staff" });
  });
  it("returns nothing for no holidays", () => {
    expect(holidaysToCalendarEvents([])).toEqual([]);
  });
});

describe("approvedLeaveToCalendarEvents", () => {
  const leave = (over: Record<string, unknown>) =>
    ({ id: "l1", teacherName: "Asha", teacherProfileId: "t1", status: "Approved", startAtUtc: "2026-09-01T09:30:00Z", endAtUtc: "2026-09-01T17:00:00Z", ...over }) as never;

  it("ignores leave that is not approved", () => {
    expect(approvedLeaveToCalendarEvents([leave({ status: "Pending" }), leave({ status: "Rejected" })])).toEqual([]);
  });
  it("makes a single event for a one-day leave, starting at the leave's time", () => {
    const events = approvedLeaveToCalendarEvents([leave({})]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: "leave-l1-2026-09-01", date: "2026-09-01", startTime: "09:30", status: "leave", teacherId: "t1" });
  });
  it("covers every day of a multi-day leave inclusively", () => {
    const events = approvedLeaveToCalendarEvents([leave({ endAtUtc: "2026-09-04T17:00:00Z" })]);
    expect(events.map((e) => e.date)).toEqual(["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04"]);
    expect(events[0].startTime).toBe("09:30");
    expect(events.slice(1).every((e) => e.startTime === "00:00")).toBe(true);
  });
  it("crosses a month boundary correctly", () => {
    const events = approvedLeaveToCalendarEvents([leave({ startAtUtc: "2026-09-29T00:00:00Z", endAtUtc: "2026-10-02T00:00:00Z" })]);
    expect(events.map((e) => e.date)).toEqual(["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"]);
  });
  it("only keeps the approved ones from a mixed list", () => {
    const events = approvedLeaveToCalendarEvents([leave({ id: "a" }), leave({ id: "b", status: "Pending" })]);
    expect(events.map((e) => e.id)).toEqual(["leave-a-2026-09-01"]);
  });
});
