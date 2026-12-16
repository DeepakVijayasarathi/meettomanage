import { describe, expect, it } from "vitest";
import { fitIcon } from "./appIconImage";

describe("fitIcon", () => {
  it("fills the square with the longer side and centres the shorter one", () => {
    expect(fitIcon(1000, 500, false)).toEqual({ x: 0, y: 128, width: 512, height: 256 });
    expect(fitIcon(100, 400, false)).toEqual({ x: 192, y: 0, width: 128, height: 512 });
  });

  it.each([[512, 512], [1200, 300], [200, 900]])("keeps every corner of a %ix%i picture inside the maskable safe circle", (w, h) => {
    const box = fitIcon(w, h, true);
    expect(Math.hypot(box.width, box.height)).toBeCloseTo(512 * 0.8);
    expect(box.x + box.width / 2).toBeCloseTo(256);
    expect(box.y + box.height / 2).toBeCloseTo(256);
  });
});
