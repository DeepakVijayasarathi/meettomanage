import { render, screen, within } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { MarketingShell } from "./MarketingShell";
import { usePortalBase } from "./portalBase";

vi.mock("@/state/session", () => ({
  useSession: () => ({ userName: "Sales Rep", logout: vi.fn() }),
}));

function Base() {
  return <p>base:{usePortalBase()}</p>;
}

it("Sales portal sidebar shows CRM pages only, not marketing tools", () => {
  render(<HelmetProvider><MemoryRouter initialEntries={["/sales"]}>
    <MarketingShell portal="sales"><p>Sales content</p></MarketingShell>
  </MemoryRouter></HelmetProvider>);

  const sidebar = within(screen.getByRole("complementary"));
  expect(sidebar.getByText("Leads")).toBeInTheDocument();
  expect(sidebar.getByText("Customers")).toBeInTheDocument();
  expect(sidebar.queryByText("SEO")).not.toBeInTheDocument();
  expect(sidebar.queryByText("Blog Posts")).not.toBeInTheDocument();
});

it("Marketing console sidebar no longer lists CRM pages, but links to the Sales portal", () => {
  render(<HelmetProvider><MemoryRouter initialEntries={["/marketing"]}>
    <MarketingShell><p>Marketing content</p></MarketingShell>
  </MemoryRouter></HelmetProvider>);

  const sidebar = within(screen.getByRole("complementary"));
  expect(sidebar.getByText("SEO")).toBeInTheDocument();
  expect(sidebar.getByText("Sales portal")).toBeInTheDocument();
  expect(sidebar.queryByText("Customers")).not.toBeInTheDocument();
});

it("usePortalBase keeps links inside the portal being used", () => {
  const { unmount } = render(<MemoryRouter initialEntries={["/sales/leads/1"]}><Base /></MemoryRouter>);
  expect(screen.getByText("base:/sales")).toBeInTheDocument();
  unmount();
  render(<MemoryRouter initialEntries={["/marketing/leads/1"]}><Base /></MemoryRouter>);
  expect(screen.getByText("base:/marketing")).toBeInTheDocument();
});

it("Sales portal sidebar has a Demo outcomes page", () => {
  render(<HelmetProvider><MemoryRouter initialEntries={["/sales/outcomes"]}>
    <MarketingShell portal="sales"><p>x</p></MarketingShell>
  </MemoryRouter></HelmetProvider>);
  expect(within(screen.getByRole("complementary")).getByText("Demo outcomes")).toBeInTheDocument();
});

it("Sales portal sidebar has a Revenue page", () => {
  render(<HelmetProvider><MemoryRouter initialEntries={["/sales/revenue"]}>
    <MarketingShell portal="sales"><p>x</p></MarketingShell>
  </MemoryRouter></HelmetProvider>);
  expect(within(screen.getByRole("complementary")).getByText("Revenue")).toBeInTheDocument();
});
