import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import QaMonitor from "./QaMonitor";
import type { BrowserRunStatus, TestRunDetail, TestRunSummary } from "@/api/saas";

const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });

const detail: TestRunDetail = {
  id: "run-1", createdAtUtc: "2026-12-13T10:00:00Z", startedAtUtc: null, source: "qa-run", environment: "live-test", commit: null,
  totals: { total: 7, passed: 5, failed: 1, skipped: 1, durationMs: 90_000 },
  suites: [
    { area: "e2e", level: "smoke", module: "Smoke", total: 2, passed: 2, failed: 0, skipped: 0, durationMs: 4_000, failures: [],
      cases: [{ name: "sign-in page renders the form", status: "passed", durationMs: 900, message: null }, { name: "API is reachable", status: "passed", durationMs: 300, message: null }] },
    { area: "e2e", level: "uat", module: "Child And Student", total: 3, passed: 2, failed: 1, skipped: 0, durationMs: 60_000,
      failures: [{ name: "parent sees the child", message: "not visible" }],
      cases: [{ name: "admin approves the enrollment", status: "passed", durationMs: 5_000, message: null }, { name: "parent sees the child", status: "failed", durationMs: 20_000, message: "not visible" }, { name: "parent submits the form", status: "passed", durationMs: 30_000, message: null }] },
    { area: "backend", module: "Billing", total: 2, passed: 1, failed: 0, skipped: 1, durationMs: 100, failures: [] }, // untagged = regression
  ],
};
const summary: TestRunSummary = {
  id: "run-1", createdAtUtc: detail.createdAtUtc, startedAtUtc: null, source: "qa-run", environment: "live-test", commit: null, totals: detail.totals, modules: 3, failedModules: 1,
  levels: { smoke: { total: 2, passed: 2, failed: 0, skipped: 0, durationMs: 4_000 }, uat: { total: 3, passed: 2, failed: 1, skipped: 0, durationMs: 60_000 }, regression: { total: 2, passed: 1, failed: 0, skipped: 1, durationMs: 100 } },
};

function mockApi(runs: TestRunSummary[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/platform/test-runs/run-1")) return json(detail);
    if (url.includes("/api/platform/test-runs")) return json(runs);
    return json([]);
  });
}

describe("platform QA monitor", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); sessionStorage.setItem("mtm.platformToken", "platform-token"); });

  it("shows the three QA levels with their own results and lists the cases of the selected level", async () => {
    mockApi([summary]);
    const user = userEvent.setup();
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);

    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([expect.stringContaining("Smoke"), expect.stringContaining("Regression"), expect.stringContaining("UAT")]);
    expect(tabs[0]).toHaveTextContent("2/2");
    expect(tabs[2]).toHaveTextContent("1 failing");

    // Smoke is selected first: its group opens to show every case
    const smoke = within(await screen.findByRole("table"));
    await user.click(await smoke.findByRole("button", { name: "Smoke" }));
    expect(await screen.findByText("sign-in page renders the form")).toBeInTheDocument();
    expect(screen.queryByText("Child And Student")).not.toBeInTheDocument();

    await user.click(tabs[2]);
    const uat = within(await screen.findByRole("table"));
    await user.click(await uat.findByRole("button", { name: "Child And Student" }));
    expect(await screen.findByText("admin approves the enrollment")).toBeInTheDocument();
    expect(screen.getByText("not visible")).toBeInTheDocument();
  });

  it("treats suites without a level as regression", async () => {
    mockApi([summary]);
    const user = userEvent.setup();
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);
    await user.click((await screen.findAllByRole("tab"))[1]);
    expect(await within(await screen.findByRole("table")).findByText("Billing")).toBeInTheDocument();
  });

  it("explains how to run a level when none has been submitted", async () => {
    mockApi([]);
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);
    expect(await screen.findByText(/No Smoke run has been submitted yet/)).toBeInTheDocument();
    expect(screen.getByText(/--only live --level smoke/)).toBeInTheDocument();
  });

  it("runs smoke from one button, then shows the new result", async () => {
    let submitted = false;
    const fresh: TestRunSummary = { ...summary, id: "run-2", levels: { smoke: { total: 12, passed: 12, failed: 0, skipped: 0, durationMs: 2_000 } } };
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/api/platform/test-runs/smoke")) { submitted = true; return json({ ...detail, id: "run-2", totals: { total: 12, passed: 12, failed: 0, skipped: 0, durationMs: 2_000 } }); }
      if (url.includes("/api/platform/test-runs/run-")) return json(detail);
      if (url.includes("/api/platform/test-runs")) return json(submitted ? [fresh] : []);
      return json([]);
    });
    const user = userEvent.setup();
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);

    await user.click(await screen.findByRole("button", { name: "Run smoke now" }));
    expect(await screen.findByText("Smoke finished: all 12 checks passed.")).toBeInTheDocument();
    expect(calls.some(c => c.startsWith("POST ") && c.endsWith("/api/platform/test-runs/smoke"))).toBe(true);
    expect(await screen.findByText("12/12")).toBeInTheDocument();
  });

  it("offers the one-button run only on smoke, and shows server errors", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) =>
      init?.method === "POST" ? new Response(JSON.stringify({ detail: "A smoke run is already in progress." }), { status: 409 }) : json([]));
    const user = userEvent.setup();
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);

    await user.click(await screen.findByRole("button", { name: "Run smoke now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already in progress");

    await user.click((await screen.findAllByRole("tab"))[1]);
    expect(screen.queryByRole("button", { name: "Run smoke now" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run Regression in browser" })).toBeInTheDocument();
  });

  const status = (over: Partial<BrowserRunStatus> = {}): BrowserRunStatus => ({ configured: true, queued: false, running: false, lastResult: null, lastBuild: null, lastStartedUtc: null, ...over });

  it("explains that browser runs need Jenkins when it is not set up", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => String(input).endsWith("/browser/status") ? json(status({ configured: false })) : json([]));
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);
    expect(await screen.findByText(/Browser runs are not set up yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run Smoke in browser" })).toBeDisabled();
  });

  it("starts a UAT browser run from the button and shows it queued", async () => {
    let started = false;
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/browser/uat")) { started = true; return json({ message: "Started a uat run. It takes a few minutes; results appear here when it finishes." }); }
      if (url.endsWith("/browser/status")) return json(status({ queued: started }));
      return json([]);
    });
    const user = userEvent.setup();
    render(<MemoryRouter><QaMonitor /></MemoryRouter>);

    await user.click((await screen.findAllByRole("tab"))[2]);
    await user.click(await screen.findByRole("button", { name: "Run UAT in browser" }));
    expect(await screen.findByText(/Started a uat run/)).toBeInTheDocument();
    expect(calls.some(c => c.startsWith("POST ") && c.endsWith("/api/platform/test-runs/browser/uat"))).toBe(true);
    expect(await screen.findByRole("button", { name: "Queued in Jenkins…" })).toBeDisabled();
  });

  it("checks on a running job and shows the new results when it finishes", async () => {
    let finished = false;
    let runsFetches = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/browser/status")) return json(finished ? status({ lastResult: "SUCCESS", lastBuild: 4 }) : status({ running: true }));
      if (url.endsWith("/test-runs")) { runsFetches++; return json([]); }
      return json([]);
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<MemoryRouter><QaMonitor /></MemoryRouter>);
      expect(await screen.findByRole("button", { name: "Running in browser…" })).toBeDisabled();
      const before = runsFetches;
      finished = true;
      await vi.advanceTimersByTimeAsync(8500);
      expect(await screen.findByText("Browser run finished: all checks passed.")).toBeInTheDocument();
      expect(runsFetches).toBeGreaterThan(before);
      expect(screen.getByRole("button", { name: "Run Smoke in browser" })).toBeEnabled();
    } finally { vi.useRealTimers(); }
  });
});
