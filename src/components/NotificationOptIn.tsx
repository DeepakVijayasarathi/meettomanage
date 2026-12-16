import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { getViewAs } from "@/lib/authStorage";
import { pushSupported, syncPush } from "@/lib/push";

const DISMISS_KEY = "m2m.pushPrompt.dismissed";

/** Card inside the portal asking to turn on notifications; re-registers silently once they are on. */
export function NotificationOptIn() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // A read-only "view as parent" tab must never subscribe the operator's device to that parent.
    if (!pushSupported() || getViewAs()) return;
    if (Notification.permission === "granted") void syncPush().catch(() => undefined);
    else if (Notification.permission === "default" && !localStorage.getItem(DISMISS_KEY)) setShow(true);
  }, []);

  if (!show) return null;

  async function enable() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) === "granted") await syncPush();
    } catch {
      /* tried again on the next visit */
    }
    setShow(false);
  }

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, "1");
    setShow(false);
  }

  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm print:hidden">
      <BellRing className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1">Get class reminders and updates on this device.</p>
      <button type="button" disabled={busy} onClick={() => void enable()} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground">
        Turn on
      </button>
      <button type="button" onClick={dismiss} aria-label="Not now" className="rounded p-1 text-muted-foreground">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
