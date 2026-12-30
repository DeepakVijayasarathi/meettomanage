import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ShareMarksOverlay from "./ShareMarksOverlay";
import { ShareMarksContext, type ShareMarksValue } from "./shareMarks";
import { SlideMarksStore } from "./slideMarks";

const frame = { width: 800, height: 600 };
const value = (over: Partial<ShareMarksValue>): ShareMarksValue => ({ store: new SlideMarksStore(), canDraw: false, canClear: false, onOp: vi.fn(), ...over });
const show = (marks: ShareMarksValue) =>
  render(
    <ShareMarksContext.Provider value={marks}>
      <ShareMarksOverlay video={null} frame={frame} zoom={null} />
    </ShareMarksContext.Provider>
  );

describe("drawing over a shared screen", () => {
  it("offers no drawing tools to a student without the pen", () => {
    show(value({}));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers the pen once granted, but never 'clear everyone's marks' to a student", () => {
    const store = new SlideMarksStore();
    store.apply({ kind: "slideStroke", slide: 0, stroke: { id: "teachers", tool: "pen", points: [{ x: 0, y: 0 }], color: "#000", width: 0.01 } });
    show(value({ canDraw: true, store }));
    fireEvent.click(screen.getByRole("button", { name: "Draw" }));
    expect(screen.getByRole("button", { name: "Pen" })).toBeInTheDocument();
    // Undo is only for your own marks.
    expect(screen.getByRole("button", { name: "Undo my last mark" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Clear marks" })).toBeNull();
  });

  it("lets the teacher clear the marks", () => {
    const store = new SlideMarksStore();
    store.apply({ kind: "slideStroke", slide: 0, stroke: { id: "a", tool: "pen", points: [{ x: 0, y: 0 }], color: "#000", width: 0.01 } });
    const onOp = vi.fn();
    show(value({ canClear: true, store, onOp }));
    fireEvent.click(screen.getByRole("button", { name: "Clear marks" }));
    expect(onOp).toHaveBeenCalledWith({ kind: "slideClearAll" });
  });

  const marked = () => {
    const store = new SlideMarksStore();
    store.apply({ kind: "slideStroke", slide: 0, stroke: { id: "a", tool: "pen", points: [{ x: 0, y: 0 }], color: "#000", width: 0.01 } });
    return store;
  };

  it("gives a student with the pen an eraser in three sizes", () => {
    show(value({ canDraw: true, store: marked() }));
    fireEvent.click(screen.getByRole("button", { name: "Draw" }));
    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    expect(screen.getByRole("button", { name: "Big eraser" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Medium eraser" })).toHaveAttribute("aria-pressed", "true");
  });

  it("lets the teacher rub marks out without clearing them all", () => {
    show(value({ canClear: true, store: marked() }));
    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    expect(screen.getByRole("button", { name: "Big eraser" })).toBeInTheDocument();
  });

  it("shows nothing outside a class with a live hub", () => {
    const { container } = render(<ShareMarksOverlay video={null} frame={frame} zoom={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
