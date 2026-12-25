import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Whiteboard from "./Whiteboard";

describe("Whiteboard eraser", () => {
  it("has its own size slider, and the ring pointer grows with it", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    const { container } = render(<Whiteboard canDraw mode="teacher" activities={[]} />);
    expect(screen.queryByRole("slider", { name: "Eraser size" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    const slider = screen.getByRole("slider", { name: "Eraser size" });
    fireEvent.change(slider, { target: { value: "80" } });

    expect((slider as HTMLInputElement).value).toBe("80");
    expect(decodeURIComponent(container.querySelector("canvas")!.style.cursor)).toContain("r='40'");
  });
});
