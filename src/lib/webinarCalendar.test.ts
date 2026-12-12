import { describe, expect, it } from "vitest";
import { readWebinarSchedule, webinarCalendarUrl } from "./webinarCalendar";

const params = (start?: string, end?: string) => {
  const p = new URLSearchParams();
  if (start) p.set("start", start);
  if (end) p.set("end", end);
  return p;
};

describe("readWebinarSchedule", () => {
  it("reads a valid UTC window", () => {
    const s = readWebinarSchedule(params("2026-12-20T10:00:00.000Z", "2026-12-20T11:00:00.000Z"));
    expect(s?.startsAt.toISOString()).toBe("2026-12-20T10:00:00.000Z");
    expect(s?.endsAt.toISOString()).toBe("2026-12-20T11:00:00.000Z");
  });
  it("rejects missing values", () => {
    expect(readWebinarSchedule(params())).toBeNull();
    expect(readWebinarSchedule(params("2026-12-20T10:00:00.000Z"))).toBeNull();
  });
  it("rejects anything that is not an exact UTC instant", () => {
    expect(readWebinarSchedule(params("2026-12-20T10:00:00Z", "2026-12-20T11:00:00Z"))).toBeNull();
    expect(readWebinarSchedule(params("2026-12-20T10:00:00.000+05:30", "2026-12-20T11:00:00.000Z"))).toBeNull();
  });
  it("rejects an impossible date and a non-positive duration", () => {
    expect(readWebinarSchedule(params("2026-13-40T10:00:00.000Z", "2026-13-40T11:00:00.000Z"))).toBeNull();
    expect(readWebinarSchedule(params("2026-12-20T11:00:00.000Z", "2026-12-20T10:00:00.000Z"))).toBeNull();
    expect(readWebinarSchedule(params("2026-12-20T10:00:00.000Z", "2026-12-20T10:00:00.000Z"))).toBeNull();
  });
});

describe("webinarCalendarUrl", () => {
  it("builds a Google Calendar template link in compact UTC form", () => {
    const url = new URL(
      webinarCalendarUrl(
        { startsAt: new Date("2026-12-20T10:00:00.000Z"), endsAt: new Date("2026-12-20T11:30:00.000Z") },
        "https://example.com/webinar/x",
        "Demo"
      )
    );
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/r/eventedit");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Demo");
    expect(url.searchParams.get("dates")).toBe("20261220T100000Z/20261220T113000Z");
    expect(url.searchParams.get("location")).toBe("https://example.com/webinar/x");
  });
});
