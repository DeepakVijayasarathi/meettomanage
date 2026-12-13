import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminPermissions from "@/features/admin/Permissions";
import { apiFetch } from "@/lib/api";
import SubAdminPermissions from "./Permissions";

/** What the signed-in account was granted, as "Module:Action". */
const grants = vi.hoisted(() => new Set<string>());

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
  apiFetch: vi.fn((path: string) => Promise.resolve(
    path === "/api/permission-modules" ? [{ id: "m1", key: "Billing", label: "Billing", isBuiltIn: true }]
    : path.startsWith("/api/roles") ? [{ id: "r1", name: "Admin", permissions: [] }]
    : [],
  )),
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({
    userName: "Riya Menon",
    role: "subadmin",
    permissions: [...grants],
    hasPermission: (module: string, action: string) => grants.has(`${module}:${action}`),
  }),
}));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  grants.clear();
  vi.mocked(apiFetch).mockClear();
});
afterEach(cleanup);

const calls = () => vi.mocked(apiFetch).mock.calls.map(([path, init]) => `${(init as RequestInit | undefined)?.method ?? "GET"} ${path}`);

describe("delegated permissions page", () => {
  it("is a read-only record: no editor, no write controls, whatever was granted", async () => {
    grants.add("Settings:Edit").add("UserManagement:Edit").add("UserManagement:Approve").add("Billing:View");
    render(<MemoryRouter><SubAdminPermissions /></MemoryRouter>);
    expect(await screen.findByText("My Permissions")).toBeTruthy();
    await waitFor(() => expect(vi.mocked(apiFetch)).toHaveBeenCalled());
    expect(screen.queryAllByRole("button", { name: /save|new role|create|delete|grant|apply|approve/i })).toHaveLength(0);
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("never requests roles, users or access requests, and never writes", async () => {
    grants.add("Settings:Edit").add("UserManagement:Edit").add("UserManagement:Approve").add("UserManagement:View");
    render(<MemoryRouter><SubAdminPermissions /></MemoryRouter>);
    await screen.findByText("My Permissions");
    await waitFor(() => expect(vi.mocked(apiFetch)).toHaveBeenCalled());
    const made = calls();
    expect(made.filter((c) => !c.startsWith("GET "))).toEqual([]);
    expect(made.filter((c) => /\/api\/(roles|users|access-requests)/.test(c))).toEqual([]);
  });

  it("shows only the grants the account holds", async () => {
    grants.add("Billing:View").add("Billing:Edit");
    render(<MemoryRouter><SubAdminPermissions /></MemoryRouter>);
    await screen.findByText("My Permissions");
    expect((await screen.findAllByLabelText("Edit granted for Billing")).length).toBeGreaterThan(0);
    expect(screen.queryAllByLabelText("Approve granted for Billing")).toHaveLength(0);
  });
});

describe("admin permissions page", () => {
  it("is never limited by the delegated view: it loads the editor and its roles", async () => {
    render(<MemoryRouter><AdminPermissions /></MemoryRouter>);
    await waitFor(() => expect(calls().some((c) => c.startsWith("GET /api/roles"))).toBe(true));
    expect(screen.queryByText("My Permissions")).toBeNull();
  });
});
