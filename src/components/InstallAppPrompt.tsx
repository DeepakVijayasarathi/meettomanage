import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";
import { canPromptInstall, isIosSafari, isStandalone, promptInstall, subscribeInstall } from "@/lib/pwa";
import { useAppIdentity } from "@/lib/appIdentity";

const DISMISS_KEY = "m2m.installPrompt.dismissedAt";
const DISMISS_DAYS = 14;

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? "0");
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Small banner that offers to install the portal as an app (Android/desktop Chrome and Edge, plus iPhone instructions). */
export function InstallAppPrompt() {
  const installable = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const [hidden, setHidden] = useState(true);
  const ios = isIosSafari();
  const app = useAppIdentity();

  // Wait a few seconds so the banner never competes with the first paint or a login form.
  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;
    const timer = setTimeout(() => setHidden(false), 6000);
    return () => clearTimeout(timer);
  }, []);

  if (hidden || isStandalone() || (!installable && !ios)) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: banner just returns next visit */
    }
    setHidden(true);
  }

  return (
    <div
      role="dialog"
      aria-label={`Install ${app.name}`}
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border bg-card p-3 shadow-lg print:hidden"
    >
      <img src={app.icon} alt="" className="h-10 w-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Install {app.name}</p>
        {ios && !installable ? (
          <p className="text-muted-foreground">
            Tap <Share className="mx-0.5 inline h-3.5 w-3.5" aria-label="Share" /> then “Add to Home Screen”.
          </p>
        ) : (
          <p className="text-muted-foreground">Open it like an app, straight from your home screen.</p>
        )}
      </div>
      {installable && (
        <button
          type="button"
          onClick={() => void promptInstall().then((ok) => ok && setHidden(true))}
          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
        >
          <Download className="h-4 w-4" /> Install
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="rounded p-1 text-muted-foreground hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
