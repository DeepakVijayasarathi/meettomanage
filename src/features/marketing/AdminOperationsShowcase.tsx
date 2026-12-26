import { useState, type ComponentType } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  IndianRupee,
  LayoutDashboard,
  MessageSquareText,
  Mic2,
  Sparkles,
  TrendingUp,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { trackMarketingEvent } from "@/lib/analytics";
import { BTN_PRIMARY } from "./MarketingNav";
import { Reveal } from "./home/fx";

type Feature = {
  icon: ComponentType<{ className?: string }>;
  title: string;
  body: string;
  signal: string;
};

const GROUPS: { id: string; label: string; summary: string; features: Feature[] }[] = [
  {
    id: "daily",
    label: "Daily operations",
    summary: "Know what needs attention, assign the next action and move into the right workflow without hunting through menus.",
    features: [
      { icon: LayoutDashboard, title: "Operations Hub", body: "One owner workspace for classes, students, collections, renewals and follow-ups.", signal: "One command centre" },
      { icon: BellRing, title: "Attention Centre", body: "Explainable signals surface overdue work and data gaps, with a direct route to resolve each one.", signal: "Evidence attached" },
      { icon: CalendarCheck2, title: "Daily action board", body: "Turn priorities into a clear working plan your admin team can complete throughout the day.", signal: "Action-first workflow" },
      { icon: Mic2, title: "Multilingual voice control", body: "Ask for a report or navigate admin work by voice, with confirmation for sensitive actions.", signal: "Human approval retained" },
    ],
  },
  {
    id: "growth",
    label: "Revenue & retention",
    summary: "Connect admissions, collections and parent experience so revenue opportunities do not disappear between spreadsheets and chats.",
    features: [
      { icon: TrendingUp, title: "Admissions pipeline", body: "Track enquiries, demos and follow-ups through a single conversion workflow.", signal: "Next step visible" },
      { icon: IndianRupee, title: "Collections command centre", body: "Review pending fees, plans and payment activity before choosing the right follow-up.", signal: "Live portal records" },
      { icon: UserRoundCheck, title: "Renewal focus", body: "Bring renewal work and student context together for timely, informed outreach.", signal: "Retention workflow" },
      { icon: MessageSquareText, title: "Parent experience", body: "Keep support tickets, feedback and communication context close to student operations.", signal: "Context in one place" },
    ],
  },
  {
    id: "intelligence",
    label: "Reports & intelligence",
    summary: "Build useful answers from academy records while keeping source data, limitations and final decisions visible to your team.",
    features: [
      { icon: BarChart3, title: "Dynamic report builder", body: "Filter, visualise, save, share and export operational views for recurring reviews.", signal: "Reusable reporting" },
      { icon: Sparkles, title: "AI morning brief", body: "Summarise the academy signals available today and open the supporting workflow in one step.", signal: "Grounded recommendations" },
      { icon: UsersRound, title: "Student risk review", body: "Combine attendance and operational context to decide which students need a closer look.", signal: "Review before action" },
      { icon: CheckCircle2, title: "Accountability trail", body: "Keep recommendations explainable and let people confirm important record changes.", signal: "Safer AI operations" },
    ],
  },
];

export function AdminOperationsShowcase() {
  const [activeId, setActiveId] = useState(GROUPS[0].id);
  const active = GROUPS.find((group) => group.id === activeId) ?? GROUPS[0];

  return (
    <section aria-labelledby="operations-suite-heading" className="relative overflow-hidden border-y border-[#F0DDCC] bg-[#FFF8F3] py-[clamp(64px,7vw,104px)] text-[#3B2418]">
      <div aria-hidden="true" className="absolute -start-32 top-0 h-96 w-96 rounded-full bg-[#FED7AA]/55 blur-3xl" />
      <div aria-hidden="true" className="absolute -end-36 bottom-0 h-96 w-96 rounded-full bg-[#FFEDD5]/75 blur-3xl" />
      <div className="relative mx-auto max-w-[1200px] px-5">
        <Reveal className="grid gap-8 lg:grid-cols-[1fr_0.72fr] lg:items-end">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#C2410C]">New · Admin Operations Hub</p>
            <h2 id="operations-suite-heading" className="font-display mt-4 max-w-3xl text-[clamp(2.25rem,4.8vw,4.5rem)] font-black leading-[0.98] tracking-[-0.045em]">
              See the whole academy. Act from one place.
            </h2>
          </div>
          <div>
            <p className="text-base leading-relaxed text-[#57534E] sm:text-lg">A practical operating layer for institute owners and administrators—not another dashboard full of disconnected numbers.</p>
            <div className="mt-5 flex flex-wrap gap-2 text-xs font-bold text-[#44403C]">
              {["Live portal data", "Explainable signals", "Human-controlled actions"].map((item) => <span key={item} className="rounded-full border border-[#E8C8AD] bg-white px-3 py-2 shadow-sm"><CheckCircle2 className="me-1.5 inline h-3.5 w-3.5 text-[#EA580C]" />{item}</span>)}
            </div>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-5 lg:grid-cols-[300px_1fr]">
          <Reveal className="rounded-[28px] border border-[#EBCFB7] bg-white p-3 shadow-[0_24px_70px_-45px_rgba(120,53,15,.55)]">
            <div role="tablist" aria-label="Admin feature categories" className="space-y-2">
              {GROUPS.map((group, index) => {
                const selected = group.id === active.id;
                return <button key={group.id} type="button" role="tab" aria-selected={selected} aria-controls={`operations-panel-${group.id}`} onClick={() => setActiveId(group.id)} className={cn("w-full rounded-2xl border px-4 py-4 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]", selected ? "border-[#F4B98C] bg-[#FFF3EA] text-[#3B2418] shadow-sm" : "border-transparent text-[#6B4A3A] hover:border-[#EFE3D7] hover:bg-[#FFFAF6] hover:text-[#3B2418]")}>
                  <span className={cn("text-[10px] font-black uppercase tracking-[0.14em]", selected ? "text-[#C2410C]" : "text-[#A8A29E]")}>0{index + 1}</span>
                  <span className="mt-1 block font-display text-base font-extrabold">{group.label}</span>
                </button>;
              })}
            </div>
            <div className="mt-3 rounded-2xl bg-[#C2410C] p-5 text-[#FFF7ED]">
              <p className="text-xs font-black uppercase tracking-[0.12em] text-orange-100">Designed for</p>
              <p className="mt-2 font-display text-xl font-extrabold">Coaching centres with 1,000–5,000 students</p>
              <p className="mt-2 text-sm leading-relaxed text-orange-100">Migration, setup and team training can be included in your rollout plan.</p>
            </div>
          </Reveal>

          <Reveal delay={100} className="rounded-[30px] border border-[#EBCFB7] bg-white p-5 shadow-[0_28px_80px_-48px_rgba(120,53,15,.5)] sm:p-7">
            <div id={`operations-panel-${active.id}`} role="tabpanel">
            <div className="flex flex-col gap-4 border-b border-[#EFE3D7] pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#C2410C]">{active.label}</p><p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#57534E] sm:text-base">{active.summary}</p></div>
              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">Available in the admin portal</span>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {active.features.map(({ icon: Icon, title, body, signal }) => <article key={title} className="group relative min-h-[218px] overflow-hidden rounded-3xl border border-[#EFE3D7] bg-[#FFFCF9] p-5 transition-all duration-300 hover:-translate-y-1 hover:border-[#F4B98C] hover:bg-white hover:shadow-[0_20px_45px_-32px_rgba(194,65,12,.55)] sm:p-6">
                <div aria-hidden="true" className="absolute -end-10 -top-12 h-32 w-32 rounded-full bg-[#FFEDD5] blur-2xl transition-colors group-hover:bg-[#FED7AA]" />
                <div className="relative"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#C2410C] text-white shadow-lg shadow-orange-900/15"><Icon className="h-5 w-5" /></span><h3 className="font-display mt-5 text-xl font-extrabold text-[#3B2418]">{title}</h3><p className="mt-2 text-sm leading-relaxed text-[#6B4A3A]">{body}</p><p className="mt-5 inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#9A3412]"><span className="h-1.5 w-1.5 rounded-full bg-[#EA580C]" />{signal}</p></div>
              </article>)}
            </div>
            </div>
          </Reveal>
        </div>

        <Reveal delay={160} className="mt-8 flex flex-col gap-4 rounded-[28px] border border-[#EBCFB7] bg-white p-5 shadow-[0_20px_55px_-42px_rgba(120,53,15,.55)] sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div><p className="font-display text-xl font-extrabold text-[#3B2418]">Bring one real admin problem to the walkthrough.</p><p className="mt-1 text-sm text-[#6B4A3A]">We will map the workflow using your institute size and operating process.</p></div>
          <div className="flex flex-col gap-3 sm:flex-row"><Link to="/demo-login" className="inline-flex min-h-12 items-center justify-center rounded-full border border-[#E8C8AD] bg-white px-6 text-sm font-bold text-[#9A3412] transition-colors hover:bg-[#FFF3EA]">Explore live product</Link><Link to="/get-started?intent=operations-hub" className={cn(BTN_PRIMARY, "min-h-12 justify-center !rounded-full px-7")} onClick={() => trackMarketingEvent("sales_cta_clicked", "/", "operations-hub:demo")}>Book a tailored walkthrough <ArrowRight className="h-4 w-4" /></Link></div>
        </Reveal>
      </div>
    </section>
  );
}
