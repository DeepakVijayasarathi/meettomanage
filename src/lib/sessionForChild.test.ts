import { describe, expect, it } from "vitest";
import { sessionBelongsToChild } from "./sessionForChild";

const family = [
  { id: "c1", name: "Tanvik Rao" },
  { id: "c2", name: "Laksh Rao" },
];
const cls = (over: Record<string, unknown>) => ({ childIds: [], ...over }) as never;

describe("sessionBelongsToChild", () => {
  it("uses childIds for a batch class", () => {
    expect(sessionBelongsToChild(cls({ childIds: ["c1"] }), "c1", family)).toBe(true);
    expect(sessionBelongsToChild(cls({ childIds: ["c1"] }), "c2", family)).toBe(false);
  });
  it("shows a demo only under the child named on the booking", () => {
    const demo = cls({ demoChildName: "Laksh" });
    expect(sessionBelongsToChild(demo, "c2", family)).toBe(true);
    expect(sessionBelongsToChild(demo, "c1", family)).toBe(false);
  });
  it("matches on full name regardless of case and spaces", () => {
    expect(sessionBelongsToChild(cls({ demoChildName: "  TANVIK RAO " }), "c1", family)).toBe(true);
  });
  it("keeps a demo visible when it names nobody in the family", () => {
    expect(sessionBelongsToChild(cls({ demoChildName: "Someone Else" }), "c1", family)).toBe(true);
  });
  it("keeps a demo with no child name visible for every child", () => {
    expect(sessionBelongsToChild(cls({}), "c1", family)).toBe(true);
    expect(sessionBelongsToChild(cls({ demoChildName: "   " }), "c2", family)).toBe(true);
  });
});
