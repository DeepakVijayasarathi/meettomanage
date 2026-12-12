import { afterEach, describe, expect, it } from "vitest";
import { setUserTimeZone } from "./datetime";
import { describePreferredSlot, familyTimes, formatInZone, isAcademyClock, weeklySlotIn, zoneCity, zoneOffsetMinutes } from "./familyTime";

afterEach(() => setUserTimeZone(null));

describe("zoneOffsetMinutes", () => {
  const winter = new Date("2026-01-15T12:00:00Z");
  const summer = new Date("2026-07-15T12:00:00Z");
  it("gives India +330 all year", () => {
    expect(zoneOffsetMinutes("Asia/Kolkata", winter)).toBe(330);
    expect(zoneOffsetMinutes("Asia/Kolkata", summer)).toBe(330);
  });
  it("follows daylight saving", () => {
    expect(zoneOffsetMinutes("America/New_York", winter)).toBe(-300);
    expect(zoneOffsetMinutes("America/New_York", summer)).toBe(-240);
    expect(zoneOffsetMinutes("Australia/Melbourne", winter)).toBe(660);
    expect(zoneOffsetMinutes("Australia/Melbourne", summer)).toBe(600);
  });
  it("is 0 for UTC and for an unknown zone", () => {
    expect(zoneOffsetMinutes("UTC", winter)).toBe(0);
    expect(zoneOffsetMinutes("Not/AZone", winter)).toBe(0);
  });
});

describe("isAcademyClock / zoneCity", () => {
  it("treats empty and India as the academy clock", () => {
    expect(isAcademyClock(null)).toBe(true);
    expect(isAcademyClock(undefined)).toBe(true);
    expect(isAcademyClock("Asia/Kolkata")).toBe(true);
    expect(isAcademyClock("Asia/Colombo")).toBe(true); // same +5:30 offset
  });
  it("treats other offsets as different", () => {
    expect(isAcademyClock("America/New_York")).toBe(false);
    expect(isAcademyClock("Asia/Dubai")).toBe(false);
  });
  it("names the city", () => {
    expect(zoneCity("Australia/Melbourne")).toBe("Melbourne");
    expect(zoneCity("America/Port_of_Spain")).toBe("Port of Spain");
    expect(zoneCity("UTC")).toBe("UTC");
  });
});

describe("formatInZone", () => {
  it("shows the family's day, time and zone", () => {
    // 3:30 AM IST Tuesday 22 Dec 2026 = 5:00 PM Monday in New York (EST)
    const text = formatInZone(new Date("2026-12-21T22:00:00Z"), "America/New_York");
    expect(text).toContain("Mon");
    expect(text).toContain("5:00 PM");
    expect(text).toMatch(/EST/);
  });
});

describe("familyTimes", () => {
  it("is empty with no parent zones or no date/time", () => {
    expect(familyTimes("2026-12-22", "03:30", undefined)).toEqual([]);
    expect(familyTimes("2026-12-22", "03:30", [])).toEqual([]);
    expect(familyTimes("", "03:30", ["America/New_York"])).toEqual([]);
  });
  it("skips parents on the viewer's own clock", () => {
    expect(familyTimes("2026-12-22", "03:30", ["Asia/Kolkata", "Asia/Colombo"])).toEqual([]);
  });
  it("lists the family's local time for a different zone and de-duplicates", () => {
    const out = familyTimes("2026-12-22", "03:30", ["America/New_York", "America/New_York"]);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain("Mon");
    expect(out[0]).toContain("5:00 PM");
  });
  it("ignores an unknown zone without failing", () => {
    expect(familyTimes("2026-12-22", "03:30", ["Not/AZone"])).toEqual([]);
  });
});

describe("weeklySlotIn", () => {
  it("is the same slot when the zones match", () => {
    expect(weeklySlotIn("Tue", "18:00", "Asia/Kolkata", "Asia/Kolkata")).toEqual({ day: "Tue", time: "18:00" });
  });
  it("changes the weekday across midnight (Melbourne ahead of India by 4:30–5:30)", () => {
    const r = weeklySlotIn("Tue", "00:30", "Australia/Melbourne", "Asia/Kolkata");
    expect(r?.day).toBe("Mon");
    expect(["19:00", "20:00"]).toContain(r?.time); // DST-dependent hour
  });
  it("rejects a bad weekday or time", () => {
    expect(weeklySlotIn("Funday", "10:00", "Asia/Kolkata", "UTC")).toBeNull();
    expect(weeklySlotIn("Tue", "10am", "Asia/Kolkata", "UTC")).toBeNull();
  });
});

describe("describePreferredSlot", () => {
  it("is plain for an India-time family", () => {
    expect(describePreferredSlot("Tue", "18:00", null)).toBe("Tue 6:00 PM");
    expect(describePreferredSlot("Tue", "18:00", "Asia/Kolkata")).toBe("Tue 6:00 PM");
  });
  it("shows the IST equivalent for a family abroad", () => {
    const text = describePreferredSlot("Tue", "18:00", "America/New_York");
    expect(text).toContain("Tue 6:00 PM New York");
    expect(text).toContain("IST");
  });
  it("formats midnight and noon in 12-hour style", () => {
    expect(describePreferredSlot("Mon", "00:05", null)).toBe("Mon 12:05 AM");
    expect(describePreferredSlot("Mon", "12:00", null)).toBe("Mon 12:00 PM");
  });
  it("describes each slot of a group batch", () => {
    expect(describePreferredSlot("Sat", "16:00,18:00", null)).toBe("Sat 4:00 PM + Sat 6:00 PM");
  });
});
