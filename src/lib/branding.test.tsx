import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Logo } from "@/components/Logo";
import { BRAND_NAME, resetBranding, setBrand } from "./branding";
import { pickAccentForegroundHsl } from "./utils";

describe("tenant branding", () => {
  afterEach(() => {
    cleanup();
    resetBranding();
    document.querySelectorAll('link[data-test-brand-icon]').forEach((node) => node.remove());
  });

  it("uses a tenant logo even when the tenant keeps the default product name", () => {
    setBrand({ name: BRAND_NAME, logoUrl: "https://cdn.example/academy.png" });
    render(<Logo />);

    expect(screen.getByRole("img", { name: BRAND_NAME })).toHaveAttribute("src", "https://cdn.example/academy.png");
  });

  it("keeps the platform lockup on platform-owned surfaces", () => {
    setBrand({ name: "Academy One", logoUrl: "https://cdn.example/academy.png" });
    render(<Logo platform />);

    expect(screen.getByRole("img", { name: BRAND_NAME })).toHaveAttribute("src", "/logo-full.webp");
    expect(screen.queryByRole("img", { name: "Academy One" })).not.toBeInTheDocument();
  });

  it("keeps the platform browser icon when tenant branding changes", () => {
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = "/favicon-32.png";
    icon.dataset.testBrandIcon = "true";
    document.head.appendChild(icon);

    setBrand({ name: "Academy One", logoUrl: "https://cdn.example/academy.png" });
    expect(new URL(icon.href).pathname).toBe("/favicon-32.png");

    resetBranding();
    expect(new URL(icon.href).pathname).toBe("/favicon-32.png");
    expect(document.title).toBe(BRAND_NAME);
  });

  it("applies deep theme tokens and chooses readable text automatically", () => {
    setBrand({
      name: "Academy One",
      primaryHsl: "48 96% 53%",
      primaryHex: "#FACC15",
      backgroundHex: "#FFFDF5",
      cardHex: "#FFFFFF",
      sidebarHex: "#FEF9C3",
      radius: "1rem",
    });

    const style = document.documentElement.style;
    expect(style.getPropertyValue("--primary-foreground")).toBe(pickAccentForegroundHsl("#FACC15"));
    expect(style.getPropertyValue("--brand-background")).not.toBe("");
    expect(style.getPropertyValue("--brand-card")).not.toBe("");
    expect(style.getPropertyValue("--brand-sidebar")).not.toBe("");
    expect(style.getPropertyValue("--radius")).toBe("1rem");
  });
});
