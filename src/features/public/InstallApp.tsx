import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { Check, Copy, Download, Share2 } from "lucide-react";
import { canPromptInstall, isIosSafari, isStandalone, promptInstall, subscribeInstall } from "@/lib/pwa";
import { tenantPath } from "@/lib/tenantPath";
import { useAppIdentity } from "@/lib/appIdentity";

/** Public page students can open from a shared link or QR code to install the portal as an app. */
export default function InstallApp() {
  const installable = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const ios = isIosSafari();
  const installed = isStandalone();
  const app = useAppIdentity();
  const link = `${window.location.origin}${tenantPath()}/install`;

  useEffect(() => {
    void QRCode.toDataURL(link, { margin: 1, width: 240, errorCorrectionLevel: "M" }).then(setQr, () => setQr(""));
  }, [link]);

  async function share() {
    const data = { title: app.name, text: `Install the ${app.name} app on your phone:`, url: link };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await copy();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", link);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center gap-6 px-5 py-10 text-center">
      <img src={app.icon} alt="" className="h-20 w-20 rounded-2xl shadow" />
      <div>
        <h1 className="text-2xl font-bold">Install {app.name}</h1>
        <p className="mt-1 text-muted-foreground">Join classes and see your schedule from your home screen. Free, no app store needed.</p>
      </div>

      {installed ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">The app is already installed on this device. <Link className="font-semibold underline" to="/login">Sign in</Link></p>
      ) : installable ? (
        <button type="button" onClick={() => void promptInstall()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-base font-semibold text-primary-foreground">
          <Download className="h-5 w-5" /> Install app
        </button>
      ) : ios ? (
        <ol className="w-full space-y-2 rounded-xl border p-4 text-left text-sm">
          <li>1. Tap the <Share2 className="mx-0.5 inline h-4 w-4" aria-label="Share" /> Share button in Safari.</li>
          <li>2. Scroll down and tap <b>Add to Home Screen</b>.</li>
          <li>3. Tap <b>Add</b>. The app icon appears on your home screen.</li>
        </ol>
      ) : (
        <ol className="w-full space-y-2 rounded-xl border p-4 text-left text-sm">
          <li>1. Open this page in <b>Chrome</b> (Android) or <b>Safari</b> (iPhone).</li>
          <li>2. Android: tap the <b>⋮</b> menu, then <b>Install app</b> or <b>Add to Home screen</b>.</li>
          <li>3. iPhone: tap Share, then <b>Add to Home Screen</b>.</li>
        </ol>
      )}

      <div className="flex w-full gap-2">
        <button type="button" onClick={() => void share()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold">
          <Share2 className="h-4 w-4" /> Share
        </button>
        <button type="button" onClick={() => void copy()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>

      {qr && (
        <figure className="space-y-2">
          <img src={qr} alt="QR code to open the install page" className="mx-auto h-48 w-48 rounded-lg border bg-white p-2" />
          <figcaption className="text-xs text-muted-foreground">Scan with a phone camera to install</figcaption>
        </figure>
      )}
      <Link to="/login" className="text-sm text-muted-foreground underline">Continue in browser instead</Link>
    </main>
  );
}
