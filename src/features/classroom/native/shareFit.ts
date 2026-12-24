/**
 * Slide tools (Google Slides' "Present", PowerPoint in a window) often draw the slide small in the
 * middle of a black page, so the shared picture is mostly black border and the lesson is tiny for
 * everyone. These helpers find that border so the viewer can zoom to the slide itself.
 */

/** A rectangle as fractions (0-1) of the whole picture. */
export interface ContentBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Near-pure black only: dark themes and dark slides are content, not border. */
const BLACK_SUM = 45;

/**
 * The slide inside a black frame, or null when the picture should be shown whole. Deliberately
 * strict, because wrongly cutting a lesson is far worse than a small one: the content has to be
 * centred, and solid along its own edges (a slide is a filled rectangle; white text on a black
 * slide is not).
 */
export function findContentBox(rgba: Uint8ClampedArray, width: number, height: number): ContentBox | null {
  const lit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return rgba[i] + rgba[i + 1] + rgba[i + 2] > BLACK_SUM;
  };
  // A couple of stray pixels (a mouse pointer, a small button) don't make a row part of the slide.
  const rowCount = (y: number) => {
    let n = 0;
    for (let x = 0; x < width; x++) if (lit(x, y)) n++;
    return n;
  };
  const colCount = (x: number, from: number, to: number) => {
    let n = 0;
    for (let y = from; y <= to; y++) if (lit(x, y)) n++;
    return n;
  };
  let top = 0;
  let bottom = height - 1;
  while (top < height && rowCount(top) < width * 0.15) top++;
  while (bottom > top && rowCount(bottom) < width * 0.15) bottom--;
  if (top >= bottom) return null;
  const rows = bottom - top + 1;
  let left = 0;
  let right = width - 1;
  while (left < width && colCount(left, top, bottom) < rows * 0.5) left++;
  while (right > left && colCount(right, top, bottom) < rows * 0.5) right--;
  if (left >= right) return null;
  const cols = right - left + 1;

  const w = cols / width;
  const h = rows / height;
  // Nothing worth zooming, or so little left that it is more likely a popup than the lesson.
  if ((w > 0.93 && h > 0.93) || w < 0.25 || h < 0.25) return null;
  // Centred, as a fitted slide is.
  if (Math.abs(left - (width - 1 - right)) > width * 0.06) return null;
  if (Math.abs(top - (height - 1 - bottom)) > height * 0.08) return null;
  // Solid edges, measured one pixel in so scaling blur doesn't count against it.
  const edgeRow = (y: number) => {
    let n = 0;
    for (let x = left; x <= right; x++) if (lit(x, y)) n++;
    return n / cols;
  };
  const edges = [edgeRow(top + 1), edgeRow(bottom - 1), colCount(left + 1, top, bottom) / rows, colCount(right - 1, top, bottom) / rows];
  if (edges.some((filled) => filled < 0.8)) return null;
  return { x: left / width, y: top / height, w, h };
}

/** Where to put the whole video inside its frame so that only `box` fills it, keeping its shape. */
export function zoomStyle(box: ContentBox, videoWidth: number, videoHeight: number, frameWidth: number, frameHeight: number) {
  const scale = Math.min(frameWidth / (box.w * videoWidth), frameHeight / (box.h * videoHeight));
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  return {
    width,
    height,
    left: (frameWidth - box.w * width) / 2 - box.x * width,
    top: (frameHeight - box.h * height) / 2 - box.y * height,
  };
}

export function sameBox(a: ContentBox | null, b: ContentBox | null) {
  if (!a || !b) return a === b;
  return Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02 && Math.abs(a.w - b.w) < 0.02 && Math.abs(a.h - b.h) < 0.02;
}
