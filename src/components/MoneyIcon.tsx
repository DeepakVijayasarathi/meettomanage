import { DollarSign, IndianRupee, type LucideIcon } from "lucide-react";
import { getAcademyCurrency } from "@/lib/currency";

/**
 * The money icon for the academy's currency: a rupee for INR, a dollar for USD. Drop-in wherever a lucide icon is
 * expected. The app re-renders when the currency changes (see CurrencyBoundary), so it always matches.
 */
export const MoneyIcon = ((props) =>
  getAcademyCurrency() === "USD" ? <DollarSign {...props} /> : <IndianRupee {...props} />) as LucideIcon;
