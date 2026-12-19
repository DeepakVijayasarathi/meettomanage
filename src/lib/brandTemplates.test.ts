import { describe, expect, it } from "vitest";
import { BRAND_TEMPLATES, isHexColor, matchingBrandTemplate } from "./brandTemplates";

describe("brand templates", () => {
  it("provides unique templates with valid complete color pairs", () => {
    expect(BRAND_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(BRAND_TEMPLATES.map((template) => template.id)).size).toBe(BRAND_TEMPLATES.length);
    for (const template of BRAND_TEMPLATES) {
      expect(isHexColor(template.primaryColor)).toBe(true);
      expect(isHexColor(template.accentColor)).toBe(true);
      expect(isHexColor(template.backgroundColor)).toBe(true);
      expect(isHexColor(template.cardColor)).toBe(true);
      expect(isHexColor(template.sidebarColor)).toBe(true);
    }
  });

  it("matches a selected palette without case sensitivity", () => {
    expect(matchingBrandTemplate("#1e3a5f", "#e63329")).toBe("academy");
    const academy = BRAND_TEMPLATES[0];
    expect(matchingBrandTemplate(academy.primaryColor, academy.accentColor, academy)).toBe("academy");
    expect(matchingBrandTemplate(academy.primaryColor, academy.accentColor, { ...academy, radius: "1rem" })).toBeUndefined();
    expect(matchingBrandTemplate("#000000", "#ffffff")).toBeUndefined();
  });

  it("rejects partial or malformed colors", () => {
    expect(isHexColor("#123")).toBe(false);
    expect(isHexColor("1E3A5F")).toBe(false);
    expect(isHexColor("#GGGGGG")).toBe(false);
  });
});
