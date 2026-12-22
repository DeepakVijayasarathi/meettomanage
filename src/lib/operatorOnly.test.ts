import { describe, expect, it } from "vitest";
import { isAcademyHealthPath, isOperatorOnlyPath } from "./operatorOnly";

describe("operator-only routes", () => {
  it("matches Server Monitoring in every portal that lists it, including sub-pages", () => {
    for (const p of ["/itadmin/monitoring", "/executive/monitoring", "/admin/monitoring/web-1", "/admin/monitoring/network-alerts"]) expect(isOperatorOnlyPath(p), p).toBe(true);
  });
  it("keeps the admin infrastructure sub-pages operator-only but serves /admin/monitoring as Academy health", () => {
    for (const p of ["/admin/monitoring", "/admin/monitoring/"]) { expect(isAcademyHealthPath(p), p).toBe(true); expect(isOperatorOnlyPath(p), p).toBe(false); }
    for (const p of ["/admin/monitoring/web-1", "/itadmin/monitoring", "/executive/monitoring"]) expect(isAcademyHealthPath(p), p).toBe(false);
  });
  it("does not match other pages", () => {
    for (const p of ["/admin", "/admin/reports", "/admin/monitoring-notes", "/teacher/monitoring", "/platform/monitoring", "/admin/settings"]) expect(isOperatorOnlyPath(p), p).toBe(false);
  });
});
