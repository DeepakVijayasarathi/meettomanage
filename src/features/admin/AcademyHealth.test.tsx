import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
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
    if (url.includes("/api/academy-health/engagement")) return new Response("{}", { status: 404 });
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

// ---- advanced monitoring ----
const adv: Health = {
  ...base, range: "24h",
  checks: [...base.checks, { key: "punctuality", title: "Punctuality", status: "warn", summary: "2 late starts.", metrics: [{ label: "Avg late", value: "4 min" }] }],
  capacity: { peakConcurrentClasses: 3, peakAtUtc: "2026-12-22T09:00:00Z", classesHeld: 12, totalHeldMinutes: 540 },
  trends: { granularity: "hour", buckets: [
    { startUtc: "2026-12-22T08:00:00Z", label: "08:00", classesHeld: 3, teacherNoShows: 1, studentNoShows: 0, drops: 2, uniqueStudents: 9 },
    { startUtc: "2026-12-22T09:00:00Z", label: "09:00", classesHeld: 4, teacherNoShows: 0, studentNoShows: 2, drops: 0, uniqueStudents: 12 },
  ] },
  teachers: [
    { teacherId: "t1", name: "Meera", scheduled: 10, started: 10, teacherNoShows: 0, lateStarts: 1, avgLateMinutes: 2, drops: 0, reliabilityPct: 98 },
    { teacherId: "t2", name: "Arun", scheduled: 8, started: 6, teacherNoShows: 2, lateStarts: 3, avgLateMinutes: 6.5, drops: 4, reliabilityPct: 61 },
  ],
  students: [{ name: "Ravi", classesJoined: 5, drops: 4, rejoins: 3, worstClass: "Maths" }],
  incidents: [
    { atUtc: "2026-12-22T08:05:00Z", severity: "bad", type: "teacher_no_show", title: "Teacher did not join Maths", detail: "Arun never started", sessionId: "s1" },
    { atUtc: "2026-12-22T09:10:00Z", severity: "warn", type: "late_start", title: "Science started late", detail: "6 min late", sessionId: "s2" },
  ],
  classes: [
    { sessionId: "s1", className: "Maths, \"Grade 5\"", teacher: "Arun", scheduledStartUtc: "2026-12-22T08:00:00Z", status: "Teacher no-show", actualStartUtc: null, actualEndUtc: null, scheduledMinutes: 45, heldMinutes: 0, lateStartMinutes: 0, studentJoins: 0, drops: 0, hasRecording: false },
    { sessionId: "s2", className: "Science", teacher: "Meera", scheduledStartUtc: "2026-12-22T09:00:00Z", status: "Completed", actualStartUtc: "2026-12-22T09:06:00Z", actualEndUtc: "2026-12-22T09:50:00Z", scheduledMinutes: 45, heldMinutes: 44, lateStartMinutes: 6, studentJoins: 8, drops: 1, hasRecording: true },
  ],
};
const timeline = { sessionId: "s2", className: "Science", teacher: "Meera", status: "Completed", scheduledStartUtc: "2026-12-22T09:00:00Z", events: [
  { atUtc: "2026-12-22T09:04:00Z", type: "teacher_joined", participant: "Meera", role: "Teacher", detail: null },
  { atUtc: "2026-12-22T09:15:00Z", type: "connection_drop", participant: "Ravi", role: "Student", detail: "Rejoined after 1 min" },
] };

function mockAdv(health: Health, tl: unknown = timeline) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/timeline")) return tl === "fail" ? new Response("x", { status: 500 }) : json(tl);
    if (url.includes("/api/academy-health")) return json(health);
    if (url.includes("/api/status")) return json({ title: "", description: "", supportUrl: null, refreshSeconds: 60, overallStatus: "Operational", components: [], incident: null, history: [], checkedAtUtc: base.generatedAtUtc });
    return json([]);
  });
}

describe("Academy health — advanced", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it("refetches with the chosen range", async () => {
    const f = mockAdv(adv);
    renderPage();
    await screen.findByText("Everything is running normally.");
    expect(f.mock.calls.some((c) => String(c[0]).includes("/api/academy-health?range=24h"))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "7 days" }));
    await vi.waitFor(() => expect(f.mock.calls.some((c) => String(c[0]).includes("?range=7d"))).toBe(true));
  });

  it("renders KPIs, extra check and both trend charts", async () => {
    mockAdv(adv);
    renderPage();
    await screen.findByText("Everything is running normally.");
    expect(screen.getByTestId("check-punctuality")).toHaveTextContent("Warning");
    const kpis = screen.getAllByTestId("kpi").map((k) => k.textContent ?? "");
    expect(kpis.some((k) => k.includes("Classes held") && k.includes("12"))).toBe(true);
    expect(kpis.some((k) => k.includes("No-shows") && k.includes("3"))).toBe(true);
    expect(within(screen.getByTestId("chart-classes")).getAllByTestId("bar-classes")).toHaveLength(2);
    expect(screen.getByRole("img", { name: /Connection drops: 2 drops/ })).toBeInTheDocument();
  });

  it("handles an all-zero trend", async () => {
    const zero = { ...adv, trends: { granularity: "day" as const, buckets: [{ startUtc: "2026-12-22T00:00:00Z", label: "Mon", classesHeld: 0, teacherNoShows: 0, studentNoShows: 0, drops: 0, uniqueStudents: 0 }] } };
    mockAdv(zero);
    renderPage();
    await screen.findByText("Everything is running normally.");
    expect(screen.getAllByText("Nothing recorded in this period.").length).toBe(2);
  });

  it("filters incidents by severity", async () => {
    mockAdv(adv);
    renderPage();
    await screen.findByText("Teacher did not join Maths");
    expect(screen.getAllByTestId("incident-row")[0]).toHaveTextContent("Science started late"); // newest first
    await userEvent.selectOptions(screen.getByLabelText("Severity"), "bad");
    expect(screen.getAllByTestId("incident-row")).toHaveLength(1);
    expect(screen.queryByText("Science started late")).not.toBeInTheDocument();
  });

  it("sorts teachers by clicking headers", async () => {
    mockAdv(adv);
    renderPage();
    await screen.findByText("Everything is running normally.");
    await userEvent.click(screen.getByRole("tab", { name: "Teachers" }));
    expect(screen.getAllByTestId("teacher-row")[0]).toHaveTextContent("Arun"); // lowest reliability first
    await userEvent.click(screen.getByRole("button", { name: "Teacher" }));
    expect(screen.getAllByTestId("teacher-row")[0]).toHaveTextContent("Arun");
    await userEvent.click(screen.getByRole("button", { name: "Teacher" }));
    expect(screen.getAllByTestId("teacher-row")[0]).toHaveTextContent("Meera");
  });

  it("opens the session timeline from an incident", async () => {
    const f = mockAdv(adv);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Science started late" }));
    expect(await screen.findAllByTestId("timeline-event")).toHaveLength(2);
    expect(screen.getByText("+4 min")).toBeInTheDocument();
    expect(screen.getByText("+15 min")).toBeInTheDocument();
    expect(f.mock.calls.some((c) => String(c[0]).includes("/api/academy-health/sessions/s2/timeline"))).toBe(true);
  });

  it("shows an error in the timeline", async () => {
    mockAdv(adv, "fail");
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Science started late" }));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("exports classes as escaped CSV", async () => {
    mockAdv(adv);
    let blob: Blob | null = null;
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b) => { blob = b; return "blob:x"; };
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    renderPage();
    await screen.findByText("Everything is running normally.");
    await userEvent.click(screen.getByRole("tab", { name: /Classes/ }));
    await userEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    const text = await (blob as unknown as Blob).text();
    expect(text).toContain('"Maths, ""Grade 5"""');
    expect(text).toContain("Class,Teacher");
    expect(text.split("\r\n")).toHaveLength(3);
  });

  it("degrades gracefully on an old API response and avoids infrastructure words", async () => {
    mockAdv(base);
    const { container } = renderPage();
    await screen.findByText("Everything is running normally.");
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("kpi")).toHaveLength(0);
    expect(screen.getByTestId("check-app")).toBeInTheDocument();
    cleanup();
    mockAdv(adv);
    const r = renderPage();
    await screen.findByText("Everything is running normally.");
    await userEvent.click(screen.getByRole("tab", { name: "Teachers" }));
    expect(r.container.textContent ?? "").not.toMatch(/\b(server|host|hostname|docker|jitsi|jibri|jvb|cpu)\b/i);
    expect(container).toBeDefined();
  });
});
