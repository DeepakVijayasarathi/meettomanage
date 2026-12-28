import { describe, expect, it } from "vitest";
import { formatElapsedSeconds, scheduledElapsedSeconds } from "./classTimer";

describe("scheduled class timer", () => {
  const start = "2026-12-28T10:00:00.000Z";
  const startMs = Date.parse(start);

  it("does not start before the scheduled time and starts at zero", () => {
    expect(scheduledElapsedSeconds(start, startMs - 1)).toBeNull();
    expect(scheduledElapsedSeconds(start, startMs)).toBe(0);
  });

  it("shows elapsed scheduled time when joining after class start", () => {
    expect(scheduledElapsedSeconds(start, startMs + 65_000)).toBe(65);
    expect(scheduledElapsedSeconds(null, startMs + 65_000)).toBeNull();
    expect(scheduledElapsedSeconds("invalid", startMs + 65_000)).toBeNull();
  });

  it("formats elapsed time as total minutes and seconds", () => {
    expect(formatElapsedSeconds(65)).toBe("01:05");
    expect(formatElapsedSeconds(3600)).toBe("60:00");
  });
});
