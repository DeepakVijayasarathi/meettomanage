import { describe, expect, it } from "vitest";
import { cancelledByLabel, holidayNameFromReason, parseCancellation } from "./cancelledBy";

describe("parseCancellation", () => {
  it("splits who and details", () => {
    expect(parseCancellation("Cancelled by Asha (Teacher): child unwell")).toEqual({ who: "Asha (Teacher)", details: "child unwell" });
  });
  it("keeps colons inside the details", () => {
    expect(parseCancellation("Cancelled by Ravi (Admin): note: power cut")).toEqual({ who: "Ravi (Admin)", details: "note: power cut" });
  });
  it("returns who with empty details when there is no separator", () => {
    expect(parseCancellation("Cancelled by Ravi (Admin)")).toEqual({ who: "Ravi (Admin)", details: "" });
  });
  it("treats an old free-text reason as details only", () => {
    expect(parseCancellation("  Rain  ")).toEqual({ who: null, details: "Rain" });
  });
  it("copes with null, undefined and empty", () => {
    for (const v of [null, undefined, ""]) expect(parseCancellation(v)).toEqual({ who: null, details: "" });
  });
});

describe("cancelledByLabel", () => {
  const cancelled = (cancellationReason?: string | null) => ({ status: "cancelled", cancellationReason });
  it("is undefined for a class that is not cancelled", () => {
    expect(cancelledByLabel({ status: "scheduled", cancellationReason: "Cancelled by A (Admin): x" })).toBeUndefined();
  });
  it("uses the role in brackets", () => {
    expect(cancelledByLabel(cancelled("Cancelled by Asha (Teacher): x"))).toBe("Cancelled by Teacher");
    expect(cancelledByLabel(cancelled("Cancelled by Ravi (Admin): x"))).toBe("Cancelled by Admin");
  });
  it("maps the parent group wording to Parent", () => {
    expect(cancelledByLabel(cancelled("Cancelled by Every parent: x"))).toBe("Cancelled by Parent");
  });
  it("falls back to the name when there is no role", () => {
    expect(cancelledByLabel(cancelled("Cancelled by the academy: holiday"))).toBe("Cancelled by the academy");
  });
  it("is undefined for old reasons that don't say who", () => {
    expect(cancelledByLabel(cancelled("Rain"))).toBeUndefined();
    expect(cancelledByLabel(cancelled(null))).toBeUndefined();
  });
});

describe("holidayNameFromReason", () => {
  it("extracts the holiday name", () => {
    expect(holidayNameFromReason("Cancelled by Ravi (Admin): holiday — Diwali")).toBe("Diwali");
    expect(holidayNameFromReason("Cancelled by the academy: holiday - Christmas Day")).toBe("Christmas Day");
  });
  it("stops at a semicolon", () => {
    expect(holidayNameFromReason("holiday — Holi; rescheduled")).toBe("Holi");
  });
  it("is null for ordinary reasons and empty input", () => {
    expect(holidayNameFromReason("Teacher unwell")).toBeNull();
    expect(holidayNameFromReason(null)).toBeNull();
    expect(holidayNameFromReason(undefined)).toBeNull();
  });
});
