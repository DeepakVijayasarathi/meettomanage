import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invalidateApiDataCache } from "@/api/hooks";
import AdminEnrollments from "@/features/admin/Enrollments";
import { apiFetch } from "@/lib/api";
import SubAdminEnrollments from "./Enrollments";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(path.startsWith("/api/enrollment-forms") ? [{
    id: "f1", parentProfileId: "p1", parentName: "Rhea Kapoor", parentEmail: "rhea@example.test", childId: null,
    formDataJson: JSON.stringify({ childName: "Aarav Kapoor" }), status: "Submitted", submittedAtUtc: "2026-06-01T00:00:00Z", reviewedAtUtc: null,
  }] : path.startsWith("/api/package-plans") ? [{
    id: "pl1", name: "Monthly", price: 2000, billingCycle: "Monthly", courseId: null, isActive: true,
  }] : [])),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));
// jsdom has no ResizeObserver; DataTable uses it for its scroll shadows.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  grants.clear();
  vi.mocked(apiFetch).mockClear();
  invalidateApiDataCache("batches");
});

/** Opens the one waiting form and reports what the reviewer is offered and what was fetched for it. */
async function review(Page: typeof SubAdminEnrollments | typeof AdminEnrollments) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  fireEvent.click((await screen.findAllByText("Aarav Kapoor"))[0]);
  await screen.findByRole("button", { name: "Print / Save PDF" });
  const asked = (prefix: string) => vi.mocked(apiFetch).mock.calls.some(([path]) => path.startsWith(prefix));
  return {
    actions: ["Edit", "Remove", "Approve"].filter((name) => screen.queryByRole("button", { name })),
    pickers: ["Billing plan on approval", "Batch on approval"].filter((label) => screen.queryByText(label)),
    fetched: ["/api/package-plans", "/api/batches"].filter(asked),
  };
}

describe("enrollment review", () => {
  it("is read-only, and asks for no other module's data, with view access alone", async () => {
    expect(await review(SubAdminEnrollments)).toEqual({ actions: [], pickers: [], fetched: [] });
  });
  it("lets Edit correct a form but not decide on it", async () => {
    grants.add("Admission:Edit");
    expect(await review(SubAdminEnrollments)).toEqual({ actions: ["Edit"], pickers: [], fetched: [] });
  });
  it("lets Approve decide without pickers it has no access to", async () => {
    grants.add("Admission:Approve");
    expect(await review(SubAdminEnrollments)).toEqual({ actions: ["Remove", "Approve"], pickers: [], fetched: [] });
  });
  it("offers each picker once its own module is granted", async () => {
    grants.add("Admission:Approve").add("BillingFinance:View").add("CourseBatchManagement:View");
    expect(await review(SubAdminEnrollments)).toEqual({
      actions: ["Remove", "Approve"], pickers: ["Billing plan on approval", "Batch on approval"], fetched: ["/api/package-plans", "/api/batches"],
    });
  });
  it("never limits the admin page", async () => {
    expect(await review(AdminEnrollments)).toEqual({
      actions: ["Edit", "Remove", "Approve"], pickers: ["Billing plan on approval", "Batch on approval"], fetched: ["/api/package-plans", "/api/batches"],
    });
  });
});
