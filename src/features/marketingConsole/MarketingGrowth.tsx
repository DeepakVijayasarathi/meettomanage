import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, CalendarClock, CheckCircle2, Loader2, RefreshCw, Search, Sparkles, Target, Users } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useApiData } from "@/api/hooks";
import {
  getLeadAutomation,
  getMarketingContentPerformance,
  getMarketingDashboard,
  getMarketingInsights,
  getMarketingReportSettings,
  saveMarketingReportSettings,
  suggestSiteImprovements,
  analyzeBlogPerformance,
  type ApiMarketingBlogAnalysis,
  type ApiMarketingInsights,
  type ApiMarketingSiteImprovements,
} from "@/api/marketing";
import { userMessage } from "@/lib/api";

const EMPTY_TOTALS = { pageViews: 0, visitors: 0, chatsStarted: 0, demoRequests: 0, formStartedVisitors: 0, formVisibleVisitors: 0, formSubmitAttemptedVisitors: 0, formSubmitFailedVisitors: 0, formSubmittedVisitors: 0, formValidationFailedVisitors: 0, formAbandonedVisitors: 0, whatsAppVisitors: 0, chatBookings: 0, conversionRate: 0, pagesPerVisitor: 0, chatStartRate: 0, demoPipelineConversionRate: 0 };
const EMPTY_DASHBOARD = { days: 30, startDate: "", endDate: "", totals: EMPTY_TOTALS, previous: EMPTY_TOTALS, conversionDetail: { visitors: 0, highIntentPageVisitors: 0, pricingVisitors: 0, demoPageVisitors: 0, formStartedVisitors: 0, formVisibleVisitors: 0, submitAttemptedVisitors: 0, validationFailedVisitors: 0, abandonedVisitors: 0, apiFailedVisitors: 0, savedFormLeadVisitors: 0, chatBookedVisitors: 0, whatsAppVisitors: 0, totalSavedLeadVisitors: 0 }, trafficQuality: { totalVisitors: 0, campaignVisitors: 0, organicReferralVisitors: 0, directVisitors: 0, engagedVisitors: 0, qualifiedProspects: 0, lowEngagementVisitors: 0, knownBotsExcluded: true }, daily: [], topPages: [], topBlogPosts: [], sources: [], campaigns: [], mediums: [], countries: [], devices: [], demoRequestsByStatus: [], sourceQuality: [], campaignPerformance: [], landingPagePerformance: [] };
const EMPTY_AUTOMATION = { days: 30, leads: 0, funnel: [], lost: 0, medianFirstResponseHours: null, contactedWithin24hPercent: null, acknowledgedPercent: null, uncontactedOver24h: 0, sources: [], lostReasons: [], upcomingDemos: [], highIntent: [], recentAutomation: [], settings: {}, accountSyncAvailable: false };
const EMPTY_CONTENT = { days: 30, startDate: "", endDate: "", blogReaders: 0, posts: [] };

export default function MarketingGrowth() {
  const dashboard = useApiData(() => getMarketingDashboard(30), EMPTY_DASHBOARD, undefined, { cacheKey: "ai-growth-dashboard", ttlMs: 60_000 });
  const leads = useApiData(() => getLeadAutomation(30), EMPTY_AUTOMATION, undefined, { cacheKey: "ai-growth-leads", ttlMs: 30_000 });
  const content = useApiData(() => getMarketingContentPerformance(30), EMPTY_CONTENT, undefined, { cacheKey: "ai-growth-content", ttlMs: 60_000 });
  const reports = useApiData(getMarketingReportSettings, { enabled: false, frequency: "Weekly" as const, recipientEmail: "", retentionDays: 400, lastSentAtUtc: null }, undefined, { cacheKey: "ai-growth-reports", ttlMs: 30_000 });
  const [insights, setInsights] = useState<ApiMarketingInsights | null>(null);
  const [site, setSite] = useState<ApiMarketingSiteImprovements | null>(null);
  const [blog, setBlog] = useState<ApiMarketingBlogAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generatePlan() {
    setBusy(true); setError(null);
    try {
      const [growth, improvements, contentPlan] = await Promise.all([
        getMarketingInsights(30), suggestSiteImprovements(30, null), analyzeBlogPerformance(30),
      ]);
      setInsights(growth); setSite(improvements); setBlog(contentPlan);
    } catch (err) { setError(userMessage(err, "Could not generate the AI growth plan.")); }
    finally { setBusy(false); }
  }

  async function enableDaily() {
    if (!reports.data.recipientEmail) { setError("Add a report recipient in Marketing Settings before enabling the daily report."); return; }
    setSaving(true); setError(null);
    try {
      await saveMarketingReportSettings({ ...reports.data, enabled: true, frequency: "Daily" });
      await reports.reload();
    } catch (err) { setError(userMessage(err, "Could not enable the daily report.")); }
    finally { setSaving(false); }
  }

  const measured = [
    { label: "Visitors", value: dashboard.data.totals.visitors, icon: Users },
    { label: "Demo requests", value: dashboard.data.totals.demoRequests, icon: Target },
    { label: "High-intent leads", value: leads.data.highIntent.length, icon: Sparkles },
    { label: "Blog readers", value: content.data.blogReaders, icon: Search },
  ];
  const dataError = dashboard.error || leads.error || content.error;

  return <div>
    <PageHeader eyebrow="AI Growth" title="Daily growth dashboard" description="One workspace for measured website performance, sales priorities, SEO/content opportunities and Ollama recommendations." />
    {(error || dataError) && <InlineAlert variant="warning" className="mb-5">{error || dataError}</InlineAlert>}

    <section className="mb-6 overflow-hidden rounded-3xl bg-[#0B132B] p-6 text-white shadow-xl sm:p-8">
      <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
        <div><div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em] text-orange-300"><Bot className="h-4 w-4" />Ollama growth agent</div><h2 className="text-2xl font-bold">Turn today’s evidence into the next best actions.</h2><p className="mt-2 max-w-2xl text-sm text-slate-300">The agent uses first-party analytics only. Recommendations are labelled AI-generated and never presented as measured results.</p></div>
        <Button onClick={generatePlan} disabled={busy} className="shrink-0 bg-orange-600 text-white hover:bg-orange-700">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy ? "Analysing…" : "Generate growth plan"}</Button>
      </div>
    </section>

    <div className="mb-2 flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /><h2 className="font-semibold">Measured — last 30 days</h2></div>
    <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">{measured.map(({ label, value, icon: Icon }) => <Card key={label}><CardContent className="p-5"><Icon className="mb-3 h-5 w-5 text-primary" /><p className="text-2xl font-bold">{value.toLocaleString()}</p><p className="text-xs text-muted-foreground">{label}</p></CardContent></Card>)}</div>

    <div className="grid gap-6 xl:grid-cols-3">
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Target className="h-4 w-4" />Sales priorities</CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><p><b>{leads.data.uncontactedOver24h}</b> lead(s) uncontacted for 24+ hours</p><p><b>{leads.data.upcomingDemos.length}</b> upcoming demo(s)</p>{leads.data.highIntent.slice(0, 4).map(x => <Link key={x.id} to={`/marketing/leads/${x.id}`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted"><span><b>{x.academyName}</b><br/><span className="text-xs text-muted-foreground">{x.fullName}</span></span><ArrowRight className="h-4 w-4" /></Link>)}<Link to="/marketing/today" className="inline-flex items-center gap-1 font-semibold text-primary">Open today’s queue <ArrowRight className="h-3 w-3" /></Link></CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span className="flex items-center gap-2"><Sparkles className="h-4 w-4" />AI growth actions</span>{insights && <span className="text-[10px] font-medium uppercase text-muted-foreground">{insights.aiPowered ? "AI-generated" : "Rules fallback"}</span>}</CardTitle></CardHeader><CardContent>{!insights ? <p className="text-sm text-muted-foreground">Generate the plan to analyse acquisition and conversion evidence.</p> : <div className="space-y-3"><p className="text-sm">{insights.summary}</p><ol className="space-y-2 text-sm">{insights.nextActions.slice(0, 5).map((x, i) => <li key={x} className="flex gap-2"><b>{i + 1}.</b><span>{x}</span></li>)}</ol></div>}</CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span className="flex items-center gap-2"><Search className="h-4 w-4" />SEO & website actions</span>{site && <span className="text-[10px] font-medium uppercase text-muted-foreground">{site.aiPowered ? "AI-generated" : "Rules fallback"}</span>}</CardTitle></CardHeader><CardContent>{!site ? <p className="text-sm text-muted-foreground">Generate the plan to rank website improvements from observed visitor behaviour.</p> : <div className="space-y-3">{site.improvements.slice(0, 4).map(x => <div key={`${x.page}-${x.fix}`} className="rounded-lg border p-3 text-sm"><div className="mb-1 flex justify-between gap-2"><b>{x.page}</b><span className="text-xs text-muted-foreground">{x.impact}</span></div><p>{x.fix}</p><p className="mt-1 text-xs text-muted-foreground">Evidence: {x.problem}</p></div>)}</div>}<Link to="/marketing/seo" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">Open SEO workspace <ArrowRight className="h-3 w-3" /></Link></CardContent></Card>
    </div>

    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Card><CardHeader><CardTitle className="text-base">Content opportunities</CardTitle></CardHeader><CardContent>{blog ? <><p className="mb-3 text-sm">{blog.executiveSummary}</p><ul className="space-y-2 text-sm">{blog.nextActions.slice(0, 5).map(x => <li key={x} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{x}</li>)}</ul></> : <p className="text-sm text-muted-foreground">The generated plan includes content actions based on actual reader progression to buying pages.</p>}<Link to="/marketing/blog-posts" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">Manage content <ArrowRight className="h-3 w-3" /></Link></CardContent></Card>
      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4" />Daily automation</CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><p>{reports.data.enabled && reports.data.frequency === "Daily" ? "Daily growth report is enabled for 8:00 AM IST." : "Enable a daily 8:00 AM IST email with measured performance, overdue leads and AI-ranked growth actions."}</p><p className="text-muted-foreground">Recipient: {reports.data.recipientEmail || "Not configured"}</p><div className="flex flex-wrap gap-2"><Button onClick={enableDaily} disabled={saving || (reports.data.enabled && reports.data.frequency === "Daily")}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{reports.data.enabled && reports.data.frequency === "Daily" ? "Daily report enabled" : "Enable daily report"}</Button><Button asChild variant="outline"><Link to="/marketing/settings">Report settings</Link></Button></div></CardContent></Card>
    </div>
  </div>;
}
