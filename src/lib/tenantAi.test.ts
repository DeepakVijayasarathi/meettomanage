import { describe, expect, it } from "vitest";
import { isTenantAiPath } from "./tenantAi";

describe("tenant AI route policy", () => {
  it("recognises tenant AI surfaces", () => {
    expect(["/admin/ai-insights", "/admin/mito-insights", "/parent/mito", "/admin/chatbot", "/desktop/ai-workspace", "/teacher/mito-review", "/teacher/doubts"].every(isTenantAiPath)).toBe(true);
  });
  it("keeps standard workflows available", () => {
    expect(["/admin/reports", "/admin/billing", "/parent/schedule"].some(isTenantAiPath)).toBe(false);
  });
});
