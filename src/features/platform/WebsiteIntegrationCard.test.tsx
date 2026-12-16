import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { WebsiteIntegrationCard } from "./WebsiteIntegrationCard";

describe("WebsiteIntegrationCard", () => {
  it("shows the link, embed code and API snippets", () => {
    render(<MemoryRouter><WebsiteIntegrationCard tenantCode="demo" /></MemoryRouter>);
    expect(screen.getByText(/Website integration/i)).toBeInTheDocument();
    expect(screen.getByText("Link")).toBeInTheDocument();
    expect(screen.getByText("Embed code")).toBeInTheDocument();
    expect(screen.getByText(/<iframe src=.*\/embed\/book-demo/)).toBeInTheDocument();
    expect(screen.getByText(/api\/store\/demo-bookings/)).toBeInTheDocument();
  });
});
