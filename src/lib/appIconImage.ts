/**
 * Turns any picture (wide, tall or square) into the two square PNGs an installed app needs, in the browser, so the
 * API needs no image library.
 */
export const APP_ICON_SIZE = 512;
/** A maskable icon may be cropped to a circle of this share of its width, so the whole picture has to fit inside. */
const SAFE_ZONE = 0.8;

export interface Box { x: number; y: number; width: number; height: number }

/** Where to draw a width x height picture, centred: filling the square, or with its corners inside the safe circle. */
export function fitIcon(width: number, height: number, maskable: boolean, size = APP_ICON_SIZE): Box {
  const scale = maskable ? (size * SAFE_ZONE) / Math.hypot(width, height) : size / Math.max(width, height);
  const w = width * scale, h = height * scale;
  return { x: (size - w) / 2, y: (size - h) / 2, width: w, height: h };
}

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file could not be read as a picture.")); };
    image.src = url;
  });
}

function draw(image: HTMLImageElement, maskable: boolean, background: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = APP_ICON_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("This browser cannot resize pictures."));
  if (maskable) {
    context.fillStyle = background;
    context.fillRect(0, 0, APP_ICON_SIZE, APP_ICON_SIZE);
  }
  context.imageSmoothingQuality = "high";
  // Some SVG files carry no size of their own; treat those as square.
  const box = fitIcon(image.naturalWidth || APP_ICON_SIZE, image.naturalHeight || APP_ICON_SIZE, maskable);
  context.drawImage(image, box.x, box.y, box.width, box.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The icon could not be created."))), "image/png"));
}

export async function makeAppIcons(file: File, background: string): Promise<{ icon: Blob; maskable: Blob }> {
  const image = await load(file);
  return { icon: await draw(image, false, background), maskable: await draw(image, true, background) };
}
