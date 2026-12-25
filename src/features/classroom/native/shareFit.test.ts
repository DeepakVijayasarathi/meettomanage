import { describe, expect, it } from "vitest";
import { findContentBox, zoomStyle } from "./shareFit";

const W = 160;
const H = 90;

/** A black picture with the given rectangles painted white. */
function picture(...rects: [number, number, number, number][]) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (const [x, y, w, h] of rects) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.fill(255, (j * W + i) * 4, (j * W + i) * 4 + 4);
  }
  return data;
}

describe("findContentBox", () => {
  it("finds a slide centred in a black page", () => {
    const box = findContentBox(picture([48, 20, 64, 50]), W, H);
    expect(box).toEqual({ x: 0.3, y: 20 / 90, w: 0.4, h: 50 / 90 });
  });

  it("finds a slide with black bars on two sides only", () => {
    expect(findContentBox(picture([30, 0, 100, 90]), W, H)?.w).toBeCloseTo(0.625);
  });

  it("leaves a picture that already fills the screen alone", () => {
    expect(findContentBox(picture([0, 0, W, H]), W, H)).toBeNull();
  });

  it("never crops to text on a black slide", () => {
    const text = picture([40, 30, 8, 8], [60, 30, 8, 8], [80, 30, 40, 4], [40, 55, 80, 4]);
    expect(findContentBox(text, W, H)).toBeNull();
  });

  it("never crops off-centre content, such as a window on an empty desktop", () => {
    expect(findContentBox(picture([0, 0, 80, 60]), W, H)).toBeNull();
  });

  it("ignores a thin tool panel floating at the side of a slide", () => {
    const box = findContentBox(picture([20, 0, 120, 90], [150, 10, 6, 70]), W, H);
    expect(box).toEqual({ x: 0.125, y: 0, w: 0.75, h: 1 });
  });

  it("does nothing with an all-black picture", () => {
    expect(findContentBox(picture(), W, H)).toBeNull();
  });
});

describe("zoomStyle", () => {
  it("makes the slide, not the black page, fill the frame", () => {
    const s = zoomStyle({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, 1920, 1080, 960, 540);
    expect(s).toEqual({ width: 1920, height: 1080, left: -480, top: -270 });
  });
});
