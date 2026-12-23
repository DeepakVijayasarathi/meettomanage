import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequireAuth } from "./RequireAuth";

// QA run 2026-12-12, agent-01 (auth & access): the web route guard had no tests.
const session = vi.hoisted(() => ({ role: null as string | null, homePath: null as string | null, token: null as string | null, api: true }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => session.api,
  getAccessToken: () => session.token,
}));
vi.mock("@/state/session", () => ({
  useSession: () => ({ role: session.role, homePath: session.homePath }),
}));

function Where() {
  const location = useLocation();
  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
  return <p>at {location.pathname}{from ? ` from ${from}` : ""}</p>;
}

function renderAt(path: string, guard: Parameters<typeof RequireAuth>[0]["role"], extra: Partial<Parameters<typeof RequireAuth>[0]> = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        {/* Exact paths only: a guarded "/marketing/*" would also swallow "/marketing/login" and redirect forever. */}
        {[`/${guard}`, `/${guard}/users`].map((p) => (
          <Route key={p} path={p} element={<RequireAuth role={guard} {...extra}><p>protected {guard}</p></RequireAuth>} />
        ))}
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  Object.assign(session, { role: null, homePath: null, token: null, api: true });
});
afterEach(cleanup);

describe("RequireAuth", () => {
  it("sends an anonymous visitor to /login, remembering where they were going", () => {
    renderAt("/admin/users", "admin");
    expect(screen.getByText("at /login from /admin/users")).toBeTruthy();
  });

  it("treats a cached role without an API token as signed out (expired/cleared token)", () => {
    Object.assign(session, { role: "admin", token: null });
    renderAt("/admin", "admin");
    expect(screen.getByText(/at \/login/)).toBeTruthy();
  });

  it("sends marketing visitors to the marketing sign-in, and honours loginPath", () => {
    renderAt("/marketing", "marketing");
    expect(screen.getByText(/at \/marketing\/login/)).toBeTruthy();
    cleanup();
    renderAt("/executive", "executive", { loginPath: "/sales/login" });
    expect(screen.getByText(/at \/sales\/login/)).toBeTruthy();
  });

  it("lets the matching role in", () => {
    Object.assign(session, { role: "admin", token: "t" });
    renderAt("/admin", "admin");
    expect(screen.getByText("protected admin")).toBeTruthy();
  });

  it("bounces another role to its own home instead of showing the portal (no role escalation in the UI)", () => {
    Object.assign(session, { role: "parent", token: "t" });
    renderAt("/admin", "admin");
    expect(screen.getByText("at /parent")).toBeTruthy();
    cleanup();
    Object.assign(session, { role: "teacher", token: "t" });
    renderAt("/itadmin", "itadmin");
    expect(screen.getByText("at /teacher")).toBeTruthy();
  });

  it("lets a Sub Admin into the portal their assigned role homes on, and nowhere else", () => {
    Object.assign(session, { role: "subadmin", token: "t", homePath: "/coordinator/home" });
    renderAt("/coordinator", "coordinator");
    expect(screen.getByText("protected coordinator")).toBeTruthy();
    cleanup();
    renderAt("/admin", "admin");
    expect(screen.getByText("at /coordinator/home")).toBeTruthy();
  });

  it("allows the extra roles listed in `also`", () => {
    Object.assign(session, { role: "parent", token: "t" });
    renderAt("/student", "student", { also: ["parent"] });
    expect(screen.getByText("protected student")).toBeTruthy();
  });

  it("demo mode (no API configured) needs only a role", () => {
    Object.assign(session, { role: "admin", token: null, api: false });
    renderAt("/admin", "admin");
    expect(screen.getByText("protected admin")).toBeTruthy();
  });
});
