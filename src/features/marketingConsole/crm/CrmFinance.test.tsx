import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CrmFinance from "./CrmFinance";
import type { FinanceOverview, FinanceSplit } from "@/api/finance";

const split = (over: Partial<FinanceSplit> = {}): FinanceSplit => ({ income: 118000, tax: 18000, expenses: 40000, profit: 60000, vendorShare: 18000, ownerShare: 36000, unassigned: 6000, profitAfterVendor: 42000, ...over });
const overview: FinanceOverview = {
  totals: { projectIncome: 118000, subscriptionIncome: 1000, otherIncome: 0, totalIncome: 119000, tax: 18000, expenses: 40000, vendorCommission: 18000, profit: 43000, outstanding: 0 },
  projects: [{
    id: "p1", name: "School site", agreedAmount: 118000, taxPercent: 18, vendorName: "Vendor Co", vendorPercent: 30, ownerName: "Asha", ownerPercent: 60, termsConfirmed: false, notes: null, isArchived: false,
    figures: { received: 118000, outstanding: 0, expensesPaid: 40000, expensesPending: 0, vendorPaid: 0, ownerPaid: 40000, vendorDue: 18000, ownerDue: -4000, soFar: split(), fullProject: split() },
    entries: [{ id: "e1", projectId: "p1", kind: "Expense", status: "Pending", title: "Design", amount: 500, date: null, notes: null }],
  }],
  companyEntries: [],
};

let role = "Manager";
vi.mock("./hooks", () => ({ useCrmMe: () => ({ role, isManager: role === "Manager" }) }));

let calls: { method: string; url: string; body: unknown }[];
function mockApi(failWith?: string) {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const method = init?.method ?? "GET";
    if (method === "GET") return new Response(JSON.stringify(overview));
    calls.push({ method, url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return failWith ? new Response(JSON.stringify({ detail: failWith }), { status: 422 }) : new Response(null, { status: 204 });
  });
}
const open = async () => { render(<MemoryRouter><CrmFinance /></MemoryRouter>); fireEvent.click(await screen.findByRole("button", { name: "School site" })); };

describe("sales portal finance", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); role = "Manager"; vi.stubEnv("VITE_API_BASE_URL", "http://api.test"); mockApi(); });

  it("shows a sales rep nothing and does not even ask for the figures", () => {
    role = "Sales";
    render(<MemoryRouter><CrmFinance /></MemoryRouter>);
    expect(screen.getByText("Only a CRM manager can see finance.")).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("shows company totals and flags unconfirmed terms", async () => {
    render(<MemoryRouter><CrmFinance /></MemoryRouter>);
    expect(await screen.findByText("₹1,19,000")).toBeInTheDocument();
    expect(screen.getByText("₹43,000")).toBeInTheDocument();
    expect(screen.getByText("To confirm")).toBeInTheDocument();
  });

  it("shows shares, the unassigned part and an advance in a project", async () => {
    await open();
    expect(screen.getByText("Vendor Co commission (30%)")).toBeInTheDocument();
    expect(screen.getByText("Not assigned (10%)")).toBeInTheDocument();
    expect(screen.getByText("Asha: taken in advance")).toBeInTheDocument();
    expect(screen.getByText("₹4,000")).toBeInTheDocument();
  });

  it("adds an expense to the open project", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Add entry" }));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: " Hosting " } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1250.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "POST", body: { projectId: "p1", kind: "Expense", status: "Paid", title: "Hosting", amount: 1250.5, date: null, notes: null } });
    expect(await screen.findByText("Hosting saved.")).toBeInTheDocument();
  });

  it("edits an entry inside its own row", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit Design" }));
    expect(screen.getByLabelText("Description")).toHaveValue("Design");
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "750" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-26" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "PUT", body: { title: "Design", amount: 750, date: "2026-12-26", status: "Pending" } });
  });

  it("edits a project straight from the list", async () => {
    render(<MemoryRouter><CrmFinance /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Edit School site" }));
    fireEvent.change(screen.getByLabelText("Agreed price, including GST (₹)"), { target: { value: "120000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save project" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "PUT", body: { name: "School site", agreedAmount: 120000, vendorPercent: 30, ownerPercent: 60, termsConfirmed: false } });
  });

  it("marks a pending entry as paid without changing the rest", async () => {
    await open();
    fireEvent.click(within(screen.getByText("Design").closest("tr")!).getByRole("button", { name: "Mark paid" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: "PUT", body: { status: "Paid", title: "Design", amount: 500, projectId: "p1" } });
    expect(calls[0].url).toContain("/finance/entries/e1");
  });

  it("blocks shares above 100% and keeps the form open when saving fails", async () => {
    vi.restoreAllMocks(); mockApi("Server says no");
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit project" }));
    fireEvent.change(screen.getByLabelText("Owner share, % of profit"), { target: { value: "71" } });
    expect(screen.getByRole("button", { name: "Save project" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Owner share, % of profit"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save project" }));
    expect(await screen.findByText("Server says no")).toBeInTheDocument();
    expect(screen.getByLabelText("Owner share, % of profit")).toHaveValue(70);
  });
});
