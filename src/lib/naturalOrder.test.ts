import { describe, expect, it } from "vitest";
import { inNameOrder } from "./naturalOrder";

describe("inNameOrder", () => {
  it("puts lessons in number order", () => {
    const names = ["Day 10 - x", "day 2 - e sound", "Day 1 - a", "Day 16 - u sound", "Level 10", "Level 9"];
    expect(inNameOrder(names, (n) => n)).toEqual(["Day 1 - a", "day 2 - e sound", "Day 10 - x", "Day 16 - u sound", "Level 9", "Level 10"]);
  });
});
