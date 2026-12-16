import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiWebsiteLinks } from "./ApiWebsite";

describe("API & Website page", () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it("lists the public API links with copy buttons and the embed form", () => {
    render(<MemoryRouter><ApiWebsiteLinks tenantCode="demo" /></MemoryRouter>);
    expect(screen.getByText("Course list")).toBeInTheDocument();
    expect(screen.getByText("Book a demo")).toBeInTheDocument();
    expect(screen.getByText("Embed code")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /copy link/i }).length).toBeGreaterThanOrEqual(7);
    expect(screen.getAllByText(/\/t\/demo\/api\/store\/plans/).length).toBeGreaterThan(0);
  });

  it("shows the live response when Try it is pressed on the course list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify([{ id: "1", name: "Phonics Starter" }]), { status: 200 }));
    render(<MemoryRouter><ApiWebsiteLinks tenantCode="demo" /></MemoryRouter>);
    fireEvent.click(screen.getAllByRole("button", { name: /try it/i })[0]);
    await waitFor(() => expect(screen.getByLabelText("Response")).toHaveTextContent("Phonics Starter"));
  });
});
