import { useEffect, useState, type ChangeEvent } from "react";
import QRCode from "qrcode";
import { Check, Copy, ExternalLink, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { removeAppIconAsOperator, uploadAppIconAsOperator } from "@/api/branding";
import { makeAppIcons } from "@/lib/appIconImage";

/** Settings keys this editor owns; the generic key/value rows hide them. */
export const ACADEMY_APP_DEFAULTS: Record<string, string> = { "pwa.appName": "" };

const MAX_SOURCE_BYTES = 8_000_000;

/**
 * The academy's own installable app: its name, its icon and the link families install it from. The name is saved with
 * the page's Save button; the icon is a file, so it uploads at once and is reported back through onIconChanged.
 */
export default function AcademyAppEditor({ values, set, disabled, tenantId, tenantCode, token, onIconChanged }: {
  values: Record<string, string>; set: (key: string, value: string) => void; disabled: boolean;
  tenantId: string; tenantCode: string; token: string; onIconChanged: (iconUrl: string, maskableUrl: string) => void;
}) {
  const [background, setBackground] = useState("#ffffff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState("");
  const link = `${window.location.origin}/t/${tenantCode}/install`;
  const icon = values["pwa.iconUrl"] ?? "";
  const maskable = values["pwa.maskableIconUrl"] ?? "";
  const fallbackName = values["brand.name"]?.trim() || "Meet to Manage";

  useEffect(() => {
    void QRCode.toDataURL(link, { margin: 1, width: 200, errorCorrectionLevel: "M" }).then(setQr, () => setQr(""));
  }, [link]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not change the app icon."); }
    finally { setBusy(false); }
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Choose a picture file."); return; }
    if (file.size > MAX_SOURCE_BYTES) { setError("The picture must be 8 MB or smaller."); return; }
    void run(async () => {
      const urls = await uploadAppIconAsOperator(token, tenantId, await makeAppIcons(file, background));
      onIconChanged(urls.iconUrl, urls.maskableUrl);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { setError("Could not copy the link."); }
  }

  return <div className="space-y-6 p-5">
    <div className="grid gap-1.5 sm:max-w-xl">
      <Label htmlFor="academy-app-name">App name</Label>
      <Input id="academy-app-name" disabled={disabled} maxLength={45} placeholder={fallbackName} value={values["pwa.appName"] ?? ""} onChange={e => set("pwa.appName", e.target.value)} />
      <p className="text-xs text-muted-foreground">Shown under the icon on the phone. Around 12 characters fit without being cut off. Empty uses the brand name.</p>
    </div>

    <div className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <p className="text-sm font-semibold">App icon</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Upload a picture of any shape. It is resized to a square icon, with the background colour behind it where the phone needs one.</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {icon ? <>
          <img src={icon} alt="App icon" className="h-20 w-20 rounded-2xl border border-border object-contain" />
          {maskable && <img src={maskable} alt="App icon as a round Android icon" className="h-20 w-20 rounded-full border border-border" />}
        </> : <p className="text-sm text-muted-foreground">No app icon yet. A square brand logo of at least 512px is used if there is one, otherwise the Meet to Manage icon.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="outline" size="sm">
          <label className={disabled || busy ? "pointer-events-none opacity-50" : "cursor-pointer"}>
            {busy ? <Loader2 className="animate-spin" /> : <Upload />}{icon ? "Replace icon" : "Upload icon"}
            <input type="file" accept="image/*" className="sr-only" aria-label="App icon file" disabled={disabled || busy} onChange={choose} />
          </label>
        </Button>
        <label className="flex items-center gap-2 text-sm">Background
          <input type="color" aria-label="Icon background colour" value={background} onChange={e => setBackground(e.target.value)} className="h-8 w-10 rounded border border-input bg-card" />
        </label>
        {icon && <Button type="button" variant="ghost" size="sm" disabled={disabled || busy} onClick={() => { void run(async () => { await removeAppIconAsOperator(token, tenantId); onIconChanged("", ""); }); }}><Trash2 />Remove</Button>}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Phones that already installed the app pick up a new icon later, or after reinstalling.</p>
    </div>

    <div className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <p className="text-sm font-semibold">Install link</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Share this link or QR code with families. No app store is needed.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded-lg bg-muted px-3 py-2 text-xs">{link}</code>
        <Button type="button" variant="outline" size="sm" onClick={() => { void copy(); }}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy link"}</Button>
        <Button asChild variant="ghost" size="sm"><a href={link} target="_blank" rel="noreferrer"><ExternalLink />Open</a></Button>
      </div>
      {qr && <img src={qr} alt="QR code of the install link" className="h-40 w-40 rounded-lg border border-border bg-white p-2" />}
    </div>
  </div>;
}
