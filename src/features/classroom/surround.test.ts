import { describe, expect, it, vi } from "vitest";
import { paintSurround } from "./surround";

const paint = (at: { x: number; y: number; w: number; h: number }) => {
  const drawImage = vi.fn();
  paintSurround({ drawImage } as unknown as CanvasRenderingContext2D, {} as CanvasImageSource, { x: 0, y: 0, w: 160, h: 90 }, at, 200, 90);
  return drawImage.mock.calls.map((c) => c.slice(5));
};

describe("paintSurround", () => {
  it("continues only the sides that have a gap, out to the edge of the screen", () => {
    expect(paint({ x: 20, y: 0, w: 160, h: 90 })).toEqual([
      [0, 0, 21, 90],
      [179, 0, 21, 90],
    ]);
  });

  it("draws nothing when the picture already covers the screen", () => {
    expect(paint({ x: 0, y: 0, w: 200, h: 90 })).toEqual([]);
  });
});
