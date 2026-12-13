import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminBatches from "@/features/admin/Batches";
import { apiFetch } from "@/lib/api";
import SubAdminBatches from "./Batches";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());
/** Whether the batch already has upcoming sessions (shows "Adjust remaining schedule" instead of "Generate"). */
const state = vi.hoisted(() => ({ scheduled: false }));

const batch = {
  id: "b1", courseId: "c1", courseName: "Phonics", courseDurationMinutes: 45, durationMinutesOverride: null, effectiveDurationMinutes: 45,
  teacherProfileId: "t1", teacherName: "Meera Nair", name: "Phonics Morning", capacity: 8, enrolledCount: 1, status: "Active",
  startDate: "2026-01-05", endDate: null, paymentPlanType: "FullPaymentDone", paymentAfterSessionsCount: null, paymentDueDate: null, teacherPayoutPerClass: null,
};
const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
const session = { id: "s1", batchId: "b1", batchName: "Phonics Morning", teacherProfileId: "t1", teacherName: "Meera Nair", type: "Regular", status: "Scheduled", scheduledStartAtUtc: future, scheduledEndAtUtc: future };

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(
    path === "/api/batches" ? [batch]
    : path === "/api/users/teachers" ? [{ teacherProfileId: "t1", userId: "u1", fullName: "Meera Nair", departmentId: null, departmentName: null }]
    : path === "/api/courses/options" ? [{ id: "c1", name: "Phonics", type: "Group" }]
    : path === "/api/batches/b1/enrollments" ? [{ enrollmentId: "e1", childId: "k1", childName: "Aarav Kapoor", academicLevel: null, status: "Active", enrolledAtUtc: "2026-01-06T00:00:00Z" }]
    : path === "/api/batches/b1/unassigned-students" ? []
    : path.startsWith("/api/sessions?") ? (state.scheduled ? [session] : [])
    : [],
  )),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  cleanup();
  grants.clear();
  grants.add("CourseBatchManagement:View");
  state.scheduled = false;
  vi.mocked(apiFetch).mockClear();
});

type Page = typeof SubAdminBatches | typeof AdminBatches;
const offered = (names: string[]) => names.filter((name) => screen.queryAllByRole("button", { name }).length > 0);
const requested = (needle: string) => vi.mocked(apiFetch).mock.calls.some(([path]) => path.includes(needle));

/** Reports what the page offers, then opens the batch and reports what its dialog offers. */
async function visit(Page: Page) {
  render(<MemoryRouter><Page /></MemoryRouter>);
  const manage = await screen.findByRole("button", { name: "Manage" });
  // Checked before the dialog opens: an open dialog hides the rest of the page from the accessibility tree.
  const page = offered(["New Batch", "Maintenance"]);
  fireEvent.click(manage);
  await screen.findByText("Aarav Kapoor");
  await waitFor(() => expect(requested("/api/sessions?")).toBe(grants.has("SessionCalendarManagement:View") || Page === AdminBatches));
  if (state.scheduled && (grants.has("SessionCalendarManagement:View") || Page === AdminBatches)) await screen.findByText("Adjust remaining schedule");
  const dialog = offered(["Save Changes", "Archive batch", "Delete batch", "Generate sessions", "Update remaining sessions", "Cancel all upcoming classes", "Remove Aarav Kapoor from batch"]);
  const link = screen.queryByRole("link", { name: /Aarav Kapoor/ }) !== null;
  const assign = screen.queryByText("Search and add a student…") !== null;
  const nameLocked = (screen.getByLabelText(/Batch name/) as HTMLInputElement).disabled;
  return { page, dialog, link, assign, nameLocked };
}

describe("batches", () => {
  it("only views batches with view access alone", async () => {
    expect(await visit(SubAdminBatches)).toEqual({ page: [], dialog: [], link: false, assign: false, nameLocked: true });
    expect(requested("unassigned-students")).toBe(false);
    expect(requested("/api/sessions?")).toBe(false);
  });
  it("lets Create add a batch, and nothing else", async () => {
    grants.add("CourseBatchManagement:Create");
    expect(await visit(SubAdminBatches)).toEqual({ page: ["New Batch"], dialog: [], link: false, assign: false, nameLocked: true });
  });
  it("lets Edit change, archive and repair batches and move students, but not create, delete or schedule", async () => {
    grants.add("CourseBatchManagement:Edit");
    expect(await visit(SubAdminBatches)).toEqual({
      page: ["Maintenance"], dialog: ["Save Changes", "Archive batch", "Remove Aarav Kapoor from batch"], link: false, assign: true, nameLocked: false,
    });
  });
  it("lets Delete remove a batch, and nothing else", async () => {
    grants.add("CourseBatchManagement:Delete");
    expect(await visit(SubAdminBatches)).toEqual({ page: [], dialog: ["Delete batch"], link: false, assign: false, nameLocked: true });
  });
  it("lets Calendar Create generate a schedule only, without needing Calendar View", async () => {
    grants.add("SessionCalendarManagement:Create");
    expect(await visit(SubAdminBatches)).toEqual({ page: [], dialog: ["Generate sessions"], link: false, assign: false, nameLocked: true });
    expect(requested("/api/sessions?")).toBe(false);
  });
  it("lets Calendar Edit adjust and cancel a schedule that already exists, and needs Calendar View to see it", async () => {
    state.scheduled = true;
    grants.add("SessionCalendarManagement:Edit").add("SessionCalendarManagement:View");
    expect(await visit(SubAdminBatches)).toEqual({
      page: [], dialog: ["Update remaining sessions", "Cancel all upcoming classes"], link: false, assign: false, nameLocked: true,
    });
  });
  it("links students to Users only with User Management view", async () => {
    grants.add("UserManagement:View");
    expect((await visit(SubAdminBatches)).link).toBe(true);
  });
  it("is not unlocked by Approve, which batches don't use", async () => {
    grants.add("CourseBatchManagement:Approve");
    expect(await visit(SubAdminBatches)).toEqual({ page: [], dialog: [], link: false, assign: false, nameLocked: true });
  });
  it("never limits the admin page", async () => {
    expect(await visit(AdminBatches)).toEqual({
      page: ["New Batch", "Maintenance"],
      dialog: ["Save Changes", "Archive batch", "Delete batch", "Generate sessions", "Remove Aarav Kapoor from batch"],
      link: true, assign: true, nameLocked: false,
    });
  });
});
