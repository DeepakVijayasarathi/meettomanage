import { useCallback } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, ArrowUpRight, Building2, CheckCircle2, Clock, Info, Layers, Receipt, TrendingUp } from "lucide-react";
import PlatformShell, { usePlatformAdmin } from "./PlatformShell";
import { saasPlatform, formatDay, formatMoney, type PlatformRules, type ReminderLogRow, type RevenueSummary, type SubscriptionRow } from "@/api/saas";
import { platformRequest, type PlatformTenant } from "@/api/platform";
import { needsAttention, recentSignups } from "./overviewAttention";
import { ConsoleHeader, Notices, panel, primaryButton, smallButton, useLoader } from "./saasUi";

export default function Overview() {
  return <PlatformShell><PlatformOverview /></PlatformShell>;
}

function PlatformOverview() {
  const { token } = usePlatformAdmin();
  const revenue = useLoader(useCallback(() => saasPlatform.revenue(token), [token]), null as RevenueSummary | null);
  const subs = useLoader(useCallback(() => saasPlatform.subscriptions(token), [token]), [] as SubscriptionRow[]);
  const tenants = useLoader(useCallback(() => platformRequest<PlatformTenant[]>("/tenants", token), [token]), [] as PlatformTenant[]);
  const rules = useLoader(useCallback(() => saasPlatform.rules(token).then((r) => r.rules).catch(() => null), [token]), null as PlatformRules | null);
  const reminders = useLoader(useCallback(() => saasPlatform.reminders(token).catch(() => [] as ReminderLogRow[]), [token]), [] as ReminderLogRow[]);
  const r = revenue.data;
  const attention = needsAttention(subs.data, Date.now(), tenants.data, reminders.data, rules.data ?? undefined);
  const newAcademies = recentSignups(tenants.data);
  const planOf = (id: string) => subs.data.find(s => s.tenantId === id);
  const planDistribution = r?.planDistribution ?? [];
  const planTotal = planDistribution.reduce((total, plan) => total + plan.count, 0);
  const errors = [revenue.error, subs.error, tenants.error].filter(Boolean);
  const attentionLoaded = subs.loaded && tenants.loaded && reminders.loaded && rules.loaded;
  const metrics = [
    { label: "Monthly recurring revenue", value: r ? formatMoney(r.mrr) : null, detail: r ? `${r.payingTenants} paying academ${r.payingTenants === 1 ? "y" : "ies"}` : null, icon: TrendingUp },
    { label: "Tenant subscriptions", value: subs.loaded && !subs.error ? subs.data.length : null, detail: r ? `${planDistribution.length} plans in use` : null, icon: Building2 },
    { label: "Active trials", value: r?.trialing, detail: r ? `${r.trialConversionPercent}% trial conversion` : null, icon: Clock },
    { label: "Overdue balance", value: r ? formatMoney(r.overdueAmount) : null, detail: r ? `${r.pastDue} past due / ${r.suspended} suspended` : null, icon: Receipt, warning: !!r && r.overdueAmount > 0 },
  ];

  return <div className="space-y-6">
    <ConsoleHeader title="Platform overview" description="Monitor subscriptions, collections and tenant activity."
      actions={<Link to="/platform/tenants" className={primaryButton}>
        Manage tenants <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>} />

    <Notices error={[...new Set(errors)].join(" ")} notice="" />

    <dl aria-label="Platform metrics" className="grid gap-3 min-[420px]:grid-cols-2 xl:grid-cols-[1.25fr_repeat(3,minmax(0,1fr))]">
      {metrics.map(({ label, value, detail, icon: Icon, warning }, index) => {
        const featured = index === 0;
        return <div key={label} className={`min-w-0 p-5 sm:px-6 ${featured ? "console-dark-surface rounded-xl border border-slate-800 text-white shadow-soft" : panel}`}>
          <dt className={`flex items-center justify-between gap-2 text-xs font-semibold ${featured ? "text-slate-200" : "text-muted-foreground"}`}>
            {label}
            <span className={`shrink-0 rounded-md p-2 ${featured ? "bg-white/10 text-orange-100" : warning ? "bg-warning/10 text-warning-foreground" : "bg-muted text-primary"}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          </dt>
          <dd className={`console-heading mt-4 break-words text-[1.75rem] font-semibold leading-tight ${warning ? "text-warning-foreground" : ""}`}>{value ?? "—"}</dd>
          {detail && <dd className={`mt-2 text-xs ${featured ? "text-slate-300" : "text-muted-foreground"}`}>{detail}</dd>}
        </div>;
      })}
    </dl>

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5">
        <section className={dashboardCard}>
          <div className={sectionHeader}>
            <h2 className="console-heading text-lg font-semibold">Needs your attention</h2>
            {attentionLoaded && (attention.length > 0 || errors.length === 0) && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${attention.length ? "bg-warning/10 text-warning-foreground" : "bg-success/10 text-success"}`}>{attention.length} open</span>}
          </div>
          {!attentionLoaded ? <p className={emptyMessage}>Loading alerts...</p>
            : attention.length === 0 ? <div className="flex items-center gap-3 px-5 py-7 sm:px-6">
              {errors.length === 0 ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" /> : <Info className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <p className="text-sm text-muted-foreground">{errors.length === 0 ? "You're all caught up." : "Some alerts are unavailable."}</p>
            </div>
            : <ul className="divide-y divide-border px-5 sm:px-6">
              {attention.map(item => {
                const signal = attentionIcons[item.tone];
                return <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={`rounded-lg p-2 ${signal.color}`}><signal.icon className="h-4 w-4" aria-hidden="true" /></span>
                    <div className="min-w-0 break-words">
                      <p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                  <Link to={item.to} className={smallButton}>{item.action} <ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link>
                </li>;
              })}
            </ul>}
        </section>

        <section className={dashboardCard}>
          <div className={sectionHeader}>
            <div><h2 className="console-heading text-lg font-semibold">New tenants</h2><p className="mt-1 text-xs text-muted-foreground">Last 7 days</p></div>
            <Link to="/platform/tenants" className="shrink-0 text-xs font-semibold text-primary hover:underline">View tenants</Link>
          </div>
          {!tenants.loaded ? <p className={emptyMessage}>Loading tenants...</p>
            : tenants.error ? <p className={emptyMessage}>Unable to load recent tenants.</p>
            : newAcademies.length === 0 ? <p className={emptyMessage}>No tenants signed up in the last 7 days.</p>
            : <ul className="divide-y divide-border px-5 sm:px-6">
              {newAcademies.map(tenant => {
                const sub = planOf(tenant.id);
                const plan = sub ? `${sub.planName}${sub.status === "Trialing" ? " (trial)" : ""}` : "No plan";
                return <li key={tenant.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="rounded-lg bg-secondary p-2 text-primary"><Building2 className="h-4 w-4" aria-hidden="true" /></span>
                    <div className="min-w-0 break-words">
                      <p className="text-sm font-semibold">{tenant.name} <span className="font-mono text-xs font-normal text-muted-foreground">{tenant.code}</span></p>
                      <p className="mt-1 text-xs text-muted-foreground">{[formatDay(tenant.createdAtUtc), plan, tenant.status !== "Active" && tenant.status].filter(Boolean).join(" / ")}</p>
                    </div>
                  </div>
                  <Link to={`/platform/operations?tenant=${tenant.id}`} className={smallButton}>Open <ArrowUpRight className="h-3 w-3" aria-hidden="true" /></Link>
                </li>;
              })}
            </ul>}
        </section>
      </div>

      <div className="min-w-0 space-y-5">
        <section className={dashboardCard}>
          <div className={sectionHeader}>
            <h2 className="console-heading text-lg font-semibold">Plan distribution</h2>
            <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          {!revenue.loaded ? <p className={emptyMessage}>Loading plans...</p>
            : revenue.error ? <p className={emptyMessage}>Unable to load plan distribution.</p>
            : planTotal === 0 ? <p className={emptyMessage}>No tenant subscriptions to display.</p>
            : <ul className="space-y-4 px-5 py-5 sm:px-6">
              {planDistribution.map(plan => <li key={plan.plan}>
                <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words font-medium">{plan.plan}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{plan.count} <span className="ml-2 text-xs font-medium text-muted-foreground">{(plan.count / planTotal).toLocaleString("en-IN", { style: "percent", maximumFractionDigits: 1 })}</span></span>
                </div>
                <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${plan.count / planTotal * 100}%` }} />
                </div>
              </li>)}
            </ul>}
        </section>

        <section className={dashboardCard}>
          <div className={sectionHeader}><h2 className="console-heading text-lg font-semibold">Quick actions</h2></div>
          <ul className="divide-y divide-border">
            {quickActions.map(({ to, title, description, icon: Icon }) => <li key={to}>
              <Link to={to} className="group flex items-center gap-3 px-5 py-3.5 transition hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6">
                <span className="rounded-lg bg-secondary p-2 text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block text-xs text-muted-foreground">{description}</span></span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
              </Link>
            </li>)}
          </ul>
        </section>
      </div>
    </div>
  </div>;
}

const dashboardCard = `${panel} overflow-hidden`;
const sectionHeader = "flex items-center justify-between gap-3 border-b border-border bg-muted/35 px-5 py-4 sm:px-6";
const emptyMessage = "px-5 py-7 text-sm text-muted-foreground sm:px-6";

const attentionIcons = {
  bad: { icon: AlertTriangle, color: "bg-destructive/10 text-destructive" },
  warn: { icon: Clock, color: "bg-warning/10 text-warning-foreground" },
  info: { icon: Info, color: "bg-primary/10 text-primary" },
};

const quickActions = [
  { to: "/platform/tenants", title: "Tenant management", description: "Create and manage workspaces", icon: Building2 },
  { to: "/platform/subscriptions", title: "Subscriptions & invoices", description: "Review renewals and payments", icon: Receipt },
  { to: "/platform/revenue", title: "Revenue", description: "Review collections and churn", icon: TrendingUp },
];
