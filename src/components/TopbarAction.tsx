import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** The element Topbar renders for page-independent tools (notes, doubt chat, admin assistant). */
export const TOPBAR_TOOLS_ID = "topbar-tools";

export const topbarIconButton =
  "inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-md px-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent aria-expanded:text-foreground";

interface TopbarActionProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

/**
 * Docks a tool's launcher in the top bar. These launchers used to float over the bottom corner of
 * every page, where they covered table pagination, row actions and figures.
 */
export const TopbarAction = forwardRef<HTMLButtonElement, TopbarActionProps>(({ className, ...props }, ref) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(TOPBAR_TOOLS_ID)), []);
  if (!slot) return null;
  return createPortal(<button ref={ref} type="button" className={cn(topbarIconButton, className)} {...props} />, slot);
});
TopbarAction.displayName = "TopbarAction";
