import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, CalendarCheck2, Quote } from "lucide-react";
import { trackMarketingEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { BTN_PRIMARY } from "./MarketingNav";
import { PageShell } from "./PageShell";
import { PricingLink } from "./PricingLink";

/** Customer stories and profiles based on available customer details. */
const STORIES = [
  {
    slug: "the-reader-nest",
    name: "The Reader Nest",
    logo: "/clients/thereader-128.webp",
    image: "/clients/reader-nest/reading-photo.webp",
    imageAlt: "AI-generated illustrative scene of a mother helping a child read",
    teaser: "Every great classroom has a story behind it. Discover how The Reader Nest partnered with MeetToManage to build a learning platform around educators, students and parents.",
    tags: ["Phonics", "Public speaking", "One-to-one and group classes"],
  },
  {
    slug: "alphabet",
    name: "Alphabet",
    logo: "/clients/alphabet.webp",
    image: "/images/landing/phonics-class.webp",
    imageAlt: "AI-generated illustrative scene of a phonics lesson",
    teaser: "A world of sounds, stories and possibility. Meet Alphabet, a Jolly Phonics and storytelling academy in the Meet to Manage customer community.",
    tags: ["Jolly Phonics", "Storytelling"],
  },
];

export default function Customers() {
  return (
    <PageShell
      eyebrow="Customers"
      title="Online coaching centres run on Meet to Manage."
      sub="See how centres use one platform for live classes, enrolment, fees and the parent app."
      seo={{
        title: "Customers and Case Studies — Meet to Manage",
        description: "How online coaching centres use Meet to Manage for live classes, enrolment, fee collection and a parent app.",
        path: "/customers",
      }}
      jsonLd={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Meet to Manage customers",
        url: "https://meettomanage.cloud/customers",
        hasPart: STORIES.map((s) => ({ "@type": "Article", name: `${s.name} on Meet to Manage`, url: `https://meettomanage.cloud/customers/${s.slug}` })),
      }}
    >
      <section className="bg-white pb-[clamp(64px,7vw,104px)]">
        <div className="mx-auto mb-8 max-w-[1000px] px-5">
          <div className="grid gap-5 rounded-3xl border border-[#EBCFB7] bg-[#FFF6EE] p-7 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
            <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#C2410C]">Founding customer programme</p><h2 className="font-display mt-2 text-2xl font-extrabold">Build an attributable case study with us.</h2><p className="mt-3 text-sm leading-6 text-[#57534E]">We establish a baseline before migration, document the launch method and review measurable results after 30 and 90 days. Nothing is published without your written approval.</p></div>
            <ul className="space-y-3 text-sm font-semibold text-[#492B21]"><li className="flex gap-2"><BarChart3 className="h-5 w-5 text-[#C2410C]" />Baseline: admin hours, overdue fees and follow-up workload</li><li className="flex gap-2"><CalendarCheck2 className="h-5 w-5 text-[#C2410C]" />Dated 30- and 90-day outcome reviews</li><li className="flex gap-2"><Quote className="h-5 w-5 text-[#C2410C]" />Customer attribution and approval before publishing</li></ul>
            <Link to="/get-started?intent=case-study&from=customers" onClick={() => trackMarketingEvent("sales_cta_clicked", "/customers", "case-study:apply")} className={cn(BTN_PRIMARY, "w-fit lg:col-span-2")}>Apply for the programme <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
        <ul className="mx-auto grid max-w-[1000px] gap-5 px-5 md:grid-cols-2">
          {STORIES.map((s) => (
            <li key={s.slug}>
              <Link to={`/customers/${s.slug}`} className="group flex h-full flex-col rounded-2xl border border-[#EFE3D7] bg-white p-7 transition-all duration-300 hover:-translate-y-1 hover:border-[#F2B98A] hover:shadow-[0_24px_50px_-28px_rgba(194,65,12,0.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]">
                <img loading="lazy" src={s.image} alt={s.imageAlt} width={1536} height={1024} className="mb-6 aspect-[16/10] w-full rounded-xl object-cover object-[center_40%]" />
                <img loading="lazy" src={s.logo} alt={`${s.name} logo`} width={s.slug === "alphabet" ? 112 : 56} height={56} className={cn("h-14 ring-1 ring-black/10", s.slug === "alphabet" ? "w-28 rounded-lg object-contain" : "w-14 rounded-full object-cover")} />
                <h2 className="font-display mt-5 text-xl font-extrabold tracking-[-0.02em]">{s.name}</h2>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-[#57534E]">{s.teaser}</p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {s.tags.map((t) => <li key={t} className="rounded-full bg-[#FFEBDD] px-3 py-1 text-xs font-semibold text-[#9A3412]">{t}</li>)}
                </ul>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C]">Read the story <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:-scale-x-100" /></span>
              </Link>
            </li>
          ))}
          {/* No approved story yet, so this card states only that they're a customer. */}
          <li className="flex h-full flex-col rounded-2xl border border-[#EFE3D7] bg-white p-7">
            <div className="mb-6 flex aspect-[16/10] w-full items-center justify-center rounded-xl bg-[#FFF6EE] p-6">
              <img loading="lazy" src="/clients/reading-owl.webp" alt="The Reading Owl logo" width={240} height={204} className="h-full w-auto object-contain" />
            </div>
            <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">The Reading Owl</h2>
            <p className="mt-2 flex-1 text-[15px] leading-relaxed text-[#57534E]">The Reading Owl is part of the Meet to Manage customer community.</p>
            <a href="https://readingowl.net/" target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex w-fit items-center gap-1.5 text-sm font-bold text-[#C2410C] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]">
              Visit The Reading Owl <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /><span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
          {/* No approved story or website yet, so this card states only that they're a customer. */}
          <li className="flex h-full flex-col rounded-2xl border border-[#EFE3D7] bg-white p-7">
            <div className="mb-6 flex aspect-[16/10] w-full items-center justify-center rounded-xl bg-[#FFF6EE] p-6">
              <img loading="lazy" src="/clients/ace-education.webp" alt="ACE Education (I) logo" width={160} height={160} className="h-44 w-44 rounded-full object-contain" />
            </div>
            <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">ACE Education (I)</h2>
            <p className="mt-2 flex-1 text-[15px] leading-relaxed text-[#57534E]">ACE Education (I) is part of the Meet to Manage customer community.</p>
          </li>
          {/* A different customer from "Alphabet" above. No approved story or website yet. */}
          <li className="flex h-full flex-col rounded-2xl border border-[#EFE3D7] bg-white p-7">
            <div className="mb-6 flex aspect-[16/10] w-full items-center justify-center rounded-xl border border-[#F1E4D8] bg-white p-6">
              <img loading="lazy" src="/clients/the-alphabet.webp" alt="The Alphabet logo" width={800} height={429} className="h-auto max-h-full w-auto max-w-full object-contain" />
            </div>
            <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">The Alphabet</h2>
            <p className="mt-2 flex-1 text-[15px] leading-relaxed text-[#57534E]">The Alphabet is part of the Meet to Manage customer community.</p>
          </li>
          <li className="flex flex-col justify-center rounded-2xl border border-dashed border-[#E0CBB8] bg-[#FFF6EE] p-7">
            <h2 className="font-display text-xl font-extrabold tracking-[-0.02em]">Your centre could be next.</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#57534E]">Book a free platform walkthrough and see how your batches, fees and parent app can run in one place.</p>
            <Link to="/get-started" className={cn(BTN_PRIMARY, "mt-5 w-fit")}>Book free demo <ArrowRight className="h-4 w-4 rtl:-scale-x-100" /></Link>
            <PricingLink className="w-fit text-[#C2410C] hover:text-[#9A3412] focus-visible:outline-[#C2410C]" />
          </li>
        </ul>
      </section>
    </PageShell>
  );
}
