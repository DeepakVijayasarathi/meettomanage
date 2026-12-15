import { expect, it } from "vitest";
import { currentServices } from "./LeadServicesPanel";

const a = (detail: string, n: number) => ({ id: String(n), type: "Note", detail, createdAtUtc: `2026-12-1${n}T10:00:00Z` });

it("replays add and remove notes oldest first", () => {
  const services = currentServices([
    a("Service removed: React landing page", 3),
    a("Service added: React landing page | one-time | 3500", 1),
    a("Service added: SEO & Meta Ads management | monthly | 4000", 2),
    a("Some other note", 4),
  ]);
  expect(services).toEqual([{ name: "SEO & Meta Ads management", billing: "monthly", amount: 4000 }]);
});

it("ignores malformed service notes", () => {
  expect(currentServices([a("Service added: X | weekly | 10", 1), a("Service added: Y | monthly | abc", 2)])).toEqual([]);
});

import { buildQuoteHtml, reviewMonths } from "./LeadServicesPanel";

it("quote leaves pass-through items out of our fees and escapes names", () => {
  const html = buildQuoteHtml({ academy: "A & B <Co>", contact: "Sam" }, [
    { name: "SEO", billing: "monthly", amount: 4000 },
    { name: "Landing page", billing: "one-time", amount: 3500 },
    { name: "Meta ad budget", billing: "pass-through", amount: 3000 },
  ], 3);
  expect(html).toContain("A &amp; B &lt;Co&gt;");
  expect(html).toContain("₹7,500");        // first month = 4000 + 3500
  expect(html).toContain("₹4,000 / month");
  expect(html).toContain("end of month 3");
});

it("reads the latest review period note", () => {
  const n = (detail: string, d: number) => ({ id: String(d), type: "Note", detail, createdAtUtc: `2026-12-0${d}T00:00:00Z` });
  expect(reviewMonths([n("Review period: 3 months", 1), n("Review period: 6 months", 2)])).toBe(6);
  expect(reviewMonths([])).toBeNull();
});
