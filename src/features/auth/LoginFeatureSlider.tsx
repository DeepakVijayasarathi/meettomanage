import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";

/** A single, static login hero. Keeping this free of carousel state prevents image changes and layout movement. */
export function LoginFeatureSlider() {
  return (
    <div className="relative h-full overflow-hidden bg-[#FFF1E5]">
      <img
        src="/loginpage.png"
        alt="Academy team using Meet to Manage"
        className="absolute inset-0 h-full w-full object-cover object-[62%_bottom]"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/35 via-transparent to-black/[0.04]" />
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-px bg-white/60 shadow-[-10px_0_30px_rgba(28,25,23,0.08)]" />

      <div className="absolute inset-x-0 bottom-0 px-8 pb-6 xl:px-14 [@media(max-height:760px)]:pb-4">
        <div className="max-w-[560px] rounded-[22px] bg-white/95 p-5 shadow-[0_22px_55px_-26px_rgba(28,25,23,0.58)] ring-1 ring-white/80 backdrop-blur-xl [@media(max-height:760px)]:p-4">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFEBDD] text-[#EA580C]">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-base font-bold text-[#1C1917]">Your whole academy in one place</span>
              <span className="block text-sm text-[#57534E]">Classes, students, fees and parents, managed from a single login.</span>
            </span>
          </div>

          <Link to="/get-started" className="mt-4 flex items-center gap-1 border-t border-[#F3E6DA] pt-3 text-sm font-semibold text-[#C2410C] hover:underline [@media(max-height:700px)]:hidden">
            No commitment: request a demo and we'll follow up <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        </div>
      </div>
    </div>
  );
}
