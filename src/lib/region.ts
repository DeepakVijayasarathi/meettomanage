import type { BillingInterval, PublicPlan } from "@/api/saas";

export type MarketCurrency = "INR" | "USD";

/** Approximate INR per USD, used only when a plan has no USD price configured in billing. */
export const INR_PER_USD = 85;

const INDIA_TIME_ZONES = ["Asia/Kolkata", "Asia/Calcutta"];

/** India gets INR; everywhere else gets USD. Detected from the browser time zone (no network call or consent prompt). */
export function detectMarketCurrency(): MarketCurrency {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return INDIA_TIME_ZONES.includes(zone) ? "INR" : "USD";
  } catch {
    /* fall through to the locale check */
  }
  return typeof navigator !== "undefined" && /-IN$/i.test(navigator.language) ? "INR" : "USD";
}

/** The plan's price in the visitor's currency. A configured price always wins; USD is otherwise derived from INR. */
export function planPrice(plan: PublicPlan, interval: BillingInterval, currency: MarketCurrency): { amount: number; currency: MarketCurrency; approximate?: boolean } | undefined {
  const exact = plan.prices.find((p) => p.billingInterval === interval && p.currency === currency);
  if (exact) return { amount: exact.amount, currency };
  if (currency === "USD") {
    const inr = plan.prices.find((p) => p.billingInterval === interval && p.currency === "INR");
    // No real USD price is configured: this dollar figure is only an estimate and the customer is billed in INR.
    if (inr) return { amount: Math.round(inr.amount / INR_PER_USD), currency, approximate: true };
  }
  return undefined;
}

/** A rupee list price in the visitor's currency: unchanged for INR, converted at the same rate as plan prices for USD. */
export function inrPriceIn(inr: number, currency: MarketCurrency): number {
  return currency === "USD" ? Math.round(inr / INR_PER_USD) : inr;
}

/**
 * Rewrites rupee amounts inside fixed marketing copy ("₹399 / month", "₹1.5 lakh") into the visitor's
 * currency. INR text passes through untouched.
 */
export function localizeInrText(text: string, currency: MarketCurrency): string {
  if (currency === "INR") return text;
  return text.replace(/₹\s?([\d,]+(?:\.\d+)?)(\s?lakh)?/g, (_m, num: string, lakh?: string) => {
    const inr = parseFloat(num.replace(/,/g, "")) * (lakh ? 100000 : 1);
    return formatMarketPrice(inrPriceIn(inr, currency), currency);
  });
}

export function formatMarketPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
}
