import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPayouts, type ApiPayout } from "@/api/payouts";
import AdminPayouts from "@/features/admin/Payouts";
import SubAdminCourses from "./Courses";
import SubAdminPayouts from "./Payouts";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/api/payouts", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/api/payouts")>(),
  listPayouts: vi.fn(),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));

const payout = (id: string, periodMonth: number, status: ApiPayout["status"], requiresReview = false): ApiPayout => ({
  id, teacherProfileId: "t1", teacherName: "Isha Sharma", periodYear: 2026, periodMonth, status, totalAmount: 4000,
  finalizedAtUtc: null, emailSentAtUtc: null,
  items: [{ id: `${id}-item`, type: "SessionEarning", amount: 4000, requiresReview } as ApiPayout["items"][number]],
});

async function actions(Page: typeof AdminPayouts) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  await screen.findAllByText("June 2026");
  // Each month is drawn twice, as a phone block and a table row, and both must offer the same actions.
  return Object.fromEntries(["Finalize", "Review", "Mark Paid"].map((name) => [name, screen.queryAllByRole("button", { name }).length]));
}

beforeEach(() => {
  grants.clear();
  vi.mocked(listPayouts).mockResolvedValue([
    payout("p1", 6, "Pending"),
    payout("p2", 5, "Pending", true),
    payout("p3", 4, "Finalized"),
  ]);
});

describe("delegated payouts", () => {
  it("offers no money actions to an account that can only view", async () => {
    expect(await actions(SubAdminPayouts)).toEqual({ Finalize: 0, Review: 0, "Mark Paid": 0 });
    expect(screen.queryByRole("link", { name: "Configure Rates" })).not.toBeInTheDocument();
  });
  it("lets Edit review and mark paid, but not finalize", async () => {
    grants.add("Payouts:Edit");
    expect(await actions(SubAdminPayouts)).toEqual({ Finalize: 0, Review: 2, "Mark Paid": 2 });
  });
  it("lets Approve finalize only", async () => {
    grants.add("Payouts:Approve");
    expect(await actions(SubAdminPayouts)).toEqual({ Finalize: 2, Review: 0, "Mark Paid": 0 });
  });
  it("never limits the admin page", async () => {
    expect(await actions(AdminPayouts)).toEqual({ Finalize: 2, Review: 2, "Mark Paid": 2 });
    expect(screen.getByRole("link", { name: "Configure Rates" })).toBeInTheDocument();
  });
});

describe("delegated courses", () => {
  it("shows Create Course only with the Create grant", async () => {
    const { unmount } = render(<MemoryRouter><SubAdminCourses /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Courses" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create Course" })).not.toBeInTheDocument();
    unmount();
    grants.add("CourseBatchManagement:Create");
    render(<MemoryRouter><SubAdminCourses /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "Create Course" })).toBeInTheDocument();
  });
});
