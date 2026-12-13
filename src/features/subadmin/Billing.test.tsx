import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminBilling from "@/features/admin/Billing";
import { apiFetch } from "@/lib/api";
import SubAdminBilling from "./Billing";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

const invoice = {
  id: "i1", invoiceNumber: "INV-1001", parentProfileId: "p1", childId: "c1", childName: "Aarav Kapoor", courseId: null, courseName: "Phonics",
  parentName: "Rhea Kapoor", parentEmail: "rhea@example.test", parentPhone: null, departmentId: "d1", departmentName: "Phonics",
  amount: 2000, amountPaid: 0, currency: "INR", status: "Pending", dueDate: "2026-07-01", issuedAtUtc: "2026-06-01T00:00:00Z", paidAtUtc: null,
  promiseToPayOn: null, promisedAmount: null, recoveryNotes: null, lastRecoveryContactAtUtc: null,
};

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(
    path.startsWith("/api/invoices?") ? { items: [invoice], totalCount: 1, page: 1, pageSize: 200 }
    : path === "/api/invoices/i1/transactions" ? [{ id: "t1", amount: 1000, status: "Succeeded", method: "Cash", paidAtUtc: "2026-06-02T00:00:00Z", receiptNumber: "RC-1", alreadyRefunded: 0 }]
    : [],
  )),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));
// jsdom has no ResizeObserver; DataTable uses it for its scroll shadows.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  grants.clear();
  vi.mocked(apiFetch).mockClear();
});

type Page = typeof SubAdminBilling | typeof AdminBilling;
const offered = (names: string[]) => names.filter((name) => screen.queryAllByRole("button", { name }).length > 0);

/** Opens the invoice and reports what the page offers around it. */
async function visit(Page: Page) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "All Invoices" }), { button: 0 });
  const rows = await screen.findAllByText("INV-1001");
  // Checked before the invoice opens: an open dialog hides the rest of the page from the accessibility tree.
  const page = offered(["New invoice"]);
  fireEvent.click(rows[0]);
  await screen.findByRole("button", { name: "Download PDF" });
  await screen.findByText("RC-1", { exact: false });
  return { page, invoice: offered(["Download PDF", "Record payment", "Refund"]) };
}

describe("billing and finance", () => {
  it("only reads, downloads and searches with view access alone", async () => {
    grants.add("BillingFinance:View").add("UserManagement:View").add("CourseBatchManagement:View");
    expect(await visit(SubAdminBilling)).toEqual({ page: [], invoice: ["Download PDF"] });
  });
  it("lets Edit record a payment, but not refund or raise an invoice", async () => {
    grants.add("BillingFinance:Edit").add("UserManagement:View").add("CourseBatchManagement:View");
    expect(await visit(SubAdminBilling)).toEqual({ page: [], invoice: ["Download PDF", "Record payment"] });
  });
  it("lets Create request a refund, but not record a payment", async () => {
    grants.add("BillingFinance:Create");
    expect(await visit(SubAdminBilling)).toEqual({ page: [], invoice: ["Download PDF", "Refund"] });
  });
  it("is not unlocked by Approve, which only decides cash and refund requests", async () => {
    grants.add("BillingFinance:Approve");
    expect(await visit(SubAdminBilling)).toEqual({ page: [], invoice: ["Download PDF"] });
  });
  it("raises an invoice only with the student and department lists it needs", async () => {
    grants.add("BillingFinance:Create").add("UserManagement:View");
    expect((await visit(SubAdminBilling)).page).toEqual([]);
    cleanup();
    grants.add("CourseBatchManagement:View");
    expect((await visit(SubAdminBilling)).page).toEqual(["New invoice"]);
  });
  it("never limits the admin page", async () => {
    expect(await visit(AdminBilling)).toEqual({ page: ["New invoice"], invoice: ["Download PDF", "Record payment", "Refund"] });
  });
  it("searches every invoice on the server, not just the loaded ones", async () => {
    grants.add("BillingFinance:View");
    render(<MemoryRouter><SubAdminBilling /></MemoryRouter>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "All Invoices" }), { button: 0 });
    fireEvent.change(await screen.findByLabelText("Search invoices by ID or student…"), { target: { value: "Kapoor" } });
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.some(([path]) => path.includes("/api/invoices?") && path.includes("search=Kapoor"))).toBe(true));
  });
});
