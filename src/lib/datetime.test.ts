import { afterEach, describe, expect, it } from "vitest";
import {
  getUserTimeZone,
  localToUtcIso,
  setUserTimeZone,
  utcIsoToLocalDateTime,
  utcIsoToZonedDateTime,
  zonedToUtcIso,
} from "./datetime";

afterEach(() => setUserTimeZone(null));

describe("zonedToUtcIso", () => {
  it("converts India wall-clock time (+5:30) to UTC", () => {
    expect(zonedToUtcIso("2026-12-12", "18:00", "Asia/Kolkata")).toBe("2026-12-12T12:30:00.000Z");
  });

  it("rolls back a day when the zone is ahead of UTC at midnight", () => {
    expect(zonedToUtcIso("2026-12-12", "01:00", "Asia/Kolkata")).toBe("2026-12-11T19:30:00.000Z");
  });

  it("follows daylight saving: New York is -5 in winter and -4 in summer", () => {
    expect(zonedToUtcIso("2026-01-15", "12:00", "America/New_York")).toBe("2026-01-15T17:00:00.000Z");
    expect(zonedToUtcIso("2026-07-15", "12:00", "America/New_York")).toBe("2026-07-15T16:00:00.000Z");
  });

  it("handles a half-hour-offset southern zone", () => {
    expect(zonedToUtcIso("2026-12-12", "12:00", "Australia/Adelaide")).toBe("2026-12-12T01:30:00.000Z");
  });

  it("is the identity for UTC", () => {
    expect(zonedToUtcIso("2026-12-12", "09:15", "UTC")).toBe("2026-12-12T09:15:00.000Z");
  });
});

describe("utcIsoToZonedDateTime", () => {
  it("splits a UTC instant into the zone's date and time", () => {
    expect(utcIsoToZonedDateTime("2026-12-12T12:30:00.000Z", "Asia/Kolkata")).toEqual({ date: "2026-12-12", time: "18:00" });
  });

  it("moves to the next calendar day when the zone is far ahead", () => {
    expect(utcIsoToZonedDateTime("2026-12-12T20:00:00.000Z", "Asia/Kolkata")).toEqual({ date: "2026-12-13", time: "01:30" });
  });

  it("moves to the previous day for a zone behind UTC", () => {
    expect(utcIsoToZonedDateTime("2026-12-12T03:00:00.000Z", "America/Los_Angeles")).toEqual({ date: "2026-12-11", time: "19:00" });
  });

  it("round-trips with zonedToUtcIso across zones and seasons", () => {
    for (const zone of ["Asia/Kolkata", "America/New_York", "Europe/London", "Australia/Melbourne", "Asia/Dubai"]) {
      for (const date of ["2026-01-10", "2026-07-10"]) {
        const iso = zonedToUtcIso(date, "17:45", zone);
        expect(utcIsoToZonedDateTime(iso, zone)).toEqual({ date, time: "17:45" });
      }
    }
  });
});

describe("user timezone preference", () => {
  it("defaults to Asia/Kolkata when nothing is set", () => {
    expect(getUserTimeZone()).toBe("Asia/Kolkata");
  });

  it("uses the saved zone for the local helpers, then falls back when cleared", () => {
    setUserTimeZone("America/New_York");
    expect(getUserTimeZone()).toBe("America/New_York");
    expect(localToUtcIso("2026-01-15", "12:00")).toBe("2026-01-15T17:00:00.000Z");
    expect(utcIsoToLocalDateTime("2026-01-15T17:00:00.000Z")).toEqual({ date: "2026-01-15", time: "12:00" });
    setUserTimeZone(null);
    expect(getUserTimeZone()).toBe("Asia/Kolkata");
  });
});
