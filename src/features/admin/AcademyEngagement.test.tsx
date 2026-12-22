import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcademyEngagement from "./AcademyEngagement";
import type { AcademyEngagement as Data } from "@/api/academyEngagement";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
const data: Data = {
  range: "30d",
  overall: { attendanceRatePct: 72.5, classesHeld: 12, studentSlots: 40, present: 29, absent: 11, late: 2 },
  batches: [
    { batchId: "b1", name: "Phonics A", course: "Phonics", enrolled: 5, attendanceRatePct: 55, trendVsPrevious: -12.5, lowestStudents: [{ childFirstName: "Asha", ratePct: 20 }] },
    { batchId: "b2", name: "Maths B", course: "Maths", enrolled: 4, attendanceRatePct: 90, trendVsPrevious: 4, lowestStudents: [] },
  ],
  atRisk: [
    { childId: "c1", firstName: "Asha", batch: "Phonics A", consecutiveAbsences: 3, ratePct: 20, lastAttendedUtc: "2026-12-01T10:00:00Z", risk: "high", reason: "Missed the last 3 classes in a row." },
    { childId: "c2", firstName: "Ravi", batch: "Maths B", consecutiveAbsences: 2, ratePct: 65, lastAttendedUtc: null, risk: "medium", reason: "Missed the last 2 classes in a row." },
  ],
  trend: { granularity: "day", buckets: [{ label: "1 Dec", startUtc: "2026-12-01T00:00:00Z", attendanceRatePct: 80, classesHeld: 2 }] },
};
const empty: Data = { ...data, overall: { attendanceRatePct: 0, classesHeld: 0, studentSlots: 0, present: 0, absent: 0 }, batches: [], atRisk: [], trend: { granularity: "day", buckets: [{ label: "1 Dec", startUtc: "2026-12-01T00:00:00Z", attendanceRatePct: 0, classesHeld: 0 }] } };

describe("Academy engagement", () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("shows KPIs, batches with text trends and at-risk students", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(data));
    render(<AcademyEngagement />);
    expect(await screen.findByText("72.5%")).toBeInTheDocument();
    expect(screen.getByText("Down 12.5 pts")).toBeInTheDocument();
    expect(screen.getByText("Up 4 pts")).toBeInTheDocument();
    const list = within(screen.getByRole("region", { name: "Students at risk" }));
    expect(list.getByText("High risk")).toBeInTheDocument();
    expect(list.getByText("Missed the last 3 classes in a row.")).toBeInTheDocument();
    expect(list.getByText(/No class attended/)).toBeInTheDocument();
  });

  it("sorts batches and re-queries when the range changes", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(data));
    render(<AcademyEngagement />);
    await screen.findByRole("table");
    const names = () => screen.getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
    expect(names()[0]).toContain("Phonics A");
    await userEvent.click(screen.getByRole("button", { name: "Attendance" }));
    expect(names()[0]).toContain("Maths B");
    await userEvent.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() => expect(f.mock.calls.some((c) => String(c[0]).includes("range=7d"))).toBe(true));
  });

  it("shows an empty state when nothing was recorded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(empty));
    render(<AcademyEngagement />);
    expect(await screen.findByText("No attendance to report yet")).toBeInTheDocument();
  });

  it("shows an error with retry", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 500 })).mockResolvedValue(json(data));
    render(<AcademyEngagement />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("72.5%")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
  });
});
