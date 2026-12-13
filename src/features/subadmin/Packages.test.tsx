import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminPackages from "@/features/admin/Packages";
import { apiFetch } from "@/lib/api";
import SubAdminPackages from "./Packages";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

const subscription = {
  parentProfileId: "p1", packagePlanId: "pl1", planName: "Monthly", startDate: "2026-05-01", endDate: null, nextBillingAtUtc: null, cancelledAtUtc: null,
};

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => {
    // Left unanswered, so the row stays busy.
    if (path.endsWith("/renew")) return new Promise(() => {});
    return Promise.resolve(path.startsWith("/api/package-plans") ? [{
      id: "pl1", name: "Phonics Monthly", courseId: null, billingType: "Subscription", billingCycle: "Monthly", price: 2000, sessionsIncluded: 12, validityDays: null, isActive: true,
    }] : path.startsWith("/api/subscriptions") ? [
      { ...subscription, id: "s1", childId: "c1", childName: "Aarav Kapoor", status: "Active" },
      { ...subscription, id: "s2", childId: "c2", childName: "Diya Kapoor", status: "Cancelled" },
    ] : []);
  }),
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

type Page = typeof SubAdminPackages | typeof AdminPackages;
const offered = (names: string[]) => names.filter((name) => screen.queryAllByRole("button", { name }).length > 0);
const calls = (suffix: string) => vi.mocked(apiFetch).mock.calls.filter(([path]) => path.endsWith(suffix)).length;

async function openSubscriptions() {
  fireEvent.mouseDown(screen.getByRole("tab", { name: /Subscriptions/ }), { button: 0 });
  await screen.findAllByText("Diya Kapoor");
}

/** Visits both tabs and reports the actions on offer, and whether clicking a plan opens its form. */
async function visit(Page: Page) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  const plan = (await screen.findAllByText("Phonics Monthly"))[0];
  const plans = offered(["Import", "Export", "New plan", "Edit"]);
  fireEvent.click(plan);
  const rowOpens = screen.queryByRole("dialog") !== null;
  if (rowOpens) fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await openSubscriptions();
  return { plans, rowOpens, subscriptions: offered(["Start subscription", "Cancel", "Renew"]), students: calls("/api/users/students") > 0 };
}

describe("packages and subscriptions", () => {
  it("is read-only with view access alone", async () => {
    grants.add("BillingFinance:View");
    expect(await visit(SubAdminPackages)).toEqual({ plans: ["Export"], rowOpens: false, subscriptions: [], students: false });
  });
  it("lets Create add but not change", async () => {
    grants.add("BillingFinance:Create");
    expect(await visit(SubAdminPackages)).toEqual({ plans: ["Import", "Export", "New plan"], rowOpens: false, subscriptions: ["Start subscription"], students: false });
  });
  it("lets Edit change but not add", async () => {
    grants.add("BillingFinance:Edit");
    expect(await visit(SubAdminPackages)).toEqual({ plans: ["Export", "Edit"], rowOpens: true, subscriptions: ["Cancel", "Renew"], students: false });
  });
  it("explains the empty student list, and drops the note once students can be viewed", async () => {
    grants.add("BillingFinance:Create");
    const { unmount } = render(<MemoryRouter><SubAdminPackages /></MemoryRouter>);
    await openSubscriptions();
    fireEvent.click(screen.getByRole("button", { name: "Start subscription" }));
    expect(screen.getByText(/can't view students/)).toBeTruthy();
    unmount();

    grants.add("UserManagement:View");
    render(<MemoryRouter><SubAdminPackages /></MemoryRouter>);
    await openSubscriptions();
    fireEvent.click(screen.getByRole("button", { name: "Start subscription" }));
    expect(screen.queryByText(/can't view students/)).toBeNull();
    expect(calls("/api/users/students")).toBe(1);
  });
  it("never limits the admin page", async () => {
    expect(await visit(AdminPackages)).toEqual({
      plans: ["Import", "Export", "New plan", "Edit"], rowOpens: true, subscriptions: ["Start subscription", "Cancel", "Renew"], students: true,
    });
  });
  it("renews once, however often the button is clicked", async () => {
    render(<MemoryRouter><AdminPackages /></MemoryRouter>);
    await openSubscriptions();
    const renew = () => screen.getAllByRole("button", { name: "Renew" })[0] as HTMLButtonElement;
    fireEvent.click(renew());
    await waitFor(() => expect(renew().disabled).toBe(true));
    fireEvent.click(renew());
    expect(calls("/api/subscriptions/s2/renew")).toBe(1);
  });
});
