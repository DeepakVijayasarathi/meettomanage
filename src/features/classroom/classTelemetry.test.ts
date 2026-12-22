import { beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
let enabled = true;
vi.mock("@/lib/api", () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a), apiEnabled: () => enabled }));

import { MAX_PER_PAGE, collectNetwork, parseUserAgent, reportClassTelemetry, resetTelemetryThrottle } from "./classTelemetry";

const SID = "123e4567-e89b-12d3-a456-426614174000";

describe("class telemetry reporter", () => {
  beforeEach(() => { apiFetch.mockReset(); apiFetch.mockResolvedValue(undefined); resetTelemetryThrottle(); enabled = true; vi.useRealTimers(); });

  it("sends a keepalive POST with coarse device facts and no PII", () => {
    expect(reportClassTelemetry(SID, "ice_failed", { detail: "boom", relayUsed: false })).toBe(true);
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe("/api/class-telemetry");
    expect(init.method).toBe("POST");
    expect(init.keepalive).toBe(true);
    const body = JSON.parse(init.body);
    expect(Object.keys(body).sort()).toEqual(["browser", "deviceClass", "detail", "kind", "network", "os", "relayUsed", "sessionId"].sort());
    expect(init.body).not.toMatch(/@|userAgent|Mozilla/);
    expect(init.body.length).toBeLessThan(2048);
  });

  it("never throws, even when fetch throws synchronously or rejects", () => {
    apiFetch.mockImplementationOnce(() => { throw new Error("sync"); });
    expect(() => reportClassTelemetry(SID, "reconnecting")).not.toThrow();
    apiFetch.mockRejectedValueOnce(new Error("async"));
    expect(() => reportClassTelemetry(SID, "connection_failed")).not.toThrow();
  });

  it("throttles the same kind, sends device_info once, and caps the total", () => {
    expect(reportClassTelemetry(SID, "reconnecting")).toBe(true);
    expect(reportClassTelemetry(SID, "reconnecting")).toBe(false);
    expect(reportClassTelemetry(SID, "device_info")).toBe(true);
    expect(reportClassTelemetry(SID, "device_info")).toBe(false);
    resetTelemetryThrottle();
    vi.useFakeTimers();
    let sent = 0;
    for (let i = 0; i < MAX_PER_PAGE + 5; i++) { vi.advanceTimersByTime(20_000); if (reportClassTelemetry(SID, "frozen_recovered")) sent++; }
    expect(sent).toBe(MAX_PER_PAGE);
  });

  it("is skipped for the recording observer, demo mode and non-class ids", () => {
    expect(reportClassTelemetry(SID, "ice_failed", { isRecordingObserver: true })).toBe(false);
    expect(reportClassTelemetry("not-a-guid", "ice_failed")).toBe(false);
    expect(reportClassTelemetry(undefined, "ice_failed")).toBe(false);
    enabled = false;
    expect(reportClassTelemetry(SID, "ice_failed")).toBe(false);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("collects only valid navigator.connection fields", () => {
    expect(collectNetwork({ connection: { type: "wifi", effectiveType: "4g", downlink: 10.456, rtt: 49.6, saveData: false } } as unknown as Navigator))
      .toEqual({ type: "wifi", effectiveType: "4g", downlinkMbps: 10.46, rttMs: 50, saveData: false });
    expect(collectNetwork({ connection: { type: "bluetooth", effectiveType: "5g", downlink: -1, rtt: Number.NaN } } as unknown as Navigator)).toEqual({ type: "unknown" });
    expect(collectNetwork({} as Navigator)).toEqual({});
  });

  it("derives browser, os and device class from the user agent", () => {
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36")).toEqual({ browser: "Chrome 120", os: "Android", deviceClass: "mobile" });
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/119.0 Safari/537.36 Edg/119.0")).toEqual({ browser: "Edge 119", os: "Windows", deviceClass: "desktop" });
    expect(parseUserAgent("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile Safari/604.1").deviceClass).toBe("tablet");
  });
});
