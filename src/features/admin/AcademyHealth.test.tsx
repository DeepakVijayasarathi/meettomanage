import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AcademyHealth from "./AcademyHealth";
import type { AcademyHealth as Health } from "@/api/academyHealth";

const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
const base: Health = {
  generatedAtUtc: "2026-12-22T10:00:00Z", overall: "healthy", headline: "Everything is running normally.",
  checks: [
    { key: "app", title: "Academy app", status: "ok", summary: "Your academy app is responding.", metrics: [{ label: "Response", value: "120 ms" }] },
    { key: "classes", title: "Classes", status: "ok", summary: "All classes started on time.", metrics: [] },
    { key: "connections", title: "Connections", status: "ok", summary: "No problems.", metrics: [] },
    { key: "recordings", title: "Recordings", status: "ok", summary: "Recordings are saving.", metrics: [] },
  ],
  drops: [],
};

function mockApi(health: Health | "fail") {
  let failed = health === "fail";
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/academy-health")) {
      if (failed) { failed = false; return new Response("boom", { status: 500 }); }
      return json(health === "fail" ? base : health);
    }
    if (url.includes("/api/status")) return json({ title: "", description: "", supportUrl: null, refreshSeconds: 60, overallStatus: "Operational", components: [{ key: "meetings", name: "Live classes", description: null, status: "Operational" }], incident: null, history: [], checkedAtUtc: base.generatedAtUtc });
    return json([]);
  });
}
const renderPage = () => render(<MemoryRouter><AcademyHealth /></MemoryRouter>);

describe("Academy health", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it("shows a healthy banner, the four checks and the platform strip", async () => {
    mockApi(base);
    renderPage();
    expect(await screen.findByText("Everything is running normally.")).toBeInTheDocument();
    expect(screen.getByTestId("overall-banner")).toHaveTextContent("All good");
    for (const k of ["app", "classes", "connections", "recordings"]) expect(screen.getByTestId(`check-${k}`)).toBeInTheDocument();
    expect(await screen.findByText("Live classes")).toBeInTheDocument();
  });

  it("shows a critical banner with the problem check and what to do", async () => {
    const h = { ...base, overall: "critical" as const, headline: "Recordings are failing.", checks: [...base.checks.slice(0, 3), { key: "recordings", title: "Recordings", status: "bad" as const, summary: "3 recordings failed today.", hint: "Contact support if it keeps happening.", metrics: [] }] };
    mockApi(h);
    renderPage();
    expect(await screen.findByText("Recordings are failing.")).toBeInTheDocument();
    expect(screen.getByTestId("overall-banner")).toHaveTextContent("Action needed");
    const card = screen.getByTestId("check-recordings");
    expect(within(card).getByText("Problem")).toBeInTheDocument();
    expect(within(card).getByText(/Contact support if it keeps happening/)).toBeInTheDocument();
  });

  it("lists connection drops highest first and highlights 3 or more", async () => {
    const d = (participant: string, drops: number) => ({ sessionId: participant, className: "Maths", scheduledStartAtUtc: "2026-12-22T08:00:00Z", participant, role: "Student" as const, drops, lastDropAtUtc: "2026-12-22T08:30:00Z" });
    mockApi({ ...base, drops: [d("Asha", 1), d("Ravi", 4)] });
    renderPage();
    await screen.findByText("Ravi");
    const rows = screen.getAllByTestId("drop-row");
    expect(rows[0]).toHaveTextContent("Ravi");
    expect(rows[0]).toHaveAttribute("data-high", "true");
    expect(rows[1]).toHaveTextContent("Asha");
    expect(rows[1]).toHaveAttribute("data-high", "false");
  });

  it("shows an error and recovers on retry", async () => {
    mockApi("fail");
    renderPage();
    expect(await screen.findByText("Couldn't load academy health")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Everything is running normally.")).toBeInTheDocument();
  });

  it("never mentions infrastructure", async () => {
    mockApi(base);
    const { container } = renderPage();
    await screen.findByText("Everything is running normally.");
    expect(container.textContent ?? "").not.toMatch(/\b(server|host|hostname|backup|logs?|jibri|jvb|docker|cpu)\b/i);
  });
});
