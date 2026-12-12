import { describe, expect, it } from "vitest";
import { summariseDays } from "./loginDays";

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

describe("summariseDays", () => {
  it("returns nothing when there are no sign-ins", () => expect(summariseDays([])).toEqual([]));

  it("groups by local day with first, last and count, newest day first", () => {
    const days = summariseDays([at(2026, 12, 10, 9, 5), at(2026, 12, 11, 8, 30), at(2026, 12, 11, 17, 45), at(2026, 12, 11, 13, 0)]);
    expect(days.map((d) => d.key)).toEqual(["2026-12-11", "2026-12-10"]);
    expect(days[0].count).toBe(3);
    expect(days[0].first.getHours()).toBe(8);
    expect(days[0].last.getHours()).toBe(17);
    expect(days[1].count).toBe(1);
    expect(days[1].first.getTime()).toBe(days[1].last.getTime());
  });

  it("splits sign-ins either side of local midnight into separate days", () => {
    const days = summariseDays([at(2026, 12, 11, 23, 59), at(2026, 12, 12, 0, 1)]);
    expect(days.map((d) => d.key)).toEqual(["2026-12-12", "2026-12-11"]);
  });

  it("does not depend on the order the server sends", () => {
    const a = summariseDays([at(2026, 12, 11, 9), at(2026, 12, 11, 15)]);
    const b = summariseDays([at(2026, 12, 11, 15), at(2026, 12, 11, 9)]);
    expect(a[0].first.getTime()).toBe(b[0].first.getTime());
    expect(a[0].last.getTime()).toBe(b[0].last.getTime());
  });
});
