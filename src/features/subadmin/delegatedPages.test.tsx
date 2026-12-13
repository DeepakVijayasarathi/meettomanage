import type { ComponentType } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminActivityBank from "@/features/admin/ActivityBank";
import AdminDepartments from "@/features/admin/Departments";
import AdminEmailTemplates from "@/features/admin/EmailTemplates";
import AdminFeeSuspension from "@/features/admin/FeeSuspension";
import AdminQuizQuestions from "@/features/admin/QuizQuestions";
import ActivityBank from "./ActivityBank";
import Departments from "./Departments";
import EmailTemplates from "./EmailTemplates";
import FeeSuspension from "./FeeSuspension";
import QuizQuestions from "./QuizQuestions";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

const scope = { departmentId: "d1", departmentName: "Phonics", courseId: null, courseName: null, displayOrder: 1 };
const RESPONSES: [string, unknown[]][] = [
  ["/api/departments", [{ id: "d1", name: "Phonics", description: null, isActive: true }]],
  ["/api/quiz-questions", [{ id: "q1", ...scope, prompt: "First sound?", options: [{ id: "o1", text: "S", isCorrect: true }, { id: "o2", text: "M", isCorrect: false }] }]],
  ["/api/whiteboard-activities", [{ id: "a1", ...scope, mode: "Hotspot", prompt: "Find the sun", items: [] }]],
  ["/api/invoices/suspensions", [{ id: "s1", parentProfileId: "p1", parentName: "Rhea Kapoor", invoiceId: null, invoiceNumber: null, reason: null, status: "Active", suspendedAtUtc: "2026-06-01T00:00:00Z", liftedAtUtc: null, autoRestored: false }]],
  ["/api/email-templates", [{ id: "e1", key: "welcome", name: "Welcome", description: null, category: "Account", subject: "Hello", htmlBody: "<p>Hi</p>", placeholders: [], isActive: true, isSystem: true, updatedAtUtc: null }]],
];

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(RESPONSES.find(([prefix]) => path.startsWith(prefix))?.[1] ?? [])),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`) }),
}));

// jsdom has no ResizeObserver; DataTable uses it for its scroll shadows.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => grants.clear());

const COURSES = "CourseBatchManagement";

describe.each<{ page: string; Admin: ComponentType; Delegated: ComponentType; row: string; gates: Record<string, RegExp> }>([
  { page: "departments", Admin: AdminDepartments, Delegated: Departments, row: "Phonics", gates: { [`${COURSES}:Create`]: /^Add Department$/, [`${COURSES}:Edit`]: /^Edit$/ } },
  { page: "quiz bank", Admin: AdminQuizQuestions, Delegated: QuizQuestions, row: "First sound?", gates: { [`${COURSES}:Create`]: /^Add Question$/, [`${COURSES}:Edit`]: /^Edit$/, [`${COURSES}:Delete`]: /^Delete "First sound\?"$/ } },
  { page: "activity bank", Admin: AdminActivityBank, Delegated: ActivityBank, row: "Find the sun", gates: { [`${COURSES}:Create`]: /^Add Activity$/, [`${COURSES}:Edit`]: /^Edit$/, [`${COURSES}:Delete`]: /^Delete "Find the sun"$/ } },
  { page: "fee suspension", Admin: AdminFeeSuspension, Delegated: FeeSuspension, row: "Rhea Kapoor", gates: { "BillingFinance:Approve": /^Restore Access$/ } },
  { page: "email templates", Admin: AdminEmailTemplates, Delegated: EmailTemplates, row: "Welcome", gates: { "Communication:Edit": /^Save Template$/ } },
])("$page", ({ Admin, Delegated, row, gates }) => {
  /** The gated actions on screen, named by the grant that unlocks each. */
  async function offered(Page: ComponentType) {
    render(<MemoryRouter><Page /></MemoryRouter>);
    await screen.findAllByText(row);
    return Object.keys(gates).filter((grant) => screen.queryAllByRole("button", { name: gates[grant] }).length > 0);
  }

  it("offers no actions to an account that can only view", async () => {
    expect(await offered(Delegated)).toEqual([]);
  });
  it.each(Object.keys(gates))("%s unlocks its own action and no other", async (grant) => {
    grants.add(grant);
    expect(await offered(Delegated)).toEqual([grant]);
  });
  it("never limits the admin page", async () => {
    expect(await offered(Admin)).toEqual(Object.keys(gates));
  });
});
