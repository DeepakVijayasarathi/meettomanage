import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { ArrowUpRight, ChevronLeft, ChevronRight, Circle as CircleIcon, Eye, EyeOff, Highlighter, Loader2, Maximize, Minimize, Minus, MousePointer2, Pencil, Square, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchResourceForViewer } from "@/api/resources";
import { userMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSession } from "@/state/session";
import { drawCursor, drawStroke, isFreehand, type Stroke, type ToolId } from "./drawing";
import { EraserIcon } from "./EraserIcon";

/**
 * In-platform viewer for a file picked from Content & Resources during a class: it opens in its own
 * tab, shows the file (PDF, picture, video, audio) without a download button, and has drawing tools
 * on top. The teacher shares THIS tab from the class ("Present now" -> this tab), so students see
 * the file together with every mark as it is drawn -- nothing extra has to be sent over the call.
 *
 * View-only by design: the file is drawn on canvases / played from memory, with no browser PDF
 * toolbar, no save button and no right-click menu. (A determined person can still capture their own
 * screen, as with any screen share.)
 */

let workerReady: Promise<void> | null = null;
// pdf.js's worker is an .mjs file some static hosts serve with a non-JS type; re-wrap it as a blob.
function ensurePdfWorker(): Promise<void> {
  if (!workerReady) {
    workerReady = fetch(pdfjsWorker)
      .then((r) => r.text())
      .then((code) => {
        pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      });
  }
  return workerReady;
}

const COLORS = ["#ef4444", "#2563eb", "#16a34a", "#f59e0b", "#111827", "#ffffff"];
type Tool = Extract<ToolId, "pen" | "highlighter" | "eraser" | "line" | "arrow" | "rectangle" | "circle">;
const TOOLS: { id: Tool; label: string; icon: typeof Pencil | typeof EraserIcon }[] = [
  { id: "pen", label: "Pen", icon: Pencil },
  { id: "highlighter", label: "Highlighter", icon: Highlighter },
  // Rubs out marks only: they are on their own layer, so the file underneath is never touched.
  { id: "eraser", label: "Eraser", icon: EraserIcon },
  { id: "line", label: "Line", icon: Minus },
  { id: "arrow", label: "Arrow", icon: ArrowUpRight },
  { id: "rectangle", label: "Box", icon: Square },
  { id: "circle", label: "Circle", icon: CircleIcon },
];

type Kind = "pdf" | "image" | "video" | "audio" | "pptx";

export default function ResourceViewer() {
  const { id = "" } = useParams();
  const [query] = useSearchParams();
  const title = query.get("title") ?? "Resource";
  const { role } = useSession();

  const [kind, setKind] = useState<Kind | null>((query.get("kind") as Kind) || null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdf, setPdf] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pptx, setPptx] = useState<ArrayBuffer | null>(null);
  const [slideCount, setSlideCount] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);

  // Drawing state: strokes are kept per page in 0..1 coordinates, so they survive resizing and zooming.
  const [drawOn, setDrawOn] = useState(true);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [eraserSize, setEraserSize] = useState(30);
  const [strokes, setStrokes] = useState<Record<number, Stroke[]>>({});
  const [toolsHidden, setToolsHidden] = useState(false);
  // Slides fill the tab's width (no bars at the sides) unless the teacher asks for the whole page.
  const [fill, setFill] = useState(() => localStorage.getItem("viewer.fill") !== "0");
  const toggleFill = () => {
    localStorage.setItem("viewer.fill", fill ? "0" : "1");
    setFill(!fill);
  };
  // Shown briefly, then gone, so nothing sits over the file while it is being presented.
  const [hint, setHint] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setHint(false), 8000);
    return () => window.clearTimeout(t);
  }, []);

  // Full screen gives the file the whole display: no browser bars around it.
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullScreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullScreen = () => {
    if (document.fullscreenElement) minimised.current = true;
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    void done?.catch(() => undefined);
  };
  // Full screen is the default, but a browser only allows it from a click: the first click on the file
  // does it. Switching tabs drops full screen (Present now does that), so it is offered again on return,
  // unless the teacher minimised.
  const minimised = useRef(false);
  const [offerFullScreen, setOfferFullScreen] = useState(() => !!document.fullscreenEnabled);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && !document.fullscreenElement && !minimised.current) setOfferFullScreen(!!document.fullscreenEnabled);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  const startFullScreen = () => {
    setOfferFullScreen(false);
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  useEffect(() => {
    document.title = `${title} · Meet to Manage`;
  }, [title]);

  // Load the file.
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    (async () => {
      try {
        const got = await fetchResourceForViewer(id, role === "teacher");
        if (cancelled) return;
        if ("externalUrl" in got) {
          window.location.replace(got.externalUrl);
          return;
        }
        const { blob } = got;
        const detected: Kind | null = blob.type === "application/pdf" || /\.pdf$/i.test(title) ? "pdf" : /\.pptx$/i.test(title) || kind === "pptx" ? "pptx" : blob.type.startsWith("image/") ? "image" : blob.type.startsWith("video/") ? "video" : blob.type.startsWith("audio/") ? "audio" : kind;
        if (!detected) throw new Error("This kind of file can't be shown in the viewer.");
        setKind(detected);
        if (detected === "pdf") {
          await ensurePdfWorker();
          const doc = await pdfjsLib.getDocument({ data: await blob.arrayBuffer() }).promise;
          if (!cancelled) setPdf(doc);
        } else if (detected === "pptx") {
          const data = await blob.arrayBuffer();
          if (!cancelled) setPptx(data);
        } else {
          url = URL.createObjectURL(blob);
          setObjectUrl(url);
        }
      } catch (err) {
        if (!cancelled) setError(userMessage(err, "Couldn't open this file."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, role]);

  const pageCount = kind === "pptx" ? Math.max(1, slideCount) : pdf?.numPages ?? 1;
  const go = useCallback((n: number) => setPage((p) => Math.min(Math.max(1, n), pageCount) || p), [pageCount]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(page + 1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") go(page - 1);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, go, strokes]);

  const pageStrokes = strokes[page] ?? [];
  const undo = () => setStrokes((s) => ({ ...s, [page]: (s[page] ?? []).slice(0, -1) }));
  const clearPage = () => setStrokes((s) => ({ ...s, [page]: [] }));
  const addStroke = useCallback((stroke: Stroke) => setStrokes((s) => ({ ...s, [page]: [...(s[page] ?? []), stroke] })), [page]);

  const chip = "h-9 w-9 shrink-0 p-0";
  const showTools = !toolsHidden;

  return (
    <div className="flex h-screen w-screen select-none flex-col bg-black text-white" onContextMenu={(e) => e.preventDefault()}>
      {/* The file gets the whole tab, on pure black: students' screens trim a black surround and
          enlarge what is left (native/shareFit), which a title bar or a grey surround prevented. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
      {/* No scrollbar: it would be a bar beside the file, and toggling it would resize the page. */}
      <main className="relative min-h-0 flex-1 overflow-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading && (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-white/60" aria-label="Loading" />
            {(kind === "pptx" || /\.pptx?$/i.test(title)) && <p className="text-xs text-white/60">Preparing slides. The first time can take up to a minute.</p>}
          </div>
        )}
        {error && <p role="alert" className="mx-auto mt-16 max-w-md px-4 text-center text-sm text-red-300">{error}</p>}
        {!loading && !error && kind && (
          <Stage
            kind={kind}
            pdf={pdf}
            pptx={pptx}
            onSlideCount={setSlideCount}
            page={page}
            zoom={zoom}
            fill={fill}
            objectUrl={objectUrl}
            title={title}
            strokes={pageStrokes}
            drawOn={drawOn && kind !== "audio"}
            tool={tool}
            color={color}
            width={tool === "eraser" ? eraserSize : width}
            onStroke={addStroke}
          />
        )}
      </main>
      {offerFullScreen && !fullScreen && !loading && !error && kind !== "video" && kind !== "audio" && (
        <button type="button" autoFocus onClick={startFullScreen} className="absolute inset-0 z-[5] flex cursor-pointer items-end justify-center pb-10 focus:outline-none">
          <span className="flex items-center gap-2 rounded-full bg-neutral-950/90 px-4 py-2 text-sm font-medium text-white shadow-2xl ring-1 ring-white/20">
            <Maximize className="h-4 w-4" /> Click anywhere for full screen
          </span>
        </button>
      )}
      {hint && (
        <p className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-neutral-950/85 px-3 py-1 text-[11px] text-white/80">
          View only · to show the class: in the class tab choose Present now → this tab
        </p>
      )}

      {showTools ? (
        <aside
          className="absolute right-3 top-1/2 z-10 flex max-h-[calc(100%-1.5rem)] w-[5.5rem] -translate-y-1/2 flex-col items-center gap-2 overflow-y-auto rounded-2xl bg-neutral-950/95 p-2 shadow-2xl ring-1 ring-white/15"
          aria-label="Tools"
        >
          <div className="grid w-full grid-cols-2 justify-items-center gap-1">
            <Button size="sm" variant="ghost" className={chip} onClick={() => setToolsHidden(true)} aria-label="Hide tools" title="Hide the tools for a clean shared view"><EyeOff className="h-4 w-4" /></Button>
            <Button size="sm" variant="ghost" className={chip} onClick={toggleFullScreen} aria-label={fullScreen ? "Exit full screen" : "Full screen"} title={fullScreen ? "Leave full screen (Esc)" : "Fill the whole screen"}>
              {fullScreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </Button>
          </div>

          {((kind === "pdf" && pdf) || (kind === "pptx" && slideCount > 0)) && (
            <div className="grid w-full grid-cols-2 justify-items-center gap-1 border-t border-white/10 pt-2">
              <Button size="sm" variant="ghost" className={chip} onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" className={chip} onClick={() => go(page + 1)} disabled={page >= pageCount} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
              <span className="col-span-2 text-xs tabular-nums">{page} / {pageCount}</span>
            </div>
          )}
          {kind !== "audio" && kind !== "video" && (
            <div className="grid w-full grid-cols-2 justify-items-center gap-1 border-t border-white/10 pt-2">
              <Button size="sm" variant="ghost" className={chip} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out"><ZoomOut className="h-4 w-4" /></Button>
              <Button size="sm" variant="ghost" className={chip} onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Zoom in"><ZoomIn className="h-4 w-4" /></Button>
              <span className="col-span-2 text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
              {(kind === "pdf" || kind === "pptx") && (
                <Button size="sm" variant="ghost" className="col-span-2 h-7 w-full px-1 text-[11px]" onClick={toggleFill} title={fill ? "Show the whole page, with bars at the sides" : "Fill the width; scroll to see the top and bottom edges"}>
                  {fill ? "Whole page" : "Fill width"}
                </Button>
              )}
            </div>
          )}

          <div className="grid w-full grid-cols-2 justify-items-center gap-1 border-t border-white/10 pt-2" role="toolbar" aria-label="Drawing tools">
            <Button size="sm" variant="ghost" className={cn(chip, !drawOn && "bg-white/20")} onClick={() => setDrawOn(false)} aria-pressed={!drawOn} aria-label="Pointer (stop drawing)" title="Pointer: scroll and click without drawing"><MousePointer2 className="h-4 w-4" /></Button>
            {TOOLS.map(({ id: t, label, icon: Icon }) => (
              <Button key={t} size="sm" variant="ghost" className={cn(chip, drawOn && tool === t && "bg-brand-orange-deep text-white hover:bg-brand-orange-deep")} onClick={() => { setTool(t); setDrawOn(true); }} aria-pressed={drawOn && tool === t} aria-label={label} title={label}>
                <Icon className="h-4 w-4" />
              </Button>
            ))}
            <Button size="sm" variant="ghost" className={chip} onClick={undo} disabled={pageStrokes.length === 0} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></Button>
            <Button size="sm" variant="ghost" className={chip} onClick={clearPage} disabled={pageStrokes.length === 0} aria-label="Clear marks on this page" title="Clear marks on this page"><Trash2 className="h-4 w-4" /></Button>
          </div>

          <div className="grid w-full grid-cols-2 justify-items-center gap-2 border-t border-white/10 pt-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => { setColor(c); setDrawOn(true); }} className={cn("h-7 w-7 shrink-0 rounded-full border-2", color === c ? "scale-110 border-white ring-2 ring-white/60" : "border-white/30")} style={{ background: c }} />
            ))}
          </div>

          <label className="flex w-full flex-col items-center gap-1 border-t border-white/10 pt-2 text-[11px] text-white/60">
            {tool === "eraser" ? `Eraser ${eraserSize}` : "Size"}
            {tool === "eraser" ? (
              <input type="range" min={10} max={100} step={5} value={eraserSize} onChange={(e) => setEraserSize(Number(e.target.value))} className="w-full accent-orange-500" aria-label="Eraser size" />
            ) : (
              <input type="range" min={2} max={14} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-full accent-orange-500" aria-label="Pen size" />
            )}
          </label>
        </aside>
      ) : (
        // Just the eye over the file; the words appear on hover or keyboard focus.
        <button type="button" onClick={() => setToolsHidden(false)} aria-label="Show tools" className="group absolute right-0 top-1/2 z-10 flex -translate-y-1/2 items-center rounded-l-full bg-neutral-950/60 py-2 pl-3 pr-2 text-xs font-medium text-white/80 ring-1 ring-white/20 hover:bg-neutral-950/90 hover:text-white">
          <Eye className="h-4 w-4" />
          <span aria-hidden className="max-w-0 overflow-hidden whitespace-nowrap opacity-0 transition-all group-hover:ml-1.5 group-hover:max-w-24 group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-24 group-focus-visible:opacity-100">Show tools</span>
        </button>
      )}
      </div>
    </div>
  );
}

/**
 * How much to scale a page to show it. With `fill`, a page only a little taller than the tab at full
 * width (a slide in a wide window) takes the full width; anything taller is shown whole.
 */
function fitScale(width: number, height: number, area: { w: number; h: number }, fill: boolean) {
  const across = area.w / width;
  return fill && height * across <= area.h * 1.3 ? across : Math.min(across, area.h / height);
}

/** The file itself plus the transparent drawing canvas laid exactly over it. */
function Stage({ kind, pdf, pptx, onSlideCount, page, zoom, fill, objectUrl, title, strokes, drawOn, tool, color, width, onStroke }: {
  kind: Kind; pdf: pdfjsLib.PDFDocumentProxy | null; pptx: ArrayBuffer | null; onSlideCount: (n: number) => void; page: number; zoom: number; fill: boolean; objectUrl: string | null; title: string;
  strokes: Stroke[]; drawOn: boolean; tool: Tool; color: string; width: number; onStroke: (s: Stroke) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pdfCanvas = useRef<HTMLCanvasElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const draft = useRef<Stroke | null>(null);

  // Available room (the scroll area), so the file starts "fit to window".
  useEffect(() => {
    // The scroll area itself: the box around the file grows with it, and measuring that ratcheted the size up.
    const el = hostRef.current?.closest("main");
    if (!el) return;
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setArea({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // PDF page -> canvas, fitted to the window then scaled by zoom.
  useEffect(() => {
    if (kind !== "pdf" || !pdf || !area.w) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    (async () => {
      const pg = await pdf.getPage(page);
      const base = pg.getViewport({ scale: 1 });
      const fit = fitScale(base.width, base.height, { w: area.w, h: area.h }, fill);
      const cssScale = Math.max(0.1, fit) * zoom;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vp = pg.getViewport({ scale: cssScale * dpr });
      if (cancelled) return;
      const next = document.createElement("canvas");
      next.width = Math.floor(vp.width);
      next.height = Math.floor(vp.height);
      const t = pg.render({ canvasContext: next.getContext("2d")!, viewport: vp });
      task = t;
      await t.promise.catch(() => undefined);
      const canvas = pdfCanvas.current;
      if (!canvas || cancelled) return;
      const w = vp.width / dpr;
      const h = vp.height / dpr;
      canvas.width = next.width;
      canvas.height = next.height;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.getContext("2d")!.drawImage(next, 0, 0);
      setBox({ w, h });
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [kind, pdf, page, zoom, fill, area.w, area.h]);

  // A page filling the width is a little taller than the tab: start centred, trimming both edges evenly.
  useEffect(() => {
    const scroller = hostRef.current?.closest("main");
    if (!scroller || !fill || !box.h) return;
    scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2;
  }, [fill, box.h, page]);

  // PowerPoint the server could not convert: parsed in the browser (pptx-preview), one 16:9 slide at a time.
  const pptxHost = useRef<HTMLDivElement>(null);
  const previewer = useRef<{ renderSingleSlide: (i: number) => void; slideCount: number } | null>(null);
  const pptxW = Math.max(0, Math.floor(16 * fitScale(16, 9, area, fill) * zoom));
  const pageNow = useRef(page);
  pageNow.current = page;
  const pptxH = Math.floor((pptxW * 9) / 16);
  useEffect(() => {
    if (kind !== "pptx" || !pptx || !pptxW || !pptxHost.current) return;
    let cancelled = false;
    const host = pptxHost.current;
    // Built out of sight and swapped in when ready, so the old slide stays up while resizing.
    const next = document.createElement("div");
    next.style.cssText = "position:absolute;left:0;top:0;visibility:hidden";
    host.appendChild(next);
    let shown = false;
    (async () => {
      const { init } = await import("pptx-preview");
      if (cancelled) return;
      const p = init(next, { width: pptxW, height: pptxH, mode: "slide" });
      await p.load(pptx.slice(0));
      if (cancelled) return;
      previewer.current = p;
      onSlideCount(p.slideCount);
      p.renderSingleSlide(Math.min(pageNow.current, p.slideCount) - 1);
      for (const old of Array.from(host.children)) if (old !== next) old.remove();
      next.style.cssText = "";
      shown = true;
      setBox({ w: pptxW, h: pptxH });
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      if (!shown) next.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, pptx, pptxW, pptxH]);
  useEffect(() => {
    if (kind === "pptx" && previewer.current && page <= previewer.current.slideCount) previewer.current.renderSingleSlide(page - 1);
  }, [kind, page]);

  // Pictures / video: fit to window x zoom.
  useEffect(() => {
    if ((kind === "image" || kind === "video") && natural && area.w) {
      const fit = Math.min(area.w / natural.w, area.h / natural.h, kind === "image" ? 4 : 10);
      setBox({ w: natural.w * fit * zoom, h: natural.h * fit * zoom });
    }
  }, [kind, natural, area.w, area.h, zoom]);

  // Repaint every mark whenever anything changes.
  const repaint = useCallback(() => {
    const c = ink.current;
    if (!c || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.floor(box.w * dpr);
    c.height = Math.floor(box.h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    const all = draft.current ? [...strokes, draft.current] : strokes;
    for (const s of all) drawStroke(ctx, { ...s, points: s.points.map((p) => ({ x: p.x * box.w, y: p.y * box.h })), width: s.width });
  }, [strokes, box.w, box.h]);
  useEffect(repaint, [repaint]);

  const pos = (e: React.PointerEvent) => {
    const r = ink.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const down = (e: React.PointerEvent) => {
    if (!drawOn) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draft.current = { id: `s${Date.now()}`, tool, color, width, points: [pos(e)] };
    repaint();
  };
  const move = (e: React.PointerEvent) => {
    const d = draft.current;
    if (!d) return;
    const p = pos(e);
    d.points = isFreehand(tool) ? [...d.points, p] : [d.points[0], p];
    repaint();
  };
  const up = () => {
    const d = draft.current;
    draft.current = null;
    if (d && (d.points.length > 1 || isFreehand(d.tool))) onStroke(d);
    else repaint();
  };

  const mediaClass = "absolute inset-0 h-full w-full";
  return (
    <div className="flex min-h-full min-w-full items-center justify-center">
      <div ref={hostRef} className="relative shrink-0" style={{ width: kind === "audio" ? undefined : box.w || undefined, height: kind === "audio" ? undefined : box.h || undefined }}>
        {kind === "pdf" && <canvas ref={pdfCanvas} className="block bg-white" aria-label={`${title}, page ${page}`} />}
        {kind === "pptx" && <div ref={pptxHost} className="relative overflow-hidden bg-white" style={{ width: pptxW, height: pptxH }} aria-label={`${title}, slide ${page}`} role="img" />}
        {kind === "image" && objectUrl && <img src={objectUrl} alt={title} draggable={false} onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} className={cn(mediaClass, "rounded object-contain")} />}
        {kind === "video" && objectUrl && <video src={objectUrl} controls controlsList="nodownload noplaybackrate" disablePictureInPicture onLoadedMetadata={(e) => setNatural({ w: e.currentTarget.videoWidth || 1280, h: e.currentTarget.videoHeight || 720 })} className={cn(mediaClass, "rounded bg-black")} />}
        {kind === "audio" && objectUrl && <audio src={objectUrl} controls controlsList="nodownload" className="w-[min(90vw,32rem)]" />}
        {kind !== "audio" && box.w > 0 && (
          <canvas
            ref={ink}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className={cn("absolute inset-0 h-full w-full", drawOn ? "touch-none" : "pointer-events-none")}
            style={{ width: box.w, height: box.h, cursor: drawOn ? drawCursor(tool, color, width) : undefined }}
          />
        )}
      </div>
    </div>
  );
}
