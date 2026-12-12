import { describe, expect, it } from "vitest";
import { staffCanJoin } from "./staffJoin";

// 2026-12-14 18:00 IST == 12:30 UTC (the default zone is Asia/Kolkata)
const session = (over: Record<string, unknown> = {}) =>
  ({ id: "s1", date: "2026-12-14", startTime: "18:00", duration: 60, status: "scheduled", meetingRoomId: "room", childIds: [], ...over }) as never;
const at = (iso: string) => new Date(iso);

describe("staffCanJoin", () => {
  it("never allows a class with no meeting room", () => {
    expect(staffCanJoin(session({ meetingRoomId: null }))).toBe(false);
  });
  it("always allows scheduled and demo classes", () => {
    expect(staffCanJoin(session({ status: "scheduled" }), at("2026-12-01T00:00:00Z"))).toBe(true);
    expect(staffCanJoin(session({ status: "demo" }), at("2026-12-20T00:00:00Z"))).toBe(true);
  });
  it("blocks completed and cancelled classes", () => {
    expect(staffCanJoin(session({ status: "completed" }))).toBe(false);
    expect(staffCanJoin(session({ status: "cancelled" }))).toBe(false);
  });
  it("lets staff into a no-show class only while it is running plus 30 minutes", () => {
    const s = session({ status: "noshow" });
    expect(staffCanJoin(s, at("2026-12-14T12:29:00Z"))).toBe(false); // before start
    expect(staffCanJoin(s, at("2026-12-14T12:30:00Z"))).toBe(true); // at start
    expect(staffCanJoin(s, at("2026-12-14T14:00:00Z"))).toBe(true); // 60 + 30 min after start
    expect(staffCanJoin(s, at("2026-12-14T14:01:00Z"))).toBe(false); // past the grace
  });
});
