import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck2, CircleGauge, UserCheck } from "lucide-react";
import { SectionHeader } from "@/components/PageHeader";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { MoneyIcon } from "@/components/MoneyIcon";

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
    { label: "Classes today", value: String(sessionsToday), context: sessionsToday === 1 ? "session scheduled" : "sessions scheduled", to: "/admin/sessions", icon: CalendarCheck2 },
    { label: "Active student share", value: activeShare === null ? "—" : formatPercent(activeShare, 0), context: `${activeStudents.toLocaleString("en-IN")} of ${totalStudents.toLocaleString("en-IN")} students`, to: "/admin/users", icon: UserCheck },
    { label: "Collected this month", value: formatCurrency(revenueThisMonth), context: "recorded payment revenue", to: "/admin/billing", icon: MoneyIcon },
    { label: "Admission conversion", value: formatPercent(conversionRate), context: "demo-to-enrollment rate", to: "/admin/reports", icon: CircleGauge },
  ];

  return (
    <section className="mb-6">
      <SectionHeader
        title="Today"
        actions={<span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full bg-success" />{loading ? "Refreshing…" : "Live"}</span>}
      />
      <div className="grid overflow-hidden rounded-xl border border-border bg-card shadow-card sm:grid-cols-2 xl:grid-cols-4">
        {items.map((item, index) => (
          <Link key={item.label} to={item.to} className={`group relative flex min-w-0 items-center gap-3 p-4 transition-colors hover:bg-muted/35 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${index === 1 ? "border-t border-border/60 sm:border-l sm:border-t-0" : index === 2 ? "border-t border-border/60 xl:border-l xl:border-t-0" : index === 3 ? "border-t border-border/60 sm:border-l xl:border-t-0" : ""}`}>
            <span className={"grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"}><item.icon className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-muted-foreground">{item.label}</span><span className="mt-0.5 block truncate tabular text-xl font-semibold tracking-tight text-foreground">{loading ? "…" : item.value}</span><span className="block truncate text-xs text-muted-foreground">{item.context}</span></span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/35 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
