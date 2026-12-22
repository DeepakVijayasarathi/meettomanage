import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcademyHealthAlerts from "./AcademyHealthAlerts";
import type { AcademyAlerts } from "@/api/academyAlerts";

const base: AcademyAlerts = {
  settings: { enabled: false, teacherNoShow: true, repeatedDrops: true, missingRecording: true, lateStarts: true, emailEnabled: true, quietHoursEnabled: false, quietStart: "22:00", quietEnd: "07:00" },
  recent: [],
};
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });

describe("Academy health alerts", () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("is off by default with the rule switches disabled and nothing to save", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(base));
    render(<AcademyHealthAlerts />);
    const master = await screen.findByRole("switch", { name: "Send alerts" });
    expect(master).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "Teacher did not join" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /save alert settings/i })).toBeDisabled();
    expect(screen.getByText("No alerts sent yet")).toBeInTheDocument();
  });

  it("turns alerts on, sets quiet hours and saves exactly what was chosen", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "PUT") return json({ ...base, settings: JSON.parse(String(init.body)) });
      return json(base);
    });
    render(<AcademyHealthAlerts />);
    await userEvent.click(await screen.findByRole("switch", { name: "Send alerts" }));
    await userEvent.click(screen.getByRole("switch", { name: "Several late starts today" }));
    await userEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
    expect(screen.getByLabelText("From")).toHaveValue("22:00");
    await userEvent.click(screen.getByRole("button", { name: /save alert settings/i }));
    expect(await screen.findByRole("status")).toHaveTextContent("Alerts are on");
    const put = f.mock.calls.find(([, i]) => i?.method === "PUT")!;
    expect(JSON.parse(String(put[1]!.body))).toMatchObject({ enabled: true, lateStarts: false, quietHoursEnabled: true, quietStart: "22:00", quietEnd: "07:00" });
  });

  it("lists recent alerts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ...base, recent: [{ rule: "teacher_no_show", title: "Teacher did not join: Phonics", detail: "Asha did not join.", sentAtUtc: "2026-12-22T04:00:00Z" }] }));
    render(<AcademyHealthAlerts />);
    expect(await screen.findByText("Teacher did not join: Phonics")).toBeInTheDocument();
    expect(screen.getByText(/Teacher no-show/)).toBeInTheDocument();
  });

  it("shows a save error and keeps the form", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => init?.method === "PUT" ? json({ message: "Quiet hours must be times like 22:00 and 07:00." }, 400) : json(base));
    render(<AcademyHealthAlerts />);
    await userEvent.click(await screen.findByRole("switch", { name: "Send alerts" }));
    await userEvent.click(screen.getByRole("button", { name: /save alert settings/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/isn.t right|Quiet hours/);
    expect(screen.getByRole("switch", { name: "Send alerts" })).toHaveAttribute("aria-checked", "true");
  });

  it("offers a retry when the settings cannot load", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("boom", { status: 500 })).mockResolvedValue(json(base));
    render(<AcademyHealthAlerts />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Send alerts" })).toBeInTheDocument());
    expect(f).toHaveBeenCalledTimes(2);
  });
});
