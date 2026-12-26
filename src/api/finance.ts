import { apiFetch } from "@/lib/api";

/** The business owner's books (Sales portal -> Finance). The API answers CRM managers only. All totals are worked out by the API. */
export type FinanceKind = "Income" | "Expense" | "VendorPayment" | "OwnerPayment";
export type FinanceStatus = "Pending" | "Paid";

export interface FinanceEntryInput {
  projectId: string | null; kind: FinanceKind; status: FinanceStatus; title: string; amount: number; date: string | null; notes: string | null;
}
/** Adding only: the same entry every month, this many times in all. */
export interface NewFinanceEntry extends FinanceEntryInput { repeatMonths?: number }
export interface FinanceEntry extends FinanceEntryInput { id: string }
export interface FinanceSplit {
  income: number; tax: number; expenses: number; profit: number;
  vendorShare: number; ownerShare: number; unassigned: number; profitAfterVendor: number;
}
export interface FinanceFigures {
  received: number; outstanding: number; expensesPaid: number; expensesPending: number;
  vendorPaid: number; ownerPaid: number; vendorDue: number; ownerDue: number;
  soFar: FinanceSplit; fullProject: FinanceSplit;
}
export interface FinanceProjectInput {
  name: string; agreedAmount: number; taxPercent: number; vendorName: string | null; vendorPercent: number;
  ownerName: string | null; ownerPercent: number; termsConfirmed: boolean; notes: string | null; isArchived: boolean;
}
export interface FinanceProject extends FinanceProjectInput { id: string; figures: FinanceFigures; entries: FinanceEntry[] }
export interface FinanceOverview {
  totals: {
    projectIncome: number; subscriptionIncome: number; otherIncome: number; totalIncome: number;
    tax: number; expenses: number; vendorCommission: number; profit: number; outstanding: number;
  };
  projects: FinanceProject[];
  companyEntries: FinanceEntry[];
}

export interface FinanceForecastMonth {
  month: string; projectIncome: number; subscriptions: number; otherIncome: number; income: number; tax: number; expenses: number;
  vendorCommission: number; profit: number; runningProfit: number; likelyFromLeads: number;
}
export interface FinanceForecastItem {
  entryId: string; projectId: string | null; project: string | null; kind: FinanceKind; title: string; amount: number;
  date: string | null; month: string | null; overdue: boolean;
}
export interface FinanceForecast { months: FinanceForecastMonth[]; items: FinanceForecastItem[]; gaps: { projectId: string; project: string; amount: number }[] }

const BASE = "/api/marketing/finance";
const send = <T>(path: string, method: string, body?: unknown) => apiFetch<T>(BASE + path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const financeApi = {
  get: () => apiFetch<FinanceOverview>(BASE),
  forecast: (months: number) => apiFetch<FinanceForecast>(`${BASE}/forecast?months=${months}`),
  createProject: (body: FinanceProjectInput) => send<{ id: string }>("/projects", "POST", body),
  updateProject: (id: string, body: FinanceProjectInput) => send<void>(`/projects/${id}`, "PUT", body),
  removeProject: (id: string) => send<void>(`/projects/${id}`, "DELETE"),
  createEntry: (body: NewFinanceEntry) => send<{ id: string }>("/entries", "POST", body),
  updateEntry: (id: string, body: FinanceEntryInput) => send<void>(`/entries/${id}`, "PUT", body),
  removeEntry: (id: string) => send<void>(`/entries/${id}`, "DELETE"),
};

/** The same day N months on, held to the last day of a shorter month (31 Jan -> 28 Feb). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  return `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last.getUTCDate())).padStart(2, "0")}`;
}
