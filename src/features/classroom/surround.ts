/** A rectangle in pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Fills the space around a picture by continuing its own edges outwards, so a slide covers the whole
 * screen whatever the screen's shape, with nothing cut off or stretched. `from` is the part of
 * `source` being shown, `at` where it sits on a canvas of the given size. The picture's own area is
 * left untouched.
 */
export function paintSurround(ctx: CanvasRenderingContext2D, source: CanvasImageSource, from: Rect, at: Rect, width: number, height: number) {
  // [source start, source size, target start, target size] for the near edge, the middle and the far edge.
  // Edge strips are taken one pixel in (scaling blurs the outermost one) and overlap the picture by one.
  const bands = (s: number, sSize: number, t: number, tSize: number, total: number) => [
    [s + 1, 2, 0, t + 1],
    [s + 1, sSize - 2, t, tSize],
    [s + sSize - 3, 2, t + tSize - 1, total - t - tSize + 1],
  ];
  const across = bands(from.x, from.w, at.x, at.w, width);
  const down = bands(from.y, from.h, at.y, at.h, height);
  across.forEach(([sx, sw, dx, dw], i) => {
    down.forEach(([sy, sh, dy, dh], j) => {
      // A band a pixel wide is just the overlap: there is no gap on that side.
      if ((i === 1 && j === 1) || dw < 1.5 || dh < 1.5) return;
      ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
    });
  });
}
