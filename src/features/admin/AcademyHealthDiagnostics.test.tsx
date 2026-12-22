import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcademyHealthDiagnostics from "./AcademyHealthDiagnostics";

const data = {
  range: "7d",
  devices: [{ deviceClass: "mobile", browser: "Chrome 120", os: "Android", sessions: 4, drops: 6, dropRatePct: 150 }],
  networks: [{ type: "cellular", effectiveType: "3g", sessions: 4, drops: 6, dropRatePct: 150 }],
  verdicts: [
    { sessionId: "s1", className: "Phonics", participant: "Hrida", role: "student", verdict: "student_network", reason: "Hrida's connection dropped 5 times while everyone else stayed connected: most likely their own network.", evidence: "5 drop(s)" },
    { sessionId: "s2", className: "Maths", participant: "Ravi", role: "student", verdict: "likely_server", reason: "Ravi dropped with others.", evidence: "" },
  ],
  serverVsClient: { clientSideIncidents: 1, serverSideIncidents: 1, summary: "1 client-side incident(s) versus 1 class(es) with a likely server problem." },
};
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });

describe("Academy diagnostics tab", () => {
  beforeEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("shows plain-language verdicts, tables and the client-vs-server summary", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(data));
    render(<AcademyHealthDiagnostics />);
    const cards = await screen.findAllByTestId("verdict-card");
    expect(cards.map((c) => c.getAttribute("data-verdict"))).toEqual(["student_network", "likely_server"]);
    expect(screen.getByText(/dropped 5 times while everyone else stayed connected/)).toBeInTheDocument();
    expect(screen.getByText("Their own network")).toBeInTheDocument();
    expect(screen.getByTestId("diag-client")).toHaveTextContent("1");
    expect(screen.getByTestId("diag-server")).toHaveTextContent("1");
    expect(screen.getAllByTestId("device-row")).toHaveLength(1);
    expect(screen.getAllByTestId("network-row")).toHaveLength(1);
  });

  it("changes range and shows an empty state when there is nothing to explain", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ...data, verdicts: [], devices: [], networks: [] }));
    render(<AcademyHealthDiagnostics />);
    expect(await screen.findByText("No connection problems to explain")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "30 days" }));
    await waitFor(() => expect(String(f.mock.calls.at(-1)?.[0])).toContain("range=30d"));
  });

  it("asks the page to hide the tab when the API is older (404 or unrecognised payload)", async () => {
    const gone = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ message: "nope" }, 404));
    render(<AcademyHealthDiagnostics onUnavailable={gone} />);
    await waitFor(() => expect(gone).toHaveBeenCalled());
    cleanup();
    const gone2 = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(json({ overall: "healthy" }));
    render(<AcademyHealthDiagnostics onUnavailable={gone2} />);
    await waitFor(() => expect(gone2).toHaveBeenCalled());
  });
});
