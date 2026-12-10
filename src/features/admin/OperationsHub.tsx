import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlarmClockCheck, ArrowRight, BarChart3, CalendarClock, CheckCircle2, CircleDollarSign, HeartHandshake, LayoutDashboard, ListChecks, MessageSquareText, RefreshCw, Settings2, Sparkles, Star, TrendingUp, UserRoundSearch, UsersRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
    <PageHeader eyebrow="Admin workspace" title="Operations Hub" description="One focused place for daily delivery, student risk, admissions, collections, parent experience, reporting, and team priorities." actions={<Button asChild variant="outline"><Link to="/admin"><LayoutDashboard className="mr-2 h-4 w-4" />Dashboard</Link></Button>} />
    <section className="relative overflow-hidden rounded-[1.75rem] border border-primary/15 bg-[linear-gradient(125deg,hsl(var(--card)),hsl(var(--primary)/0.09))] p-5 shadow-[0_24px_70px_-45px_hsl(var(--primary)/0.7)] sm:p-7">
      <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-end"><div><span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-success"><CheckCircle2 className="h-3.5 w-3.5" />Connected workspace</span><h2 className="mt-3 font-display text-2xl font-extrabold tracking-[-0.035em] sm:text-3xl">Operate the academy without hunting through menus.</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Pin your most-used tools, review live operational context, and move directly into the workflow that owns each action.</p></div>{aiEnabled && <Button asChild className="rounded-xl"><Link to="/admin/ai-insights"><Sparkles className="mr-2 h-4 w-4" />Generate today’s brief</Link></Button>}</div>
      <div className="relative mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{metrics.map((metric) => <div key={metric.label} className="rounded-2xl border border-border/60 bg-background/75 p-4 backdrop-blur"><div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><metric.icon className="h-4 w-4 text-primary" />{metric.label}</div>{loading || sessionsLoading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-1 text-2xl font-bold tracking-tight">{metric.value}</p>}</div>)}</div>
    </section>

    <div className="mt-7 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2">{categories.map((item) => <button key={item} type="button" onClick={() => setCategory(item)} className={`rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${category === item ? "bg-primary text-primary-foreground shadow-sm" : "border bg-card text-muted-foreground hover:text-foreground"}`}>{item}</button>)}</div><span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Settings2 className="h-3.5 w-3.5" />Select the star to pin a tool</span></div>

    <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map((tool) => <Card key={tool.id} className="group relative flex min-h-56 flex-col overflow-hidden rounded-2xl border-border/70 p-5 transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-xl hover:shadow-primary/5"><button type="button" onClick={() => togglePin(tool.id)} className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary" aria-label={`${pins.includes(tool.id) ? "Unpin" : "Pin"} ${tool.title}`}><Star className={`h-4 w-4 ${pins.includes(tool.id) ? "fill-primary text-primary" : ""}`} /></button><span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><tool.icon className="h-5 w-5" /></span><span className="mt-4 w-fit rounded-full bg-muted px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{tool.badge}</span><h3 className="mt-3 font-display text-lg font-bold tracking-tight">{tool.title}</h3><p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{tool.description}</p><Link to={tool.to} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-primary">{tool.action}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link></Card>)}</div>
  </div>;
}
