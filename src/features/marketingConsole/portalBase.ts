import { useLocation } from "react-router-dom";

/**
 * The Sales portal (/sales) and the Marketing console (/marketing) share the CRM pages. Links inside
 * those pages use this so a salesperson stays in /sales and a marketer stays in /marketing.
 */
export function usePortalBase(): "/sales" | "/marketing" {
  const { pathname } = useLocation();
  return pathname === "/sales" || pathname.startsWith("/sales/") ? "/sales" : "/marketing";
}
