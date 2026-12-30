import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VideoPlayer } from "./VideoPlayer";

describe("VideoPlayer", () => {
  it("says it is loading, rather than 0:00, until the length is known", () => {
    const { container } = render(<VideoPlayer src="https://example.com/a.mp4" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading recording");
    expect(screen.queryByText("0:00 / 0:00")).toBeNull();

    const video = container.querySelector("video")!;
    Object.defineProperty(video, "duration", { value: 3180 });
    fireEvent.loadedMetadata(video);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("0:00 / 53:00")).toBeInTheDocument();
  });

  it("says so when the file can't be loaded", () => {
    const { container } = render(<VideoPlayer src="https://example.com/a.mp4" />);
    fireEvent.error(container.querySelector("video")!);
    expect(screen.getByRole("status")).toHaveTextContent("couldn't be loaded");
  });
});
