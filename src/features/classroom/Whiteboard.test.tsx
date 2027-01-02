import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Whiteboard, { type BoardOp } from "./Whiteboard";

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

describe("Whiteboard before the video call is joined", () => {
  const share = { players: [], turn: null, state: null, myTurn: false, connected: true, give: vi.fn(), stop: vi.fn(), update: vi.fn() };

  // What a refresh does: the class's open game is replayed onto a screen still showing "Ready to join?".
  it.each(["teacher", "student"] as const)("leaves the %s's join screen uncovered until they are in", (mode) => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    const onMaximizedChange = vi.fn();
    const board = (inPanel: boolean) => <Whiteboard canDraw={mode === "teacher"} mode={mode} activities={[]} gameShare={share} openGames inPanel={inPanel} onMaximizedChange={onMaximizedChange} />;
    const { container, rerender } = render(board(true));

    expect(container.firstElementChild!.className).not.toContain("fixed");
    expect(onMaximizedChange).not.toHaveBeenCalledWith(true);

    rerender(board(false));
    expect(container.firstElementChild!.className).toContain("fixed");
    expect(onMaximizedChange).toHaveBeenLastCalledWith(true);
  });
});

describe("Whiteboard activity a student has closed", () => {
  it("opens again when the teacher picks something new", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    let send: (op: BoardOp) => void = () => undefined;
    render(<Whiteboard canDraw={false} mode="student" activities={[]} subscribeBoardOps={(handler) => { send = handler; return () => undefined; }} />);

    act(() => send({ kind: "activity", open: true }));
    fireEvent.click(screen.getByRole("button", { name: "Close activity" }));
    expect(screen.queryByRole("button", { name: "Close activity" })).toBeNull();

    act(() => send({ kind: "activitySelection", selection: { source: "plugins" } }));
    expect(screen.getByRole("button", { name: "Close activity" })).toBeTruthy();
  });
});
