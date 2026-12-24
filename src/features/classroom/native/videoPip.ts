/**
 * The mini window for phones and tablets (and browsers without Document Picture-in-Picture): the
 * lesson's main video in the system's own floating window, which stays on top while the person
 * uses another app.
 */

type SafariVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: "inline" | "picture-in-picture") => void;
  webkitPresentationMode?: string;
};

export function isVideoPipSupported(): boolean {
  if (typeof document === "undefined") return false;
  return !!document.pictureInPictureEnabled || "webkitSetPresentationMode" in HTMLVideoElement.prototype;
}

/** What is worth floating: the shared lesson, else the teacher, else whoever is on screen. */
export function mainVideo(root: ParentNode): HTMLVideoElement | null {
  for (const selector of ["video[data-share]", "[data-teacher] video", "video"]) {
    const found = Array.from(root.querySelectorAll<HTMLVideoElement>(selector)).find((v) => v.videoWidth > 0);
    if (found) return found;
  }
  return null;
}

export async function toggleVideoPip(root: ParentNode): Promise<"opened" | "closed" | "no-video" | "failed"> {
  const playing = document.pictureInPictureElement;
  if (playing) {
    await document.exitPictureInPicture().catch(() => undefined);
    return "closed";
  }
  const video = mainVideo(root) as SafariVideo | null;
  if (!video) return "no-video";
  try {
    if (video.webkitPresentationMode === "picture-in-picture") {
      video.webkitSetPresentationMode?.("inline");
      return "closed";
    }
    if (document.pictureInPictureEnabled && video.requestPictureInPicture) await video.requestPictureInPicture();
    else if (video.webkitSupportsPresentationMode?.("picture-in-picture")) video.webkitSetPresentationMode?.("picture-in-picture");
    else return "failed";
    return "opened";
  } catch {
    return "failed";
  }
}
