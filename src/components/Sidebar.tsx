import { useEffect, useRef, useState, type ReactNode } from "react";
import { matchPath, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, ChevronsLeft, ChevronsRight, PanelLeft, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSidebarStyle } from "@/lib/sidebarStyle";
import { SidebarStyleOptions } from "@/components/SidebarStyleOptions";
import { Logo } from "@/components/Logo";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/commandPalette";
import { START_TOUR_EVENT } from "@/components/AppTour";
import type { NavSection } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useBrand } from "@/lib/branding";

interface SidebarProps {
  sections: NavSection[];
  roleLabel: string;
  roleHex: string;
  mobileOpen: boolean;
  onClose: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  renderLogo?: (collapsed: boolean) => ReactNode;
  /** Set when the shell already shows the same search in its top bar. */
  hideSearchOnDesktop?: boolean;
}

const CLOSED_KEY = "m2m.sidebarClosedSections";

function readClosedSections(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const footerButton =
  "hidden items-center gap-2 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex";

function SidebarStylePicker({ collapsed }: { collapsed: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          title="Sidebar style"
          aria-label="Choose sidebar style"
          className={cn(
            footerButton,
            collapsed ? "h-9 w-9 justify-center" : "h-9 flex-1 justify-start px-2",
          )}
        >
          <PanelLeft className="h-4 w-4 shrink-0" />
          {!collapsed && "Sidebar style"}
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-72 space-y-2 p-3">
        <p className="text-sm font-semibold">Sidebar style</p>
        <SidebarStyleOptions className="sm:grid-cols-2" />
        <p className="text-xs text-muted-foreground">Saved on this device.</p>
      </PopoverContent>
    </Popover>
  );
}

/** "#RRGGBB" + alpha -> "#RRGGBBAA" for the tinted active pill; anything else falls back to the theme's accent. */
const tint = (hex: string, alpha = "24") => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + alpha : undefined);

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Quiet, light navigation rail: monochrome icons, compact rows, and the portal's role colour only on the
 * active item, so the page content stays the focus.
 */
export function Sidebar({ sections, roleLabel, roleHex, mobileOpen, onClose, collapsed: collapsedProp, onToggleCollapse, renderLogo, hideSearchOnDesktop }: SidebarProps) {
  const style = useSidebarStyle();
  const brand = useBrand();
  const collapsed = collapsedProp;
  const soft = style !== "classic"; // tinted pill instead of the edge bar
  // A 40-item menu is easier to work in once the sections you never use are folded away.
  const { pathname } = useLocation();
  const [closedSections, setClosedSections] = useState(readClosedSections);
  const toggleSection = (title: string) => {
    const next = closedSections.includes(title) ? closedSections.filter((t) => t !== title) : [...closedSections, title];
    setClosedSections(next);
    try { localStorage.setItem(CLOSED_KEY, JSON.stringify(next)); } catch { /* storage blocked: applies until reload */ }
  };
  // The product tour points at every item, so it needs the whole menu open.
  useEffect(() => {
    const openAll = () => setClosedSections([]);
    window.addEventListener(START_TOUR_EVENT, openAll);
    return () => window.removeEventListener(START_TOUR_EVENT, openAll);
  }, []);
  const closeRef = useRef<HTMLButtonElement>(null);
  // onClose is an inline arrow from AppShell (new identity every render), so it's read
  // through a ref — keeping it in the effect's deps would re-run the effect on every
  // render and keep yanking focus back to the close button while the drawer is open.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // The mobile drawer is a modal overlay but a plain <aside>, so Escape and focus are handled here.
  useEffect(() => {
    if (!mobileOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener?.isConnected) opener.focus();
    };
  }, [mobileOpen]);

  const openSearch = () => {
    onClose();
    window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
  };

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          mobileOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible",
          collapsed ? "lg:w-[68px]" : "lg:w-64",
          // Tinted styles only override the sidebar tokens, so text, hover and borders follow automatically.
          style === "brand" && !brand.sidebarHex && "[--sidebar:28_100%_95%] [--sidebar-accent:27_100%_89%] [--sidebar-border:27_80%_85%] dark:[--sidebar:22_30%_11%] dark:[--sidebar-accent:22_25%_17%] dark:[--sidebar-border:22_25%_20%]",
          style === "slate" && !brand.sidebarHex && "[--sidebar:214_32%_96%] [--sidebar-accent:214_26%_90%] [--sidebar-border:214_22%_86%] dark:[--sidebar:222_20%_12%] dark:[--sidebar-accent:222_16%_18%] dark:[--sidebar-border:222_16%_20%]",
          style === "floating" && "lg:top-3 lg:m-3 lg:h-[calc(100vh-1.5rem)] lg:rounded-xl lg:border lg:shadow-raised"
        )}
      >
        <div className={cn("flex h-14 items-center border-b border-sidebar-border px-4", collapsed ? "justify-center" : "justify-between")}>
          {renderLogo ? renderLogo(collapsed) : <>
            <span className={cn("dark:hidden", soft && "mix-blend-multiply")}><Logo variant="dark" showWordmark={!collapsed} /></span>
            <span className="hidden dark:inline-flex"><Logo variant="light" showWordmark={!collapsed} /></span>
          </>}
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-md p-1 text-muted-foreground hover:bg-sidebar-accent lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className={cn("flex flex-col gap-2 px-3 pt-3", collapsed && "items-center")}>
          {!collapsed && (
            <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-2xs font-bold text-white"
                style={{ backgroundColor: roleHex }}
                aria-hidden
              >
                {roleLabel.charAt(0)}
              </span>
              <span className="truncate text-sm font-semibold text-foreground">{roleLabel}</span>
            </div>
          )}
          <button
            onClick={openSearch}
            title={collapsed ? "Search (Ctrl K)" : undefined}
            aria-label="Search pages and actions"
            className={cn(
              "flex items-center gap-2 rounded-lg border border-sidebar-border bg-background text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
              hideSearchOnDesktop && "lg:hidden",
              collapsed ? "h-9 w-9 justify-center" : "h-9 px-2.5"
            )}
          >
            <Search className="h-4 w-4 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Search…</span>
                <kbd className="rounded border border-sidebar-border bg-muted px-1.5 font-sans text-2xs font-medium">{isMac ? "⌘K" : "Ctrl K"}</kbd>
              </>
            )}
          </button>
        </div>

        <nav className="mt-2 flex-1 overflow-y-auto overscroll-contain px-3 pb-4" aria-label="Main">
          {sections.map((section, idx) => {
            const closed = !!section.title && !collapsed && closedSections.includes(section.title);
            // A folded section still shows the page you are on, so you never lose your place.
            const items = closed ? section.items.filter((item) => matchPath({ path: item.to, end: !!item.end }, pathname)) : section.items;
            return (
            <div key={idx} className="mb-3">
              {section.title && !collapsed && (
                <button
                  type="button"
                  onClick={() => toggleSection(section.title!)}
                  aria-expanded={!closed}
                  className="group/section mb-0.5 flex h-7 w-full items-center justify-between rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {section.title}
                  <ChevronDown
                    aria-hidden
                    className={cn("h-3.5 w-3.5 transition-[transform,opacity]", closed ? "-rotate-90" : "opacity-0 group-hover/section:opacity-100 group-focus-visible/section:opacity-100")}
                  />
                </button>
              )}
              {section.title && collapsed && idx > 0 && <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />}
              <div className={cn("flex flex-col gap-px", collapsed && "items-center")}>
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    data-tour={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onClose}
                    title={collapsed ? (item.badge ? `${item.label} (${item.badge})` : item.label) : undefined}
                    style={({ isActive }) => (isActive && soft ? { backgroundColor: tint(roleHex) } : undefined)}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex items-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        collapsed ? "h-9 w-9 shrink-0 justify-center" : "h-10 justify-between gap-2 px-2 lg:h-8",
                        soft && "rounded-lg",
                        isActive
                          ? soft ? "text-foreground" : "bg-sidebar-accent text-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-foreground"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && !collapsed && !soft && (
                          <span className="absolute -left-3 top-1/2 h-5 -translate-y-1/2 w-[3px] rounded-r-full" style={{ backgroundColor: roleHex }} aria-hidden />
                        )}
                        <span className={cn("flex min-w-0 items-center gap-2.5", collapsed && "justify-center")}>
                          <item.icon
                            className={cn("h-4 w-4 shrink-0 transition-colors", isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")}
                          />
                          {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                        </span>
                        {item.badge && !collapsed && (
                          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary/10 px-1.5 text-2xs font-semibold text-primary">
                            {item.badge}
                          </span>
                        )}
                        {item.badge && collapsed && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-primary" />}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
            );
          })}
        </nav>

        <div className={cn("hidden items-center gap-1 border-t border-sidebar-border px-3 py-2 lg:flex", collapsed && "flex-col")}>
        <SidebarStylePicker collapsed={collapsed} />

        <button
          onClick={onToggleCollapse}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            footerButton,
            "h-9 w-9 justify-center"
          )}
        >
          {collapsed ? <ChevronsRight className="h-4 w-4 shrink-0" /> : <ChevronsLeft className="h-4 w-4 shrink-0" />}
        </button>
        </div>
      </aside>
    </>
  );
}
