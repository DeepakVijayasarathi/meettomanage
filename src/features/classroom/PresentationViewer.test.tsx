import { act, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PresentationViewer, { type PresentationViewerHandle } from "./PresentationViewer";
import { SlideMarksStore } from "./slideMarks";

const api = vi.hoisted(() => ({ getPresentation: vi.fn(), fetchPresentationFile: vi.fn(), uploadPresentation: vi.fn() }));
vi.mock("@/api/sessions", () => api);
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({ numPages: 3, getPage: () => new Promise(() => undefined) }) }),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker.mjs" }));
vi.mock("@/state/session", () => ({ useSession: () => ({ role: "parent" }) }));

// jsdom has no ResizeObserver; the slide layer needs one if it mounts before the test ends.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

describe("PresentationViewer for a student", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ text: () => Promise.resolve("") }));
    URL.createObjectURL = vi.fn(() => "blob:worker");
  });

  it("shows a deck the teacher uploads while the student is already waiting on the tab", async () => {
    api.getPresentation.mockResolvedValue(null);
    const ref = createRef<PresentationViewerHandle>();
    render(<PresentationViewer ref={ref} sessionId="s1" canPresent={false} marks={new SlideMarksStore()} onMarkOp={vi.fn()} />);
    expect(await screen.findByText("Waiting for the teacher to present")).toBeTruthy();

    api.getPresentation.mockResolvedValue({ id: "p1", originalFileName: "deck.pdf" });
    api.fetchPresentationFile.mockResolvedValue(new ArrayBuffer(8));
    act(() => ref.current!.applyRemoteSlide(0));

    await waitFor(() => expect(screen.queryByText("Waiting for the teacher to present")).toBeNull());
    expect(api.fetchPresentationFile).toHaveBeenCalledWith("s1");
  });
});
