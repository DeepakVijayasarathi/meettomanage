import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bookStoreDemo = vi.fn();
vi.mock("@/lib/api", () => ({ apiEnabled: () => true }));
vi.mock("@/api/hooks", () => ({ useApiData: () => ({ data: [], loading: false, error: null, reload: () => {} }) }));
vi.mock("@/api/store", () => ({
  bookStoreDemo: (...a: unknown[]) => bookStoreDemo(...a),
  listStoreDepartments: vi.fn(),
  listDemoAvailability: vi.fn().mockResolvedValue([{ startAtUtc: new Date(Date.now() + 3 * 86_400_000).toISOString() }]),
}));

import { BookDemoForm } from "./BookDemoForm";

describe("BookDemoForm", () => {
  beforeEach(() => bookStoreDemo.mockReset());

  it("trims contact fields before sending the booking", async () => {
    bookStoreDemo.mockResolvedValue({ id: "1", scheduledStartAtUtc: new Date().toISOString(), scheduledEndAtUtc: new Date().toISOString() });
    render(<MemoryRouter><BookDemoForm /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "  QA-TEST Parent " } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " qa@example.com " } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: " 9876543210 " } });
    fireEvent.change(screen.getByLabelText("Child's name"), { target: { value: " QA-TEST Child " } });
    const d = new Date(Date.now() + 3 * 86_400_000);
    fireEvent.change(screen.getByLabelText("Preferred date"), { target: { value: d.toISOString().slice(0, 10) } });
    const slot = await screen.findByRole("button", { pressed: false });
    fireEvent.click(slot);
    fireEvent.click(screen.getByRole("button", { name: "Book Demo" }));
    await waitFor(() => expect(bookStoreDemo).toHaveBeenCalledTimes(1));
    expect(bookStoreDemo.mock.calls[0][0]).toMatchObject({ parentName: "QA-TEST Parent", parentEmail: "qa@example.com", parentPhone: "9876543210", childName: "QA-TEST Child" });
  });
});
