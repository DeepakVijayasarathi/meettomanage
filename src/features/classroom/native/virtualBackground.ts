/**
 * Virtual background for the native video engine (blur or a picture behind the person).
 *
 * lib-jitsi-meet has no background feature of its own (that lives in Jitsi's web app, which the
 * native engine doesn't use), so this is a lib-jitsi-meet "track effect": an object with
 * isEnabled / startEffect / stopEffect that `JitsiLocalTrack.setEffect()` slots between the
 * camera and what gets sent. Everything runs in this browser with MediaPipe's selfie segmenter
 * (model + wasm are served from /mediapipe, same origin) -- the video never leaves the device
 * except as the normal call stream.
 */

export type BackgroundChoice =
  | { kind: "none" }
  | { kind: "blur"; strength: "light" | "strong" }
  | { kind: "color"; color: string }
  | { kind: "image"; url: string };

type Segmenter = {
  segmentForVideo(video: HTMLVideoElement | HTMLCanvasElement, ts: number, cb: (r: { confidenceMasks?: { getAsFloat32Array(): Float32Array; width: number; height: number; close(): void }[]; close?: () => void }) => void): void;
  close(): void;
};

let segmenterPromise: Promise<Segmenter> | null = null;

async function loadSegmenter(): Promise<Segmenter> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
      const base = `${import.meta.env.BASE_URL ?? "/"}mediapipe`.replace(/\/{2,}/g, "/");
      const fileset = await FilesetResolver.forVisionTasks(`${base}/wasm`);
      const make = (delegate: "GPU" | "CPU") =>
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: `${base}/selfie_segmenter.tflite`, delegate },
          runningMode: "VIDEO",
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      // Processor first: at this input size the model is quick there, while the graphics chip
      // makes the page stop and wait to read every result back (measured 46% busy against 29%).
      try {
        return (await make("CPU")) as unknown as Segmenter;
      } catch {
        return (await make("GPU")) as unknown as Segmenter;
      }
    })().catch((err) => {
      segmenterPromise = null;
      throw err;
    });
  }
  return segmenterPromise;
}

/** Start downloading the engine ahead of time (e.g. when the background picker opens) so the first pick shows quickly. */
export function preloadBackgroundEngine() {
  void loadSegmenter().catch(() => undefined);
}

/** A timer that keeps firing at full rate while the tab is hidden (rAF and setInterval are
 *  throttled to ~1/s there, which would freeze everyone's view of a teacher using other tabs). */
function createTicker(fps: number, tick: () => void) {
  try {
    const src = `let t;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),1000/e.data)}`;
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = tick;
    worker.postMessage(fps);
    return () => {
      worker.postMessage(0);
      worker.terminate();
    };
  } catch {
    const id = window.setInterval(tick, 1000 / fps);
    return () => window.clearInterval(id);
  }
}

/**
 * The effect is kept cheap so a school laptop stays responsive: the camera picture sent is at most
 * OUTPUT_WIDTH wide, the person is found on a SEG_WIDTH copy (the model itself works at 256px, so
 * a larger input only made a larger mask to loop over), and a machine that still can't keep up
 * finds the person less often and then drops the frame rate.
 */
export const OUTPUT_WIDTH = 640;
export const SEG_WIDTH = 256;
const FULL_FPS = 20;
const SLOW_FPS = 12;

/** How hard to work, from the average milliseconds the last frames took. */
export function effectLoad(averageMs: number): { fps: number; segmentEvery: number } {
  if (averageMs > 40) return { fps: SLOW_FPS, segmentEvery: 2 };
  if (averageMs > 22) return { fps: FULL_FPS, segmentEvery: 2 };
  return { fps: FULL_FPS, segmentEvery: 1 };
}

/** A size no wider than `max`, keeping the picture's shape, with even sides for the video encoder. */
export function fitWidth(width: number, height: number, max: number) {
  const scale = Math.min(1, max / width);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(width * scale), height: even(height * scale) };
}

export class VirtualBackgroundEffect {
  private choice: BackgroundChoice;
  private video = document.createElement("video");
  private out = document.createElement("canvas");
  private mask = document.createElement("canvas");
  private segInput = document.createElement("canvas");
  private small = document.createElement("canvas");
  /** The chosen picture drawn once at output size: redrawing an SVG scene every frame is costly. */
  private backdrop = document.createElement("canvas");
  private backdropFor: HTMLImageElement | null = null;
  private averageMs = 0;
  private frame = 0;
  private fps = FULL_FPS;
  private segmentEvery = 1;
  private image: HTMLImageElement | null = null;
  private stopTicker: (() => void) | null = null;
  private busy = false;
  private lastTs = 0;
  private seg: Segmenter | null = null;
  private sourceStream: MediaStream | null = null;
  private outStream: MediaStream | null = null;
  private maskImage: ImageData | null = null;
  private personMask = new Float32Array(0);
  private smoothed: Float32Array | null = null;

  /** Called once if the segmentation engine can't start (blocked WebAssembly, offline, old browser). */
  onError?: (err: unknown) => void;

  constructor(choice: BackgroundChoice) {
    this.choice = choice;
    this.video.muted = true;
    this.video.playsInline = true;
    this.setChoice(choice);
  }

  setChoice(choice: BackgroundChoice) {
    this.choice = choice;
    this.image = null;
    if (choice.kind === "image") {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (this.choice === choice) this.image = img;
      };
      img.src = choice.url;
    }
  }

  // --- lib-jitsi-meet effect interface ---
  isEnabled(track: { isVideoTrack?: () => boolean; videoType?: string }): boolean {
    const isVideo = track.isVideoTrack ? track.isVideoTrack() : true;
    return isVideo && track.videoType !== "desktop";
  }

  startEffect(stream: MediaStream): MediaStream {
    this.sourceStream = stream;
    const settings = stream.getVideoTracks()[0]?.getSettings() ?? {};
    const { width: w, height: h } = fitWidth(settings.width ?? 640, settings.height ?? 480, OUTPUT_WIDTH);
    this.out.width = w;
    this.out.height = h;
    const seg = fitWidth(w, h, SEG_WIDTH);
    this.segInput.width = seg.width;
    this.segInput.height = seg.height;
    this.video.srcObject = stream;
    void this.video.play().catch(() => undefined);
    this.outStream = this.out.captureStream(FULL_FPS);
    void loadSegmenter()
      .then((s) => {
        this.seg = s;
      })
      .catch((err) => this.onError?.(err));
    this.averageMs = 0;
    this.fps = FULL_FPS;
    this.segmentEvery = 1;
    this.stopTicker = createTicker(this.fps, () => this.render());
    return this.outStream;
  }

  stopEffect() {
    this.stopTicker?.();
    this.stopTicker = null;
    this.video.srcObject = null;
    this.outStream?.getTracks().forEach((t) => t.stop());
    this.outStream = null;
    this.sourceStream = null;
    this.smoothed = null;
    // The segmenter is shared and kept loaded for the next time the effect is switched on.
  }

  private render() {
    if (this.busy || !this.sourceStream || this.video.readyState < 2) return;
    const ctx = this.out.getContext("2d");
    if (!ctx) return;
    const { width: W, height: H } = this.out;
    if (!this.seg) {
      // Segmenter still loading: pass the camera through untouched rather than a black frame.
      ctx.drawImage(this.video, 0, 0, W, H);
      return;
    }
    this.busy = true;
    const started = performance.now();
    try {
      // On a slow machine the previous outline is reused for every other frame.
      if (this.frame++ % this.segmentEvery !== 0 && this.smoothed) this.composite(ctx, W, H);
      else this.segment(ctx, W, H);
    } catch {
      ctx.drawImage(this.video, 0, 0, W, H);
    } finally {
      this.busy = false;
      this.pace(performance.now() - started);
    }
  }

  private segment(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const sctx = this.segInput.getContext("2d")!;
    sctx.drawImage(this.video, 0, 0, this.segInput.width, this.segInput.height);
    const ts = Math.max(this.lastTs + 1, performance.now());
    this.lastTs = ts;
    this.seg!.segmentForVideo(this.segInput, ts, (result) => {
      const masks = result.confidenceMasks;
      const m = masks?.[0];
      if (m && masks) {
        // selfie_segmenter gives one mask: the person's probability.
        const raw = m.getAsFloat32Array();
        const person = this.personMask.length === raw.length ? this.personMask : (this.personMask = new Float32Array(raw.length));
        const first = this.smoothed !== person;
        for (let i = 0; i < raw.length; i++) {
          const v = masks.length > 1 ? 1 - raw[i] : raw[i];
          person[i] = first ? v : person[i] * 0.4 + v * 0.6; // light smoothing over time so edges don't shimmer
        }
        this.smoothed = person;
        this.updateMask(person, m.width, m.height);
        this.composite(ctx, W, H);
      } else ctx.drawImage(this.video, 0, 0, W, H);
      result.confidenceMasks?.forEach((x) => x.close());
    });
  }

  /** Slows the effect down (and back up) according to how long frames are really taking here. */
  private pace(ms: number) {
    this.averageMs = this.averageMs ? this.averageMs * 0.9 + ms * 0.1 : ms;
    if (this.frame % 40 !== 0 || !this.stopTicker) return;
    const { fps, segmentEvery } = effectLoad(this.averageMs);
    this.segmentEvery = segmentEvery;
    if (fps === this.fps) return;
    this.fps = fps;
    this.stopTicker();
    this.stopTicker = createTicker(fps, () => this.render());
  }

  private updateMask(data: Float32Array, mw: number, mh: number) {
    if (this.mask.width !== mw || this.mask.height !== mh) {
      this.mask.width = mw;
      this.mask.height = mh;
      this.maskImage = null;
    }
    const mctx = this.mask.getContext("2d")!;
    if (!this.maskImage) this.maskImage = mctx.createImageData(mw, mh);
    const px = this.maskImage.data;
    for (let i = 0; i < data.length; i++) {
      px[i * 4 + 3] = Math.max(0, Math.min(255, (data[i] - 0.2) * (255 / 0.4)));
    }
    mctx.putImageData(this.maskImage, 0, 0);
  }

  private composite(ctx: CanvasRenderingContext2D, W: number, H: number) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, W, H);
    // Scaling the small mask up already softens its edge; no canvas filter needed.
    ctx.drawImage(this.mask, 0, 0, W, H);
    ctx.globalCompositeOperation = "source-in";
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.globalCompositeOperation = "destination-over";
    const c = this.choice;
    if (c.kind === "blur") {
      // Shrinking the picture and stretching it back is a blur at a fraction of the cost of a
      // full-size canvas filter (which Safari doesn't have at all).
      const divide = c.strength === "strong" ? 16 : 8;
      const size = fitWidth(W, H, Math.round(W / divide));
      if (this.small.width !== size.width || this.small.height !== size.height) {
        this.small.width = size.width;
        this.small.height = size.height;
      }
      const sm = this.small.getContext("2d")!;
      sm.filter = "blur(1px)";
      sm.drawImage(this.video, 0, 0, size.width, size.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.small, 0, 0, W, H);
    } else if (c.kind === "color") {
      ctx.fillStyle = c.color;
      ctx.fillRect(0, 0, W, H);
    } else if (c.kind === "image" && this.image) {
      if (this.backdropFor !== this.image || this.backdrop.width !== W || this.backdrop.height !== H) {
        this.backdrop.width = W;
        this.backdrop.height = H;
        // Cover-fit the picture.
        const s = Math.max(W / this.image.width, H / this.image.height);
        const iw = this.image.width * s;
        const ih = this.image.height * s;
        this.backdrop.getContext("2d")!.drawImage(this.image, (W - iw) / 2, (H - ih) / 2, iw, ih);
        this.backdropFor = this.image;
      }
      ctx.drawImage(this.backdrop, 0, 0);
    } else {
      ctx.drawImage(this.video, 0, 0, W, H);
    }
    ctx.restore();
  }
}
