/** Web Push for browsers and the installed app. On iPhone this only exists once the app is on the home screen. */
import { apiEnabled, apiFetch } from "@/lib/api";

export function pushSupported(): boolean {
  return (
    import.meta.env.PROD && apiEnabled() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  );
}

function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Registers this device for the signed-in user. Call only once permission has been granted. */
export async function syncPush(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await apiFetch<{ publicKey: string }>("/api/app/web-push/key");
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) }));
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) return;
  await apiFetch<void>("/api/app/web-push/subscriptions", {
    method: "POST",
    body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth }),
  });
}

/** Stops notifications on this device at sign-out. The server drops the dead subscription on its next send. */
export async function disablePush(): Promise<void> {
  void (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.()?.catch(() => undefined);
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager?.getSubscription())?.unsubscribe();
  } catch {
    /* nothing subscribed, or storage blocked */
  }
}
