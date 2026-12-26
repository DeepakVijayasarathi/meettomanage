import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { trackMarketingEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";

/** Christmas and New Year offer: free data migration and setup for centres that book before the end date. Both pieces hide
 *  themselves after the deadline, so nothing has to be removed by hand and an expired offer is never shown. The countdown
 *  counts down to the real deadline. Change the constants below to run a different offer. */
const OFFER_ENDS_AT = new Date("2027-01-05T23:59:59+05:30");
const OFFER_END_LABEL = "5 January 2027";
const OFFER_LINK = "/get-started?intent=migration&from=year-end-offer";

export function isYearEndOfferLive(now: Date = new Date()): boolean {
  return now.getTime() <= OFFER_ENDS_AT.getTime();
}

export function offerTimeLeft(now: Date = new Date()) {
  const ms = Math.max(0, OFFER_ENDS_AT.getTime() - now.getTime());
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

function useNow(tickMs: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), tickMs);
    return () => window.clearInterval(id);
  }, [tickMs]);
  return now;
}

/** Keyframes live next to the component. Motion stops for visitors who ask for reduced motion. */
const CSS = `
@keyframes ye-snow{0%{transform:translate3d(0,-12%,0);opacity:0}10%{opacity:.95}100%{transform:translate3d(var(--ye-drift,14px),118%,0);opacity:0}}
@keyframes ye-float{0%,100%{transform:translateY(0) rotate(-5deg)}50%{transform:translateY(-7px) rotate(5deg)}}
@keyframes ye-wave{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(10deg)}}
@keyframes ye-twinkle{0%,100%{opacity:.2;transform:scale(.7)}50%{opacity:1;transform:scale(1.25)}}
@keyframes ye-shine{from{background-position:-220% 0}to{background-position:220% 0}}
@keyframes ye-pop{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes ye-bounce{0%,100%{transform:translateY(0)}40%{transform:translateY(-10px)}60%{transform:translateY(-3px)}}
.ye-snow{position:absolute;top:0;color:#fff;pointer-events:none;animation:ye-snow var(--ye-dur,8s) linear var(--ye-delay,0s) infinite}
.ye-float{display:inline-block;animation:ye-float 3.4s ease-in-out infinite}
.ye-wave{display:inline-block;transform-origin:70% 80%;animation:ye-wave 1.8s ease-in-out infinite}
.ye-twinkle{position:absolute;animation:ye-twinkle var(--ye-dur,2.4s) ease-in-out var(--ye-delay,0s) infinite}
.ye-bounce{display:inline-block;animation:ye-bounce 2.2s ease-in-out infinite}
.ye-shine{background-image:linear-gradient(100deg,#fff 30%,#FDE68A 45%,#fff 60%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:ye-shine 3.2s linear infinite}
.ye-pop{animation:ye-pop 1.8s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.ye-snow,.ye-float,.ye-wave,.ye-twinkle,.ye-bounce,.ye-shine,.ye-pop{animation:none!important}.ye-shine{color:#fff;background:none}.ye-snow{display:none}}
`;

const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  size: 10 + ((i * 5) % 10),
  dur: `${7 + ((i * 3) % 6)}s`,
  delay: `${-((i * 7) % 9)}s`,
  drift: `${((i % 2) * 2 - 1) * (10 + (i % 4) * 6)}px`,
}));

function Snow({ count = FLAKES.length }: { count?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {FLAKES.slice(0, count).map((f, i) => (
        <span key={i} className="ye-snow" style={{ left: f.left, fontSize: f.size, ["--ye-dur" as string]: f.dur, ["--ye-delay" as string]: f.delay, ["--ye-drift" as string]: f.drift }}>❄</span>
      ))}
    </div>
  );
}

/** Slim, animated strip for the top of a page. */
export function YearEndOfferBanner({ page }: { page: string }) {
  const now = useNow(60_000);
  if (!isYearEndOfferLive(now)) return null;
  const { days } = offerTimeLeft(now);
  return (
    <div role="region" aria-label="Christmas and New Year offer" className="relative overflow-hidden bg-gradient-to-r from-[#7F1D1D] via-[#B91C1C] to-[#9A3412] text-white">
      <style>{CSS}</style>
      <Snow count={10} />
      <Link
        to={OFFER_LINK}
        onClick={() => trackMarketingEvent("sales_cta_clicked", page, "year-end-offer:banner")}
        className="relative mx-auto flex max-w-[1200px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2.5 text-center text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
      >
        <span aria-hidden="true" className="ye-wave text-xl">🎅</span>
        <span><span className="ye-shine font-extrabold">Merry Christmas &amp; Happy New Year!</span> Free data migration and setup when you book by {OFFER_END_LABEL}.</span>
        <span className="inline-flex items-center gap-2">
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold text-[#FDE68A]">{days === 0 ? "Last day" : `${days} day${days === 1 ? "" : "s"} left`}</span>
          <span className="ye-pop inline-flex items-center gap-1 rounded-full bg-[#FDE68A] px-3 py-1 text-xs font-extrabold text-[#7F1D1D]">Claim it <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></span>
        </span>
        <span aria-hidden="true" className="ye-float hidden text-xl sm:inline-block">🎄</span>
      </Link>
    </div>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-[64px] rounded-2xl bg-white/12 px-3 py-2 text-center ring-1 ring-white/25 backdrop-blur-sm">
      <div className="font-display text-2xl font-extrabold tabular-nums text-[#FDE68A] sm:text-3xl">{String(value).padStart(2, "0")}</div>
      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/80">{label}</div>
    </div>
  );
}

/** Large animated card for the pricing page. */
export function YearEndOfferCard({ page, className }: { page: string; className?: string }) {
  const now = useNow(1000);
  if (!isYearEndOfferLive(now)) return null;
  const t = offerTimeLeft(now);
  return (
    <section aria-label="Christmas and New Year offer" className={cn("relative mx-auto max-w-3xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#7F1D1D] via-[#B91C1C] to-[#C2410C] px-6 py-9 text-center text-white shadow-[0_30px_80px_-40px_rgba(127,29,29,.9)] sm:px-10", className)}>
      <style>{CSS}</style>
      <Snow />
      <span aria-hidden="true" className="ye-twinkle left-[8%] top-[18%] text-2xl" style={{ ["--ye-delay" as string]: "0s" }}>✨</span>
      <span aria-hidden="true" className="ye-twinkle right-[10%] top-[14%] text-2xl" style={{ ["--ye-delay" as string]: "0.8s" }}>🎆</span>
      <span aria-hidden="true" className="ye-twinkle left-[14%] bottom-[16%] text-xl" style={{ ["--ye-delay" as string]: "1.5s" }}>⭐</span>
      <span aria-hidden="true" className="ye-twinkle right-[16%] bottom-[18%] text-xl" style={{ ["--ye-delay" as string]: "0.4s" }}>✨</span>

      <div className="relative">
        <div aria-hidden="true" className="flex items-end justify-center gap-3 text-5xl sm:text-6xl">
          <span className="ye-float">🎄</span>
          <span className="ye-wave text-6xl sm:text-7xl">🎅</span>
          <span className="ye-bounce">🎁</span>
        </div>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#FDE68A]">Christmas &amp; New Year offer</p>
        <h2 className="font-display mt-3 text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl"><span className="ye-shine">Merry Christmas &amp; Happy New Year 2027!</span></h2>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-white/90 sm:text-base">Book before {OFFER_END_LABEL} and we migrate your students, batches and fee records and set up your academy, <strong className="text-[#FDE68A]">free of charge</strong>.</p>

        <div role="timer" aria-label={`Time left: ${t.days} days, ${t.hours} hours, ${t.minutes} minutes`} className="mt-6 flex justify-center gap-2.5 sm:gap-3">
          <Tile value={t.days} label="Days" />
          <Tile value={t.hours} label="Hours" />
          <Tile value={t.minutes} label="Mins" />
          <Tile value={t.seconds} label="Secs" />
        </div>

        <Link
          to={OFFER_LINK}
          onClick={() => trackMarketingEvent("sales_cta_clicked", page, "year-end-offer:card")}
          className="ye-pop mt-7 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#FDE68A] px-8 text-sm font-extrabold text-[#7F1D1D] shadow-lg transition-colors hover:bg-[#FCD34D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Claim the offer <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
        <p className="mt-3 text-xs text-white/75">Offer ends {OFFER_END_LABEL}. No payment details needed to book.</p>
      </div>
    </section>
  );
}
