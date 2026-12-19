/**
 * White-label branding. Env vars provide the build-time defaults; once the API
 * is configured the DB-backed public settings (Settings & Branding screen)
 * override them at runtime, so a rebrand needs no redeploy.
 *
 *   VITE_BRAND_NAME     — product display name (browser title, wordmark)
 *   VITE_BRAND_PRIMARY  — primary colour as "H S% L%" HSL triple for the theme tokens
 *   VITE_BRAND_ACCENT   — accent colour as "H S% L%" HSL triple for the --brand-accent token
 *   VITE_BRAND_LOGO_URL — logo image URL; falls back to the built-in mark
 *
 * DB keys: brand.name, brand.logoUrl, brand.primaryColor (#hex), brand.accentColor (#hex),
 * brand.fontFamily (body) and brand.headingFont (headings), both from BRAND_FONTS.
 * Components must read colour through the --primary / --brand-accent CSS tokens (Tailwind's
 * `primary` / `brand-accent` classes) — never a literal hex or an arbitrary-value Tailwind
 * class — since those bake the colour in at build time and can't react to a runtime
 * Settings change.
 */

import { useSyncExternalStore } from "react";
import { apiEnabled } from "@/lib/api";
import { getPublicSettings, toSettingsMap } from "@/api/settings";
import { ACADEMY_CURRENCY_KEY, cacheCurrency, setAcademyCurrency } from "@/lib/currency";
import { apiTenantPath } from "@/lib/tenantPath";
import { hexToHslTriple, pickAccentForegroundHsl } from "@/lib/utils";

export const BRAND_NAME: string = (import.meta.env.VITE_BRAND_NAME as string | undefined) ?? "Meet to Manage";

export const BRAND_LOGO_URL: string | undefined = import.meta.env.VITE_BRAND_LOGO_URL as string | undefined;

// Fall back to :root's own default HSL triples (src/index.css), not undefined — setBrand()
// only writes the --primary/--ring/--brand-accent inline style on <html> when these are
// set, and that inline value is what makes .theme-light-scope pages (login, marketing)
// correctly stay pinned to the light brand color even when dark mode is toggled and no
// runtime override has loaded yet (demo mode never calls loadBrandingFromApi at all).
const BRAND_PRIMARY: string = (import.meta.env.VITE_BRAND_PRIMARY as string | undefined) ?? "214 52% 25%";

const BRAND_ACCENT: string = (import.meta.env.VITE_BRAND_ACCENT as string | undefined) ?? "3 79% 53%";

/**
 * Typefaces a client can choose. A fixed allow-list (never a free-text value) because the name is placed into a
 * stylesheet URL and a CSS variable. All are Google Fonts; the two defaults already ship in index.html.
 */
export const BRAND_FONTS = [
  "DM Sans", "Plus Jakarta Sans", "Inter", "Poppins", "Roboto", "Open Sans", "Lato", "Montserrat", "Nunito",
  "Work Sans", "Source Sans 3", "Raleway", "Merriweather", "Playfair Display", "Lora",
] as const;
export const DEFAULT_BODY_FONT = "Inter";
export const DEFAULT_HEADING_FONT = "Plus Jakarta Sans";
const PRELOADED_FONTS = new Set<string>([DEFAULT_BODY_FONT, DEFAULT_HEADING_FONT]);

export function isBrandFont(name: string | undefined | null): name is string {
  return !!name && (BRAND_FONTS as readonly string[]).includes(name);
}

/** Loads a chosen typeface from Google Fonts once; the default pair is already in index.html. */
export function loadBrandFont(name: string) {
  if (PRELOADED_FONTS.has(name) || typeof document === "undefined") return;
  const id = `brand-font-${name.replace(/\s+/g, "-").toLowerCase()}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}:wght@400;500;600;700;800&display=swap`;
  document.head.appendChild(link);
}

export interface Brand {
  name: string;
  logoUrl?: string;
  darkLogoUrl?: string;
  /** Primary colour as "H S% L%" triple, ready for the --primary token. */
  primaryHsl?: string;
  /** Original hex value, retained for contrast-safe dark-mode variants. */
  primaryHex?: string;
  /** Accent colour as "H S% L%" triple, ready for the --brand-accent token. */
  accentHsl?: string;
  /** Body typeface (one of BRAND_FONTS). */
  fontFamily?: string;
  /** Heading typeface (one of BRAND_FONTS). */
  headingFont?: string;
  /** Optional light-mode surfaces. Dark mode keeps its purpose-built accessible palette. */
  backgroundHex?: string;
  cardHex?: string;
  sidebarHex?: string;
  /** Shared component corner radius, from the allow-list exposed in Settings. */
  radius?: string;
  supportEmail?: string;
}

const DEFAULT_BRAND: Brand = {
  name: BRAND_NAME,
  logoUrl: BRAND_LOGO_URL,
  primaryHsl: BRAND_PRIMARY,
  primaryHex: "#1E3A5F",
  accentHsl: BRAND_ACCENT,
};
let brand: Brand = { ...DEFAULT_BRAND };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getBrand(): Brand {
  return brand;
}

/** Reactive brand for components (Logo, login screens). */
export function useBrand(): Brand {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getBrand,
    getBrand
  );
}

export function setBrand(next: Brand) {
  brand = next;
  document.title = brand.name;
  // The browser tab is part of white-label branding too. Remember each purpose-built
  // platform icon so signing out restores it after a tenant logo was applied.
  document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]').forEach((link) => {
    link.dataset.defaultBrandHref ||= link.getAttribute("href") || "/favicon.ico";
    // The browser tab represents the Meet to Manage platform, not the active tenant.
    link.href = link.dataset.defaultBrandHref;
  });
  if (brand.primaryHsl) {
    document.documentElement.style.setProperty("--primary", brand.primaryHsl);
    document.documentElement.style.setProperty("--ring", brand.primaryHsl);
  }
  if (brand.primaryHex) {
    document.documentElement.style.setProperty("--primary-foreground", pickAccentForegroundHsl(brand.primaryHex));
  }
  if (brand.accentHsl) {
    document.documentElement.style.setProperty("--brand-accent", brand.accentHsl);
  }
  const root = document.documentElement.style;
  const setSurface = (token: string, foregroundToken: string, hex: string | undefined) => {
    if (hex && /^#[0-9a-f]{6}$/i.test(hex)) {
      root.setProperty(token, hexToHslTriple(hex));
      root.setProperty(foregroundToken, pickAccentForegroundHsl(hex));
    } else {
      root.removeProperty(token);
      root.removeProperty(foregroundToken);
    }
  };
  setSurface("--brand-background", "--brand-background-foreground", brand.backgroundHex);
  setSurface("--brand-card", "--brand-card-foreground", brand.cardHex);
  setSurface("--brand-sidebar", "--brand-sidebar-foreground", brand.sidebarHex);
  if (["0.375rem", "0.625rem", "0.75rem", "0.875rem", "1rem", "1.25rem"].includes(brand.radius ?? "")) {
    root.setProperty("--radius", brand.radius!);
  } else {
    root.removeProperty("--radius");
  }
  const body = isBrandFont(brand.fontFamily) ? brand.fontFamily : DEFAULT_BODY_FONT;
  const heading = isBrandFont(brand.headingFont) ? brand.headingFont : DEFAULT_HEADING_FONT;
  loadBrandFont(body);
  loadBrandFont(heading);
  document.documentElement.style.setProperty("--brand-font-sans", `"${body}"`);
  document.documentElement.style.setProperty("--brand-font-display", `"${heading}"`);
  emit();
}

/** Applies the env-var brand at startup: document title + theme token overrides. */
export function applyBranding() {
  setBrand(brand);
}

/** Clears a signed-out tenant's identity so it never leaks into the next login. */
export function resetBranding() {
  setAcademyCurrency("INR");
  setBrand({ ...DEFAULT_BRAND });
}

/**
 * Overrides the env defaults with the DB-backed public settings. Fire-and-forget
 * from main.tsx; demo mode (no API) and fetch failures keep the env brand.
 */
export async function loadBrandingFromApi(): Promise<void> {
  if (!apiEnabled()) return;
  try {
    const map = toSettingsMap(await getPublicSettings());
    setAcademyCurrency(map[ACADEMY_CURRENCY_KEY]);
    cacheCurrency(apiTenantPath(), map[ACADEMY_CURRENCY_KEY]);
    const primaryHex = map["brand.primaryColor"];
    const accentHex = map["brand.accentColor"];
    setBrand({
      name: map["brand.name"] || BRAND_NAME,
      logoUrl: map["brand.logoUrl"] || BRAND_LOGO_URL,
      darkLogoUrl: map["brand.darkLogoUrl"] || undefined,
      primaryHsl: primaryHex ? hexToHslTriple(primaryHex) : BRAND_PRIMARY,
      primaryHex: primaryHex || "#1E3A5F",
      accentHsl: accentHex ? hexToHslTriple(accentHex) : BRAND_ACCENT,
      fontFamily: map["brand.fontFamily"] ?? undefined,
      headingFont: map["brand.headingFont"] ?? undefined,
      backgroundHex: map["brand.backgroundColor"] || undefined,
      cardHex: map["brand.cardColor"] || undefined,
      sidebarHex: map["brand.sidebarColor"] || undefined,
      radius: map["brand.radius"] || undefined,
      supportEmail: map["org.supportEmail"] ?? undefined,
    });
  } catch {
    /* keep env brand */
  }
}
