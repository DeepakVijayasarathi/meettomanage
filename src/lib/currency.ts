/**
 * The academy's billing currency. One value per tenant (setting "org.currency"), loaded with the
 * public branding settings at startup. Every money format in the app reads it, so switching an
 * academy from INR to USD changes course fees, invoices, payouts and reports together.
 */
export type AcademyCurrency = "INR" | "USD";

export const ACADEMY_CURRENCY_KEY = "org.currency";
export const ACADEMY_CURRENCIES: { code: AcademyCurrency; label: string }[] = [
  { code: "INR", label: "Indian rupee (₹)" },
  { code: "USD", label: "US dollar ($)" },
];

let current: AcademyCurrency = "INR";
const listeners = new Set<() => void>();

export function normalizeCurrency(value: string | null | undefined): AcademyCurrency {
  return value?.trim().toUpperCase() === "USD" ? "USD" : "INR";
}

export function getAcademyCurrency(): AcademyCurrency {
  return current;
}

export function setAcademyCurrency(value: string | null | undefined) {
  const next = normalizeCurrency(value);
  if (next === current) return;
  current = next;
  listeners.forEach((fn) => fn());
}

const CACHE_PREFIX = "mtm.currency:";

/**
 * The currency last seen for a tenant (keyed by its API prefix). The real value only arrives with the public settings a moment
 * after first paint; applying the cached one at startup means a USD academy renders in dollars from the start, with no app-wide
 * re-render (which would wipe a half-typed login) when the answer comes back.
 */
export function applyCachedCurrency(scope: string) {
  try {
    setAcademyCurrency(localStorage.getItem(CACHE_PREFIX + scope));
  } catch {
    /* storage unavailable: start with the default */
  }
}

export function cacheCurrency(scope: string, value: string | null | undefined) {
  try {
    localStorage.setItem(CACHE_PREFIX + scope, normalizeCurrency(value));
  } catch {
    /* storage unavailable: nothing to cache */
  }
}

export function subscribeCurrency(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function currencySymbol(currency: string = current): string {
  return currency.toUpperCase() === "USD" ? "$" : "₹";
}

/** Number formatting locale that matches the currency: lakh grouping for INR, thousands for USD. */
export function currencyLocale(currency: string = current): string {
  return currency.toUpperCase() === "INR" ? "en-IN" : "en-US";
}
