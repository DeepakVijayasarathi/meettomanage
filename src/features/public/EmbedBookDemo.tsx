import { useEffect } from "react";
import { BookDemoForm } from "@/components/BookDemoForm";

/**
 * Bare "Book a free demo" form meant to sit inside an <iframe> on an academy's own website (or any
 * application). No site header, footer or navigation. The tenant comes from the /t/{code} URL prefix
 * exactly like every other public page, so each academy's bookings land in its own workspace.
 *
 * Integration hooks for the host page:
 *   - `postMessage({ source: "meettomanage", type: "demo-booked" })` once a booking is confirmed;
 *   - `postMessage({ source: "meettomanage", type: "resize", height })` whenever the form's height changes,
 *     so the host can grow the iframe instead of showing a scrollbar.
 */
export default function EmbedBookDemo() {
  useEffect(() => {
    document.title = "Book a free demo";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    const post = (message: Record<string, unknown>) => {
      if (window.parent !== window) window.parent.postMessage({ source: "meettomanage", ...message }, "*");
    };
    const report = () => post({ type: "resize", height: document.documentElement.scrollHeight });
    const observer = new ResizeObserver(report);
    observer.observe(document.body);
    report();
    return () => { observer.disconnect(); meta.remove(); };
  }, []);

  const notify = (type: string) => {
    if (window.parent !== window) window.parent.postMessage({ source: "meettomanage", type }, "*");
  };

  return (
    <main className="mx-auto w-full max-w-xl bg-background p-4 sm:p-6">
      <h1 className="mb-1 text-xl font-bold text-foreground">Book a free demo class</h1>
      <p className="mb-4 text-sm text-muted-foreground">Pick a time and meet a teacher. No payment needed.</p>
      <BookDemoForm onSubmitted={() => notify("demo-booked")} onFailed={() => notify("demo-failed")} />
    </main>
  );
}
