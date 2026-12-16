import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { isStandalone } from "@/lib/pwa";

async function deployedCommit(): Promise<string | null> {
  try {
    const response = await fetch("/release.json", { cache: "no-store" });
    return response.ok ? ((await response.json()) as { commit?: string }).commit ?? null : null;
  } catch {
    return null;
  }
}

/** An installed app can stay open for days: offer the new version when one is deployed. Never reloads by itself. */
export function UpdatePrompt() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !isStandalone()) return;
    const running = deployedCommit();
    async function check() {
      if (document.visibilityState !== "visible") return;
      const [before, now] = [await running, await deployedCommit()];
      if (before && now && before !== now) setReady(true);
    }
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 15 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, []);

  // Nothing over a live class.
  if (!ready || /\/(classroom|join|meet|guest-join)(\/|$)/.test(window.location.pathname)) return null;

  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="fixed left-1/2 top-3 z-[60] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg"
    >
      <RefreshCw className="h-4 w-4" /> New version. Tap to update
    </button>
  );
}
