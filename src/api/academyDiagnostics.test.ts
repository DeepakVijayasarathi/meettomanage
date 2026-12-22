import { describe, expect, it } from "vitest";
import { normalizeDiagnostics, verdictView } from "./academyDiagnostics";

describe("diagnostics mapping", () => {
  it("maps each verdict to plain language and tone", () => {
    expect(verdictView("student_network")).toMatchObject({ label: "Their own network", tone: "warn" });
    expect(verdictView("device_overloaded").label).toBe("Overloaded device");
    expect(verdictView("likely_server")).toMatchObject({ tone: "bad" });
    expect(verdictView("something_new")).toMatchObject({ label: "Unclear", tone: "info" });
  });

  it("returns null for an old API payload and tolerates missing fields", () => {
    expect(normalizeDiagnostics(null)).toBeNull();
    expect(normalizeDiagnostics({ overall: "healthy" })).toBeNull();
    const d = normalizeDiagnostics({ verdicts: [{ participant: "Hrida", verdict: "student_network" }, "junk"], devices: [{ browser: "Chrome 120", sessions: "x" }] })!;
    expect(d.verdicts).toHaveLength(1);
    expect(d.verdicts[0]).toMatchObject({ participant: "Hrida", className: "Class", reason: "" });
    expect(d.devices[0]).toMatchObject({ sessions: 0, deviceClass: "unknown" });
    expect(d.networks).toEqual([]);
    expect(d.serverVsClient.clientSideIncidents).toBe(0);
  });
});
