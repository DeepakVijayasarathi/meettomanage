import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck2, CircleGauge, IndianRupee, UserCheck } from "lucide-react";
import { formatCurrency, formatPercent } from "@/lib/utils";

interface AdminOperationalPulseProps {
  sessionsToday: number;
  activeStudents: number;
  totalStudents: number;
  revenueThisMonth: number;
  conversionRate: number;
  loading?: boolean;
}

export function AdminOperationalPulse({ sessionsToday, activeStudents, totalStudents, revenueThisMonth, conversionRate, loading }: AdminOperationalPulseProps) {
  const activeShare = totalStudents > 0 ? (activeStudents / totalStudents) * 100 : null;
  const items = [
    { label: "Classes today", value: String(sessionsToday), context: sessionsToday === 1 ? "session scheduled" : "sessions scheduled", to: "/admin/sessions", icon: CalendarCheck2, color: "text-violet-600 bg-violet-500/10 dark:text-violet-400" },
    { label: "Active student share", value: activeShare === null ? "—" : formatPercent(activeShare, 0), context: `${activeStudents.toLocaleString("en-IN")} of ${totalStudents.toLocaleString("en-IN")} students`, to: "/admin/users", icon: UserCheck, color: "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400" },
    { label: "Collected this month", value: formatCurrency(revenueThisMonth), context: "recorded payment revenue", to: "/admin/billing", icon: IndianRupee, color: "text-blue-600 bg-blue-500/10 dark:text-blue-400" },
    { label: "Admission conversion", value: formatPercent(conversionRate), context: "demo-to-enrollment rate", to: "/admin/reports", icon: CircleGauge, color: "text-amber-700 bg-amber-500/10 dark:text-amber-400" },
  ];

  return (
    <section className="mb-7">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="font-display text-base font-bold tracking-tight">Today&apos;s operational pulse</h2><p className="mt-0.5 text-xs text-muted-foreground">A fast read of delivery, engagement, cash, and admissions.</p></div>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-success" />{loading ? "Refreshing data" : "Live portal data"}</span>
      </div>
      <div className="grid overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item, index) => (
          <Link key={item.label} to={item.to} className={`group relative flex min-w-0 items-center gap-3 p-4 transition-colors hover:bg-muted/35 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${index === 1 ? "border-t border-border/60 sm:border-l sm:border-t-0" : index === 2 ? "border-t border-border/60 xl:border-l xl:border-t-0" : index === 3 ? "border-t border-border/60 sm:border-l xl:border-t-0" : ""}`}>
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${item.color}`}><item.icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{item.label}</span><span className="mt-0.5 block truncate text-xl font-bold tracking-tight text-foreground">{loading ? "…" : item.value}</span><span className="block truncate text-[11px] text-muted-foreground">{item.context}</span></span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/35 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
