import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import FinanceForecastView from "./FinanceForecastView";
import { addMonths, type FinanceEntry, type FinanceForecast, type FinanceOverview } from "@/api/finance";

const entry = (id: string, title: string): FinanceEntry => ({ id, projectId: "p", kind: "Income", status: "Pending", title, amount: 7999, date: null, notes: "keep" });
const data = { totals: {}, projects: [{ id: "p", name: "ACE", entries: [entry("a", "Month 1"), entry("b", "Month 2")] }], companyEntries: [] } as unknown as FinanceOverview;
const month = { month: "2027-01", projectIncome: 0, subscriptions: 500, otherIncome: 0, income: 500, tax: 0, expenses: 200, vendorCommission: 0, profit: 300, runningProfit: 300, likelyFromLeads: 900 };
const forecast: FinanceForecast = {
  months: [month], gaps: [{ projectId: "p", project: "ACE", amount: 1000 }],
  items: data.projects[0].entries.map(e => ({ entryId: e.id, projectId: "p", project: "ACE", kind: e.kind, title: e.title, amount: e.amount, date: null, month: null, overdue: false })),
};
let puts: { url: string; body: Record<string, unknown> }[];

beforeEach(() => {
  vi.restoreAllMocks(); vi.stubEnv("VITE_API_BASE_URL", "http://api.test"); puts = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (init?.method === "PUT") { puts.push({ url: String(url), body: JSON.parse(String(init.body)) }); return new Response(null, { status: 204 }); }
    return new Response(JSON.stringify(forecast));
  });
  render(<FinanceForecastView data={data} busy={false} run={async action => { await action(); return true; }} />);
});

it("moves dates by month and holds the end of short months", () => {
  expect([addMonths("2026-12-15", 1), addMonths("2027-01-31", 1), addMonths("2027-01-31", 2)]).toEqual(["2027-01-15", "2027-02-28", "2027-03-31"]);
});

it("warns about money without a date, including unrecorded parts of the price", async () => {
  expect(await screen.findByText(/₹16,998 to receive has no date/)).toBeInTheDocument();
  expect(screen.getByText(/₹1,000 of the agreed price has no payment entry/)).toBeInTheDocument();
});

it("dates a project's payments one month apart and keeps everything else", async () => {
  fireEvent.change(await screen.findByLabelText("First payment date for ACE"), { target: { value: "2027-01-05" } });
  fireEvent.click(screen.getByRole("button", { name: "Date all 2, one a month" }));
  await waitFor(() => expect(puts).toHaveLength(2));
  expect(puts.map(p => p.body.date)).toEqual(["2027-01-05", "2027-02-05"]);
  expect(puts[0].body).toMatchObject({ title: "Month 1", amount: 7999, status: "Pending", notes: "keep" });
});
