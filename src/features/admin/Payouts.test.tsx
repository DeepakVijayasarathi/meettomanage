import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listPayouts } from "@/api/payouts";
import SubAdminPayouts from "@/features/subadmin/Payouts";
import AdminPayouts from "./Payouts";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiEnabled: () => true,
}));

vi.mock("@/api/payouts", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/api/payouts")>(),
  listPayouts: vi.fn(),
}));

vi.mock("@/state/session", () => ({
  useSession: () => ({ hasPermission: () => true }),
}));

describe.each([
  ["admin", AdminPayouts],
  ["coordinator", SubAdminPayouts],
] as const)("%s payout loading", (_role, Payouts) => {
  beforeEach(() => {
    vi.mocked(listPayouts).mockReset();
  });

  it("hides totals after a load error and restores them on a successful retry", async () => {
    vi.mocked(listPayouts)
      .mockRejectedValueOnce(new Error("Payout service unavailable"))
      .mockResolvedValueOnce([]);

    render(<MemoryRouter><Payouts /></MemoryRouter>);

    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.queryByText("Pending Calculations")).not.toBeInTheDocument();
    expect(screen.queryByText("Teachers Paid")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Total Payout/)).not.toBeInTheDocument();

    fireEvent.click(retry);

    expect(await screen.findByText("Pending Calculations")).toBeInTheDocument();
    expect(screen.getByText("No payouts yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(listPayouts).toHaveBeenCalledTimes(2);
  });
});
