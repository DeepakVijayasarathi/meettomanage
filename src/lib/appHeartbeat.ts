/**
 * Tells the academy's API that the installed web app is in use, for the adoption figures. It sends a random id made
 * here (nothing about the hardware), at most once every few hours, and only from a signed-in standalone window.
 */
import { apiEnabled, apiFetch, getAccessToken } from "@/lib/api";
import { getViewAs } from "@/lib/authStorage";
import { isStandalone } from "@/lib/pwa";

const ID_KEY = "m2m.installationId";
const SENT_KEY = "m2m.heartbeat";
export const HEARTBEAT_INTERVAL_MS = 6 * 60 * 60 * 1000;

let sending = false;

function installationId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

/** Which account at which academy the token is for, so a different sign-in reports at once. */
function account(token: string): string {
  try {
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, unknown>;
    const id = claims.nameid ?? claims.sub ?? claims["http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier"];
    return `${String(claims.tenant_code ?? "")}:${String(id ?? "")}`;
  } catch {
    return "";
  }
}

async function notificationsOn(): Promise<boolean> {
  if (!("Notification" in window) || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  return !!(await registration?.pushManager?.getSubscription());
}

export async function sendAppHeartbeat(): Promise<void> {
  // A "view as parent" tab must never count the staff member's device as that parent's.
  if (sending || !apiEnabled() || getViewAs() || !isStandalone()) return;
  const token = getAccessToken();
  if (!token) return;
  sending = true;
  try {
    const notificationsEnabled = await notificationsOn().catch(() => false);
    const signature = `${account(token)}:${notificationsEnabled}`;
    const last = JSON.parse(localStorage.getItem(SENT_KEY) ?? "null") as { at: number; signature: string } | null;
    if (last && last.signature === signature && Date.now() - last.at < HEARTBEAT_INTERVAL_MS) return;
    // Recorded before the call, so a failing API is not retried on every focus.
    localStorage.setItem(SENT_KEY, JSON.stringify({ at: Date.now(), signature }));
    const release = document.querySelector<HTMLMetaElement>('meta[name="release"]')?.content;
    await apiFetch<void>("/api/app/installations/heartbeat", {
      method: "POST",
      body: JSON.stringify({
        installationId: installationId(),
        platform: "web",
        appVersion: release?.slice(0, 32) || "web",
        notificationsEnabled,
        biometricLockEnabled: false,
        successfulSync: true,
      }),
    });
  } catch {
    /* adoption figures are not worth interrupting anyone over */
  } finally {
    sending = false;
  }
}

/** Sends now, and again when the app is brought back to the front. Returns the cleanup. */
export function startAppHeartbeat(): () => void {
  const onVisible = () => {
    if (document.visibilityState === "visible") void sendAppHeartbeat();
  };
  onVisible();
  document.addEventListener("visibilitychange", onVisible);
  return () => document.removeEventListener("visibilitychange", onVisible);
}
