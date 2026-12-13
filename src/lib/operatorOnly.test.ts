import { describe, expect, it } from "vitest";
import { isOperatorOnlyPath } from "./operatorOnly";

describe("operator-only routes", () => {
  it("matches Server Monitoring in every portal that lists it, including sub-pages", () => {
    for (const p of ["/admin/monitoring", "/admin/monitoring/", "/itadmin/monitoring", "/executive/monitoring", "/admin/monitoring/web-1", "/admin/monitoring/network-alerts"]) expect(isOperatorOnlyPath(p), p).toBe(true);
  });
  it("does not match other pages", () => {
    for (const p of ["/admin", "/admin/reports", "/admin/monitoring-notes", "/teacher/monitoring", "/platform/monitoring", "/admin/settings"]) expect(isOperatorOnlyPath(p), p).toBe(false);
  });
});
