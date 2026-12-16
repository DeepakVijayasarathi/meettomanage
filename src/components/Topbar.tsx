import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { currentNavItem, type NavSection } from "@/lib/nav";
import { ChevronRight, Menu, LogOut, Moon, Sun, User, Settings, Compass, Search, Download } from "lucide-react";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/commandPalette";
import { START_TOUR_EVENT } from "@/components/AppTour";
import { AccountDialog } from "@/components/AccountDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { NetworkStatus } from "@/components/NetworkStatus";
import { NotificationPanel } from "@/components/NotificationPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TOPBAR_TOOLS_ID } from "@/components/TopbarAction";
import { useTheme } from "@/lib/theme";
import { useSession } from "@/state/session";
import { getInitials } from "@/lib/utils";
import { getViewAs } from "@/lib/authStorage";
import { useAppIdentity } from "@/lib/appIdentity";
import { isStandalone } from "@/lib/pwa";
import { exitViewAs } from "@/lib/viewAs";

interface TopbarProps {
  onMenuClick: () => void;
  title?: string;
  /** The portal's menu, used to name the current page in the breadcrumb. */
  sections?: NavSection[];
}

export function Topbar({ onMenuClick, title, sections = [] }: TopbarProps) {
  const { pathname } = useLocation();
  const current = currentNavItem(sections, pathname);
  const app = useAppIdentity();
  const { userName, logout } = useSession();
  const navigate = useNavigate();
  const { isDark, setTheme } = useTheme();
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<"profile" | "preferences">("profile");

  function openAccount(tab: "profile" | "preferences") {
    setAccountTab(tab);
    setAccountOpen(true);
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-card/90 px-3 backdrop-blur-md sm:gap-3 sm:px-6 lg:px-8">
      <button
        onClick={onMenuClick}
        aria-label="Open menu"
        className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
        {title && <span className="truncate text-muted-foreground">{title}</span>}
        {current?.section && (
          <>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
            <span className="hidden truncate text-muted-foreground lg:inline">{current.section}</span>
            <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground/60 lg:inline" />
          </>
        )}
        {current && !current.section && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />}
        {current && <span aria-current="page" className="truncate font-medium text-foreground">{current.label}</span>}
      </nav>

      <button
        onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
        className="ml-auto hidden h-9 w-48 shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex xl:w-72"
        aria-label="Search pages and actions"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="flex-1 truncate text-left">Search…</span>
        <kbd className="rounded border border-border bg-card px-1.5 font-sans text-2xs font-medium">Ctrl K</kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1 md:ml-0">
        <NetworkStatus />
        {/* Every portal offers the academy's own app, until this window is that app. */}
        {!isStandalone() && (
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 rounded-md px-2 text-muted-foreground">
            <Link to="/install" aria-label={`Install ${app.name} app`} title={`Install ${app.name} app`}>
              <Download className="h-[18px] w-[18px]" />
              <span className="hidden xl:inline">Install app</span>
            </Link>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-md text-muted-foreground md:hidden"
          aria-label="Search pages and actions"
          onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
        >
          <Search className="h-[18px] w-[18px]" />
        </Button>
        {/* Notes, doubt chat and the admin assistant dock their launchers here (see TopbarAction). */}
        <div id={TOPBAR_TOOLS_ID} className="flex items-center gap-0.5 empty:hidden sm:gap-1" />
        <span className="hidden sm:inline-flex"><ThemeToggle /></span>
        <NotificationPanel />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              aria-label={`Account menu for ${userName}`}
              className="ml-1 flex items-center rounded-full ring-offset-2 ring-offset-card transition-shadow hover:ring-2 hover:ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-xs text-primary-foreground">{getInitials(userName)}</AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-foreground">{userName}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => openAccount("profile")}>
              <User /> Profile
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openAccount("preferences")}>
              <Settings /> Preferences
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.dispatchEvent(new Event(START_TOUR_EVENT))}>
              <Compass /> Product tour
            </DropdownMenuItem>
            <DropdownMenuItem className="sm:hidden" onClick={() => setTheme(isDark ? "light" : "dark")}>
              {isDark ? <Sun /> : <Moon />} {isDark ? "Light mode" : "Dark mode"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                // A read-only "view as parent" tab closes instead of logging anyone out.
                if (getViewAs()) {
                  void exitViewAs();
                  return;
                }
                logout();
                navigate("/login");
              }}
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            >
              <LogOut /> Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} initialTab={accountTab} />
    </header>
  );
}
