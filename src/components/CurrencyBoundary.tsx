import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { getAcademyCurrency, subscribeCurrency } from "@/lib/currency";

/**
 * Money is formatted by plain functions, not hooks, so nothing re-renders when the academy's currency
 * arrives from the server a moment after first paint. Keying the app on the currency remounts it once,
 * only for academies that bill in something other than the default.
 */
export function CurrencyBoundary({ children }: { children: ReactNode }) {
  const currency = useSyncExternalStore(subscribeCurrency, getAcademyCurrency, getAcademyCurrency);
  return <Fragment key={currency}>{children}</Fragment>;
}
