import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Google-Meet-style mini window for the native video engine.
 *
 * The native engine draws the call with ordinary elements in this page, so the whole call can be
 * rendered into Chrome's Document Picture-in-Picture window (an always-on-top mini window that
 * stays above other tabs and apps). Unlike the screen-capture mini window (useMeetingPip, used for
 * the iframe engine) this needs no share prompt, and Chrome can open it AUTOMATICALLY the moment
 * the person switches to another tab or app -- exactly what Meet does -- through the Media
 * Session "enterpictureinpicture" action. That automatic trigger only fires while the page is
 * using the camera/mic, which a live class always is.
 *
 * Chrome/Edge on a computer only (Document PiP: 116+, automatic: 134+). Elsewhere `supported` is
 * false and nothing happens.
 */

type DocumentPipApi = {
  requestWindow(options?: { width?: number; height?: number; disallowReturnToOpener?: boolean }): Promise<Window>;
  window: Window | null;
};

function pipApi(): DocumentPipApi | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { documentPictureInPicture?: DocumentPipApi }).documentPictureInPicture ?? null;
}

export function isDocumentPipSupported(): boolean {
  return !!pipApi();
}

function copyStyles(from: Document, to: Document) {
  for (const sheet of Array.from(from.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      const style = to.createElement("style");
      style.textContent = css;
      to.head.appendChild(style);
    } catch {
      // Cross-origin sheet (e.g. a font CDN): link it instead.
      if (sheet.href) {
        const link = to.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        to.head.appendChild(link);
      }
    }
  }
}

/** A small corner window, like Google Meet's; Chrome keeps whatever size the person drags it to. */
export const MINI_WINDOW = { width: 320, height: 400 };

export function useDocumentPip(options: { enabled: boolean; autoOpen: boolean }) {
  const [pipRoot, setPipRoot] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const openingRef = useRef(false);

  const close = useCallback(() => {
    const w = pipWindowRef.current;
    pipWindowRef.current = null;
    setPipRoot(null);
    try {
      w?.close();
    } catch {
      // already closed
    }
  }, []);

  const open = useCallback(async (): Promise<boolean> => {
    const api = pipApi();
    if (!api || pipWindowRef.current || openingRef.current) return !!pipWindowRef.current;
    openingRef.current = true;
    try {
      const w = await api.requestWindow(MINI_WINDOW);
      copyStyles(document, w.document);
      // Same light/dark theme classes as the main page.
      w.document.documentElement.className = document.documentElement.className;
      w.document.body.className = document.body.className;
      w.document.body.style.cssText = "margin:0;height:100vh;overflow:hidden;";
      const root = w.document.createElement("div");
      root.style.cssText = "height:100%;width:100%;";
      w.document.body.appendChild(root);
      // Closing the mini window (its own X, or "back to tab") hands the call back to the page.
      w.addEventListener("pagehide", () => {
        if (pipWindowRef.current === w) {
          pipWindowRef.current = null;
          setPipRoot(null);
        }
      });
      pipWindowRef.current = w;
      setPipRoot(root);
      return true;
    } catch {
      return false;
    } finally {
      openingRef.current = false;
    }
  }, []);

  const toggle = useCallback(async () => {
    if (pipWindowRef.current) {
      close();
      return false;
    }
    return open();
  }, [open, close]);

  // Automatic: Chrome calls this when the person leaves the tab while the camera/mic is on.
  useEffect(() => {
    if (!options.enabled || !options.autoOpen || !isDocumentPipSupported()) return;
    const ms = "mediaSession" in navigator ? (navigator.mediaSession as unknown as { setActionHandler: (a: string, h: (() => void) | null) => void }) : null;
    if (!ms) return;
    try {
      ms.setActionHandler("enterpictureinpicture", () => {
        void open();
      });
    } catch {
      // Older Chrome doesn't know the action: only the manual button works there.
      return;
    }
    return () => {
      try {
        ms.setActionHandler("enterpictureinpicture", null);
      } catch {
        // ignore
      }
    };
  }, [options.enabled, options.autoOpen, open]);

  // Coming back to the tab puts the call back in the page, like Meet does.
  useEffect(() => {
    if (!pipRoot) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") close();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [pipRoot, close]);

  useEffect(() => close, [close]);

  return { pipRoot, isOpen: !!pipRoot, open, toggle, close, supported: isDocumentPipSupported() };
}
