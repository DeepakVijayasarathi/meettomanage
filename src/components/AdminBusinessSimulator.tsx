import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BrainCircuit, Calculator, RefreshCw, ShieldCheck, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { askBusinessCopilot, type BusinessAiBrief } from "@/api/chatbot";
import { simulateBusiness, type BusinessScenario } from "@/components/businessSimulator";
import { InlineAlert } from "@/components/InlineAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

const STORAGE_KEY = "m2m.admin.business-simulator.v1";

function storedScenario(): Partial<BusinessScenario> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<BusinessScenario>; }
  catch { return {}; }
}

export function AdminBusinessSimulator({ baseline }: { baseline: BusinessAiBrief["costSnapshot"] }) {
  const saved = useMemo(storedScenario, []);
  const estimatedAverageFee = baseline.activeEnrollmentCount > 0 ? Math.round(baseline.projectedMonthRevenue / baseline.activeEnrollmentCount) : 0;
  const defaults: BusinessScenario = { extraEnrollments: 10, averageMonthlyFee: estimatedAverageFee, feeRecoveryPercent: 35, priceChangePercent: 0, extraPeopleCost: 0 };
  const [scenario, setScenario] = useState<BusinessScenario>({ ...defaults, ...saved });
  const [analysis, setAnalysis] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = simulateBusiness({ projectedRevenue: baseline.projectedMonthRevenue, projectedContribution: baseline.projectedMonthContribution, peopleCost: baseline.totalPeopleCost, overdueRevenue: baseline.overdueRevenue, activeEnrollments: baseline.activeEnrollmentCount }, scenario);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario)); }, [scenario]);
  const update = (key: keyof BusinessScenario, value: number) => { setScenario((current) => ({ ...current, [key]: value })); setAnalysis(""); };
  const reset = () => { setScenario(defaults); setAnalysis(""); setError(null); localStorage.removeItem(STORAGE_KEY); };

  async function stressTest() {
    setAnalyzing(true); setError(null);
    try {
      const response = await askBusinessCopilot(`Stress-test this hypothetical owner scenario. These are calculator outputs, not a forecast or committed plan. Live baseline: projected monthly revenue ${baseline.projectedMonthRevenue}, projected contribution ${baseline.projectedMonthContribution}, people cost ${baseline.totalPeopleCost}, overdue revenue ${baseline.overdueRevenue}, active enrollments ${baseline.activeEnrollmentCount}. Assumptions: ${scenario.extraEnrollments} additional enrollments at average monthly fee ${scenario.averageMonthlyFee}, ${scenario.priceChangePercent}% fee change, ${scenario.feeRecoveryPercent}% overdue recovery, additional people cost ${scenario.extraPeopleCost}. Calculated scenario: revenue ${result.scenarioRevenue}, people cost ${result.scenarioPeopleCost}, contribution before untracked overhead ${result.scenarioContribution}, change ${result.contributionChange}. Identify the three weakest assumptions, a downside risk, and the next real metric to validate. Do not invent figures or treat this as a guarantee.`, []);
      setAnalysis(response.answer);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "AI stress testing is unavailable."); }
    finally { setAnalyzing(false); }
  }

  return <Card className="mb-5 overflow-hidden border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm">
    <div className="h-1 bg-gradient-to-r from-primary via-brand-accent to-transparent" />
    <CardHeader className="border-b border-border/70"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Calculator className="h-5 w-5" /></span><div><div className="flex flex-wrap items-center gap-2"><CardTitle className="text-base">AI Business Simulator</CardTitle><span className="rounded-full bg-brand-accent/10 px-2 py-0.5 text-[10px] font-bold text-brand-accent">Private what-if mode</span></div><p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Test growth and cash-recovery assumptions against your live baseline without changing academy records.</p></div></div><Button size="sm" variant="ghost" onClick={reset}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Reset</Button></div></CardHeader>
    <CardContent className="p-5"><div className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4"><SimulatorSlider label="Additional enrollments" value={scenario.extraEnrollments} minimum={0} maximum={100} step={1} suffix=" students" onChange={(value) => update("extraEnrollments", value)} /><SimulatorSlider label="Average monthly fee" value={scenario.averageMonthlyFee} minimum={0} maximum={Math.max(20_000, estimatedAverageFee * 3)} step={100} prefix="₹" onChange={(value) => update("averageMonthlyFee", value)} /><SimulatorSlider label="Recover overdue fees" value={scenario.feeRecoveryPercent} minimum={0} maximum={100} step={5} suffix="%" onChange={(value) => update("feeRecoveryPercent", value)} /><SimulatorSlider label="Fee change" value={scenario.priceChangePercent} minimum={-20} maximum={30} step={1} suffix="%" showSign onChange={(value) => update("priceChangePercent", value)} /><SimulatorSlider label="Additional monthly people cost" value={scenario.extraPeopleCost} minimum={0} maximum={100_000} step={1_000} prefix="₹" onChange={(value) => update("extraPeopleCost", value)} /></div>
      <div><div className="grid gap-3 sm:grid-cols-2"><ScenarioMetric label="Scenario revenue" value={formatCurrency(result.scenarioRevenue)} detail={`${formatCurrency(result.scenarioRevenue - baseline.projectedMonthRevenue)} vs live projection`} /><ScenarioMetric label="Scenario contribution" value={formatCurrency(result.scenarioContribution)} detail="before untracked overhead" positive={result.scenarioContribution >= 0} /><ScenarioMetric label="Contribution change" value={`${result.contributionChange >= 0 ? "+" : ""}${formatCurrency(result.contributionChange)}`} detail="compared with the live baseline" positive={result.contributionChange >= 0} /><ScenarioMetric label="Scenario margin" value={result.scenarioMarginPercent === null ? "Not available" : `${result.scenarioMarginPercent.toFixed(1)}%`} detail="contribution, not net-profit margin" positive={(result.scenarioMarginPercent ?? -1) >= 0} /></div>
        <div className="mt-3 rounded-xl border bg-muted/25 p-4"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Impact bridge</p><div className="mt-3 space-y-2 text-xs"><Impact label="New enrollment revenue" value={result.enrollmentRevenue} /><Impact label="Pricing impact" value={result.pricingImpact} /><Impact label="Recovered overdue fees" value={result.recoveredFees} /><Impact label="Additional people cost" value={-scenario.extraPeopleCost} /></div></div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button onClick={() => void stressTest()} disabled={analyzing}><BrainCircuit className="mr-2 h-4 w-4" />{analyzing ? "Stress testing…" : "Ask AI to stress-test"}</Button><span className="flex items-center gap-1 text-[11px] text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5 text-success" />No records are changed</span></div>
      </div>
    </div>
    {error && <InlineAlert variant="error" className="mt-4">{error}</InlineAlert>}
    {analysis && <div className="mt-4 rounded-2xl border border-primary/20 bg-primary/[0.035] p-4"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary"><Sparkles className="h-4 w-4" />AI scenario stress test</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{analysis}</p></div>}
    <p className="mt-4 text-[10px] leading-4 text-muted-foreground">Calculation: live projected revenue + pricing impact + additional enrollment revenue + selected overdue recovery − live people cost − additional people cost. This is a planning scenario, not a financial forecast. Taxes, gateway fees and unrecorded overhead are not added.</p>
    </CardContent>
  </Card>;
}

function SimulatorSlider({ label, value, minimum, maximum, step, prefix = "", suffix = "", showSign = false, onChange }: { label: string; value: number; minimum: number; maximum: number; step: number; prefix?: string; suffix?: string; showSign?: boolean; onChange: (value: number) => void }) {
  return <label className="block rounded-xl border bg-background p-3"><span className="flex items-center justify-between gap-3 text-xs"><span className="font-semibold">{label}</span><span className="rounded-md bg-primary/10 px-2 py-1 font-bold tabular-nums text-primary">{showSign && value > 0 ? "+" : ""}{prefix}{value.toLocaleString("en-IN")}{suffix}</span></span><input type="range" min={minimum} max={maximum} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="mt-3 w-full accent-primary" /></label>;
}
function ScenarioMetric({ label, value, detail, positive }: { label: string; value: string; detail: string; positive?: boolean }) { return <div className="rounded-xl border bg-background p-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className={`mt-1 flex items-center gap-1 text-xl font-bold ${positive === undefined ? "" : positive ? "text-success" : "text-destructive"}`}>{positive === true && <TrendingUp className="h-4 w-4" />}{positive === false && <TrendingDown className="h-4 w-4" />}{value}</p><p className="mt-1 text-[10px] text-muted-foreground">{detail}</p></div>; }
function Impact({ label, value }: { label: string; value: number }) { return <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className={`flex items-center gap-1 font-semibold tabular-nums ${value >= 0 ? "text-success" : "text-destructive"}`}>{value >= 0 ? <ArrowRight className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{value >= 0 ? "+" : ""}{formatCurrency(value)}</span></div>; }
