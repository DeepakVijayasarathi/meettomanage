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
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    void done?.catch(() => undefined);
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
      <main className="relative min-h-0 flex-1 overflow-auto">
        {loading && <div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-white/60" aria-label="Loading" /></div>}
        {error && <p role="alert" className="mx-auto mt-16 max-w-md px-4 text-center text-sm text-red-300">{error}</p>}
        {!loading && !error && kind && (
          <Stage
            kind={kind}
            pdf={pdf}
            pptx={pptx}
            onSlideCount={setSlideCount}
            page={page}
            zoom={zoom}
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
        <button type="button" onClick={() => setToolsHidden(false)} className="absolute right-0 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1.5 rounded-l-full bg-neutral-950/80 py-2 pl-3 pr-2 text-xs font-medium text-white/80 ring-1 ring-white/20 hover:text-white">
          <Eye className="h-4 w-4" /> Show tools
        </button>
      )}
      </div>
    </div>
  );
}

/** The file itself plus the transparent drawing canvas laid exactly over it. */
function Stage({ kind, pdf, pptx, onSlideCount, page, zoom, objectUrl, title, strokes, drawOn, tool, color, width, onStroke }: {
  kind: Kind; pdf: pdfjsLib.PDFDocumentProxy | null; pptx: ArrayBuffer | null; onSlideCount: (n: number) => void; page: number; zoom: number; objectUrl: string | null; title: string;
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
    const el = hostRef.current?.parentElement;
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
      const fit = Math.min(area.w / base.width, area.h / base.height);
      const cssScale = Math.max(0.1, fit) * zoom;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vp = pg.getViewport({ scale: cssScale * dpr });
      const canvas = pdfCanvas.current;
      if (!canvas || cancelled) return;
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const w = vp.width / dpr;
      const h = vp.height / dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const t = pg.render({ canvasContext: canvas.getContext("2d")!, viewport: vp });
      task = t;
      await t.promise.catch(() => undefined);
      if (!cancelled) setBox({ w, h });
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [kind, pdf, page, zoom, area.w, area.h]);

  // PowerPoint: parsed in the browser (pptx-preview), one slide at a time at 16:9 fitted to the window.
  const pptxHost = useRef<HTMLDivElement>(null);
  const previewer = useRef<{ renderSingleSlide: (i: number) => void; slideCount: number } | null>(null);
  const pptxW = Math.max(0, Math.floor(Math.min(area.w, (area.h * 16) / 9) * zoom));
  const pptxH = Math.floor((pptxW * 9) / 16);
  useEffect(() => {
    if (kind !== "pptx" || !pptx || !pptxW || !pptxHost.current) return;
    let cancelled = false;
    const host = pptxHost.current;
    host.innerHTML = "";
    (async () => {
      const { init } = await import("pptx-preview");
      if (cancelled) return;
      const p = init(host, { width: pptxW, height: pptxH, mode: "slide" });
      await p.load(pptx.slice(0));
      if (cancelled) return;
      previewer.current = p;
      onSlideCount(p.slideCount);
      p.renderSingleSlide(Math.min(page, p.slideCount) - 1);
      setBox({ w: pptxW, h: pptxH });
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      previewer.current = null;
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
        {kind === "pptx" && <div ref={pptxHost} className="overflow-hidden bg-white" style={{ width: pptxW, height: pptxH }} aria-label={`${title}, slide ${page}`} role="img" />}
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
