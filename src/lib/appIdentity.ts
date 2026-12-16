/**
 * Name and icon of the app a visitor installs. On /t/<code> pages they come from that academy's manifest
 * (/t/<code>/manifest.webmanifest, which index.html links); everywhere else they are the platform's own.
 * The manifest is what Android installs from; iOS reads the meta/link tags updated here.
 */
import { useSyncExternalStore } from "react";
import { tenantPath } from "@/lib/tenantPath";

export interface AppIdentity {
  name: string;
  icon: string;
}

const PLATFORM: AppIdentity = { name: "Meet to Manage", icon: "/icon-192.png" };
let identity = PLATFORM;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppIdentity(): AppIdentity {
  return useSyncExternalStore(subscribe, () => identity, () => PLATFORM);
}

export async function loadAppIdentity(): Promise<void> {
  const path = tenantPath();
  if (!path) return;
  try {
    const response = await fetch(`${path}/manifest.webmanifest`);
    if (!response.ok) return;
    const manifest = (await response.json()) as { name?: string; theme_color?: string; icons?: { src?: string; purpose?: string }[] };
    if (!manifest.name) return;
    // An academy logo is an absolute URL; the platform icons are root-relative.
    const logo = manifest.icons?.[0]?.src;
    const custom = logo && /^https?:\/\//.test(logo) ? logo : undefined;
    // iOS paints transparency black, so it gets the academy's maskable icon, which has a solid background.
    const solid = custom ? manifest.icons?.find((i) => i.purpose === "maskable")?.src : undefined;
    const touch = solid ?? custom;
    identity = { name: manifest.name, icon: custom ?? PLATFORM.icon };
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", manifest.name);
    document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute("href", touch ?? "/apple-touch-icon.png");
    if (manifest.theme_color) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", manifest.theme_color);
    // index.html applies these before the app has loaded on the next visit (and on the installed app's launch screen).
    localStorage.setItem(`m2m.app.${path.slice(3)}`, JSON.stringify({ name: manifest.name, icon: custom, touch }));
    listeners.forEach((listener) => listener());
  } catch {
    /* offline or no manifest: keep the platform identity */
  }
}
