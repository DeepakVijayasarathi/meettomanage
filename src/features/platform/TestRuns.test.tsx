import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import TestRuns from "./TestRuns";
import { formatDuration, passRate } from "./testRunMetrics";
import type { TestRunDetail, TestRunSummary } from "@/api/saas";

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });

const detail: TestRunDetail = {
  id: "run-1", createdAtUtc: "2026-12-12T10:00:00Z", startedAtUtc: null, source: "qa-run", environment: "uat", commit: "abcdef1234567",
  totals: { total: 30, passed: 26, failed: 2, skipped: 2, durationMs: 65_000 },
  suites: [
    { area: "backend", module: "Billing", total: 10, passed: 8, failed: 2, skipped: 0, durationMs: 4_000, failures: [{ name: "Invoice_total_includes_gst", message: "Expected 118 but was 100" }] },
    { area: "backend", module: "Auth", total: 12, passed: 12, failed: 0, skipped: 0, durationMs: 900, failures: [] },
    { area: "web", module: "platform", total: 8, passed: 6, failed: 0, skipped: 2, durationMs: 60_000, failures: [] },
  ],
};
const summary: TestRunSummary = { id: "run-1", createdAtUtc: detail.createdAtUtc, startedAtUtc: null, source: "qa-run", environment: "uat", commit: detail.commit, totals: detail.totals, modules: 3, failedModules: 1 };

function mockApi(runs: TestRunSummary[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/platform/test-runs/run-1")) return json(detail);
    if (url.includes("/api/platform/test-runs")) return json(runs);
    return json([]);
  });
}

describe("platform test runs", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); sessionStorage.setItem("mtm.platformToken", "platform-token"); });

  it("computes pass rate and durations", () => {
    expect(passRate(0, 0)).toBe(0);
    expect(passRate(26, 30)).toBe(86.7);
    expect([formatDuration(250), formatDuration(4_000), formatDuration(65_000)]).toEqual(["250 ms", "4.0 s", "1 m 5 s"]);
  });

  it("lists every module of the latest run with its totals and status", async () => {
    mockApi([summary]);
    render(<MemoryRouter><TestRuns /></MemoryRouter>);

    const table = within(await screen.findByRole("table"));
    expect(await table.findByText("Billing")).toBeInTheDocument();
    expect(table.getByText("Auth")).toBeInTheDocument();
    expect(table.getByText("platform")).toBeInTheDocument();
    expect(table.getByText("Failing")).toBeInTheDocument();
    expect(table.getAllByText("Passing")).toHaveLength(2);

  });

  it("filters to failing modules and reveals the failure message", async () => {
    mockApi([summary]);
    const user = userEvent.setup();
    render(<MemoryRouter><TestRuns /></MemoryRouter>);
    const table = within(await screen.findByRole("table"));
    expect(await table.findByText("Auth")).toBeInTheDocument();

    await user.click(screen.getByLabelText("Failing only"));
    expect(table.queryByText("Auth")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Billing" }));
    const row = screen.getByText("Invoice_total_includes_gst").closest("li")!;
    expect(within(row).getByText(/Expected 118 but was 100/)).toBeInTheDocument();
  });

  it("explains how to record a run when none exist", async () => {
    mockApi([]);
    render(<MemoryRouter><TestRuns /></MemoryRouter>);
    expect(await screen.findByText(/No test runs have been submitted yet/)).toBeInTheDocument();
  });
});
