import { Link } from "react-router-dom";
import { ArrowRight, BadgeIndianRupee, BarChart3, Check, Handshake, Link2, ShieldCheck, Users } from "lucide-react";
import { PageShell } from "./PageShell";

const steps = [
  { icon: Handshake, title: "Apply and get approved", copy: "Tell us about your audience, channels and experience supporting education businesses." },
  { icon: Link2, title: "Receive your referral link", copy: "Approved partners receive a trackable link and campaign guidance for qualified institute referrals." },
  { icon: BarChart3, title: "Track qualified outcomes", copy: "Referral status is measured from introduction through demo, activation and eligible paid conversion." },
  { icon: BadgeIndianRupee, title: "Earn on eligible sales", copy: "Commission, attribution window and payout terms are confirmed in your partner agreement before promotion begins." },
];

const fit = [
  "Education consultants and institute-growth advisers",
  "Teacher communities, creators and course-business educators",
  "Implementation, migration and training partners",
  "Agencies serving coaching institutes and tuition centres",
  "Technology and payment partners in the education ecosystem",
  "Existing customers with a relevant professional network",
];

export default function Affiliates() {
  return (
    <PageShell
      eyebrow="Meet to Manage partner programme"
      title="Help coaching institutes operate better—and earn for qualified referrals."
      sub="Introduce Meet to Manage to education businesses that need stronger admissions, fee collection, attendance and daily administration. We provide the product story, demo support and transparent referral handling."
      seo={{
        title: "Affiliate Programme for Education Partners | Meet to Manage",
        description: "Join the Meet to Manage affiliate programme and refer coaching institutes that need admissions, fees, attendance and academy-management software.",
        path: "/affiliates",
      }}
      jsonLd={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: "Meet to Manage Affiliate Programme",
        description: "Affiliate and referral programme for education-industry partners.",
        url: "https://meettomanage.cloud/affiliates",
      }}
    >
      <section className="border-y border-[#F0DDCC] bg-[#FFF8F2] py-14 sm:py-20">
        <div className="mx-auto max-w-[1180px] px-5">
          <figure className="overflow-hidden rounded-[30px] border border-[#EBCFB7] bg-white p-2 shadow-[0_28px_70px_-42px_rgba(154,52,18,.55)] sm:p-3">
            <img src="/marketing/affiliate-education-partnership.png" alt="Education consultants and a coaching institute owner discussing a Meet to Manage partnership" width="1536" height="1024" loading="eager" decoding="async" className="h-[280px] w-full rounded-[22px] object-cover object-center sm:h-[420px]" />
          </figure>
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, copy }, index) => (
              <article key={title} className="rounded-[24px] border border-[#EBCFB7] bg-white p-6 shadow-[0_18px_45px_-35px_rgba(154,52,18,.45)]">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF0E4] text-[#C2410C]"><Icon className="h-5 w-5" /></span>
                  <span className="text-xs font-extrabold tracking-[.14em] text-[#B8A394]">0{index + 1}</span>
                </div>
                <h2 className="mt-6 text-lg font-extrabold tracking-[-.02em] text-[#1C1917]">{title}</h2>
                <p className="mt-3 text-sm leading-6 text-[#625B55]">{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-[1180px] px-5">
          <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
            <div>
            <p className="text-xs font-extrabold uppercase tracking-[.14em] text-[#C2410C]">Built for credible introductions</p>
            <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-[-.035em] text-[#1C1917] sm:text-4xl">A partner programme designed around customer fit—not link volume.</h2>
            <p className="mt-5 max-w-xl leading-7 text-[#625B55]">We review every application and prioritise partners who already help coaching institutes with growth, operations, technology or training. No spam, misleading claims or unsolicited bulk outreach.</p>
            </div>
            <div className="overflow-hidden rounded-[28px] border border-[#EBCFB7] bg-[#FFFBF7] p-2 shadow-[0_24px_60px_-42px_rgba(154,52,18,.5)]">
              <img src="/marketing/affiliate-referral-growth.png" alt="Education partners reviewing referral conversion and academy growth results" width="1448" height="1086" loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded-[21px] object-cover" />
            </div>
          </div>
          <div className="mt-10 rounded-[28px] border border-[#EBCFB7] bg-[#FFFBF7] p-6 sm:p-8">
              <div className="flex items-center gap-3"><Users className="h-6 w-6 text-[#C2410C]" /><h3 className="text-xl font-extrabold text-[#1C1917]">Who should apply</h3></div>
              <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {fit.map((item) => <li key={item} className="flex gap-3 text-sm font-semibold leading-6 text-[#4D463F]"><Check className="mt-1 h-4 w-4 shrink-0 text-[#15803D]" />{item}</li>)}
              </ul>
          </div>
        </div>
      </section>

      <section className="bg-[#FFF3E8] py-16 sm:py-20">
        <div className="mx-auto max-w-[980px] px-5 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-[#C2410C]" />
          <h2 className="mt-5 text-3xl font-extrabold tracking-[-.035em] text-[#1C1917]">Know the terms before you promote.</h2>
          <p className="mx-auto mt-4 max-w-2xl leading-7 text-[#625B55]">Approved partners receive written eligibility, attribution, commission and payout terms. Referrals must be genuine business introductions and remain subject to customer payment and programme rules.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <a href="mailto:sales@meettomanage.cloud?subject=Affiliate%20programme%20application&body=Name%3A%0AOrganisation%3A%0AAudience%20or%20network%3A%0APromotion%20channels%3A%0AWebsite%20or%20profile%3A" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#C93D09] px-6 font-bold text-white shadow-[0_12px_30px_-14px_rgba(194,65,12,.7)] transition hover:bg-[#A93308] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]">Apply to become a partner <ArrowRight className="h-4 w-4" /></a>
            <Link to="/get-started?intent=call&from=affiliates" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#D9B99F] bg-white px-6 font-bold text-[#9A3412] transition hover:border-[#C2410C] hover:bg-[#FFF8F2]">Discuss a partnership</Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
