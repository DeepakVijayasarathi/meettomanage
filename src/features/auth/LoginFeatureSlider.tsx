import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck2, ReceiptIndianRupee, ShieldCheck, UsersRound } from "lucide-react";

/** A single, static login hero. Keeping this free of carousel state prevents image changes and layout movement. */
export function LoginFeatureSlider() {
  return (
    <div className="relative h-full overflow-hidden bg-[#18232E]">
      <img
        src="/loginpage-clean.png"
        alt="Academy team using Meet to Manage"
        className="absolute inset-0 h-full w-full scale-[1.02] object-cover object-[59%_center]"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,23,34,0.72)_0%,rgba(11,23,34,0.12)_42%,rgba(11,23,34,0.72)_100%)]" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,23,34,0.5),transparent_52%)]" />

      <div className="absolute inset-x-0 top-0 px-10 pt-10 xl:px-14 2xl:px-16">
        <div className="max-w-[570px]">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
            <ShieldCheck className="h-3.5 w-3.5 text-orange-300" /> Built for modern academies
          </span>
          <h2 className="mt-5 max-w-[520px] font-display text-[clamp(2rem,3.15vw,3.6rem)] font-extrabold leading-[1.04] tracking-[-0.045em] text-white">
            Run your academy with clarity.
          </h2>
          <p className="mt-4 max-w-[470px] text-base leading-7 text-white/80">
            One calm workspace for classes, students, collections, teachers and parent communication.
          </p>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 px-10 pb-9 xl:px-14 2xl:px-16 [@media(max-height:760px)]:pb-5">
        <div className="max-w-[620px] overflow-hidden rounded-[24px] border border-white/20 bg-[#0B1722]/70 shadow-2xl backdrop-blur-xl">
          <div className="grid grid-cols-3 divide-x divide-white/15">
            {[
              [CalendarCheck2, "Classes", "Schedule without clashes"],
              [UsersRound, "Families", "One connected record"],
              [ReceiptIndianRupee, "Collections", "Know what is due"],
            ].map(([Icon, title, copy]) => (
              <div key={String(title)} className="p-4 text-white [@media(max-height:700px)]:p-3">
                <Icon className="h-5 w-5 text-orange-300" />
                <span className="mt-2 block text-sm font-bold">{title as string}</span>
                <span className="mt-0.5 block text-xs leading-5 text-white/65 [@media(max-height:700px)]:hidden">{copy as string}</span>
              </div>
            ))}
          </div>
          <Link to="/get-started" className="flex items-center justify-between border-t border-white/15 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10">
            See how Meet to Manage fits your academy <ArrowRight className="h-4 w-4 text-orange-300 rtl:rotate-180" />
          </Link>
        </div>
      </div>
    </div>
  );
}
