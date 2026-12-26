import { describe, expect, it } from "vitest";
import { isYearEndOfferLive, offerTimeLeft } from "./YearEndOffer";

describe("year-end offer window", () => {
  it("is live up to the end of 5 January 2027 IST", () => {
    expect(isYearEndOfferLive(new Date("2026-12-25T09:00:00+05:30"))).toBe(true);
    expect(isYearEndOfferLive(new Date("2027-01-05T23:00:00+05:30"))).toBe(true);
  });
  it("hides itself after the deadline", () => {
    expect(isYearEndOfferLive(new Date("2027-01-06T00:00:01+05:30"))).toBe(false);
  });
  it("counts down to the deadline and never goes negative", () => {
    expect(offerTimeLeft(new Date("2027-01-05T23:59:00+05:30"))).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 59 });
    expect(offerTimeLeft(new Date("2027-01-04T23:59:59+05:30"))).toEqual({ days: 1, hours: 0, minutes: 0, seconds: 0 });
    expect(offerTimeLeft(new Date("2028-01-01T00:00:00+05:30"))).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});
