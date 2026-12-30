import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Eraser, Highlighter, PenTool, Pencil, Trash2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import SlideAnnotationLayer from "./SlideAnnotationLayer";
import { ERASER_SIZE_LABELS, ERASER_SIZES } from "./drawing";
import { ShareMarksContext, type ShareMarksValue } from "./shareMarks";

const COLORS = ["#EF4444", "#1F6FE0", "#16A34A", "#FACC15"];
/** The shared picture is one "slide" in the marks store. */
const PICTURE = 0;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Props {
  video: HTMLVideoElement | null;
  frame: { width: number; height: number };
  /** Where the video element was put when zoomed to the slide; null = fitted to the frame. */
  zoom: Rect | null;
}

/** Drawing over the shared screen. Renders nothing outside a class that has the live hub. */
export default function ShareMarksOverlay(props: Props) {
  const marks = useContext(ShareMarksContext);
  return marks ? <Overlay marks={marks} {...props} /> : null;
}

/** For a presenter who can't be shown their own picture (a window or the whole screen): says that
 *  students have drawn on it, which they could not otherwise know, and lets them wipe it. */
export function OwnShareMarksNotice() {
  const marks = useContext(ShareMarksContext);
  return marks?.canClear ? <Notice marks={marks} /> : null;
}

function Notice({ marks }: { marks: ShareMarksValue }) {
  const strokes = useSyncExternalStore(marks.store.subscribe, () => marks.store.get(PICTURE));
  if (strokes.length === 0) return null;
  return (
    <button type="button" onClick={() => marks.onOp({ kind: "slideClearAll" })} className="flex items-center gap-1.5 rounded-full bg-brand-orange-deep px-3 py-1.5 text-xs font-medium text-white">
      <Trash2 className="h-3.5 w-3.5" aria-hidden /> Students have drawn on your screen · Clear marks
    </button>
  );
}

function Overlay({ marks, video, frame, zoom }: Props & { marks: ShareMarksValue }) {
  const { store, canDraw, canClear, onOp } = marks;
  const [on, setOn] = useState(false);
  const [tool, setTool] = useState<"pen" | "highlighter" | "eraser">("pen");
  const [eraserSize, setEraserSize] = useState<number>(ERASER_SIZES[1]);
  // The teacher draws elsewhere (on the presentation itself) but can rub marks out from here.
  const [erasing, setErasing] = useState(false);
  const [color, setColor] = useState(COLORS[0]);
  const mine = useRef(new Set<string>());
  const strokes = useSyncExternalStore(store.subscribe, () => store.get(PICTURE));
  const lastMine = [...strokes].reverse().find((s) => mine.current.has(s.id));
  const drawing = on && canDraw;
  const teacherErasing = !canDraw && canClear && erasing && strokes.length > 0;
  const active = drawing || teacherErasing;
  const activeTool = teacherErasing ? "eraser" : tool;

  // The picture's own size, which decides where it sits inside the frame.
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!video) return;
    const read = () => setNatural({ w: video.videoWidth, h: video.videoHeight });
    read();
    video.addEventListener("resize", read);
    video.addEventListener("loadedmetadata", read);
    return () => {
      video.removeEventListener("resize", read);
      video.removeEventListener("loadedmetadata", read);
    };
  }, [video]);

  let rect = zoom;
  if (!rect && natural.w && natural.h && frame.width && frame.height) {
    const scale = Math.min(frame.width / natural.w, frame.height / natural.h);
    const width = natural.w * scale;
    const height = natural.h * scale;
    rect = { left: (frame.width - width) / 2, top: (frame.height - height) / 2, width, height };
  }

  const chip = "flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-full bg-black/55 px-2 text-xs font-medium text-white hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:opacity-40";

  return (
    <>
      {rect && (
        <div data-share-marks="" className={cn("absolute z-[5]", !active && "pointer-events-none")} style={rect} onDoubleClick={(e) => active && e.stopPropagation()}>
          <SlideAnnotationLayer
            slide={PICTURE}
            store={store}
            active={active}
            tool={activeTool}
            color={color}
            width={activeTool === "eraser" ? eraserSize : 4}
            record={false}
            onOp={(op) => {
              if (op.kind === "slideStroke") mine.current.add(op.stroke.id);
              onOp(op);
            }}
          />
        </div>
      )}
      {(canDraw || (canClear && strokes.length > 0)) && (
        <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%-11rem)] flex-wrap items-center gap-1.5" onDoubleClick={(e) => e.stopPropagation()}>
          {canDraw && (
            <button type="button" aria-pressed={on} onClick={() => setOn((v) => !v)} className={cn(chip, "px-3", on && "bg-brand-orange-deep hover:bg-brand-orange-deep")}>
              <Pencil className="h-3.5 w-3.5" aria-hidden /> {on ? "Drawing" : "Draw"}
            </button>
          )}
          {drawing && (
            <>
              <button type="button" aria-label="Pen" title="Pen" aria-pressed={tool === "pen"} onClick={() => setTool("pen")} className={cn(chip, tool === "pen" && "ring-2 ring-white")}>
                <PenTool className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Highlighter" title="Highlighter" aria-pressed={tool === "highlighter"} onClick={() => setTool("highlighter")} className={cn(chip, tool === "highlighter" && "ring-2 ring-white")}>
                <Highlighter className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-label="Eraser" title="Eraser" aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")} className={cn(chip, tool === "eraser" && "ring-2 ring-white")}>
                <Eraser className="h-3.5 w-3.5" />
              </button>
              {tool !== "eraser" && COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={cn("h-6 w-6 rounded-full border-2", color === c ? "border-white ring-2 ring-white/60" : "border-white/40")} style={{ background: c }} />
              ))}
              <button type="button" aria-label="Undo my last mark" title="Undo my last mark" disabled={!lastMine} onClick={() => lastMine && onOp({ kind: "slideUndo", slide: PICTURE, strokeId: lastMine.id })} className={chip}>
                <Undo2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {!canDraw && canClear && strokes.length > 0 && (
            <button type="button" aria-pressed={erasing} onClick={() => setErasing((v) => !v)} className={cn(chip, "px-3", erasing && "bg-brand-orange-deep hover:bg-brand-orange-deep")}>
              <Eraser className="h-3.5 w-3.5" aria-hidden /> Eraser
            </button>
          )}
          {((drawing && tool === "eraser") || teacherErasing) &&
            ERASER_SIZES.map((size, i) => (
              <button key={size} type="button" aria-label={ERASER_SIZE_LABELS[i]} title={ERASER_SIZE_LABELS[i]} aria-pressed={eraserSize === size} onClick={() => setEraserSize(size)} className={cn(chip, "w-8 px-0", eraserSize === size && "ring-2 ring-white")}>
                <span className="rounded-full bg-white" style={{ width: 8 + i * 6, height: 8 + i * 6 }} />
              </button>
            ))}
          {canClear && strokes.length > 0 && (
            <button type="button" onClick={() => onOp({ kind: "slideClearAll" })} className={cn(chip, "px-3")}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> Clear marks
            </button>
          )}
        </div>
      )}
    </>
  );
}
