import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlarmClockCheck, ArrowRight, BarChart3, CalendarClock, CircleDollarSign, HeartHandshake, LayoutDashboard, ListChecks, MessageSquareText, RefreshCw, Settings2, Sparkles, Star, TrendingUp, UserRoundSearch, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatStrip } from "@/components/StatStrip";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useApiData } from "@/api/hooks";
import { getDashboardSummary } from "@/api/reports";
import { listSessions, todayWindow, toFrontendSession } from "@/api/sessions";
import { apiEnabled } from "@/lib/api";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { ADMIN_KPIS } from "@/data/kpis";
import { SESSIONS } from "@/data/sessions";
import { isTenantAiPath, useTenantAiEnabled } from "@/lib/tenantAi";

type HubCategory = "All" | "Daily work" | "Growth" | "Finance" | "Experience" | "Intelligence";
interface HubTool { id: string; title: string; description: string; category: Exclude<HubCategory, "All">; to: string; action: string; icon: LucideIcon; badge: string; }
const PIN_KEY = "m2m.admin.operations-hub.pins.v1";

const TOOLS: HubTool[] = [
  { id: "timeline", title: "Smart daily timeline", description: "Run today’s sessions, follow-ups, approvals, and operational work from one chronological starting point.", category: "Daily work", to: "/admin/sessions", action: "Open today’s schedule", icon: CalendarClock, badge: "Live schedule" },
  { id: "risk", title: "Student risk radar", description: "Review attendance, engagement, payment, and retention evidence through the grounded AI business brief.", category: "Intelligence", to: "/admin/ai-insights", action: "Review risk signals", icon: UserRoundSearch, badge: "Evidence based" },
  { id: "collections", title: "Collections command center", description: "See invoices, pending revenue, payment activity, refunds, and collection workflows in one finance area.", category: "Finance", to: "/admin/billing", action: "Manage collections", icon: CircleDollarSign, badge: "Revenue" },
  { id: "admissions", title: "Admissions conversion board", description: "Track enquiries, demos, follow-ups, enrollment decisions, and conversion performance.", category: "Growth", to: "/admin/leads", action: "Open admissions", icon: TrendingUp, badge: "Pipeline" },
  { id: "customize", title: "Dashboard customization", description: "Pin the tools you use most in this hub. Your layout preference is stored privately in this browser.", category: "Daily work", to: "/admin", action: "View dashboard", icon: LayoutDashboard, badge: "Personalized" },
  { id: "brief", title: "Automated morning brief", description: "Generate a factual daily action plan from academy data covering cash, student risk, delivery, and data gaps.", category: "Intelligence", to: "/admin/ai-insights", action: "Build daily brief", icon: Sparkles, badge: "AI assisted" },
  { id: "reports", title: "Natural-language reports", description: "Build filtered live reports, visualize results, export data, and request grounded AI analysis.", category: "Intelligence", to: "/admin/reports", action: "Build a report", icon: BarChart3, badge: "Exportable" },
  { id: "sentiment", title: "Parent sentiment monitor", description: "Review parent ratings, written feedback, support requests, and unresolved communication issues.", category: "Experience", to: "/admin/parent-feedback", action: "Review feedback", icon: MessageSquareText, badge: "Parent voice" },
  { id: "renewals", title: "Renewal forecast", description: "Review active subscriptions, renewal status, package plans, and upcoming retention opportunities.", category: "Finance", to: "/admin/packages", action: "Review renewals", icon: RefreshCw, badge: "Retention" },
  { id: "accountability", title: "Team accountability board", description: "Turn AI priorities into a reviewable action checklist, then coordinate owners through users and permissions.", category: "Daily work", to: "/admin/ai-insights", action: "Open action board", icon: ListChecks, badge: "Action plan" },
];

function loadPins(): string[] { try { const value = JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]") as string[]; return Array.isArray(value) ? value : []; } catch { return []; } }

export default function OperationsHub() {
  const aiEnabled = useTenantAiEnabled();
  const live = apiEnabled();
  const [category, setCategory] = useState<HubCategory>("All");
  const [pins, setPins] = useState<string[]>(loadPins);
  const { data: summary, loading } = useApiData(getDashboardSummary, {
    totalStudents: ADMIN_KPIS.totalStudents, activeStudents: ADMIN_KPIS.activeStudents, revenueCollected: ADMIN_KPIS.revenueThisMonth, revenuePending: 0, totalEnrollments: ADMIN_KPIS.enrollments, activeBatches: 0, dormantBatches: 0, conversionRatePercent: ADMIN_KPIS.conversionRate, refundRatePercent: ADMIN_KPIS.refundRate, renewalRatePercent: ADMIN_KPIS.renewalRate, batchOccupancyPercent: ADMIN_KPIS.batchOccupancy, teacherUtilizationSessionsPerTeacher: ADMIN_KPIS.teacherUtilization, revenueByDepartment: [], revenueByCourse: [], revenueTrend: [], enrollmentFunnel: [], weeklyAttendanceTrend: [], batchOccupancyByCourse: [], conversionRateTrend: [],
  }, { totalStudents: 0, activeStudents: 0, revenueCollected: 0, revenuePending: 0, totalEnrollments: 0, activeBatches: 0, dormantBatches: 0, conversionRatePercent: 0, refundRatePercent: 0, renewalRatePercent: 0, batchOccupancyPercent: 0, teacherUtilizationSessionsPerTeacher: 0, revenueByDepartment: [], revenueByCourse: [], revenueTrend: [], enrollmentFunnel: [], weeklyAttendanceTrend: [], batchOccupancyByCourse: [], conversionRateTrend: [] });
  const { data: sessions, loading: sessionsLoading } = useApiData(() => live ? listSessions(todayWindow()).then((rows) => rows.map(toFrontendSession)) : Promise.resolve(SESSIONS.filter((session) => session.date === "2026-07-09")), []);
  const visible = useMemo(() => TOOLS.filter((tool) => (aiEnabled || !isTenantAiPath(tool.to)) && (category === "All" || tool.category === category)).sort((a, b) => Number(pins.includes(b.id)) - Number(pins.includes(a.id))), [aiEnabled, category, pins]);
  const togglePin = (id: string) => { const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id]; setPins(next); localStorage.setItem(PIN_KEY, JSON.stringify(next)); };
  const categories: HubCategory[] = ["All", "Daily work", "Growth", "Finance", "Experience", "Intelligence"];
  const metrics = [
    { label: "Classes today", value: sessions.length.toLocaleString("en-IN"), icon: AlarmClockCheck },
    { label: "Active students", value: summary.activeStudents.toLocaleString("en-IN"), icon: UsersRound },
    { label: "Pending revenue", value: formatCurrency(summary.revenuePending), icon: CircleDollarSign },
    { label: "Renewal rate", value: formatPercent(summary.renewalRatePercent), icon: HeartHandshake },
  ];

  return <div>
    <PageHeader title="Operations Hub" description="Every daily workflow in one place. Pin the ones you use most." actions={aiEnabled ? <Button asChild><Link to="/admin/ai-insights"><Sparkles className="h-4 w-4" />Generate today’s brief</Link></Button> : undefined} />
    <StatStrip items={metrics} loading={loading || sessionsLoading} />

    <div className="mt-6 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2">{categories.map((item) => <button key={item} type="button" onClick={() => setCategory(item)} aria-pressed={category === item} className={buttonVariants({ variant: "pill", size: "pill" })}>{item}</button>)}</div><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Settings2 className="h-3.5 w-3.5" />Select the star to pin a tool</span></div>

    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map((tool) => {
      const pinned = pins.includes(tool.id);
      return <Card key={tool.id} className="group relative flex flex-col p-5 transition-[border-color,box-shadow] focus-within:border-primary/40 hover:border-primary/40 hover:shadow-raised">
        <div className="flex items-center gap-3 pr-9"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><tool.icon className="h-4 w-4" /></span><h2 className="font-display text-base font-semibold leading-tight tracking-[-0.01em]">{tool.title}</h2></div>
        <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{tool.description}</p>
        {/* The link covers the card, so the whole tile opens the tool; the pin button sits above it. */}
        <Link to={tool.to} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">{tool.action}<ArrowRight className="h-4 w-4" /></Link>
        <button type="button" onClick={() => togglePin(tool.id)} aria-pressed={pinned} className="absolute right-4 top-5 z-10 grid h-9 w-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${pinned ? "Unpin" : "Pin"} ${tool.title}`}><Star className={`h-4 w-4 ${pinned ? "fill-primary text-primary" : ""}`} /></button>
      </Card>;
    })}</div>
  </div>;
}
