import { lazy, Suspense, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";
import { AppTabBar, appTabs } from "@/components/AppTabBar";
import { NotificationOptIn } from "@/components/NotificationOptIn";
import { PasskeyOptIn } from "@/components/PasskeyOptIn";
import { isStandalone } from "@/lib/pwa";
import { startAppHeartbeat } from "@/lib/appHeartbeat";
import { Topbar } from "@/components/Topbar";
import { AppTour } from "@/components/AppTour";
import { CommandPalette } from "@/components/CommandPalette";
import { ScreenshotGuard } from "@/lib/screenshotGuard";
import { FloatingNotes } from "@/components/FloatingNotes";
import { DoubtChatbot } from "@/components/DoubtChatbot";
import { ParentFeedbackPrompt } from "@/components/ParentFeedbackPrompt";
import { PageTransition } from "@/components/PageTransition";
import { NAV_BY_ROLE, type NavSection } from "@/lib/nav";
import { Bot, ShieldAlert, UserCog } from "lucide-react";
import { getDesktop } from "@/features/desktop/desktopBridge";
import { ROLE_META } from "@/lib/roles";
import { useSession } from "@/state/session";
import { accentForDarkMode, hexToHslTriple, pickAccentForegroundHsl } from "@/lib/utils";
import { useBrand } from "@/lib/branding";
import { apiEnabled } from "@/lib/api";
import { useLocation, useNavigate } from "react-router-dom";
import { setPlanLimitAction, toast } from "@/hooks/use-toast";
import { UsageNudge } from "@/components/UsageNudge";
import { getMyMenu, listMenuItems, MENU_CONFIGURATION_CHANGED_EVENT, MENU_CONFIGURATION_STORAGE_KEY, toNavSections, type ApiMenuItem } from "@/api/menus";
import { saasTenant } from "@/api/saas";
import { sessionTenantCode, tenantPath } from "@/lib/tenantPath";
import { PlanLockedScreen } from "@/components/PlanLockedScreen";
import { listSuspensions } from "@/api/billing";
import { getParentDashboard, type ApiParentDashboard } from "@/api/parentPortal";
import { useApiData } from "@/api/hooks";
import { AccountSuspendedScreen } from "@/components/AccountSuspendedScreen";
import { TimezoneMismatchBanner } from "@/components/TimezoneMismatchBanner";
import { SubscriptionBanner } from "@/components/SubscriptionBanner";
import type { Role } from "@/types";
import { getMitoConfiguration, type MitoConfiguration } from "@/api/mito";
import { getPublicSettings, type ApiSetting } from "@/api/settings";
import { isAcademyHealthPath, isOperatorOnlyPath } from "@/lib/operatorOnly";
import { isTenantAiPath, TENANT_AI_SETTING_KEY, TenantAiProvider } from "@/lib/tenantAi";

const AdminVoiceController = lazy(() => import("@/components/AdminVoiceController").then((module) => ({ default: module.AdminVoiceController })));

interface AppShellProps {
  role: Role;
  children: ReactNode;
}

const COLLAPSE_KEY = "trn.sidebarCollapsed";
const menuCacheKey = (role: Role) => `trn.menu:${sessionTenantCode() ?? tenantPath()}:${role}`;

/** The academy's menu from earlier in this browser session, if any. */
function cachedMenu(role: Role): NavSection[] | null {
  if (!apiEnabled()) return null;
  try {
    const raw = sessionStorage.getItem(menuCacheKey(role));
    return raw ? toNavSections(JSON.parse(raw) as ApiMenuItem[]) : null;
  } catch {
    return null;
  }
}
/** Per academy, so one browser tab signing into another academy never reuses its locks. */
const planLockKey = () => `trn.planLockedPages:${sessionTenantCode() ?? tenantPath()}`;

// Coordinator/Admission/Management/IT Admin aren't separate backend roles — they're
// display portals a Sub Admin's assigned preset (RoleDefinition.DefaultRoute) routes to.
// The account's real, login-issued role is always "subadmin". See the role-sync effect below.
const SUBADMIN_PRESET_PORTALS: Role[] = ["coordinator", "admission", "management", "itadmin", "executive"];

export function AppShell({ role, children }: AppShellProps) {
  const brand = useBrand();
  const { setRole, permissions, activeChildId } = useSession();
  // A class recording made in the browser that was cut off (crash, dead battery, closed window)
  // is saved from whatever had already uploaded, the next time a teacher or admin opens the app.
  useEffect(() => {
    if (!apiEnabled() || (role !== "teacher" && role !== "admin")) return;
    void import("@/features/classroom/recording/pendingUploads").then(async (m) => {
      if (m.listPendingRecordings().length === 0) return;
      const { browserRecordingRecoveryApi } = await import("@/api/sessions");
      const n = await m.recoverInterruptedRecordings(browserRecordingRecoveryApi);
      if (n > 0) toast({ variant: "success", title: n === 1 ? "Recovered an interrupted class recording" : `Recovered ${n} interrupted class recordings`, description: "It's saved under Recordings." });
    });
  }, [role]);
  // Counts the installed app for the academy's adoption figures (does nothing in a browser tab or a view-as tab).
  useEffect(() => startAppHeartbeat(), []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  });
  const meta = ROLE_META[role];
  const { data: mitoConfiguration } = useApiData<MitoConfiguration | null>(() => role === "parent" || role === "student" ? getMitoConfiguration() : Promise.resolve(null), null, null);
  const { data: tenantSettings } = useApiData<ApiSetting[] | null>(() => apiEnabled() ? getPublicSettings() : Promise.resolve([]), null, null);
  // AI is the platform operator's call: the tenant's AI switch (served as "ai.enabled"), or a plan or
  // tenant monthly AI token limit of 0.
  const { data: aiAllowance } = useApiData<{ limit: number | null } | null>(() => apiEnabled() && role === "admin" ? saasTenant.aiUsage().catch(() => null) : Promise.resolve(null), null, null);
  const aiBlockedByPlatform = aiAllowance?.limit === 0;
  const tenantAiEnabled = !aiBlockedByPlatform && tenantSettings?.find((item) => item.key === TENANT_AI_SETTING_KEY)?.value !== "false";

  // DB-maintained, role-permission-filtered sidebar: /api/menus/mine returns the
  // signed-in user's portal items minus any their assigned role can't view. The
  // static NAV_BY_ROLE stays as the demo-mode / loading / error fallback.
  //
  // MenuItem rows are static (no live count column), so a nav badge like Fee
  // Suspension's "accounts needing attention" number — a static "2" in the demo
  // mock — has to be patched on after the fact. Fetched alongside the menu itself
  // (not a separate effect keyed off apiSections) so patching it can never retrigger
  // its own effect and loop.
  // Seeded from this session's last menu (per academy and portal), so the sidebar shows the
  // academy's real menu at once instead of briefly flashing the full built-in list, which on a
  // Free plan includes locked pages and, for every academy, operator-only Server Monitoring.
  const [apiSections, setApiSections] = useState<NavSection[] | null>(() => cachedMenu(role));
  const [menuFailed, setMenuFailed] = useState(false);
  // The complete portal catalog (including inactive rows) is also the academy-wide
  // feature-access policy. The sidebar uses only active rows; this full list prevents
  // a disabled feature from being reopened through a bookmark or typed URL.
  const [configuredMenus, setConfiguredMenus] = useState<ApiMenuItem[]>([]);

  // Admin pages whose module the academy's plan switches off (path -> label), so opening
  // one directly shows an upgrade screen instead of a page full of permission errors.
  const location = useLocation();
  const navigate = useNavigate();
  // Plan-limit errors anywhere in the admin portal get a "See plans" button (see hooks/use-toast.ts).
  useEffect(() => {
    if (role !== "admin") return;
    setPlanLimitAction({ label: "See plans", onClick: () => navigate("/admin/subscription") });
    return () => setPlanLimitAction(null);
  }, [role, navigate]);
  // The fullest metered limit at 80%+ (e.g. 3 of 3 staff), shown as an upgrade nudge.
  const [usageNudge, setUsageNudge] = useState<{ label: string; used: number; limit: number; unit: string; planName: string } | null>(null);
  // Remembered for the browser tab, so after the first check a locked page shows the upgrade
  // screen straight away instead of first firing its (refused) data requests.
  const [planLocked, setPlanLocked] = useState<Map<string, string>>(() => {
    try {
      const cached = role === "admin" ? sessionStorage.getItem(planLockKey()) : null;
      return new Map(cached ? (JSON.parse(cached) as [string, string][]) : []);
    } catch {
      return new Map();
    }
  });
  useEffect(() => {
    if (!apiEnabled() || role !== "admin") return;
    let cancelled = false;
    Promise.all([listMenuItems("admin"), saasTenant.status()])
      .then(([items, status]) => {
        if (cancelled) return;
        const off = new Set(status.managed ? (status.modules ?? []).filter((m) => !m.enabled).map((m) => m.key.replace(/^module_/, "")) : []);
        // Enrollment Review stays on every plan (mirrors EntitlementKeys.IsAnyPlanMenuPath on the API).
        const entries = items
          .filter((i) => i.requiredModule && off.has(i.requiredModule) && !i.path.toLowerCase().endsWith("/enrollments"))
          .map((i): [string, string] => [i.path, i.label]);
        setPlanLocked(new Map(entries));
        const fullest = status.managed
          ? (status.limits ?? []).filter((l) => l.limit > 0 && l.used / l.limit >= (status.usageWarningPercent ?? 80) / 100).sort((a, b) => b.used / b.limit - a.used / a.limit)[0]
          : undefined;
        setUsageNudge(fullest ? { label: fullest.label, used: fullest.used, limit: fullest.limit, unit: fullest.unit, planName: status.planName ?? "current" } : null);
        try { sessionStorage.setItem(planLockKey(), JSON.stringify(entries)); } catch { /* storage blocked: just no cache */ }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  // Re-checked on each session refresh (permissions change), so an upgrade or downgrade shows
  // without a full reload instead of the remembered locks going stale.
  }, [role, permissions]);
  const lockedLabel = planLocked.get(location.pathname.replace(/\/+$/, "") || "/");
  const currentPath = location.pathname.replace(/\/+$/, "") || "/";
  const matchedFeature = configuredMenus
    .filter((item) => currentPath === item.path || currentPath.startsWith(`${item.path.replace(/\/+$/, "")}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  // Settings must remain reachable so an Admin can turn a feature back on. Portal
  // dashboards are likewise the safe landing point when a bookmarked feature is off.
  const protectedRecoveryPath = currentPath === `/${role}` || currentPath === "/admin/settings";
  const disabledFeature = !protectedRecoveryPath && matchedFeature?.isActive === false ? matchedFeature : null;

  function fetchMenu(onCancelled: () => boolean) {
    // The badge count is optional: on a plan without Finance it's refused (403), and that
    // must not throw away the menu itself and fall back to the full static list.
    return Promise.all([getMyMenu(), role === "admin" ? listSuspensions("Active").catch(() => null) : Promise.resolve(null)])
      .then(([items, activeSuspensions]) => {
        if (onCancelled() || items.length === 0) return;
        const sections = toNavSections(items);
        if (activeSuspensions && activeSuspensions.length > 0) {
          for (const section of sections) {
            for (const item of section.items) {
              if (item.to === "/admin/fee-suspension") item.badge = String(activeSuspensions.length);
            }
          }
        }
        setApiSections(sections);
        setMenuFailed(false);
        try { sessionStorage.setItem(menuCacheKey(role), JSON.stringify(items)); } catch { /* storage blocked: no cache */ }
      })
      .catch(() => {
        // Keep whatever loaded last; with nothing loaded yet, fall back to the built-in list.
        setMenuFailed(true);
      });
  }

  useEffect(() => {
    if (!apiEnabled()) return;
    let cancelled = false;
    let queuedRefresh: number | undefined;
    const refresh = () => {
      void listMenuItems(role)
        .then((items) => { if (!cancelled) setConfiguredMenus(items); })
        .catch(() => { /* keep the last known policy during a temporary outage */ });
      void fetchMenu(() => cancelled);
    };
    const queueRefresh = () => {
      window.clearTimeout(queuedRefresh);
      queuedRefresh = window.setTimeout(refresh, 100);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === MENU_CONFIGURATION_STORAGE_KEY) queueRefresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") queueRefresh();
    };

    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener(MENU_CONFIGURATION_CHANGED_EVENT, queueRefresh);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(queuedRefresh);
      window.clearInterval(timer);
      window.removeEventListener(MENU_CONFIGURATION_CHANGED_EVENT, queueRefresh);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, permissions]);

  useEffect(() => {
    setApiSections(cachedMenu(role));
    if (!apiEnabled()) return;
    let cancelled = false;
    void fetchMenu(() => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Re-fetches whenever the session's permission claims change (SessionProvider refreshes
  // these — and the token they're read from server-side — every few minutes and right after
  // login/reload) so a just-approved access request's new menu items show up without the
  // user having to log out and back in. Deliberately doesn't reset apiSections to null first
  // like the role-keyed effect above — this fires often on an unchanged grant, and resetting
  // would flash the static fallback nav on every poll instead of only actually-changed ones.
  useEffect(() => {
    if (!apiEnabled()) return;
    let cancelled = false;
    void fetchMenu(() => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissions]);

  useEffect(() => {
    // The Student View reuses AppShell purely for its themed "preview" shell —
    // there is no separate Student login, the signed-in account is always a
    // Parent. Syncing role here would overwrite the real session role and break
    // anything gated on it (e.g. the parent's-children fetch in SessionProvider).
    //
    // Same reasoning for the three Sub Admin preset portals: Login already wrote the
    // correct, real "subadmin" role from the backend before ever navigating here, and
    // RequireAuth separately admits a subadmin into e.g. /coordinator via homePath's
    // portal, not session.role. Overwriting it to "coordinator"/"admission"/"management"
    // here used to permanently strand these accounts — their own genuinely subadmin-
    // scoped screens (My Permissions, Integrations, Audit Log) gate on role="subadmin"
    // and nothing ever wrote that value back for the rest of the session.
    if (role === "student" || SUBADMIN_PRESET_PORTALS.includes(role)) return;
    setRole(role);
  }, [role, setRole]);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  // Fee suspension is scoped per child (FeeSuspension.ChildId), not the whole account — a
  // sibling with fees current keeps full access even while another child on the same account
  // is suspended. Blocks the ENTIRE shell only in the two cases where nothing on it would be
  // reachable anyway: role="student" (the "preview my child's view" reuse of this shell,
  // always scoped to exactly one child — activeChildId) when THAT child specifically is
  // suspended, or role="parent" when EVERY child on the account is suspended
  // (allChildrenSuspended) — a parent with even one unaffected child instead sees the normal
  // dashboard with that child's restriction shown per-card (ParentDashboard.tsx), not a
  // blanket lockout of siblings who have nothing to do with the unpaid invoice. Skipped for
  // every other role — the flags would just be meaningless for a non-Parent account.
  const isParentAccount = role === "parent" || role === "student";
  const { data: dashboard, reload: recheckSuspension } = useApiData<ApiParentDashboard | null>(
    () => (isParentAccount ? getParentDashboard() : Promise.resolve(null)),
    null
  );
  const blockedChild = role === "student" ? dashboard?.children.find((c) => c.childId === activeChildId) : undefined;
  const shellBlocked = role === "student" ? !!blockedChild?.isSuspended : role === "parent" ? !!dashboard?.allChildrenSuspended : false;

  const primaryHsl = brand.primaryHsl ?? hexToHslTriple(meta.hex);
  const primaryHex = brand.primaryHex ?? meta.hex;
  const accentStyle: CSSProperties = {
    // Academy branding owns shared actions and focus states. The role colour remains on
    // the sidebar badge/active marker, so portals retain their identity without silently
    // overriding the colour selected in Settings.
    "--primary": primaryHsl,
    "--ring": primaryHsl,
    // Pick light or dark button text from the actual academy color, keeping custom
    // palettes readable instead of assuming every chosen primary works with white.
    "--primary-foreground": pickAccentForegroundHsl(primaryHex),
    // Dark mode swaps in a lighter shade with dark text (applied by .dark .portal-accent in index.css).
    "--primary-on-dark": hexToHslTriple(accentForDarkMode(primaryHex)),
  } as CSSProperties;

  // With a live API, the built-in list is only a fallback for a menu that failed to load (not
  // a placeholder while it loads), so a page the academy cannot use is never offered.
  const navSections: NavSection[] = (apiSections ?? (!apiEnabled() || menuFailed ? NAV_BY_ROLE[role] : [])).map(section => ({ ...section, items: section.items.map(item => apiEnabled() && isAcademyHealthPath(item.to) ? { ...item, label: "Academy health" } : item).filter(item => (mitoConfiguration?.enabled !== false || !item.to.endsWith("/mito")) && (tenantAiEnabled || !isTenantAiPath(item.to)) && !(apiEnabled() && isOperatorOnlyPath(item.to))) })).filter(section => section.items.length > 0);

  // Desktop app only (window.desktop comes from the Electron preload): AI workspace + Claude account.
  // Admin portal only, since the shell syncs the session role from this prop.
  if (role === "admin" && getDesktop() && tenantAiEnabled) {
    navSections.push({
      title: "Desktop app",
      items: [
        { label: "AI Workspace", to: "/desktop/ai-workspace", icon: Bot, iconClass: "text-violet-600 dark:text-violet-400" },
        { label: "Claude Account", to: "/desktop/claude", icon: UserCog, iconClass: "text-orange-600 dark:text-orange-400" },
      ],
    });
  }

  if (apiEnabled() && isParentAccount && shellBlocked) {
    return <AccountSuspendedScreen childId={blockedChild?.childId} onRecheck={recheckSuspension} />;
  }

  const tabs = isStandalone() ? appTabs(role, navSections) : [];

  return (
    <TenantAiProvider enabled={tenantAiEnabled}><div className="portal-accent flex min-h-dvh bg-background" style={accentStyle}>
      {/* Visually hidden until focused — first tab stop on every page, so a keyboard user
          doesn't have to tab through the entire sidebar (10-20+ links) on every navigation
          just to reach the page content. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-pop"
      >
        Skip to content
      </a>
      <CommandPalette sections={navSections} />
      <Sidebar
        sections={navSections}
        roleLabel={meta.label}
        roleHex={meta.hex}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        hideSearchOnDesktop
      />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setMobileOpen(true)} title={meta.label} sections={navSections} />
        {/* tabIndex={-1}: without it the browser scrolls the skip link's target into view
            but doesn't move keyboard focus there (falls back to <body>) — confirmed by
            actually pressing Tab then Enter on the skip link and checking
            document.activeElement. -1 keeps it out of the normal tab order (only reachable
            via the skip link itself) while still being a valid focus target. */}
        <main
          id="main-content"
          tabIndex={-1}
          className={`min-w-0 flex-1 overflow-x-hidden px-4 pt-5 sm:px-6 sm:pt-6 lg:px-8 focus:outline-none ${tabs.length > 0 ? "pb-28 lg:pb-16" : "pb-16"}`}
        >
          <NotificationOptIn />
          <PasskeyOptIn />
          <TimezoneMismatchBanner />
          {role === "admin" && <SubscriptionBanner />}
          {role === "admin" && usageNudge && !lockedLabel && <UsageNudge nudge={usageNudge} onUpgrade={() => navigate("/admin/subscription")} />}
          {disabledFeature ? <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center shadow-card"><ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-bold">{disabledFeature.label} is disabled</h1><p className="mt-2 text-sm text-muted-foreground">{disabledFeature.disabledMessage || `Your academy has switched off this feature for the ${role} portal. Contact your academy administrator for access.`}</p><button type="button" className="mt-4 text-sm font-medium text-primary hover:underline" onClick={() => navigate(`/${role}`)}>Back to dashboard</button></div> : apiEnabled() && isOperatorOnlyPath(location.pathname) ? <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center shadow-card"><ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-bold">Server Monitoring isn't available for your academy</h1><p className="mt-2 text-sm text-muted-foreground">Infrastructure monitoring is run by the Meet to Manage service team for every academy, so there's nothing for you to manage here. Live classes, sessions and recordings are in the other menus.</p><button type="button" className="mt-4 text-sm font-medium text-primary hover:underline" onClick={() => navigate(`/${role}`)}>Back to dashboard</button></div> : !tenantAiEnabled && isTenantAiPath(location.pathname) ? <div className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center shadow-card"><Bot className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-bold">AI is disabled for this academy</h1><p className="mt-2 text-sm text-muted-foreground">AI features are turned off for this academy. All standard portal tools remain available.</p></div> : lockedLabel ? <PlanLockedScreen label={lockedLabel} /> : <PageTransition>{children}</PageTransition>}
        </main>
      </div>
      {tabs.length > 0 && <AppTabBar tabs={tabs} onMore={() => setMobileOpen(true)} />}
      <AppTour
        role={role}
        roleLabel={meta.label}
        sections={navSections}
        onPrepare={() => { setCollapsed(false); setMobileOpen(true); }}
        onFinish={() => setMobileOpen(false)}
      />
      <ScreenshotGuard />
      <FloatingNotes role={role} />
      {tenantAiEnabled && <DoubtChatbot role={role} />}
      {tenantAiEnabled && role === "admin" && <Suspense fallback={null}><AdminVoiceController /></Suspense>}
      {role === "parent" && <ParentFeedbackPrompt />}
    </div></TenantAiProvider>
  );
}
