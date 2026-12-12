import { describe, expect, it } from "vitest";
import { BUILT_IN_GAMES, GAME_CATEGORIES } from "./learningGameCatalog";

describe("built-in learning games", () => {
  it("has unique slugs and covers every subject", () => {
    expect(new Set(BUILT_IN_GAMES.map((g) => g.slug)).size).toBe(BUILT_IN_GAMES.length);
    for (const subject of GAME_CATEGORIES) expect(BUILT_IN_GAMES.some((g) => g.category === subject)).toBe(true);
  });

  it("gives every choice round a prompt, a visual and its answer among 2-5 distinct choices", () => {
    for (const g of BUILT_IN_GAMES.filter((x) => x.gameType === "choice")) {
      expect(g.content.rounds?.length, g.slug).toBeGreaterThan(0);
      for (const r of g.content.rounds ?? []) {
        expect(r.prompt && r.visual, g.slug).toBeTruthy();
        expect(r.choices, `${g.slug}: ${r.visual}`).toContain(r.answer);
        expect(r.choices.length).toBeGreaterThanOrEqual(2);
        expect(r.choices.length).toBeLessThanOrEqual(5);
        expect(new Set(r.choices).size).toBe(r.choices.length);
      }
    }
  });

  it("gives every abacus game whole-number targets", () => {
    for (const g of BUILT_IN_GAMES.filter((x) => x.gameType === "abacus")) {
      expect(g.content.targets?.length, g.slug).toBeGreaterThan(0);
      expect(g.content.targets?.every((n) => Number.isInteger(n) && n >= 0 && n <= 10), g.slug).toBe(true);
    }
  });
});
