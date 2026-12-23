import { useEffect, useState, type CSSProperties } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation, useNavigate, Navigate, Link } from "react-router-dom";
import { LoginFeatureSlider } from "./LoginFeatureSlider";
import { ArrowRight, Clock3, Eye, EyeOff, Fingerprint, KeyRound, Loader2, Lock, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { ROLE_META } from "@/lib/roles";
import { useSession } from "@/state/session";
import { loadBrandingFromApi, useBrand } from "@/lib/branding";
import { useLightBrandScope } from "@/lib/theme";
import { apiEnabled, getAccessToken, setAccessToken, userMessage } from "@/lib/api";
import { getRemember, setRemember } from "@/lib/authStorage";
import { completeTwoFactorLogin, login } from "@/api/auth";
import { forgetPasskey, loginWithPasskey, passkeyEmail, passkeysSupported } from "@/api/passkey";
import type { LoginResponse } from "@/api/types";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toFrontendRole } from "@/api/types";
import { cn, safeInternalPath } from "@/lib/utils";
import { isTenantPortal, takeDiscoveredEmail } from "@/lib/tenantDiscovery";
import { setSessionTenant } from "@/lib/tenantPath";
import { trackMarketingEvent } from "@/lib/analytics";
import type { Role } from "@/types";


// The role picker above the form: it fills in that role's demo account, so a visitor can try the platform in one click.
const ROLE_TABS: { role: Role; label: string }[] = [
  { role: "admin", label: "Admin" },
  { role: "teacher", label: "Teacher" },
  { role: "parent", label: "Parent" },
  { role: "subadmin", label: "Staff" },
];

/** Short names for the demo list, so none truncate in a two-column grid. */
const DEMO_LABEL: Partial<Record<Role, string>> = { subadmin: "Staff" };

const PIN_LENGTH = 4;
// Scoped to this page only (not the global `font-display` mapping, which stays Inter
// everywhere else) — a warmer, rounder headline face for the two big greeting moments.

interface DemoAccount {
  role: Role;
  email: string;
  pin: string;
  /** Overrides the backend's own `defaultRoute` for this entry. Used only for
   *  "student": there's no separate Student account on the backend (students are
   *  UserRole.Parent's children, not their own login — see UserRole.cs) so this entry
   *  signs in with the Parent account's own credentials and jumps straight to
   *  /student, a route RequireAuth already allows for role "parent". */
  homePathOverride?: string;
}

// One real login per portal role — actual accounts created in the production
// database via Admin → Users, so this list works on the live, API-backed login page,
// not just demo mode. Coordinator/Management are Sub Admin accounts with that
// permission preset applied (there's no separate UserRole for them; see
// SystemRoleSeeds in DatabaseInitializer.cs).
const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: "admin", email: "admin@meettomanage.cloud", pin: "1234" },
  { role: "teacher", email: "teacher@meettomanage.cloud", pin: "1268" },
  { role: "parent", email: "parent@meettomanage.cloud", pin: "6998" },
  { role: "subadmin", email: "subadmin@meettomanage.cloud", pin: "4892" },
  { role: "admission", email: "admission@meettomanage.cloud", pin: "1933" },
  { role: "coordinator", email: "coordinator@meettomanage.cloud", pin: "0887" },
  { role: "management", email: "management@meettomanage.cloud", pin: "6032" },
  { role: "student", email: "parent@meettomanage.cloud", pin: "6998", homePathOverride: "/student" },
];

/**
 * mode "login" (/login, /t/<code>/login): the real sign-in form only.
 * mode "demo" (/demo-login): one-click demo accounts, kept apart so customers never see them on their sign-in page.
 */
export default function Login({ mode = "login" }: { mode?: "login" | "demo" }) {
  useLightBrandScope();
  const demo = mode === "demo";
  const brand = useBrand();
  const tenantPortal = isTenantPortal();
  const [discoveredEmail] = useState(() => isTenantPortal() ? takeDiscoveredEmail() : "");
  const [role, setRole] = useState<Role>("admin");
  const [email, setEmail] = useState(apiEnabled() ? discoveredEmail : "admin@meettomanage.cloud");
  const [pin, setPin] = useState(apiEnabled() ? "" : "1234");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Set after a correct PIN on an account with two-step sign-in; holds what's needed to finish signing in.
  const [twoFactor, setTwoFactor] = useState<{ challenge: string; tenantCode: string | null; homeOverride?: string } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorMode, setTwoFactorMode] = useState<"authenticator" | "recovery">("authenticator");
  const [codeSecondsLeft, setCodeSecondsLeft] = useState(30 - (Math.floor(Date.now() / 1000) % 30));
  const [rememberMe, setRememberMe] = useState(getRemember());
  const {
    role: sessionRole,
    homePath: sessionHomePath,
    setRole: setSessionRole,
    setUserName,
    setPermissions,
    setHomePath,
    setTimeZoneId,
  } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  // Where RequireAuth bounced the visitor from, so login lands them back there.
  // Their portal home stays the fallback; a cross-role path re-bounces harmlessly.
  // Sanitised because both this and the API's defaultRoute are navigate() targets:
  // an off-origin value would turn a successful sign-in into an external redirect.
  const from = safeInternalPath((location.state as { from?: { pathname?: string } } | null)?.from?.pathname);

  useEffect(() => {
    if (!twoFactor || twoFactorMode !== "authenticator") return;
    const update = () => setCodeSecondsLeft(30 - (Math.floor(Date.now() / 1000) % 30));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [twoFactor, twoFactorMode]);

  // Mirrors RequireAuth's own check: a visitor who's already signed in (valid
  // session role, and a real API token when a backend is configured) shouldn't
  // see the login form again just because they hit /login directly — back
  // button, a stale bookmark, or the portal-select "back to portals" bounce in
  // production. Send them straight to where they already are.
  if (sessionRole && (!apiEnabled() || getAccessToken())) {
    return <Navigate to={sessionHomePath ?? ROLE_META[sessionRole].homePath} replace />;
  }

  // Demo mode has no real credential check, so a typed email that matches one of the
  // listed demo accounts picks its role; otherwise fall back to whichever role was
  // last selected from the list (defaults to admin).
  function resolveDemoRole(): Role {
    const matched = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());
    return matched?.role ?? role;
  }

  function enterDemoAs(demoRole: Role, homeOverride?: string) {
    const homePath = homeOverride ?? ROLE_META[demoRole].homePath;
    setSessionRole(demoRole);
    setHomePath(homePath);
    navigate(from ?? homePath);
  }

  // Shared by the form's own Sign In button and the demo-account list: calls the
  // real API and lands on homeOverride when given (the "student" entry needs this —
  // see DemoAccount.homePathOverride), otherwise the backend's own defaultRoute.
  async function performApiLogin(loginEmail: string, loginPin: string, homeOverride?: string) {
    setSubmitting(true);
    try {
      const response = await login(loginEmail, loginPin);
      if (response.requiresTwoFactor && response.twoFactorChallenge) {
        // A shared /login request is resolved to an academy from the identifier. Persist that
        // verified tenant before the second step so apiFetch sends the challenge to
        // /t/{tenantCode}/api/auth/login/two-factor instead of the unscoped endpoint.
        setSessionTenant(response.tenantCode ?? null);
        setTwoFactorCode("");
        setTwoFactorMode("authenticator");
        setTwoFactor({ challenge: response.twoFactorChallenge, tenantCode: response.tenantCode ?? null, homeOverride });
        return;
      }
      await finishLogin(response, homeOverride);
    } catch (err) {
      // Shown as a popup so it can't be missed (and doesn't push the form around on a one-screen page).
      toast({ variant: "error", title: "Sign in failed", description: userMessage(err, "Sign in failed. Please try again.") });
      // A wrong PIN otherwise just sat there — the visitor had to clear it themselves before
      // retyping. Clear and refocus so retrying is just "type the PIN again."
      setPin("");
      document.getElementById("pin")?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  async function signInWithPasskey() {
    const savedEmail = passkeyEmail();
    if (!savedEmail || submitting) return;
    setSubmitting(true);
    try {
      const response = await loginWithPasskey(savedEmail);
      if (response.requiresTwoFactor && response.twoFactorChallenge) {
        setSessionTenant(response.tenantCode ?? null);
        setTwoFactorCode("");
        setTwoFactorMode("authenticator");
        setTwoFactor({ challenge: response.twoFactorChallenge, tenantCode: response.tenantCode ?? null });
        return;
      }
      await finishLogin(response);
    } catch (err) {
      const message = userMessage(err, "Sign in with your PIN instead.");
      // The server retired this passkey (for example the PIN changed): stop offering it.
      if (/no longer set up/i.test(message)) forgetPasskey();
      toast({ variant: "error", title: "Fingerprint sign-in didn't work", description: message });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    if (!twoFactor) return;
    const validCode = twoFactorMode === "authenticator"
      ? /^\d{6}$/.test(twoFactorCode)
      : /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(twoFactorCode);
    if (!validCode || submitting) return;
    setSubmitting(true);
    try {
      const response = await completeTwoFactorLogin(twoFactor.challenge, twoFactorCode);
      setTwoFactor(null);
      await finishLogin(response, twoFactor.homeOverride);
    } catch (err) {
      toast({ variant: "error", title: "Code not accepted", description: userMessage(err, "Please try again.") });
      setTwoFactorCode("");
      // An expired challenge can't be retried; send them back to the PIN.
      if (err instanceof Error && /expired|Too many/i.test(err.message)) {
        setTwoFactor(null);
        setSessionTenant(null);
        setPin("");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function finishLogin(response: LoginResponse, homeOverride?: string) {
    const frontendRole = toFrontendRole(response.user.role);
    // The marketing team signs in only through its own console login, never this
    // academy-facing one — drop the token it was just issued instead of letting it in.
    if (frontendRole === "marketing") {
      setAccessToken(null);
      throw new Error("Sign in failed. Please check your email and PIN.");
    }
    // Persist the resolved organisation for every login, including /t/<code>.
    // Besides prefixing calls made from the single /login URL, this lets startup
    // reject a remembered tenant-A session opened under tenant B's portal.
    setSessionTenant(response.tenantCode ?? null);
    // /login has no tenant in its URL. Reload now that the resolved tenant code is
    // known so the first portal render already has the academy logo and colours.
    await loadBrandingFromApi();
    const homePath = homeOverride ?? safeInternalPath(response.defaultRoute) ?? ROLE_META[frontendRole].homePath;
    setSessionRole(frontendRole);
    setUserName(response.user.fullName);
    setPermissions(response.permissions);
    setHomePath(homePath);
    setTimeZoneId(response.user.timeZoneId);
    navigate(from ?? homePath);
  }

  // Clicking a listed account fills the form (for visual feedback / consistency with
  // the Sign In button) and signs straight in as that role — via the real API when
  // one's configured, or the mock demo-mode path otherwise.
  function handleDemoAccountClick(account: DemoAccount) {
    setEmail(account.email);
    setPin(account.pin);
    setRole(account.role);
    setRemember(rememberMe);
    // Shows on the marketing console which demo roles visitors try.
    trackMarketingEvent("demo_login_clicked", "/demo-login", `demo-login:${account.role}`);

    if (!apiEnabled()) {
      enterDemoAs(account.role, account.homePathOverride);
      return;
    }
    void performApiLogin(account.email, account.pin, account.homePathOverride);
  }

  function pickRole(next: Role) {
    const account = DEMO_ACCOUNTS.find((x) => x.role === next);
    setRole(next);
    if (account) {
      setEmail(account.email);
      setPin(account.pin);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Decided before any session state is written, so setRole/setUserName/etc.
    // below (and setAccessToken inside login()) all land in the right store.
    setRemember(rememberMe);

    // Demo mode: no backend configured, enter as the role implied by the typed email
    if (!apiEnabled()) {
      enterDemoAs(resolveDemoRole());
      return;
    }

    await performApiLogin(email, pin);
  }

  return (
    <main className="theme-light-scope relative isolate h-dvh overflow-hidden bg-[#FBFAF8] xl:grid xl:grid-cols-[minmax(0,1.05fr)_minmax(480px,0.95fr)]">
      <Helmet><meta name="robots" content="noindex, follow" /></Helmet>
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-[#FFD9BC]/55 blur-3xl xl:hidden" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-20 -z-10 h-72 w-72 rounded-full bg-[#FFE8D5] blur-3xl xl:hidden" />
      {/* Left: the institute photo under a light warm wash, with a no-commitment card at the bottom. */}
      <div className="relative hidden overflow-hidden xl:block">
        <LoginFeatureSlider />
      </div>

      {/* Right: the sign-in card. The whole page is one screen tall; only the demo list may scroll inside itself. */}
      <div className="relative flex h-full min-h-0 items-center justify-center overflow-hidden p-4 sm:p-8 xl:p-12 2xl:p-16">
        <div aria-hidden="true" className="pointer-events-none absolute right-[-12rem] top-[-10rem] -z-10 h-[34rem] w-[34rem] rounded-full bg-[#FFE8D7]/65 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute bottom-[-14rem] left-[-10rem] -z-10 h-[30rem] w-[30rem] rounded-full bg-[#FFF0E5] blur-3xl" />
        <div className="animate-fade-in flex max-h-full min-h-0 w-full max-w-[480px] flex-col overflow-hidden rounded-[28px] border border-[#E9E3DC] bg-white p-5 shadow-[0_28px_70px_-38px_rgba(36,25,16,0.35)] sm:p-8 [@media(max-height:680px)]:rounded-[22px] [@media(max-height:680px)]:p-4">
          <div className="flex flex-col items-center text-center">
            {tenantPortal ? (
              // An academy's own sign-in page (/t/<code>/login) keeps that academy's logo.
              <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white shadow-pop ring-1 ring-[#EFE3D7] [@media(max-height:760px)]:h-11 [@media(max-height:760px)]:w-11`}>
                <img src={brand.logoUrl ?? "/logo-icon-128.webp"} alt={brand.name} className={`h-9 w-9 object-contain [@media(max-height:760px)]:h-7 [@media(max-height:760px)]:w-7`} />
              </div>
            ) : (
              // The shared /login and /demo-login pages always show the Meet to Manage mark, never an uploaded platform logo.
              <img src="/logo-full.webp" alt="Meet to Manage" width={420} height={150} className="h-14 w-auto object-contain mix-blend-multiply [@media(max-height:760px)]:h-11 [@media(max-height:620px)]:h-9" />
            )}
            <h1 className={`font-display mt-3 text-[2rem] font-extrabold tracking-[-0.035em] text-[#171412] [@media(max-height:760px)]:mt-1.5 [@media(max-height:760px)]:text-2xl`}>{demo ? "Explore the live demo" : "Welcome back"}</h1>
            <p className={`mt-1.5 text-sm text-[#6B625C] [@media(max-height:760px)]:hidden`}>{demo ? "Choose a role and step into a sample academy." : "Enter your details to access your academy workspace."}</p>
            {!demo && <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#FFF5ED] px-3 py-1 text-[11px] font-semibold text-[#9A3412] ring-1 ring-[#F2DED0] [@media(max-height:760px)]:hidden"><ShieldCheck className="h-3.5 w-3.5" /> Secure, role-based access</span>}
          </div>

          {demo ? (
            <div className="mt-4 flex min-h-0 flex-1 flex-col gap-2 rounded-2xl bg-[#FFF6EE] p-3">
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#C2410C]"><Sparkles className="h-4 w-4" /> Choose a demo account</p>
              <div className="grid min-h-[64px] flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin]">
                {DEMO_ACCOUNTS.map((account) => {
                  const meta = ROLE_META[account.role];
                  return (
                    <button
                      key={account.role}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDemoAccountClick(account)}
                      className={cn("flex min-w-0 items-center gap-2 !rounded-xl bg-white px-2 py-3 text-start shadow-sm ring-1 ring-[#F6E3D3] transition-colors hover:ring-[#F97316] disabled:pointer-events-none disabled:opacity-50 sm:gap-2.5 sm:px-2.5", submitting && role === account.role && "relative z-10 ring-2 ring-[#F97316]")}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFEBDD] text-[#C2410C] sm:h-9 sm:w-9">
                        {role === account.role && submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <meta.icon className="h-4 w-4" />}
                      </span>
                      {/* No truncation: "Coordinator"/"Management" were cut to "Coor…" on phones. The arrow is dropped there to make room. */}
                      <span className="min-w-0 flex-1 break-words text-[13px] font-bold leading-tight text-[#1C1917] sm:text-sm">{DEMO_LABEL[account.role] ?? meta.shortLabel}</span>
                      <ArrowRight className="hidden h-4 w-4 shrink-0 text-[#C2410C] sm:block" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (<>

          {!apiEnabled() && <div role="tablist" aria-label="Sign in as" className={`mt-4 grid grid-cols-4 gap-1 rounded-2xl bg-[#FFF3EA] p-1 [@media(max-height:760px)]:mt-2.5`}>
            {ROLE_TABS.map((t) => {
              const Icon = ROLE_META[t.role].icon;
              const on = role === t.role;
              return (
                <button
                  key={t.role}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => pickRole(t.role)}
                  className={cn("flex items-center justify-center gap-1.5 !rounded-xl px-1 py-2.5 text-[13px] font-semibold transition-colors", on ? "bg-[#C2410C] text-white shadow-md" : "text-[#44403C] hover:bg-white/70")}
                >
                  <Icon className="hidden h-4 w-4 shrink-0 sm:block" /> {t.label}
                </button>
              );
            })}
          </div>}

          <form onSubmit={handleSubmit} className={`mt-6 flex min-h-0 flex-1 flex-col gap-4 [@media(max-height:760px)]:mt-3 [@media(max-height:760px)]:gap-2.5 [@media(max-height:620px)]:mt-2`}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email" className="text-sm font-semibold text-[#1C1917]">Email or Mobile Number</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#44403C]" />
                <Input id="email" type="text" inputMode="email" autoComplete="username" placeholder="Email address or mobile number" value={email} onChange={(e) => setEmail(e.target.value)} className="h-[52px] !rounded-xl border-[#DDD5CE] bg-white ps-11 text-sm shadow-sm transition-shadow hover:border-[#CDBBAE] focus-visible:border-[#EA580C] focus-visible:ring-[#EA580C]/20 [@media(max-height:620px)]:h-10" required />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pin" className="text-sm font-semibold text-[#1C1917]">PIN</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#44403C]" />
                <input
                  id="pin"
                  // type="text" (not "password") so inputMode="numeric" reliably brings up the numeric keypad on mobile; masked via -webkit-text-security instead.
                  type="text"
                  inputMode="numeric"
                  pattern="\d*"
                  maxLength={PIN_LENGTH}
                  autoComplete="current-password"
                  placeholder="Enter your PIN"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
                  required
                  style={{ WebkitTextSecurity: showPin ? "none" : "disc" } as CSSProperties}
                  className="h-[52px] w-full rounded-xl border border-[#DDD5CE] bg-white ps-11 pe-11 text-sm tracking-[0.3em] shadow-sm ring-offset-background transition-all placeholder:tracking-normal placeholder:text-muted-foreground hover:border-[#CDBBAE] focus-visible:border-[#EA580C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/20 [@media(max-height:620px)]:h-10"
                />
                <button type="button" onClick={() => setShowPin((v) => !v)} aria-label={showPin ? "Hide PIN" : "Show PIN"} className="absolute end-3.5 top-1/2 -translate-y-1/2 rounded text-[#6B6560] transition-colors hover:text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {showPin ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm font-medium text-[#1C1917]">
                <Checkbox id="login-remember-me" aria-label="Remember me" checked={rememberMe} onCheckedChange={(v) => setRememberMe(v === true)} />
                Remember me
              </label>
              <Link to="/forgot-pin" className="text-sm font-semibold text-[#C2410C] hover:underline">Forgot your PIN?</Link>
            </div>

            <Button type="submit" size="lg" disabled={submitting} className="h-[52px] w-full !rounded-xl !bg-[#D94A0B] text-base !font-bold !text-white shadow-[0_14px_30px_-14px_rgba(194,65,12,0.7)] transition-all hover:-translate-y-0.5 hover:!bg-[#B83B08] hover:shadow-[0_18px_34px_-14px_rgba(194,65,12,0.7)] focus-visible:ring-[#EA580C] [@media(max-height:620px)]:h-10">
              {submitting ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Signing in…</>
              ) : apiEnabled() ? (
                <>Sign In <ArrowRight className="h-4 w-4" /></>
              ) : (
                <>Sign in to {ROLE_META[role].shortLabel}<ArrowRight className="h-4 w-4" /></>
              )}
            </Button>

            {passkeysSupported() && passkeyEmail() && (
              <Button type="button" variant="outline" size="lg" disabled={submitting} onClick={() => void signInWithPasskey()} className="h-12 w-full !rounded-xl !border-[#C2410C] !bg-white text-base !text-[#C2410C]">
                <Fingerprint className="h-5 w-5" /> Use fingerprint or face
              </Button>
            )}

          </form>
          <Dialog open={!!twoFactor} onOpenChange={(open) => { if (!open) { setTwoFactor(null); setTwoFactorCode(""); setSessionTenant(null); } }}>
            <DialogContent className="max-w-md overflow-hidden p-0">
              <form onSubmit={submitTwoFactor} className="flex flex-col gap-4">
                <div className="border-b bg-gradient-to-br from-[#FFF3EA] to-white px-6 py-5"><DialogHeader><span className="mb-2 grid h-11 w-11 place-items-center rounded-2xl bg-[#C2410C] text-white shadow-lg shadow-orange-900/20"><ShieldCheck className="h-5 w-5" /></span><DialogTitle>Verify it’s you</DialogTitle><DialogDescription>Your PIN was accepted. Complete the protected second step to enter your portal.</DialogDescription></DialogHeader></div>
                <div className="space-y-4 px-6"><div className="grid grid-cols-2 rounded-xl bg-muted/60 p-1"><button type="button" onClick={() => { setTwoFactorMode("authenticator"); setTwoFactorCode(""); }} aria-pressed={twoFactorMode === "authenticator"} className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${twoFactorMode === "authenticator" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}><ShieldCheck className="h-3.5 w-3.5" />Authenticator</button><button type="button" onClick={() => { setTwoFactorMode("recovery"); setTwoFactorCode(""); }} aria-pressed={twoFactorMode === "recovery"} className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${twoFactorMode === "recovery" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}><KeyRound className="h-3.5 w-3.5" />Recovery code</button></div>
                  <div className="grid gap-1.5"><div className="flex items-center justify-between"><Label htmlFor="two-factor-code">{twoFactorMode === "authenticator" ? "6-digit code" : "One-time recovery code"}</Label>{twoFactorMode === "authenticator" && <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Refreshes in {codeSecondsLeft}s</span>}</div><Input id="two-factor-code" autoFocus inputMode={twoFactorMode === "authenticator" ? "numeric" : "text"} autoComplete="one-time-code" maxLength={twoFactorMode === "authenticator" ? 6 : 12} value={twoFactorCode} onChange={(event) => setTwoFactorCode(twoFactorMode === "authenticator" ? event.target.value.replace(/\D/g, "").slice(0, 6) : event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12))} placeholder={twoFactorMode === "authenticator" ? "000000" : "XXXX-XXXX"} className={twoFactorMode === "authenticator" ? "h-12 text-center font-mono text-xl tracking-[0.35em]" : "h-12 text-center font-mono text-lg tracking-wider"} /></div>
                  {twoFactorMode === "authenticator" ? <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-1000" style={{ width: `${(codeSecondsLeft / 30) * 100}%` }} /></div> : <p className="text-xs leading-relaxed text-muted-foreground">Use one unused recovery code saved when two-step sign-in was enabled. Each recovery code works only once.</p>}
                </div>
                <DialogFooter className="border-t bg-muted/20 px-6 py-4">
                  <Button type="button" variant="outline" onClick={() => { setTwoFactor(null); setTwoFactorCode(""); setSessionTenant(null); }}>Cancel</Button>
                  <Button type="submit" disabled={submitting || (twoFactorMode === "authenticator" ? twoFactorCode.length !== 6 : twoFactorCode.replace(/-/g, "").length < 8)}>{submitting ? <><Loader2 className="h-4 w-4 animate-spin" />Checking…</> : "Verify and sign in"}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
          </>)}

          <p className={`mt-4 shrink-0 border-t border-[#EEE8E2] pt-4 text-center text-sm text-[#6B625C] [@media(max-height:760px)]:mt-2 [@media(max-height:760px)]:pt-2`}>
            {demo
              ? <>Already a customer? <Link to="/login" className="font-semibold text-[#C2410C] hover:underline">Sign in</Link></>
              : tenantPortal
                ? null
                : <>New here? <Link to="/demo-login" className="font-semibold text-[#C2410C] hover:underline">Try the live demo</Link></>}
            {!apiEnabled() && <span className="block text-xs">Demo build with mock data: no credentials are verified.</span>}
          </p>
        </div>
      </div>
    </main>
  );
}
