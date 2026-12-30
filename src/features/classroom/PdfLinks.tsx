import { useEffect, useState } from "react";
import { SquarePlay } from "lucide-react";
import type * as pdfjsLib from "pdfjs-dist";

interface PageLink {
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Share of the page above which a linked area gets a button instead of being clickable itself. */
const LARGE_PERCENT = 25;

/**
 * The slide's web links (YouTube etc.), clickable. pdf.js draws a page as a flat picture, so without
 * this they look like links and do nothing. Above the drawing layers, so one click opens the link
 * even while the pen is selected; positions are percentages, so it follows any size the page is
 * shown at. A link on most of the slide (decks often put one on the whole background card) would
 * swallow every click and nothing could be drawn there, so that one is a button in the corner
 * instead. Only web addresses: nothing else in a file may be opened from here.
 */
export default function PdfLinks({ pdf, page }: { pdf: pdfjsLib.PDFDocumentProxy | null; page: number }) {
  const [links, setLinks] = useState<PageLink[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLinks([]);
    if (!pdf || page > pdf.numPages) return;
    (async () => {
      const pg = await pdf.getPage(page);
      const view = pg.getViewport({ scale: 1 });
      const annotations = (await pg.getAnnotations()) as { subtype?: string; url?: string; rect: number[] }[];
      const found = annotations.flatMap((a) => {
        if (a.subtype !== "Link" || !a.url || !/^https?:\/\//i.test(a.url)) return [];
        const [x1, y1, x2, y2] = view.convertToViewportRectangle(a.rect);
        return [{
          url: a.url,
          left: (Math.min(x1, x2) / view.width) * 100,
          top: (Math.min(y1, y2) / view.height) * 100,
          width: (Math.abs(x2 - x1) / view.width) * 100,
          height: (Math.abs(y2 - y1) / view.height) * 100,
        }];
      });
      // A slide often carries the same link twice on the same spot; one is enough.
      if (!cancelled) setLinks([...new Map(found.map((l) => [JSON.stringify(l), l])).values()]);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pdf, page]);

  const isLarge = (l: PageLink) => (l.width * l.height) / 100 > LARGE_PERCENT;
  const buttons = [...new Set(links.filter(isLarge).map((l) => l.url))];
  const open = (url: string) => ({ href: url, target: "_blank", rel: "noopener noreferrer", title: url, "aria-label": `Open link: ${url}` });

  return (
    <>
      {links.filter((l) => !isLarge(l)).map((link, i) => (
        <a
          key={i}
          {...open(link.url)}
          className="absolute z-[6] cursor-pointer rounded-sm hover:bg-blue-500/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
          style={{ left: `${link.left}%`, top: `${link.top}%`, width: `${link.width}%`, height: `${link.height}%` }}
        />
      ))}
      {buttons.length > 0 && (
        <div className="absolute bottom-[3%] left-[2%] z-[6] flex flex-col items-start gap-1.5">
          {buttons.map((url) => (
            <a key={url} {...open(url)} className="flex items-center gap-1.5 rounded-full bg-neutral-950/85 px-3 py-1.5 text-xs font-medium text-white shadow-lg ring-1 ring-white/20 hover:bg-neutral-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
              <SquarePlay className="h-4 w-4 text-red-500" aria-hidden /> {/youtu\.?be/i.test(url) ? "Open video" : "Open link"}
            </a>
          ))}
        </div>
      )}
    </>
  );
}
