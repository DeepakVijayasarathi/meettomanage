import { useEffect, useState, type FormEvent } from "react";
import { Fingerprint, X } from "lucide-react";
import { platformAuthenticatorIsAvailable } from "@simplewebauthn/browser";
import { enrolPasskey, passkeyEmail, passkeysSupported } from "@/api/passkey";
import { toast } from "@/hooks/use-toast";
import { userMessage } from "@/lib/api";
import { getViewAs } from "@/lib/authStorage";

const DISMISS_KEY = "m2m.passkey.dismissed";

/** Card offering fingerprint / face sign-in on phones and tablets that can do it. */
export function PasskeyOptIn() {
  const [show, setShow] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Never from a "view as parent" tab, and only where there's a finger or a face to use.
    if (!passkeysSupported() || getViewAs() || passkeyEmail() || localStorage.getItem(DISMISS_KEY)) return;
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    void platformAuthenticatorIsAvailable().then(setShow);
  }, []);

  if (!show) return null;

  async function enable(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await enrolPasskey(pin);
      toast({ variant: "success", title: "Fingerprint sign-in is on for this device" });
      setShow(false);
    } catch (err) {
      toast({ variant: "error", title: "Couldn't turn it on", description: userMessage(err, "Please try again.") });
    } finally {
      setPin("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={enable} className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm print:hidden">
      <Fingerprint className="h-5 w-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1">Sign in with your fingerprint or face next time. Enter your PIN to turn it on.</p>
      <button
        type="button"
        aria-label="Not now"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, "1");
          setShow(false);
        }}
        className="rounded p-1 text-muted-foreground sm:order-last"
      >
        <X className="h-4 w-4" />
      </button>
      {/* On a phone the PIN and button take their own row, so the sentence keeps the full width. */}
      <div className="flex w-full items-center gap-3 pl-8 sm:w-auto sm:pl-0">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          aria-label="Your PIN"
          placeholder="PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 sm:w-24 sm:flex-none"
        />
        <button type="submit" disabled={busy || pin.length < 4} className="shrink-0 rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50">
          Turn on
        </button>
      </div>
    </form>
  );
}
