import { render, screen } from "@testing-library/react";
import type * as pdfjsLib from "pdfjs-dist";
import { describe, expect, it } from "vitest";
import PdfLinks from "./PdfLinks";

/** A 100 x 100 page, so a link's rectangle reads directly as percentages. */
const deck = (annotations: object[]) =>
  ({
    numPages: 1,
    getPage: async () => ({
      getViewport: () => ({ width: 100, height: 100, convertToViewportRectangle: (r: number[]) => r }),
      getAnnotations: async () => annotations,
    }),
  }) as unknown as pdfjsLib.PDFDocumentProxy;

const link = (url: string | undefined, rect: number[]) => ({ subtype: "Link", url, rect });

describe("PdfLinks", () => {
  it("makes a small link clickable where it sits", async () => {
    render(<PdfLinks pdf={deck([link("https://youtu.be/abc", [10, 20, 30, 25])])} page={1} />);
    const a = await screen.findByRole("link", { name: "Open link: https://youtu.be/abc" });
    expect(a).toHaveAttribute("target", "_blank");
    expect(a.style).toMatchObject({ left: "10%", top: "20%", width: "20%", height: "5%" });
  });

  it("turns a link over most of the slide into one button, so the slide stays free for drawing", async () => {
    const url = "https://youtu.be/abc";
    render(<PdfLinks pdf={deck([link(url, [5, 5, 95, 95]), link(url, [8, 8, 92, 90])])} page={1} />);
    const a = await screen.findByRole("link", { name: `Open link: ${url}` });
    expect(a).toHaveTextContent("Open video");
    expect(a.getAttribute("style")).toBeNull();
  });

  it("ignores anything that is not a web address", async () => {
    render(<PdfLinks pdf={deck([link("file:///c:/x", [0, 0, 10, 10]), link(undefined, [0, 0, 10, 10]), link("https://example.com/", [0, 0, 10, 10])])} page={1} />);
    await screen.findByRole("link", { name: "Open link: https://example.com/" });
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});
