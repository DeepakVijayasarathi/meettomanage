import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, CheckCircle2, Globe2, Lock, LogIn, MessageCircle, Minus, MousePointerClick } from "lucide-react";
import { Seo } from "@/components/Seo";
import { saasPublic, type PublicPlan } from "@/api/saas";
import { apiEnabled } from "@/lib/api";
import { academyPricing } from "@/lib/academyPricing";
import { useBrand } from "@/lib/branding";
import { useLightBrandScope } from "@/lib/theme";
import { useLang } from "@/lib/i18n";
import { trackMarketingEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { detectMarketCurrency, formatMarketPrice, localizeInrText, planPrice } from "@/lib/region";
import { MarketingHero } from "./MarketingHero";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingNav } from "./MarketingNav";
import { YearEndOfferCard } from "./YearEndOffer";
import { Snowfall } from "./Snowfall";
import { PricingExitIntent } from "./PricingExitIntent";
import { ACCENT_GRADIENT, CARD, CTA_DARK, CTA_ORANGE, H2_SM, HERO_OVERLAP } from "./styles";

type Cycle = "Month" | "Year";

/** What the page shows if the live plan list can't be fetched (offline preview, API hiccup).
 *  Mirrors the plans configured in the billing system so the page never advertises a different
 *  price from what an academy is actually invoiced — the live list always wins when it loads. */
const OFF = (modules: string[]) => modules.map((m) => ({ key: `module_${m}`, value: 0 }));
const FEATURES = (on: Record<string, number>) =>
  ["feature_recordings", "feature_server_recording", "feature_payment_gateway", "feature_white_label", "feature_whatsapp", "feature_custom_domain", "feature_api_access"]
    .map((key) => ({ key, value: on[key] ?? 0 }));
const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: "fallback-free", code: "free", name: "Free", description: null, trialDays: 0, isFree: true,
    prices: [{ id: "f-m", billingInterval: "Month", currency: "INR", amount: 0 }],
    entitlements: [
      { key: "max_students", value: 25 }, { key: "max_staff", value: 3 }, { key: "max_storage_mb", value: 1024 },
      { key: "max_session_minutes_per_month", value: 1200 }, { key: "recording_retention_days", value: 0 },
      ...FEATURES({}),
      ...OFF(["BillingFinance", "Payouts", "ReportsAnalytics", "Admission", "LeaveManagement", "ClassSessionLogs"]),
    ],
  },
  {
    id: "fallback-basic", code: "basic", name: academyPricing.basic.name, description: null, trialDays: 14,
    prices: [{ id: "b-m", billingInterval: "Month", currency: "INR", amount: academyPricing.basic.monthlyINR }, { id: "b-y", billingInterval: "Year", currency: "INR", amount: academyPricing.basic.yearlyINR }],
    entitlements: [
      { key: "max_students", value: 75 }, { key: "max_staff", value: 5 }, { key: "max_storage_mb", value: 10240 },
      { key: "max_session_minutes_per_month", value: 3600 }, { key: "recording_retention_days", value: 7 },
      ...FEATURES({ feature_recordings: 1, feature_payment_gateway: 1, feature_white_label: 1 }),
      ...OFF(["Admission", "ReportsAnalytics", "Payouts"]),
    ],
  },
  {
    id: "fallback-pro", code: "pro", name: academyPricing.pro.name, description: null, trialDays: 14,
    prices: [{ id: "p-m", billingInterval: "Month", currency: "INR", amount: academyPricing.pro.monthlyINR }, { id: "p-y", billingInterval: "Year", currency: "INR", amount: academyPricing.pro.yearlyINR }],
    entitlements: [
      { key: "max_students", value: 250 }, { key: "max_staff", value: 15 }, { key: "max_storage_mb", value: 51200 },
      { key: "max_session_minutes_per_month", value: 12000 }, { key: "recording_retention_days", value: 30 },
      ...FEATURES({ feature_recordings: 1, feature_payment_gateway: 1, feature_white_label: 1, feature_whatsapp: 1 }),
    ],
  },
  {
    id: "fallback-growth", code: "growth", name: academyPricing.growth.name, description: null, trialDays: 14,
    prices: [{ id: "g-m", billingInterval: "Month", currency: "INR", amount: academyPricing.growth.monthlyINR }, { id: "g-y", billingInterval: "Year", currency: "INR", amount: academyPricing.growth.yearlyINR }],
    entitlements: [
      { key: "max_students", value: 750 }, { key: "max_staff", value: 50 }, { key: "max_storage_mb", value: 204800 },
      { key: "max_session_minutes_per_month", value: 36000 }, { key: "recording_retention_days", value: 90 },
      ...FEATURES({ feature_recordings: 1, feature_server_recording: 1, feature_payment_gateway: 1, feature_white_label: 1, feature_whatsapp: 1, feature_api_access: 1 }),
    ],
  },
];

function entitlement(plan: PublicPlan, key: string): number | undefined {
  return plan.entitlements.find((e) => e.key === key)?.value;
}

/** Server recording is allowed unless the plan switches it off (matching the backend), so older plans keep it. */
function recordsOnServer(plan: PublicPlan): boolean {
  return entitlement(plan, "feature_server_recording") !== 0;
}

/** The plan buyers should look at first: Pro when it's on sale, otherwise the most expensive of two or the middle one. */
function popularPlanCode(paid: PublicPlan[]): string | null {
  if (paid.length < 2) return null;
  const pro = paid.find((p) => p.code === "pro");
  if (pro) return pro.code;
  return paid.length === 2 ? paid[1].code : paid[Math.floor((paid.length - 1) / 2)].code;
}

/** A plan includes a module unless it switches it off (module_* = 0), matching the backend rule. */
function hasModules(plan: PublicPlan, modules: string[]): boolean {
  return modules.every((m) => entitlement(plan, `module_${m}`) !== 0);
}

/** True for a plan whose every price is zero (the backend also sends isFree). */
function isFreePlan(plan: PublicPlan): boolean {
  return plan.isFree ?? (plan.prices.length > 0 && plan.prices.every((p) => p.amount === 0));
}

/** The app's permission modules, grouped into the rows a buyer recognises. */
const MODULE_ROWS: { id: string; modules: string[] }[] = [
  { id: "classes", modules: ["SessionCalendarManagement"] },
  { id: "students", modules: ["UserManagement", "CourseBatchManagement"] },
  { id: "content", modules: ["ContentAccessManagement"] },
  { id: "communication", modules: ["Communication"] },
  { id: "admissions", modules: ["Admission"] },
  { id: "finance", modules: ["BillingFinance"] },
  { id: "payouts", modules: ["Payouts"] },
  { id: "reports", modules: ["ReportsAnalytics"] },
  { id: "leave", modules: ["LeaveManagement", "ClassSessionLogs"] },
];

const T = {
  en: {
    backHome: "Back home",
    eyebrow: "Pricing",
    heading: "Simple plans that grow with your academy.",
    subheading: (brandName: string) =>
      `One price per academy, not per student. Start free with live classes and the parent app on ${brandName}, then upgrade for admissions, fees, payouts and reports.`,
    cycle: { Month: "Monthly", Year: "Yearly" } as Record<Cycle, string>,
    perCycle: { Month: "per month", Year: "per year" } as Record<Cycle, string>,
    monthsFree: (n: number) => `${n} months free`,
    popular: "MOST POPULAR",
    limitsTitle: "Included",
    recordingKind: { browser: "Class recordings (made in the teacher's browser)", server: "Class recordings (recording server or browser)" },
    addons: {
      title: "Add-ons when you need a little more",
      body: "Grow without jumping a whole plan. Ask us on WhatsApp and we'll add any of these to your account.",
      items: [
        { name: "50 more students", price: "₹399 / month" },
        { name: "50 GB more storage", price: "₹299 / month" },
        { name: "Keep recordings 180 days", price: "₹499 / month" },
        { name: "Custom domain on Pro", price: "₹499 / month" },
        { name: "WhatsApp messages", price: "Prepaid credit" },
      ],
      cta: "Ask for an add-on",
    },
    limits: {
      students: (n: string) => `Up to ${n} active students`,
      staff: (n: string) => `Up to ${n} teachers & staff`,
      storage: (n: string) => `${n} storage`,
      hours: (n: string) => `${n} live-class hours a month`,
      recordings: (n: string) => `Recordings kept ${n}`,
    },
    unlimited: "Unlimited",
    days: (n: number) => `${n} days`,
    featuresTitle: "Features",
    features: {
      feature_payment_gateway: "Online fee collection",
      feature_recordings: "Class recordings",
      feature_white_label: "Your academy's branding",
      feature_whatsapp: "WhatsApp notifications",
      feature_custom_domain: "Custom domain",
      feature_api_access: "API access",
    } as Record<string, string>,
    planCta: "Book free demo",
    reassure: "Free 30-minute platform walkthrough. No payment details.",
    freeForever: "free forever",
    freeBadge: "FREE FOREVER",
    freeCta: "Create free account",
    freeNote: "No card needed. Your academy is ready in 2 minutes.",
    requestCta: "Request a free account",
    modulesTitle: "Modules",
    modules: {
      classes: "Live classes & calendar",
      students: "Students, courses & batches",
      content: "Content & resources",
      communication: "Parent communication",
      admissions: "Admissions & enquiries",
      finance: "Fees, invoices & finance",
      payouts: "Teacher payouts & payroll",
      reports: "Reports & analytics",
      leave: "Leave & class logs",
    } as Record<string, string>,
    steps: {
      title: "Start in minutes, no sales call needed",
      items: [
        { title: "Pick a plan", body: "Start on Free, or try every module free for 14 days." },
        { title: "Name your academy", body: "Choose your web address, admin e-mail and a 4-digit PIN." },
        { title: "Sign in and teach", body: "Add students and batches, then run your first live class." },
      ],
    },
    trusted: { title: "Used by coaching centres including", all: "See all customers" },
    trial: { cta: (n: number) => `Start ${n % 30 === 0 ? `${n / 30}-month` : `${n}-day`} free trial`, note: "Every module unlocked for the trial, then Free unless you upgrade. No card needed.", or: "Or book a free walkthrough" },
    help: { title: "Not sure which plan fits your academy?", body: "Tell us your student count and we'll recommend one.", cta: "Chat on WhatsApp" },
    own: {
      eyebrow: "Own it outright",
      name: "Own Brand, Own Software",
      price: "₹1.5 lakh",
      note: "one-time licence + annual maintenance",
      description: "For multi-branch institutes that want the platform under their own name and domain, hosted where they choose, with no per-seat cost.",
      features: ["Your brand, logo and domain", "Hosted on infrastructure you choose", "Everything in Growth", "Annual maintenance: updates, fixes and support"],
      cta: "Talk to Sales",
    },
    notes: [
      "Prices exclude applicable taxes such as GST.",
      "Pay yearly and save — the saving is shown on each plan.",
      "Change or cancel your plan any time from your admin panel. See our",
      "Prices are shown in INR for India and USD everywhere else. A price marked ≈ is an estimate in dollars: you are billed in INR at the listed rupee price. Need AED or another currency? Ask us and we'll quote you.",
      "Reached a student, staff or live-class-hours limit? New additions pause until you add an add-on or move up a plan. Nothing already in your account is removed.",
    ],
    termsLink: "Terms of Service",
    and: "and",
    privacyLink: "Privacy Policy",
    rightsReserved: (year: number, brandName: string) => `© ${year} ${brandName}. All rights reserved.`,
    loading: "Loading plans…",
  },
  ar: {
    backHome: "العودة للرئيسية",
    eyebrow: "الأسعار",
    heading: "خطط بسيطة تنمو مع أكاديميتك.",
    subheading: (brandName: string) =>
      `سعر واحد لكل أكاديمية، وليس لكل طالب. ابدأ مجانًا بالحصص المباشرة وتطبيق أولياء الأمور على ${brandName}، ثم رقِّ خطتك للقبول والرسوم والمستحقات والتقارير.`,
    cycle: { Month: "شهري", Year: "سنوي" } as Record<Cycle, string>,
    perCycle: { Month: "شهريًا", Year: "سنويًا" } as Record<Cycle, string>,
    monthsFree: (n: number) => `${n} أشهر مجانًا`,
    popular: "الأكثر شيوعًا",
    limitsTitle: "المشمول",
    recordingKind: { browser: "تسجيل الحصص (من متصفح المعلم)", server: "تسجيل الحصص (خادم التسجيل أو المتصفح)" },
    addons: {
      title: "إضافات عندما تحتاج المزيد قليلًا",
      body: "توسّع دون الانتقال إلى خطة كاملة أعلى. راسلنا عبر واتساب وسنضيف أيًا منها إلى حسابك.",
      items: [
        { name: "50 طالبًا إضافيًا", price: "₹399 / شهريًا" },
        { name: "50 جيجابايت تخزين إضافي", price: "₹299 / شهريًا" },
        { name: "حفظ التسجيلات 180 يومًا", price: "₹499 / شهريًا" },
        { name: "نطاق خاص في خطة Pro", price: "₹499 / شهريًا" },
        { name: "رسائل واتساب", price: "رصيد مسبق الدفع" },
      ],
      cta: "اطلب إضافة",
    },
    limits: {
      students: (n: string) => `حتى ${n} طالب نشط`,
      staff: (n: string) => `حتى ${n} معلم وموظف`,
      storage: (n: string) => `مساحة تخزين ${n}`,
      hours: (n: string) => `${n} ساعة حصص مباشرة شهريًا`,
      recordings: (n: string) => `تُحفظ التسجيلات ${n}`,
    },
    unlimited: "غير محدود",
    days: (n: number) => `${n} يومًا`,
    featuresTitle: "الميزات",
    features: {
      feature_payment_gateway: "تحصيل الرسوم عبر الإنترنت",
      feature_recordings: "تسجيلات الحصص",
      feature_white_label: "هوية أكاديميتك",
      feature_whatsapp: "إشعارات واتساب",
      feature_custom_domain: "نطاق خاص",
      feature_api_access: "وصول API",
    } as Record<string, string>,
    planCta: "اطلب عرضًا توضيحيًا",
    reassure: "جولة مجانية لمدة 30 دقيقة. بلا تفاصيل دفع.",
    freeForever: "مجاني دائمًا",
    freeBadge: "مجاني دائمًا",
    freeCta: "أنشئ حسابًا مجانيًا",
    freeNote: "لا حاجة لبطاقة. أكاديميتك جاهزة خلال دقيقتين.",
    requestCta: "اطلب حسابًا مجانيًا",
    modulesTitle: "الوحدات",
    modules: {
      classes: "الحصص المباشرة والتقويم",
      students: "الطلاب والدورات والمجموعات",
      content: "المحتوى والموارد",
      communication: "التواصل مع أولياء الأمور",
      admissions: "القبول والاستفسارات",
      finance: "الرسوم والفواتير والمالية",
      payouts: "مستحقات المعلمين والرواتب",
      reports: "التقارير والتحليلات",
      leave: "الإجازات وسجلات الحصص",
    } as Record<string, string>,
    steps: {
      title: "ابدأ خلال دقائق دون مكالمة مبيعات",
      items: [
        { title: "اختر خطة", body: "ابدأ بالخطة المجانية أو جرّب كل الوحدات مجانًا لمدة 14 يومًا." },
        { title: "سمِّ أكاديميتك", body: "اختر عنوانك على الويب وبريد المسؤول ورمزًا من 4 أرقام." },
        { title: "سجّل الدخول وابدأ التدريس", body: "أضف الطلاب والمجموعات ثم شغّل أول حصة مباشرة." },
      ],
    },
    trusted: { title: "يستخدمها مراكز تعليمية منها", all: "عرض كل العملاء" },
    trial: { cta: (n: number) => `ابدأ تجربة مجانية لمدة ${n} يومًا`, note: "كل الوحدات متاحة خلال التجربة، ثم الخطة المجانية ما لم ترقِّ. لا حاجة لبطاقة.", or: "أو احجز جولة مجانية" },
    help: { title: "لست متأكدًا أي خطة تناسب أكاديميتك؟", body: "أخبرنا بعدد طلابك وسنوصي لك بخطة.", cta: "تحدث عبر واتساب" },
    own: {
      eyebrow: "امتلكه بالكامل",
      name: "علامتك، برنامجك",
      price: "₹1.5 lakh",
      note: "ترخيص لمرة واحدة + صيانة سنوية",
      description: "للمؤسسات متعددة الفروع التي ترغب في تشغيل المنصة باسمها ونطاقها، على بنية تحتية تختارها، دون تكلفة لكل مقعد.",
      features: ["علامتك التجارية وشعارك ونطاقك", "استضافة على بنية تحتية تختارها", "كل ما في خطة Growth", "صيانة سنوية: تحديثات وإصلاحات ودعم"],
      cta: "تحدث مع فريق المبيعات",
    },
    notes: [
      "الأسعار لا تشمل الضرائب المطبقة مثل ضريبة السلع والخدمات.",
      "ادفع سنويًا ووفّر — يظهر التوفير على كل خطة.",
      "يمكنك تغيير خطتك أو إلغاؤها في أي وقت من لوحة الإدارة. اطلع على",
      "تُعرض الأسعار بالروبية الهندية في الهند وبالدولار الأمريكي في بقية الدول. تحتاج الدرهم أو عملة أخرى؟ اسألنا وسنرسل لك عرضًا.",
      "وصلت إلى حد الطلاب أو الموظفين أو ساعات الحصص المباشرة؟ تتوقف الإضافات الجديدة حتى تضيف إضافة أو تنتقل إلى خطة أعلى. لا يُحذف أي شيء موجود في حسابك.",
    ],
    termsLink: "شروط الخدمة",
    and: "و",
    privacyLink: "سياسة الخصوصية",
    rightsReserved: (year: number, brandName: string) => `© ${year} ${brandName}. جميع الحقوق محفوظة.`,
    loading: "جارٍ تحميل الخطط…",
  },
};

function ToggleGroup<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <div role="tablist" className="inline-flex gap-1 rounded-full border border-[#EFE3D7] bg-white p-1">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn("rounded-full px-4 py-2 text-xs font-semibold transition-colors", active ? "bg-[#C2410C] text-white" : "text-[#6B4A3A] hover:text-[#4A2718]")}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface CardProps {
  name: string;
  price: string;
  priceNote: string;
  ribbon?: string;
  saving?: string;
  description?: string | null;
  highlighted?: boolean;
  ctaLabel: string;
  ctaTo: string;
  note?: string;
  secondary?: { label: string; to: string };
  /** Four plans side by side: a little less padding and a smaller price so each card stays readable. */
  compact?: boolean;
  children: React.ReactNode;
}

/** Plan code constants for tracking analytics on plan-card CTAs. */
const PLAN_CODE: Record<string, string> = {
  free: "free",
  basic: "basic",
  pro: "pro",
  growth: "growth",
};

/** One plan: price and the direct sign-up button up top, then the same comparison rows on every card. */
function PlanCard({ name, price, priceNote, ribbon, saving, description, highlighted, ctaLabel, ctaTo, note, secondary, compact, children }: CardProps) {
  return (
    <article className={cn(CARD, "relative flex h-full min-w-0 flex-col overflow-hidden p-6 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:shadow-[0_24px_60px_-34px_rgba(194,65,12,.42)] sm:p-7", compact && "lg:p-6", highlighted && "border-[#EA580C] ring-2 ring-[#EA580C]/20")}>
      {highlighted && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: ACCENT_GRADIENT }} />}
      <div className="flex min-h-[3rem] items-start justify-between gap-3">
        <h2 className="font-display min-w-0 text-[1.4rem] font-extrabold leading-tight tracking-[-0.025em] text-[#4A2718] rtl:tracking-normal">{name}</h2>
        {ribbon && <span className={cn("mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.06em] rtl:tracking-normal", highlighted ? "bg-[#C2410C] text-white" : "bg-[#ECFDF3] text-[#047857]")}>{ribbon}</span>}
      </div>
      {/* A blank line is kept only when some sibling plan has a description, so prices stay aligned; with none it collapses. */}
      {description !== undefined && <p className="mt-2 min-h-[3.25rem] text-sm leading-relaxed text-[#5B6472]">{description || <span aria-hidden="true">&nbsp;</span>}</p>}
      <div className="mt-5 flex min-h-[3.25rem] flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn("font-display font-extrabold leading-none tracking-[-0.03em] text-[#4A2718] rtl:tracking-normal", compact ? "text-[clamp(2rem,2.5vw,2.6rem)]" : "text-[clamp(2.4rem,3.6vw,3.1rem)]")}>{price}</span>
        <span className="text-sm font-semibold text-[#5B6472]">{priceNote}</span>
      </div>
      <p className={cn("mt-2 h-6 text-xs font-semibold", saving ? "text-[#C2410C]" : "text-transparent")} aria-hidden={!saving}>{saving ?? "."}</p>
      <Link
        to={ctaTo}
        onClick={() => trackMarketingEvent("sales_cta_clicked", "/pricing", `plan:${PLAN_CODE[name.toLowerCase()] ?? name.toLowerCase()}`)}
        className={cn(highlighted ? CTA_ORANGE : CTA_DARK, "mt-4 min-h-12 w-full min-w-0 !rounded-2xl !px-4 text-center text-sm normal-case tracking-normal")}
      >
        {ctaLabel} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
      </Link>
      {/* Fixed-height slots so the comparison rows line up across cards. */}
      <p className="mt-2.5 min-h-[2.5rem] text-center text-xs leading-relaxed text-[#5B6472]">{note}</p>
      <div className="flex h-6 items-center justify-center">
        {secondary && (
          <Link
            to={secondary.to}
            onClick={() => trackMarketingEvent("sales_cta_clicked", "/pricing", `plan:${PLAN_CODE[name.toLowerCase()] ?? name.toLowerCase()}:walkthrough`)}
            className="text-sm font-semibold text-[#C2410C] hover:underline"
          >
            {secondary.label}
          </Link>
        )}
      </div>
      <div className="mt-6 flex flex-1 flex-col gap-6 border-t border-[#EFE3D7] pt-6">{children}</div>
    </article>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-xs font-bold uppercase tracking-[0.08em] text-[#5B6472] rtl:tracking-normal">{children}</p>;
}

/** A row that is either included (orange tick) or not (grey dash / lock). */
function Row({ on, label, locked }: { on: boolean; label: string; locked?: boolean }) {
  const Off = locked ? Lock : Minus;
  return (
    <li className="flex min-h-[2.5rem] items-start gap-2.5">
      {on ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" /> : <Off className="mt-0.5 h-4 w-4 shrink-0 text-[#A8A29E]" />}
      <span className={cn("text-sm leading-relaxed", on ? "text-[#4A2718]" : "text-[#6B645E]")}>{!on && <span className="sr-only">Not included: </span>}{label}</span>
    </li>
  );
}

function Bullets({ items }: { items: string[] }) {
  return <ul className="flex flex-col gap-2.5">{items.map((f) => <Row key={f} on label={f} />)}</ul>;
}

export default function Pricing() {
  useLightBrandScope();
  const brand = useBrand();
  const [lang] = useLang();
  const t = T[lang];
  const [cycle, setCycle] = useState<Cycle>("Month");
  const [plans, setPlans] = useState<PublicPlan[]>(FALLBACK_PLANS);
  const [loading, setLoading] = useState(apiEnabled());
  const currency = useMemo(detectMarketCurrency, []);
  // Self-service signup settings (same source as /signup). Assumed on until they load, so the buttons don't flicker.
  const [signup, setSignup] = useState({ enabled: true, trialDays: 14 });

  // The billing system is the source of truth for prices and limits; the fallback only shows if it can't be reached.
  useEffect(() => {
    if (!apiEnabled()) return;
    let active = true;
    saasPublic.plans()
      .then((list) => { if (active && list.length > 0) setPlans(list); })
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!apiEnabled()) return;
    let active = true;
    saasPublic.settings()
      .then((s) => { if (active) setSignup({ enabled: s.enabled, trialDays: s.trialDays }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const visible = useMemo(() => {
    const monthly = (p: PublicPlan) => planPrice(p, "Month", currency)?.amount ?? Number.MAX_SAFE_INTEGER;
    return plans.filter((p) => p.prices.some((x) => x.currency === "INR" || x.currency === currency)).sort((a, b) => monthly(a) - monthly(b));
  }, [plans, currency]);
  // Structured data always states INR, the currency academies are actually billed in, whatever the visitor sees on screen.
  const jsonLd = useMemo(() => {
    const offers = visible.flatMap((p) =>
      p.prices.filter((x) => x.currency === "INR").map((x) => ({
        "@type": "Offer",
        name: `${p.name} (${x.billingInterval === "Year" ? "yearly" : "monthly"})`,
        price: x.amount,
        priceCurrency: "INR",
        url: "https://meettomanage.cloud/pricing",
      })),
    );
    return {
      "@context": "https://schema.org",
      "@graph": [
        // Google rejects a SoftwareApplication with no offers, so it is left out until the plans have loaded.
        ...(offers.length ? [{ "@type": "SoftwareApplication", "@id": "https://meettomanage.cloud/#software", name: "Meet to Manage", applicationCategory: "EducationalApplication", operatingSystem: "Web, iOS, Android", offers }] : []),
        // Product schema for price/carousel rich results alongside SoftwareApplication.
        ...(offers.length ? [{ "@type": "Product", name: "Meet to Manage", description: "Academy management software for coaching institutes and tuition centres.", applicationCategory: "EducationalApplication", offers }] : []),
        { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: "https://meettomanage.cloud/" },
          { "@type": "ListItem", position: 2, name: "Pricing", item: "https://meettomanage.cloud/pricing" },
        ] },
        { "@type": "FAQPage", mainEntity: [
          { "@type": "Question", name: "How does Meet to Manage pricing work?", acceptedAnswer: { "@type": "Answer", text: "One simple price per academy with no per-student or per-teacher fees. This includes live classes, admissions, automatic fee collection, attendance and a parent app." } },
          { "@type": "Question", name: "Is there a free plan?", acceptedAnswer: { "@type": "Answer", text: "Yes. The free plan supports up to 75 students with online fees, class recordings and your own branding. No credit card required to start." } },
          { "@type": "Question", name: "What payment methods do you accept?", acceptedAnswer: { "@type": "Answer", text: "Payments are processed through Razorpay and Cashfree, accepting UPI, debit cards, credit cards and net banking." } },
          { "@type": "Question", name: "Can I cancel my subscription anytime?", acceptedAnswer: { "@type": "Answer", text: "Yes, you can cancel at any time with no penalties. Your academy data remains accessible until the end of your current billing period." } },
          { "@type": "Question", name: "Do you offer yearly billing?", acceptedAnswer: { "@type": "Answer", text: "Yes. Select yearly billing to compare the annual rate and savings for each plan." } },
        ] },
      ],
    };
  }, [visible]);
  const paid = visible.filter((p) => !isFreePlan(p));
  const popularCode = popularPlanCode(paid);
  const fourUp = visible.length >= 4;
  const anyDescription = visible.some((p) => !!p.description);

  function limitLines(plan: PublicPlan): string[] {
    const num = (v: number, fmt: (n: number) => string) => (v === -1 ? t.unlimited : fmt(v));
    const lines: string[] = [];
    const students = entitlement(plan, "max_students");
    const staff = entitlement(plan, "max_staff");
    const storage = entitlement(plan, "max_storage_mb");
    const minutes = entitlement(plan, "max_session_minutes_per_month");
    const retention = entitlement(plan, "recording_retention_days");
    if (students !== undefined) lines.push(t.limits.students(num(students, (n) => n.toLocaleString("en-IN"))));
    if (staff !== undefined) lines.push(t.limits.staff(num(staff, (n) => n.toLocaleString("en-IN"))));
    if (storage !== undefined) lines.push(t.limits.storage(num(storage, (n) => `${(n / 1024).toLocaleString("en-IN", { maximumFractionDigits: 0 })} GB`)));
    if (minutes !== undefined) lines.push(t.limits.hours(num(minutes, (n) => Math.round(n / 60).toLocaleString("en-IN"))));
    if (retention !== undefined && retention !== 0) lines.push(t.limits.recordings(num(retention, t.days)));
    return lines;
  }

  return (
    <div className="theme-light-scope marketing-square min-h-screen bg-white text-[#171B22]">
      <Seo
        pageKey="pricing"
        title="Pricing: Academy Management Software Plans | Meet to Manage"
        description="One simple price per academy with live classes, admissions, automatic fee collection and a parent app included. Start free, or pay monthly or yearly."
        path="/pricing"
        jsonLd={jsonLd}
      />

      <MarketingNav />

      <main>
      <MarketingHero eyebrow={t.eyebrow} title={t.heading} sub={t.subheading(brand.name)} overlap>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <ToggleGroup value={cycle} onChange={setCycle} options={(["Month", "Year"] as Cycle[]).map((value) => ({ value, label: t.cycle[value] }))} />
        </div>
      </MarketingHero>

      <section className="mx-auto max-w-[1280px] px-5 pb-[clamp(72px,8vw,120px)]">
        {loading && <p className="mb-4 text-center text-sm text-[#5B6472]" aria-live="polite">{t.loading}</p>}
        {lang === "en" && <div className={cn(HERO_OVERLAP, "mb-6 overflow-hidden rounded-3xl border border-[#F0B98C] bg-gradient-to-br from-[#FFF7ED] via-[#FFF1E6] to-[#FFE4D1] p-6 text-[#4A2718] shadow-[0_28px_70px_-42px_rgba(154,52,18,0.35)] sm:p-8")}>
          <div className="grid gap-7 lg:grid-cols-[1.25fr_.75fr] lg:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#C2410C]">Founding customer package · first 5 coaching institutes</p>
              <h2 className="font-display mt-3 text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl">Move fee collection and daily administration into one system.</h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#6B4A3A]">Built for institutes managing 100–500 active students. Your first year includes spreadsheet migration, fee-plan configuration, staff setup and guided training—not just software access.</p>
              <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
                {["Up to 500 active students", "Admissions, fees, attendance and reports", "Student and prospect spreadsheet migration", "Two live staff-training sessions", "30-day guided launch", "Named onboarding contact"].map((item) => <li key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" />{item}</li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-[#F2C7A7] bg-white/90 p-5 text-[#4A2718] shadow-sm sm:p-6">
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#C2410C]">Founding annual price</p>
              <p className="font-display mt-2 text-4xl font-extrabold">{localizeInrText("₹24,999", currency)}</p>
              <p className="text-sm text-[#5B6472]">for the first year · {currency === "INR" ? "plus GST" : "plus applicable taxes"}</p>
              <p className="mt-4 text-xs leading-5 text-[#5B6472]">Subject to onboarding fit and the published founding-customer agreement. Renewal price is confirmed in writing before purchase.</p>
              <Link
                to="/get-started?plan=founding-500&cycle=Year&intent=migration&from=pricing-founding"
                onClick={() => trackMarketingEvent("sales_cta_clicked", "/pricing", "founding-500:apply")}
                className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 font-bold text-white hover:bg-[#9A3412]"
              >Apply for a founding place <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
        </div>}
        {lang === "en" && <div className="mb-6 grid gap-3 rounded-3xl border border-[#EBCFB7] bg-[#FFF8F3] p-4 sm:grid-cols-3 sm:p-5">
          {[
            { stage: "Tuition centre", plan: plans.find((plan) => plan.code === "basic")?.name ?? academyPricing.basic.name, reason: "Online fees, your branding and class recordings for up to 75 students." },
            { stage: "Growing academy", plan: "Pro", reason: "Add admissions, reports, payouts and WhatsApp for up to 250 students." },
            { stage: "Multi-batch institute", plan: "Growth", reason: "Larger teams, server recording, a 90-day archive and API access." },
          ].map((item) => <div key={item.plan} className="rounded-2xl bg-white p-4"><p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C2410C]">{item.stage}</p><p className="mt-1 font-display text-lg font-extrabold text-[#4A2718]">Choose {item.plan}</p><p className="mt-1 text-sm leading-relaxed text-[#5B6472]">{item.reason}</p></div>)}
        </div>}
        <div className={cn("grid grid-cols-1 gap-5 md:grid-cols-2 lg:auto-rows-fr lg:items-stretch", lang !== "en" && HERO_OVERLAP, fourUp ? "xl:grid-cols-4" : visible.length >= 3 ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
          {visible.map((plan) => {
            const free = isFreePlan(plan);
            const month = planPrice(plan, "Month", currency);
            const year = planPrice(plan, "Year", currency);
            const chosen = cycle === "Year" && year ? year : month ?? year!;
            const shownCycle: Cycle = chosen === year ? "Year" : "Month";
            const walkthroughTo = `/get-started?plan=${encodeURIComponent(plan.code)}&cycle=${shownCycle}`;
            const freeMonths = month && year && month.amount > 0 ? Math.floor(12 - year.amount / month.amount) : 0;
            // A trial length set on the plan itself (Platform > Plans) wins over the site-wide signup setting.
            const planTrialDays = plan.trialDays > 0 ? plan.trialDays : signup.trialDays;
            const cta = free
              ? { label: signup.enabled ? t.freeCta : t.requestCta, to: `/signup?plan=${encodeURIComponent(plan.code)}`, note: t.freeNote, secondary: undefined }
              : signup.enabled && planTrialDays > 0
                ? { label: t.trial.cta(planTrialDays), to: `/signup?plan=trial&for=${encodeURIComponent(plan.code)}`, note: t.trial.note, secondary: { label: t.trial.or, to: walkthroughTo } }
                : { label: t.planCta, to: walkthroughTo, note: t.reassure, secondary: undefined };
            return (
              <PlanCard
                key={plan.id}
                name={plan.name}
                price={`${chosen.approximate && chosen.amount > 0 ? "≈ " : ""}${formatMarketPrice(chosen.amount, chosen.currency)}`}
                priceNote={free ? t.freeForever : t.perCycle[shownCycle]}
                ribbon={free ? t.freeBadge : plan.code === popularCode ? t.popular : undefined}
                saving={shownCycle === "Year" && freeMonths > 0 ? t.monthsFree(freeMonths) : undefined}
                description={anyDescription ? plan.description : undefined}
                highlighted={plan.code === popularCode}
                compact={fourUp}
                ctaLabel={cta.label}
                ctaTo={cta.to}
                note={cta.note}
                secondary={cta.secondary}
              >
                <div>
                  <SectionTitle>{t.modulesTitle}</SectionTitle>
                  <ul className="flex flex-col gap-2.5">
                    {MODULE_ROWS.map((row) => <Row key={row.id} on={hasModules(plan, row.modules)} locked label={t.modules[row.id]} />)}
                  </ul>
                </div>
                <div>
                  <SectionTitle>{t.limitsTitle}</SectionTitle>
                  <Bullets items={limitLines(plan)} />
                </div>
                <div>
                  <SectionTitle>{t.featuresTitle}</SectionTitle>
                  <ul className="flex flex-col gap-2.5">
                    {Object.keys(t.features).map((key) => {
                      const on = (entitlement(plan, key) ?? 0) >= 1;
                      const label = key === "feature_recordings" && on ? t.recordingKind[recordsOnServer(plan) ? "server" : "browser"] : t.features[key];
                      return <Row key={key} on={on} label={label} />;
                    })}
                  </ul>
                </div>
              </PlanCard>
            );
          })}
        </div>

        {/* Own brand: a wide strip under the self-service plans, sold through a contact-first sales flow. */}
        <div className="mt-6 grid gap-6 rounded-3xl border border-[#F0B98C] bg-gradient-to-br from-[#FFF7ED] via-[#FFF1E6] to-[#FFE4D1] p-7 text-[#4A2718] shadow-[0_24px_60px_-42px_rgba(154,52,18,.4)] sm:p-9 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#C2410C] rtl:tracking-normal"><Building2 className="h-4 w-4" />{t.own.eyebrow}</p>
            <h2 className="font-display mt-2 text-2xl font-extrabold tracking-[-0.02em] rtl:tracking-normal sm:text-3xl">{t.own.name}</h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#6B4A3A]">{t.own.description}</p>
            <p className="mt-4 text-sm"><span className="font-display text-xl font-extrabold">{localizeInrText(t.own.price, currency)}</span> <span className="text-[#7C5A49]">· {t.own.note}</span></p>
          </div>
          <div className="flex flex-col gap-5">
            <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {t.own.features.map((f) => <li key={f} className="flex items-start gap-2.5 text-sm text-[#5C3828]"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" />{f}</li>)}
            </ul>
            <Link to="/get-started?intent=enterprise&from=pricing-own-brand" onClick={() => trackMarketingEvent("sales_cta_clicked", "/pricing", "own-brand:contact")} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#C2410C] px-6 py-3.5 text-sm font-bold uppercase text-white shadow-sm transition-colors hover:bg-[#9A3412] sm:w-fit">
              {t.own.cta} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
            </Link>
          </div>
        </div>

        {/* Add-ons: sold on request for now, so academies grow without jumping a whole plan. */}
        <div className="mt-6 rounded-3xl border border-[#EFE3D7] bg-[#FFF8F2] p-7 sm:p-9">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-extrabold text-[#4A2718] sm:text-2xl">{t.addons.title}</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-[#5B6472]">{t.addons.body}</p>
            </div>
            <a
              href="https://wa.me/919344773231?text=I%27d%20like%20an%20add-on%20for%20my%20Meet%20to%20Manage%20plan"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackMarketingEvent("whatsapp_clicked", "/pricing", "addons")}
              className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-[#C2410C] hover:underline"
            >
              <MessageCircle className="h-4 w-4" /> {t.addons.cta}
            </a>
          </div>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {t.addons.items.map((a) => (
              <li key={a.name} className="rounded-2xl bg-white p-4 ring-1 ring-[#EFE3D7]">
                <p className="text-sm font-semibold text-[#4A2718]">{a.name}</p>
                <p className="mt-1 text-sm text-[#C2410C]">{localizeInrText(a.price, currency)}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* How self-service signup works. */}
        <div className="mt-16 text-center">
          <h2 className={H2_SM}>{t.steps.title}</h2>
          <ol className="mt-8 grid gap-4 text-start sm:grid-cols-3">
            {t.steps.items.map((step, i) => {
              const Icon = [MousePointerClick, Globe2, LogIn][i];
              return (
                <li key={step.title} className={cn(CARD, "flex gap-4 p-6 shadow-none")}>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF3EA] text-[#EA580C]"><Icon className="h-5 w-5" /></span>
                  <span>
                    <span className="block text-xs font-bold text-[#C2410C]">{i + 1}</span>
                    <span className="block font-display text-base font-extrabold text-[#4A2718]">{step.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-[#5B6472]">{step.body}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          {signup.enabled && (
            <Link
              to="/signup"
              onClick={() => trackMarketingEvent("sales_cta_clicked", "/pricing", "self-serve:signup")}
              className={cn(CTA_ORANGE, "mt-8 !rounded-2xl")}
            >
              {t.freeCta} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
            </Link>
          )}
        </div>

        {lang === "en" && <Snowfall />}
        {lang === "en" && <YearEndOfferCard page="/pricing" className="mt-12" />}

        <div className="mx-auto mt-12 flex max-w-2xl flex-col items-center gap-4 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#5B6472] rtl:tracking-normal">{t.trusted.title}</p>
          <Link to="/customers" className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C2410C]">
            <img loading="lazy" src="/clients/ace-education.webp" alt="ACE Education (I)" width={56} height={56} className="h-14 w-14 rounded-full object-cover ring-1 ring-black/10" />
            <img loading="lazy" src="/clients/thereader-128.webp" alt="The Reader Nest" width={56} height={56} className="h-14 w-14 rounded-full object-cover ring-1 ring-black/10" />
            <img loading="lazy" src="/clients/alphabet.webp" alt="Alphabet — Jolly Phonics & Storytelling" width={800} height={400} className="h-14 w-auto object-contain" />
            <img loading="lazy" src="/clients/reading-owl.webp" alt="The Reading Owl" width={240} height={204} className="h-14 w-auto object-contain" />
            <img loading="lazy" src="/clients/the-alphabet.webp" alt="The Alphabet" width={800} height={429} className="h-14 w-auto object-contain" />
          </Link>
          <p className="text-sm text-[#5B6472]"><span>Razorpay payments</span> · <span>Cashfree payments</span></p>
          <Link to="/customers" className="text-sm font-semibold text-[#C2410C] hover:underline">{t.trusted.all}</Link>
        </div>

        <div className="mx-auto mt-12 flex max-w-2xl flex-col items-center gap-3 rounded-2xl border border-[#EFE3D7] bg-[#FFF8F2] px-6 py-6 text-center">
          <p className="font-display text-lg font-extrabold text-[#4A2718] rtl:tracking-normal">{t.help.title}</p>
          <p className="text-sm text-[#5B6472]">{t.help.body}</p>
          <a
            href="https://wa.me/919344773231?text=Which%20Meet%20to%20Manage%20plan%20fits%20my%20academy%3F"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackMarketingEvent("whatsapp_clicked", "/pricing", "help")}
            className={cn(CTA_DARK, "!rounded-2xl")}
          >
            <MessageCircle className="h-4 w-4" /> {t.help.cta}
          </a>
        </div>

        <div className="mx-auto mt-10 flex max-w-2xl flex-col gap-2 text-center text-sm text-[#5B6472]">
          <p>{t.notes[0]}</p>
          <p>{t.notes[1]}</p>
          <p>
            {t.notes[2]}{" "}
            <Link to="/legal/terms" className="font-semibold text-[#C2410C] hover:underline">{t.termsLink}</Link> {t.and}{" "}
            <Link to="/privacy" className="font-semibold text-[#C2410C] hover:underline">{t.privacyLink}</Link>.
          </p>
          <p>{t.notes[3]}</p>
          <p>{t.notes[4]}</p>
        </div>
      </section>
      </main>

      <MarketingFooter />
      <PricingExitIntent />
    </div>
  );
}
