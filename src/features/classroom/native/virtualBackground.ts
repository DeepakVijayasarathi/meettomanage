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
  segmentForVideo(video: HTMLVideoElement, ts: number, cb: (r: { confidenceMasks?: { getAsFloat32Array(): Float32Array; width: number; height: number; close(): void }[]; close?: () => void }) => void): void;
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
      try {
        return (await make("GPU")) as unknown as Segmenter;
      } catch {
        return (await make("CPU")) as unknown as Segmenter;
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

export class VirtualBackgroundEffect {
  private choice: BackgroundChoice;
  private video = document.createElement("video");
  private out = document.createElement("canvas");
  private mask = document.createElement("canvas");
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
    const w = settings.width ?? 640;
    const h = settings.height ?? 480;
    this.out.width = w;
    this.out.height = h;
    this.video.srcObject = stream;
    void this.video.play().catch(() => undefined);
    this.outStream = this.out.captureStream(settings.frameRate ?? 30);
    void loadSegmenter()
      .then((s) => {
        this.seg = s;
      })
      .catch((err) => this.onError?.(err));
    this.stopTicker = createTicker(24, () => this.render());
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
    const ts = Math.max(this.lastTs + 1, performance.now());
    this.lastTs = ts;
    try {
      this.seg.segmentForVideo(this.video, ts, (result) => {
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
          this.composite(ctx, W, H, person, m.width, m.height);
        } else ctx.drawImage(this.video, 0, 0, W, H);
        result.confidenceMasks?.forEach((x) => x.close());
      });
    } catch {
      ctx.drawImage(this.video, 0, 0, W, H);
    } finally {
      this.busy = false;
    }
  }

  private composite(ctx: CanvasRenderingContext2D, W: number, H: number, data: Float32Array, mw: number, mh: number) {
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

    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, W, H);
    ctx.filter = "blur(3px)";
    ctx.drawImage(this.mask, 0, 0, W, H);
    ctx.filter = "none";
    ctx.globalCompositeOperation = "source-in";
    ctx.drawImage(this.video, 0, 0, W, H);
    ctx.globalCompositeOperation = "destination-over";
    const c = this.choice;
    if (c.kind === "blur") {
      ctx.filter = `blur(${c.strength === "strong" ? 16 : 8}px)`;
      ctx.drawImage(this.video, -20, -20, W + 40, H + 40);
      ctx.filter = "none";
    } else if (c.kind === "color") {
      ctx.fillStyle = c.color;
      ctx.fillRect(0, 0, W, H);
    } else if (c.kind === "image" && this.image) {
      // Cover-fit the picture.
      const s = Math.max(W / this.image.width, H / this.image.height);
      const iw = this.image.width * s;
      const ih = this.image.height * s;
      ctx.drawImage(this.image, (W - iw) / 2, (H - ih) / 2, iw, ih);
    } else {
      ctx.drawImage(this.video, 0, 0, W, H);
    }
    ctx.restore();
  }
}
