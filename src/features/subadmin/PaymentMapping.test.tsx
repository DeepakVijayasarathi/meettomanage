import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminPaymentMapping from "@/features/admin/PaymentMapping";
import { apiFetch } from "@/lib/api";
import SubAdminPaymentMapping from "./PaymentMapping";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

/** 101 parents over two pages of 100: the first is "Rhea Kapoor", the one past the first page is "Zara Older". */
const parentsPage = (page: string | null) => {
  const user = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName, fullName: `${firstName} ${lastName}`, email: `${id}@example.test`, phone: null, role: "Parent", status: "Active", createdAtUtc: "2026-01-01T00:00:00Z", lastLoginAtUtc: null });
  const first = [user("u1", "Rhea", "Kapoor"), ...Array.from({ length: 99 }, (_, i) => user(`f${i}`, "Filler", String(i)))];
  return { items: page === "2" ? [user("u101", "Zara", "Older")] : first, totalCount: 101, page: Number(page), pageSize: 100 };
};

const account = { gatewayProvider: "Razorpay", isActive: true, transactionCount: 0, totalCollected: 0, recentTransactions: [] };

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(path.startsWith("/api/payment-accounts") ? [
    { ...account, id: "a1", name: "Phonics Account", departmentId: "d1", departmentName: "Phonics", gatewayAccountRef: "acc_one" },
    { ...account, id: "a2", name: "Maths Account", departmentId: "d2", departmentName: "Maths", gatewayAccountRef: "acc_two" },
  ] : path.startsWith("/api/users") ? parentsPage(new URL(path, "http://x").searchParams.get("page")) : [])),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));

beforeEach(() => {
  grants.clear();
  vi.mocked(apiFetch).mockClear();
});

const writes = () => vi.mocked(apiFetch).mock.calls.filter(([, init]) => init?.method && init.method !== "GET");

/** Opens the per-parent override and reports what the page offers and whose data it asked for. */
async function visit(Page: typeof SubAdminPaymentMapping | typeof AdminPaymentMapping) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  await screen.findByText("Phonics Account");
  fireEvent.click(screen.getByRole("button", { name: /Override for one parent/ }));
  return {
    accountEdits: screen.queryAllByTitle("Edit gateway wiring").length,
    override: screen.queryByRole("button", { name: "Save Mapping" }) !== null,
    askForEdit: screen.queryByText(/Ask your Admin for Edit access/) !== null,
    noParentsNote: screen.queryByText(/can't view parents/) !== null,
    parents: vi.mocked(apiFetch).mock.calls.some(([path]) => path.startsWith("/api/users")),
  };
}

const viewOnly = { accountEdits: 0, override: false, askForEdit: true, noParentsNote: false, parents: false };

describe("payment gateway mapping", () => {
  it("is read-only, and never asks for parents, with view access alone", async () => {
    grants.add("BillingFinance:View").add("UserManagement:View");
    expect(await visit(SubAdminPaymentMapping)).toEqual(viewOnly);
  });
  it("is not unlocked by the other billing grants", async () => {
    grants.add("BillingFinance:Create").add("BillingFinance:Approve").add("UserManagement:Edit");
    expect(await visit(SubAdminPaymentMapping)).toEqual(viewOnly);
  });
  it("lets Edit change accounts, and explains why no parent can be picked", async () => {
    grants.add("BillingFinance:Edit");
    expect(await visit(SubAdminPaymentMapping)).toEqual({ accountEdits: 2, override: true, askForEdit: false, noParentsNote: true, parents: false });
    expect((screen.getByRole("button", { name: "Save Mapping" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("offers the override in full once parents can be viewed", async () => {
    grants.add("BillingFinance:Edit").add("UserManagement:View");
    expect(await visit(SubAdminPaymentMapping)).toEqual({ accountEdits: 2, override: true, askForEdit: false, noParentsNote: false, parents: true });
  });
  it("asks for every page of parents, so an older parent can be picked", async () => {
    await visit(AdminPaymentMapping);
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.some(([path]) => path.startsWith("/api/users") && path.includes("page=2"))).toBe(true));
  });
  it("never limits the admin page", async () => {
    expect(await visit(AdminPaymentMapping)).toEqual({ accountEdits: 2, override: true, askForEdit: false, noParentsNote: false, parents: true });
  });
  it("reroutes a parent only after confirming, to the account shown", async () => {
    await visit(AdminPaymentMapping);
    const save = screen.getByRole("button", { name: "Save Mapping" }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    const dialog = await screen.findByText(/Rhea Kapoor's future payments will route to Phonics Account/);
    expect(writes()).toEqual([]);
    fireEvent.click([...dialog.closest('[role="alertdialog"],[role="dialog"]')!.querySelectorAll("button")].find((b) => b.textContent === "Save Mapping")!);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(String(writes()[0][1]?.body))).toEqual({ parentUserId: "u1", paymentAccountId: "a1" });
  });
});
