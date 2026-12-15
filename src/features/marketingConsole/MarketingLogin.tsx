import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { AlertCircle, Loader2, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { apiEnabled, getAccessToken, setAccessToken, userMessage } from "@/lib/api";
import { loginMarketing } from "@/api/auth";
import { toFrontendRole } from "@/api/types";
import { useSession } from "@/state/session";
import { setSessionTenant } from "@/lib/tenantPath";
import { loadBrandingFromApi } from "@/lib/branding";

const PIN_LENGTH = 4;

/**
 * Sign-in for the marketing console only (Marketing role). Not linked from anywhere public and
 * marked noindex; the academy's own /login refuses these accounts, and this page refuses every
 * other account — with the same generic message either way, so neither page reveals which
 * emails belong where.
 */
export default function MarketingLogin({ portal = "marketing" }: { portal?: "marketing" | "sales" }) {
  const home = portal === "sales" ? "/sales" : "/marketing";
  const name = portal === "sales" ? "Sales Portal" : "Marketing Console";
  const navigate = useNavigate();
  const { role: sessionRole, setRole, setUserName, setPermissions, setHomePath, setTimeZoneId } = useSession();
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sessionRole === "marketing" && (!apiEnabled() || getAccessToken())) {
    return <Navigate to={home} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!apiEnabled()) {
      setError(`The ${name} needs the live API.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await loginMarketing(email.trim(), pin);
      if (toFrontendRole(response.user.role) !== "marketing") {
        setAccessToken(null);
        throw new Error("Sign in failed. Please check your email and PIN.");
      }
      setSessionTenant(response.tenantCode ?? null);
      await loadBrandingFromApi();
      setRole("marketing");
      setUserName(response.user.fullName);
      setPermissions(response.permissions);
      setHomePath(home);
      setTimeZoneId(response.user.timeZoneId);
      navigate(home, { replace: true });
    } catch (err) {
      setError(userMessage(err, "Sign in failed. Please try again."));
      setPin("");
      document.getElementById("marketing-pin")?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="theme-light-scope flex min-h-dvh items-center justify-center bg-background px-4 py-8 sm:px-6">
      <Helmet>
        <title>{name} — Sign in</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-raised sm:p-8">
        <Logo platform imgClassName="h-12" />
        <h1 className="mt-5 font-display text-xl font-bold tracking-[-0.02em]">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sign in to the Meet to Manage {name}.</p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="marketing-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="name@example.com"
                id="marketing-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 pl-9"
                required
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="marketing-pin">PIN</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Enter PIN"
                id="marketing-pin"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={PIN_LENGTH}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
                className="h-11 pl-9 tracking-[0.4em]"
                required
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}
          <Button type="submit" disabled={submitting || pin.length !== PIN_LENGTH || !email.trim()} className="h-11 bg-[#B83A06] text-white hover:bg-[#962F05] disabled:bg-[#B83A06]">
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </Button>
          <p className="text-center text-xs leading-5 text-muted-foreground">Authorised {portal === "sales" ? "sales" : "marketing"} team members only. Your session is securely protected.</p>
        </form>
      </div>
    </main>
  );
}
