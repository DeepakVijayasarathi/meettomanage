import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminUsers from "@/features/admin/Users";
import { apiFetch } from "@/lib/api";
import SubAdminUsers from "./Users";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

const user = { phone: null, status: "Active", createdAtUtc: "2026-01-01T00:00:00Z", lastLoginAtUtc: null, pinViewable: false };
const parent = { ...user, id: "u1", firstName: "Rhea", lastName: "Kapoor", fullName: "Rhea Kapoor", email: "rhea@example.test", role: "Parent" };
const teacher = { ...user, id: "u2", firstName: "Tara", lastName: "Singh", fullName: "Tara Singh", email: "tara@example.test", role: "Teacher" };
const student = {
  id: "c1", parentProfileId: "p1", parentUserId: "u1", fullName: "Aarav Kapoor", age: 8, academicLevel: "Grade 3", parentName: "Rhea Kapoor",
  courseName: "Phonics", rmNotes: null, schedulePreference: null, isActive: true, paidInvoiceTotal: 0,
};

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => {
    const paged = (items: unknown[]) => Promise.resolve({ items, totalCount: items.length, page: 1, pageSize: 100 });
    if (path.startsWith("/api/users?role=Parent")) return paged([parent]);
    if (path.startsWith("/api/users?role=Teacher")) return paged([teacher]);
    if (path.startsWith("/api/users?")) return paged([]);
    if (path === "/api/users/students") return Promise.resolve([student]);
    if (path.startsWith("/api/reports/student-analytics/")) return Promise.resolve({ averageEngagementScore: 70, quizAttempts: 0, quizCorrect: 0, talkTimeSeconds: 0, cameraOnSeconds: 0, insights: [] });
    if (path === "/api/users/credential-channels") return Promise.resolve({ email: true, whatsApp: false, sms: false });
    return Promise.resolve([]);
  }),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));
// jsdom has no ResizeObserver; DataTable uses it for its scroll shadows.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  cleanup();
  grants.clear();
  grants.add("UserManagement:View");
  vi.mocked(apiFetch).mockClear();
});

type Page = typeof SubAdminUsers | typeof AdminUsers;
const offered = (names: (string | RegExp)[]) => names.filter((name) => screen.queryAllByRole("button", { name }).length > 0).map(String);
const asked = (prefix: string) => vi.mocked(apiFetch).mock.calls.some(([path]) => path.startsWith(prefix));
const flush = () => new Promise((resolve) => setTimeout(resolve, 30));

const PAGE_BUTTONS = ["Add User", "Import", "Export", /Show PIN for Rhea/, /Reset PIN for Rhea/, "View as parent"];
const USER_DIALOG_BUTTONS = ["Edit Profile", "Delete Account", "Delete All Data", "Reset PIN", "Send Welcome Email", "Reset two-step sign-in", "View as parent"];

/** Lists the People directory and opens one account, reporting what the page and then its dialog offer. */
async function visit(Page: Page, row = "Rhea Kapoor", pageButtons: (string | RegExp)[] = PAGE_BUTTONS) {
  const delegated = Page === SubAdminUsers;
  render(<MemoryRouter><Page /></MemoryRouter>);
  if (!delegated) fireEvent.mouseDown(await screen.findByRole("tab", { name: row === "Rhea Kapoor" ? /Parents/ : /Teachers/ }), { button: 0 });
  const cells = await screen.findAllByText(row);
  // Checked before the dialog opens: an open dialog hides the rest of the page from the accessibility tree.
  const page = offered(pageButtons);
  fireEvent.click(cells[0]);
  await flush();
  const dialog = screen.queryByRole("dialog");
  if (dialog && grants.has("UserManagement:Edit")) await screen.findByRole("button", { name: "Send Welcome Email" });
  return { page, dialog: dialog ? offered(USER_DIALOG_BUTTONS) : [] };
}

describe("users directory", () => {
  it("only lists and exports with view access alone, and asks for nothing it can't use", async () => {
    expect(await visit(SubAdminUsers)).toEqual({ page: ["Export", "View as parent"], dialog: [] });
    for (const prefix of ["/api/departments", "/api/roles", "/api/users/credential-channels", "/api/reports"]) expect(asked(prefix)).toBe(false);
  });
  it("lets Create add and import, and nothing else", async () => {
    grants.add("UserManagement:Create");
    expect(await visit(SubAdminUsers)).toEqual({ page: ["Add User", "Import", "Export", "View as parent"], dialog: ["View as parent"] });
  });
  it("lets Edit reset and resend credentials, and nothing destructive", async () => {
    grants.add("UserManagement:Edit");
    expect(await visit(SubAdminUsers)).toEqual({
      page: ["Export", String(/Reset PIN for Rhea/), "View as parent"],
      dialog: ["Edit Profile", "Reset PIN", "Send Welcome Email", "View as parent"],
    });
    expect(asked("/api/users/credential-channels")).toBe(true);
  });
  it("lets Delete remove accounts, and nothing else", async () => {
    grants.add("UserManagement:Delete");
    expect(await visit(SubAdminUsers)).toEqual({ page: ["Export", "View as parent"], dialog: ["Delete Account", "Delete All Data", "View as parent"] });
  });
  it("is not unlocked by unrelated grants, and never loads the role presets", async () => {
    grants.add("BillingFinance:Approve").add("Settings:View").add("UserManagement:Approve");
    expect(await visit(SubAdminUsers)).toEqual({ page: ["Export", "View as parent"], dialog: [] });
    expect(asked("/api/roles")).toBe(false);
  });
  it("offers Show PIN only with Settings:Edit, which is what the backend asks for", async () => {
    grants.add("Settings:Edit");
    expect((await visit(SubAdminUsers)).page).toEqual(["Export", String(/Show PIN for Rhea/), "View as parent"]);
  });
  it("never offers two-step reset or role changes to delegated staff", async () => {
    for (const action of ["Create", "Edit", "Delete"]) grants.add(`UserManagement:${action}`);
    grants.add("Settings:Edit").add("Settings:View");
    const { dialog } = await visit(SubAdminUsers, "Tara Singh");
    expect(dialog).not.toContain("Reset two-step sign-in");
    fireEvent.click(screen.getByRole("button", { name: "Edit Profile" }));
    await screen.findByText("Save Changes");
    expect(screen.queryByLabelText("Role")).toBeNull();
    expect(asked("/api/roles")).toBe(false);
  });
  it("only asks for departments when the account can view them", async () => {
    grants.add("UserManagement:Edit");
    await visit(SubAdminUsers, "Tara Singh");
    fireEvent.click(screen.getByRole("button", { name: "Edit Profile" }));
    await screen.findByText("Save Changes");
    expect(asked("/api/departments")).toBe(false);
    expect(screen.queryByLabelText("Department")).toBeNull();
    cleanup();
    vi.mocked(apiFetch).mockClear();
    grants.add("CourseBatchManagement:View");
    await visit(SubAdminUsers, "Tara Singh");
    expect(asked("/api/departments")).toBe(true);
  });

  async function openStudent(Page: Page) {
    render(<MemoryRouter><Page /></MemoryRouter>);
    fireEvent.mouseDown(await screen.findByRole("tab", { name: /Students/ }), { button: 0 });
    const cells = await screen.findAllByText("Aarav Kapoor");
    const page = offered(["Import", "Export"]);
    fireEvent.click(cells[0]);
    await screen.findByLabelText("Relationship Manager notes");
    await flush();
    return { page, dialog: offered(["Delete Student", "Delete All Data", "Save notes"]), notesLocked: (screen.getByLabelText("Relationship Manager notes") as HTMLTextAreaElement).disabled };
  }
  it("keeps a student's profile read-only with view access alone", async () => {
    expect(await openStudent(SubAdminUsers)).toEqual({ page: ["Export"], dialog: [], notesLocked: true });
    expect(asked("/api/reports")).toBe(false);
  });
  it("lets Edit save notes, Delete remove students, Create import them, and ReportsAnalytics load engagement", async () => {
    grants.add("UserManagement:Edit");
    expect(await openStudent(SubAdminUsers)).toEqual({ page: ["Export"], dialog: ["Save notes"], notesLocked: false });
    cleanup();
    grants.clear();
    grants.add("UserManagement:View");
    grants.add("UserManagement:Delete");
    expect(await openStudent(SubAdminUsers)).toEqual({ page: ["Export"], dialog: ["Delete Student", "Delete All Data"], notesLocked: true });
    cleanup();
    grants.add("UserManagement:Create");
    expect((await openStudent(SubAdminUsers)).page).toEqual(["Import", "Export"]);
    cleanup();
    grants.add("ReportsAnalytics:View");
    await openStudent(SubAdminUsers);
    await waitFor(() => expect(asked("/api/reports/student-analytics/")).toBe(true));
  });

  it("never limits the admin page", async () => {
    const result = await visit(AdminUsers);
    expect(result.page).toEqual(["Add User", "Import", "Export", String(/Show PIN for Rhea/), String(/Reset PIN for Rhea/)]);
    await screen.findByRole("button", { name: "Send Welcome Email" });
    expect(result.dialog).toEqual(expect.arrayContaining(["Edit Profile", "Delete Account", "Delete All Data", "Reset PIN", "View as parent"]));
    expect(asked("/api/roles")).toBe(true);
    expect(asked("/api/departments")).toBe(true);
    cleanup();
    expect((await visit(AdminUsers, "Tara Singh", USER_DIALOG_BUTTONS)).dialog).toContain("Reset two-step sign-in");
  });
});
