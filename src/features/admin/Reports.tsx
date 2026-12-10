import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Bookmark, Download, FileBarChart2, Link2, LineChart as LineChartIcon, Sparkles, Table2, Trash2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { useSearchParams } from "react-router-dom";
import { askBusinessCopilot } from "@/api/chatbot";
import { useApiData } from "@/api/hooks";
import { getDashboardSummary, getTeacherPerformance, type ApiDashboardSummary } from "@/api/reports";
import { ChartCard } from "@/components/ChartCard";
import { InlineAlert } from "@/components/InlineAlert";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ATTENDANCE_TREND, ENROLLMENT_FUNNEL, REVENUE_TREND, TEACHER_UTILIZATION } from "@/data/kpis";
import { CHART_PALETTE } from "@/lib/roles";
import { useTenantAiEnabled } from "@/lib/tenantAi";
import { formatPercent, toCsv } from "@/lib/utils";

type ReportType = "attendance" | "revenue" | "performance" | "conversion";
type ViewType = "bar" | "line" | "table";
type SortType = "source" | "high" | "low" | "label";
const REPORT_OPTIONS: { value: ReportType; label: string }[] = [
  { value: "attendance", label: "Attendance" }, { value: "revenue", label: "Revenue" },
  { value: "performance", label: "Teacher performance" }, { value: "conversion", label: "Enrollment conversion" },
];
const validTypes = new Set(REPORT_OPTIONS.map((item) => item.value));
interface SavedReportView { id: string; name: string; reportType: ReportType; view: ViewType; sort: SortType; limit: string; filter: string; }
const SAVED_VIEWS_KEY = "m2m.admin.dynamic-report-views.v1";
function loadViews(): SavedReportView[] { try { const value = JSON.parse(localStorage.getItem(SAVED_VIEWS_KEY) ?? "[]") as SavedReportView[]; return Array.isArray(value) ? value.slice(0, 10) : []; } catch { return []; } }
interface ReportSources { attendance: { week: string; attendance: number }[]; revenueTrend: ApiDashboardSummary["revenueTrend"]; utilization: { teacher: string; utilization: number }[]; funnel: ApiDashboardSummary["enrollmentFunnel"]; }

function reportRows(type: ReportType, sources: ReportSources): { columns: string[]; rows: (string | number)[][] } {
  if (type === "attendance") return { columns: ["Week", "Attendance %"], rows: sources.attendance.map((item) => [item.week, item.attendance]) };
  if (type === "revenue") return { columns: ["Month", "Revenue (₹)"], rows: sources.revenueTrend.map((item) => [item.month, item.revenue]) };
  if (type === "performance") return { columns: ["Teacher", "Attendance %"], rows: sources.utilization.map((item) => [item.teacher, item.utilization]) };
  return { columns: ["Stage", "Count"], rows: sources.funnel.map((item) => [item.stage, item.value]) };
}

export default function AdminReports() {
  const tenantAiEnabled = useTenantAiEnabled();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedType = searchParams.get("type") as ReportType | null;
  const [reportType, setReportType] = useState<ReportType>(requestedType && validTypes.has(requestedType) ? requestedType : "revenue");
  const [generated, setGenerated] = useState(searchParams.get("generate") === "1");
  const requestedView = searchParams.get("view") as ViewType | null;
  const requestedSort = searchParams.get("sort") as SortType | null;
  const requestedLimit = searchParams.get("limit") || "all";
  const [view, setView] = useState<ViewType>(requestedView && ["bar", "line", "table"].includes(requestedView) ? requestedView : "bar");
  const [sort, setSort] = useState<SortType>(requestedSort && ["source", "high", "low", "label"].includes(requestedSort) ? requestedSort : "source");
  const [limit, setLimit] = useState(["all", "5", "10", "20"].includes(requestedLimit) ? requestedLimit : "all");
  const [filter, setFilter] = useState(searchParams.get("filter") || "");
  const [savedViews, setSavedViews] = useState<SavedReportView[]>(loadViews);
  const [viewName, setViewName] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  useEffect(() => {
    const nextType = searchParams.get("type") as ReportType | null;
    if (nextType && validTypes.has(nextType)) setReportType(nextType);
    const nextView = searchParams.get("view") as ViewType | null; if (nextView && ["bar", "line", "table"].includes(nextView)) setView(nextView);
    const nextSort = searchParams.get("sort") as SortType | null; if (nextSort && ["source", "high", "low", "label"].includes(nextSort)) setSort(nextSort);
    if (searchParams.has("limit")) { const nextLimit = searchParams.get("limit") || "all"; setLimit(["all", "5", "10", "20"].includes(nextLimit) ? nextLimit : "all"); }
    if (searchParams.has("filter")) setFilter(searchParams.get("filter") || "");
    if (searchParams.get("generate") === "1") { setGenerated(true); setAnalysis(null); }
  }, [searchParams]);
  const { data: summary } = useApiData<Pick<ApiDashboardSummary, "revenueTrend" | "enrollmentFunnel" | "weeklyAttendanceTrend">>(
    () => getDashboardSummary().then((item) => ({ revenueTrend: item.revenueTrend, enrollmentFunnel: item.enrollmentFunnel, weeklyAttendanceTrend: item.weeklyAttendanceTrend ?? [] })),
    { revenueTrend: REVENUE_TREND, enrollmentFunnel: ENROLLMENT_FUNNEL, weeklyAttendanceTrend: ATTENDANCE_TREND }, { revenueTrend: [], enrollmentFunnel: [], weeklyAttendanceTrend: [] }
  );
  const { data: utilization } = useApiData<{ teacher: string; utilization: number }[]>(
    () => getTeacherPerformance().then((items) => items.map((item) => ({ teacher: item.teacherName, utilization: item.studentAttendancePercent === null ? 0 : Math.round(item.studentAttendancePercent) }))), TEACHER_UTILIZATION
  );
  const sources = useMemo<ReportSources>(() => ({ attendance: summary.weeklyAttendanceTrend, revenueTrend: summary.revenueTrend, utilization, funnel: summary.enrollmentFunnel }), [summary, utilization]);
  const raw = useMemo(() => reportRows(reportType, sources), [reportType, sources]);
  const rows = useMemo(() => {
    let items = raw.rows.filter((row) => !filter.trim() || String(row[0]).toLowerCase().includes(filter.trim().toLowerCase()));
    if (sort === "high") items = [...items].sort((a, b) => Number(b[1]) - Number(a[1]));
    if (sort === "low") items = [...items].sort((a, b) => Number(a[1]) - Number(b[1]));
    if (sort === "label") items = [...items].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return limit === "all" ? items : items.slice(0, Number(limit));
  }, [raw.rows, filter, sort, limit]);
  const title = `${REPORT_OPTIONS.find((item) => item.value === reportType)?.label ?? "Dynamic"} report`;

  function exportCurrentView() {
    const url = URL.createObjectURL(new Blob([toCsv(raw.columns, rows)], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${reportType}-dynamic-report-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }
  function persistViews(next: SavedReportView[]) { setSavedViews(next); localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next)); }
  function saveCurrentView() {
    const name = viewName.trim(); if (!name) return;
    const saved: SavedReportView = { id: crypto.randomUUID(), name: name.slice(0, 60), reportType, view, sort, limit, filter };
    persistViews([saved, ...savedViews].slice(0, 10)); setViewName(""); setShareStatus("View saved in this browser.");
  }
  function applyView(saved: SavedReportView) { setReportType(saved.reportType); setView(saved.view); setSort(saved.sort); setLimit(saved.limit); setFilter(saved.filter); setGenerated(true); setAnalysis(null); }
  async function copyShareLink() {
    const params = new URLSearchParams({ type: reportType, view, sort, limit, filter, generate: "1" });
    setSearchParams(params, { replace: true });
    const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
    await navigator.clipboard.writeText(url); setShareStatus("Share link copied.");
  }
  async function analyzeReport() {
    if (rows.length === 0) return;
    setAnalyzing(true); setAnalysisError(null);
    try {
      const preview = rows.slice(0, 30).map((row) => `${row[0]}: ${row[1]}`).join(" | ");
      const result = await askBusinessCopilot(`Analyze this ${title} preview using only these measured rows: ${preview}. State the main pattern, any risk, and three practical admin actions. Do not invent causes or missing figures.`, []);
      setAnalysis(result.answer);
    } catch (error) { setAnalysisError(error instanceof Error ? error.message : "AI analysis is unavailable."); }
    finally { setAnalyzing(false); }
  }

  return <div><PageHeader eyebrow="Analytics" title="Dynamic Report Builder" description={`Build, filter, visualize, ${tenantAiEnabled ? "analyze, and " : "and "}export reports from live academy data.`} />
    <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm"><div className="h-1 bg-gradient-to-r from-primary via-primary/50 to-transparent" /><CardContent className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-6">
      <Control label="Metric"><Select value={reportType} onValueChange={(value) => { setReportType(value as ReportType); setGenerated(false); setAnalysis(null); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{REPORT_OPTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></Control>
      <Control label="Visualization"><Select value={view} onValueChange={(value) => setView(value as ViewType)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="bar">Bar chart</SelectItem><SelectItem value="line">Line chart</SelectItem><SelectItem value="table">Table only</SelectItem></SelectContent></Select></Control>
      <Control label="Sort"><Select value={sort} onValueChange={(value) => setSort(value as SortType)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="source">Source order</SelectItem><SelectItem value="high">Highest first</SelectItem><SelectItem value="low">Lowest first</SelectItem><SelectItem value="label">Label A–Z</SelectItem></SelectContent></Select></Control>
      <Control label="Row limit"><Select value={limit} onValueChange={setLimit}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All rows</SelectItem><SelectItem value="5">Top 5</SelectItem><SelectItem value="10">Top 10</SelectItem><SelectItem value="20">Top 20</SelectItem></SelectContent></Select></Control>
      <Control label="Filter labels"><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search rows" className="h-10 w-full rounded-md border bg-background px-3 text-sm" /></Control>
      <div className="flex items-end"><Button className="w-full shadow-sm" onClick={() => { setGenerated(true); setAnalysis(null); }}><Sparkles className="mr-2 h-4 w-4" />Build report</Button></div>
    </CardContent></Card>
    <Card className="mt-3 border-dashed bg-muted/15"><CardContent className="p-4"><div className="flex flex-wrap items-end gap-2"><div className="min-w-[220px] flex-1"><Label htmlFor="report-view-name" className="flex items-center gap-1.5"><Bookmark className="h-3.5 w-3.5 text-primary" />Save this report view</Label><input id="report-view-name" value={viewName} onChange={(event) => setViewName(event.target.value)} maxLength={60} placeholder="e.g. Weekly attendance review" className="mt-1.5 h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15" /></div><Button className="h-10" size="sm" variant="outline" onClick={saveCurrentView} disabled={!viewName.trim()}><Bookmark className="mr-1.5 h-4 w-4" />Save view</Button><Button className="h-10" size="sm" variant="outline" onClick={() => void copyShareLink()}><Link2 className="mr-1.5 h-4 w-4" />Copy share link</Button></div>{shareStatus && <p className="mt-2 text-xs font-medium text-success">{shareStatus}</p>}{savedViews.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{savedViews.map((saved) => <span key={saved.id} className="inline-flex items-center rounded-full border bg-background shadow-sm transition hover:border-primary/40"><button type="button" onClick={() => applyView(saved)} className="max-w-[220px] truncate px-3 py-1.5 text-xs font-medium hover:text-primary">{saved.name}</button><button type="button" onClick={() => persistViews(savedViews.filter((item) => item.id !== saved.id))} className="border-l px-2 py-1.5 text-muted-foreground hover:text-destructive" aria-label={`Delete saved report ${saved.name}`}><Trash2 className="h-3.5 w-3.5" /></button></span>)}</div>}<p className="mt-2 text-[11px] text-muted-foreground">Saved views stay in this browser. Share links contain configuration only, never report data.</p></CardContent></Card>
    {generated && <><div className={`mt-6 grid gap-5 ${view === "table" ? "" : "lg:grid-cols-2"}`}>
      {view !== "table" && <ChartCard title={title}><ResponsiveContainer width="100%" height="100%">{view === "line" ? <LineChart data={rows.map(([label, value]) => ({ label, value }))} margin={{ left: -12, right: 12, top: 8 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={54} /><RTooltip /><Line type="monotone" dataKey="value" stroke={CHART_PALETTE[0]} strokeWidth={2.5} dot={{ r: 4 }} /></LineChart> : <BarChart data={rows.map(([label, value]) => ({ label, value }))} margin={{ left: -12, right: 12, top: 8, bottom: reportType === "performance" ? 40 : 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" /><XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={10} angle={reportType === "performance" ? -45 : 0} textAnchor={reportType === "performance" ? "end" : "middle"} height={reportType === "performance" ? 60 : 24} /><YAxis tickLine={false} axisLine={false} fontSize={12} width={54} /><RTooltip /><Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={42}>{rows.map((_, index) => <Cell key={index} fill={CHART_PALETTE[index % CHART_PALETTE.length]} />)}</Bar></BarChart>}</ResponsiveContainer></ChartCard>}
      <Card><CardContent className="p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><FileBarChart2 className="h-5 w-5 text-primary" /><div><p className="text-sm font-semibold">Live data preview</p><p className="text-xs text-muted-foreground">{rows.length} of {raw.rows.length} rows</p></div></div><div className="flex gap-2">{tenantAiEnabled && <Button size="sm" variant="outline" onClick={() => void analyzeReport()} disabled={analyzing || rows.length === 0}><Sparkles className="mr-1.5 h-3.5 w-3.5" />{analyzing ? "Analyzing…" : "Analyze with AI"}</Button>}<Button size="sm" variant="outline" onClick={exportCurrentView} disabled={rows.length === 0}><Download className="mr-1.5 h-3.5 w-3.5" />Export view</Button></div></div><div className="max-h-[420px] overflow-auto rounded-lg border"><Table><TableHeader><TableRow>{raw.columns.map((column) => <TableHead key={column}>{column}</TableHead>)}</TableRow></TableHeader><TableBody>{rows.map((row, rowIndex) => <TableRow key={`${row[0]}-${rowIndex}`}>{row.map((cell, columnIndex) => <TableCell key={columnIndex} className={columnIndex === 1 ? "font-semibold" : undefined}>{typeof cell === "number" && raw.columns[columnIndex].includes("%") ? formatPercent(cell) : cell}</TableCell>)}</TableRow>)}</TableBody></Table></div>{rows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No rows match the current filter.</p>}</CardContent></Card>
    </div>{tenantAiEnabled && analysisError && <InlineAlert variant="error" className="mt-5">{analysisError}</InlineAlert>}{tenantAiEnabled && analysis && <Card className="mt-5 border-primary/25"><CardContent className="p-5"><p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />AI report analysis</p><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{analysis}</p><p className="mt-3 text-xs text-muted-foreground">Analysis is limited to the measured rows shown above. Verify recommendations before acting.</p></CardContent></Card>}</>}
    {!generated && <div className="mt-6 grid gap-3 sm:grid-cols-3"><Hint icon={<BarChart3 className="h-4 w-4" />} text="Choose a metric and visualization" /><Hint icon={<Table2 className="h-4 w-4" />} text="Filter, sort, and limit rows" /><Hint icon={<LineChartIcon className="h-4 w-4" />} text="Analyze or export the exact view" /></div>}
  </div>;
}
function Control({ label, children }: { label: string; children: ReactNode }) { return <div className="grid gap-1.5"><Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</Label>{children}</div>; }
function Hint({ icon, text }: { icon: ReactNode; text: string }) { return <div className="group flex items-center gap-3 rounded-xl border bg-card p-4 text-sm font-medium shadow-sm transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">{icon}</span>{text}</div>; }
