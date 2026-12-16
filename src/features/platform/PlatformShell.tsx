import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useConsoleView, type ConsoleView } from "./consoleView";
import {
  Activity, ArrowRight, DatabaseBackup, FlaskConical, Gamepad2, AtSign, BellRing, Building2, ChevronDown, ChevronRight, Eye, EyeOff, Gauge, History, Image, Layers, LayoutDashboard, ListTodo, ListTree, Loader2, LogOut, Plug, Radio, Receipt, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, TrendingUp, Users,
  type LucideIcon,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { clearPlatformSession, platformRequest, PLATFORM_EMAIL_KEY, PLATFORM_SESSION_EVENT, PLATFORM_TOKEN_KEY } from "@/api/platform";

const SessionContext = createContext<{ token: string; email: string } | null>(null);
export function usePlatformAdmin() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("Tenant administration requires a platform session.");
  return session;
}

type NavItem = { to: string; label: string; icon: LucideIcon; /** Shown in the Simple view too. */ simple?: boolean };
const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Workspaces",
    items: [
      { to: "/platform/overview", label: "Overview", icon: LayoutDashboard, simple: true },
      { to: "/platform/tenants", label: "Tenant management", icon: Building2, simple: true },
      { to: "/platform/users", label: "Tenant users", icon: Users, simple: true },
      { to: "/platform/menus", label: "Menu management", icon: ListTree },
      { to: "/platform/configuration", label: "Tenant configuration", icon: Settings2 },
      { to: "/platform/api-website", label: "API & Website", icon: Plug, simple: true },
      { to: "/platform/email-mappings", label: "Simple SSO", icon: AtSign },
      { to: "/platform/operations", label: "Tenant operations", icon: Gauge },
      { to: "/platform/monitoring", label: "Server monitoring", icon: Activity },
      { to: "/platform/backups", label: "Database backups", icon: DatabaseBackup, simple: true },
      { to: "/platform/marketing-branding", label: "Marketing branding", icon: Image, simple: true },
      { to: "/platform/status-settings", label: "Status page", icon: Radio },
      { to: "/platform/learning-games", label: "Learning games", icon: Gamepad2 },
      { to: "/platform/todo-tickets", label: "Todo tickets", icon: ListTodo, simple: true },
      { to: "/platform/audit-log", label: "Audit log", icon: History },
      { to: "/platform/qa-monitor", label: "QA Monitor", icon: ShieldCheck },
      { to: "/platform/test-runs", label: "Test runs", icon: FlaskConical },
    ],
  },
  {
    title: "Billing",
    items: [
      { to: "/platform/plans", label: "Plans", icon: Layers },
      { to: "/platform/subscriptions", label: "Subscriptions & invoices", icon: Receipt, simple: true },
      { to: "/platform/revenue", label: "Revenue", icon: TrendingUp, simple: true },
      { to: "/platform/ai-usage", label: "AI usage", icon: Sparkles, simple: true },
      { to: "/platform/reminders", label: "Auto-reminders", icon: BellRing },
      { to: "/platform/rules", label: "Rules", icon: SlidersHorizontal },
    ],
  },
];
const allItems = groups.flatMap(g => g.items);

/** The nav for a view; an advanced page opened directly (a link or bookmark) stays visible while it is open. */
function visibleGroups(view: ConsoleView, pathname: string) {
  return groups
    .map(g => ({ ...g, items: g.items.filter(i => view === "advanced" || i.simple || pathname.startsWith(i.to)) }))
    .filter(g => g.items.length > 0);
}

/** Keeps the console on its light theme (index.css) for as long as it is mounted. */
function useConsoleTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("console-light");
    document.title = "Platform administration — Meet to Manage";
    // The console's typeface is fetched only when a Tenant Admin page opens; no other page downloads or uses it.
    if (!document.getElementById("console-font")) {
      const link = document.createElement("link");
      link.id = "console-font";
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap";
      document.head.appendChild(link);
    }
    return () => root.classList.remove("console-light");
  }, []);
}

function BrandMark({ size = "h-10 w-10" }: { size?: string }) {
  return <span className={`flex ${size} shrink-0 items-center justify-center rounded-xl border border-border bg-card shadow-soft`}><img src="/logo-icon.png" alt="" className="h-[70%] w-[70%] object-contain" /></span>;
}

const field = "w-full rounded-lg border border-input bg-card px-4 py-3 text-sm text-foreground shadow-soft outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15";

export default function PlatformShell({ children }: { children: ReactNode }) {
  useConsoleTheme();
  const [token, setToken] = useState(() => sessionStorage.getItem(PLATFORM_TOKEN_KEY) ?? "");
  const [email, setEmail] = useState(() => sessionStorage.getItem(PLATFORM_EMAIL_KEY) ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const [view, setView] = useConsoleView();
  useEffect(() => {
    const update = () => { setToken(sessionStorage.getItem(PLATFORM_TOKEN_KEY) ?? ""); setEmail(sessionStorage.getItem(PLATFORM_EMAIL_KEY) ?? ""); };
    window.addEventListener(PLATFORM_SESSION_EVENT, update);
    return () => window.removeEventListener(PLATFORM_SESSION_EVENT, update);
  }, []);
  async function login(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await platformRequest<{ accessToken: string }>("/login", "", "POST", { email, password });
      sessionStorage.setItem(PLATFORM_TOKEN_KEY, result.accessToken);
      sessionStorage.setItem(PLATFORM_EMAIL_KEY, email);
      setToken(result.accessToken); setPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not sign in."); }
    finally { setBusy(false); }
  }

  if (!token) return <main className="grid min-h-dvh bg-background text-foreground lg:grid-cols-[1fr_1fr]">
      <section className="console-dark-surface console-overview-banner hidden flex-col justify-between gap-12 p-12 text-white lg:flex xl:p-16">
        <div className="flex items-center gap-3">
          <BrandMark />
          <span className="text-lg font-semibold">Meet to Manage</span>
        </div>
        <div className="max-w-lg">
          <div className="mb-7 flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-orange-200"><ShieldCheck className="h-6 w-6" aria-hidden="true" /></div>
          <h2 className="console-heading text-5xl font-bold leading-[1.07] xl:text-6xl">Platform administration</h2>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-slate-300">Manage tenant workspaces, subscriptions and platform operations from one console.</p>
        </div>
        <ul className="grid max-w-xl grid-cols-3 gap-3 border-t border-white/15 pt-6 text-sm text-slate-200">
          <li className="flex flex-col gap-2"><Building2 className="h-4 w-4 text-orange-200" aria-hidden="true" />Tenant management</li>
          <li className="flex flex-col gap-2"><Receipt className="h-4 w-4 text-orange-200" aria-hidden="true" />Billing</li>
          <li className="flex flex-col gap-2"><Activity className="h-4 w-4 text-orange-200" aria-hidden="true" />Operations</li>
        </ul>
      </section>
      <section className="flex items-center justify-center px-5 py-12 sm:px-10">
        <form onSubmit={login} className="w-full max-w-md space-y-6 rounded-xl border border-border bg-card p-6 shadow-[0_24px_72px_-36px_rgba(15,23,42,0.35)] sm:p-9">
          <div className="space-y-3">
            <BrandMark size="h-12 w-12" />
            <div><h1 className="console-heading mt-5 text-2xl font-bold">Platform administrator sign in</h1><p className="mt-2 text-sm text-muted-foreground">Enter your platform administrator credentials.</p></div>
          </div>
          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <div className="space-y-2"><label htmlFor="platform-email" className="text-sm font-medium">Email</label>
            <input id="platform-email" type="email" required autoComplete="username" placeholder="you@company.com" className={field} value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="space-y-2"><label htmlFor="platform-password" className="text-sm font-medium">Password</label>
            <div className="relative">
              <input id="platform-password" type={showPassword ? "text" : "password"} required autoComplete="current-password" placeholder="Enter your password" className={`${field} pr-12`} value={password} onChange={e => setPassword(e.target.value)} />
              <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide the typed characters" : "Reveal the typed characters"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-muted-foreground hover:bg-muted">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </div></div>
          <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-soft transition hover:bg-primary/90 disabled:opacity-60">
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" />Signing in…</> : <>Sign in <ArrowRight className="h-4 w-4" aria-hidden="true" /></>}</button>
          <p className="text-center text-xs text-muted-foreground">Looking for your own workspace? <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">Tenant login</Link></p>
        </form>
      </section>
  </main>;

  const initials = (email.split("@")[0] || "TA").slice(0, 2).toUpperCase();
  const nav = visibleGroups(view, location.pathname);
  const currentItem = allItems.find(item => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));
  const advancedOnlyOpen = view === "simple" && !allItems.some(i => i.simple && location.pathname.startsWith(i.to)) && allItems.some(i => location.pathname.startsWith(i.to));
  return <SessionContext.Provider value={{ token, email }}>
    <div className="console-layout min-h-dvh bg-background text-foreground">
      <header className="console-toolbar sticky top-0 z-30 min-w-0 border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-2 px-4 sm:px-8 lg:px-10">
          <Link to="/platform/overview" className="flex min-w-0 items-center gap-2 lg:hidden">
            <BrandMark size="h-8 w-8" />
            <span className="console-heading text-xs font-bold sm:text-sm">Meet to Manage</span>
          </Link>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-2.5 text-xs font-medium text-muted-foreground lg:flex">
            <Link to="/platform/overview" className="shrink-0 hover:text-primary">Platform administration</Link>
            {currentItem && <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span aria-current="page" className="truncate font-semibold text-foreground">{currentItem.label}</span>
            </>}
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <div role="radiogroup" aria-label="Console view" className="flex rounded-lg border border-border bg-muted/60 p-0.5 text-xs font-semibold">
            {(["simple", "advanced"] as const).map(v => <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              title={v === "simple" ? "Everyday pages: overview, tenants, billing and revenue" : "Every page, including plans, menus, SSO, operations and logs"}
              className={`rounded-md px-2 py-1.5 capitalize transition sm:px-3 ${view === v ? "bg-card text-foreground shadow-soft ring-1 ring-border" : "text-muted-foreground hover:text-foreground"}`}>{v}</button>)}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Tenant Admin profile menu" className="flex items-center gap-2 rounded-lg border border-border bg-card p-1 transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:gap-3 sm:pr-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-xs font-bold text-secondary-foreground">{initials}</span>
                <span className="hidden text-left sm:block"><span className="block text-sm font-semibold leading-tight">Tenant Admin</span><span className="block max-w-[190px] truncate text-xs text-muted-foreground">{email}</span></span>
                <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 overflow-y-auto">
              <DropdownMenuLabel>Tenant Admin profile</DropdownMenuLabel><DropdownMenuSeparator />
              {nav.flatMap(g => g.items).map(item => <DropdownMenuItem key={item.to} onClick={() => navigate(item.to)}><item.icon className="h-4 w-4" />{item.label}</DropdownMenuItem>)}
              <DropdownMenuSeparator /><DropdownMenuItem onClick={clearPlatformSession}><LogOut className="h-4 w-4" />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          </div>
        </div>
      </header>

        <aside className="console-sidebar min-w-0 px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:self-start lg:overflow-y-auto lg:py-0">
          <Link to="/platform/overview" className="mb-7 hidden h-20 items-center gap-3 border-b border-border px-2 lg:flex">
            <BrandMark size="h-9 w-9" />
            <span><span className="console-heading block text-sm font-bold">Meet to Manage</span><span className="block text-2xs font-medium text-muted-foreground">Platform administration</span></span>
          </Link>
          <nav aria-label="Administration" className="min-w-0 space-y-3 lg:space-y-7 lg:pb-6">
            {nav.map(group => <div key={group.title} className="min-w-0">
              <p className="mb-2 px-3 text-2xs font-medium text-muted-foreground">{group.title}</p>
              <ul className="flex w-full max-w-full gap-1 overflow-x-auto lg:block lg:space-y-0.5 lg:overflow-visible">
                {group.items.map(item => <li key={item.to} className="shrink-0">
                  <NavLink to={item.to} className={({ isActive }) => `relative flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${isActive ? "bg-secondary font-semibold text-secondary-foreground" : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                    {({ isActive }) => <>
                      {isActive && <span className="absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-primary" />}
                      <item.icon aria-hidden="true" className="h-4 w-4 shrink-0" />{item.label}
                    </>}
                  </NavLink>
                </li>)}
              </ul>
            </div>)}
          </nav>
        </aside>
        <main className="console-content mx-auto w-full min-w-0 max-w-[1600px] space-y-6 px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
          {advancedOnlyOpen && <p className="rounded-lg border border-border bg-muted/50 px-4 py-2.5 text-xs text-muted-foreground">
            This is an Advanced page. <button type="button" className="font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setView("advanced")}>Switch to Advanced</button> to keep it in the menu.
          </p>}
          {children}
        </main>
    </div>
  </SessionContext.Provider>;
}
