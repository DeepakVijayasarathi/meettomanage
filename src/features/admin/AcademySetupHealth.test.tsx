import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AcademySetupHealth from "./AcademySetupHealth";
import type { AcademySetupHealth as Setup } from "@/api/academySetup";

const data: Setup = {
  generatedAtUtc: "2026-12-22T10:00:00Z", score: 62, grade: "needs_work",
  items: [
    { key: "recordings", title: "Recordings", status: "ok", summary: "All recorded.", count: 0, examples: [] },
    { key: "staff-inactive", title: "Staff accounts not used in 60+ days", status: "warn", summary: "2 accounts idle.", count: 2, hint: "Deactivate them.", link: "/admin/users", examples: ["Asha", "Ravi"] },
    { key: "sessions-teacher-unavailable", title: "Classes without an available teacher", status: "bad", summary: "1 class affected.", count: 1, hint: "Reassign.", link: "/admin/sessions", examples: ["Phonics A"] },
    { key: "weird", title: "External", status: "warn", summary: "x", count: 1, link: "https://evil.example", examples: [] },
  ],
};
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
const renderIt = (onUnavailable?: () => void) => render(<MemoryRouter><AcademySetupHealth onUnavailable={onUnavailable} /></MemoryRouter>);

describe("Academy setup health", () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("shows score, grade text and the checklist with problems first", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(data));
    renderIt();
    expect(await screen.findByTestId("setup-score")).toHaveTextContent("62");
    expect(screen.getByTestId("setup-grade")).toHaveTextContent("Needs work");
    const cards = screen.getAllByTestId(/^setup-(?!score|grade|health)/);
    expect(cards.map((c) => c.getAttribute("data-status"))).toEqual(["bad", "warn", "warn", "ok"]);
    expect(screen.getByText("Problem")).toBeInTheDocument();
    expect(screen.getByText(/Phonics A/)).toBeInTheDocument();
    const link = screen.getAllByRole("link", { name: /Fix this/ });
    expect(link.map((l) => l.getAttribute("href"))).toEqual(["/admin/sessions", "/admin/users"]);
  });

  it("shows the all-clear state when there are no items", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ...data, score: 100, grade: "good", items: [] }));
    renderIt();
    expect(await screen.findByText("Everything is set up")).toBeInTheDocument();
  });

  it("shows an error with retry, then recovers", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 500 })).mockResolvedValue(json(data));
    renderIt();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByTestId("setup-score")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("hides itself and tells the parent when the endpoint is missing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));
    const gone = vi.fn();
    const { container } = renderIt(gone);
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
  });
});
