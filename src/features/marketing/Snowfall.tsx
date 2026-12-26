import { useEffect, useState } from "react";
import { isYearEndOfferLive } from "./YearEndOffer";

/** Page-wide falling snow for the Christmas and New Year offer. It sits above the page but never takes clicks, uses a
 *  fixed number of light elements, stays off for visitors who ask for reduced motion, pauses while the tab is hidden,
 *  and disappears with the offer. */
const CSS = `
@keyframes sf-fall{0%{transform:translate3d(0,-6vh,0);opacity:0}8%{opacity:var(--sf-o,.85)}100%{transform:translate3d(var(--sf-drift,24px),108vh,0);opacity:.1}}
@keyframes sf-sway{0%,100%{margin-left:0}50%{margin-left:var(--sf-sway,16px)}}
.sf-wrap{position:fixed;inset:0;z-index:45;pointer-events:none;overflow:hidden}
.sf-flake{position:absolute;top:0;will-change:transform;animation:sf-fall var(--sf-dur,12s) linear var(--sf-delay,0s) infinite}
.sf-flake>span{display:block;animation:sf-sway calc(var(--sf-dur,12s)/3) ease-in-out var(--sf-delay,0s) infinite}
.sf-dot{border-radius:9999px;background:radial-gradient(circle at 35% 30%,#fff 0%,#E3F0FF 55%,#BCD7F5 100%);box-shadow:0 0 6px rgba(147,185,235,.9)}
.sf-star{color:#fff;line-height:1;text-shadow:0 0 4px rgba(120,160,215,.95),0 0 1px rgba(90,130,190,.9)}
.sf-paused .sf-flake{animation-play-state:paused}
@media (prefers-reduced-motion:reduce){.sf-wrap{display:none}}
`;

const COUNT = 38;
const FLAKES = Array.from({ length: COUNT }, (_, i) => {
  const star = i % 3 === 0;
  return {
    star,
    left: `${(i * 53 + 7) % 100}%`,
    size: star ? 12 + ((i * 5) % 12) : 4 + ((i * 3) % 7),
    dur: 9 + ((i * 7) % 11),
    delay: -((i * 11) % 17),
    drift: ((i % 2) * 2 - 1) * (18 + ((i * 5) % 40)),
    sway: ((i % 3) + 1) * 8,
    opacity: 0.55 + ((i * 3) % 4) * 0.1,
  };
});

export function Snowfall() {
  const [live, setLive] = useState(() => isYearEndOfferLive());
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    const id = window.setInterval(() => setLive(isYearEndOfferLive()), 60_000);
    return () => { document.removeEventListener("visibilitychange", onVis); window.clearInterval(id); };
  }, []);

  if (!live) return null;
  return (
    <div aria-hidden="true" className={hidden ? "sf-wrap sf-paused" : "sf-wrap"}>
      <style>{CSS}</style>
      {FLAKES.map((f, i) => (
        <div
          key={i}
          className="sf-flake"
          style={{ left: f.left, ["--sf-dur" as string]: `${f.dur}s`, ["--sf-delay" as string]: `${f.delay}s`, ["--sf-drift" as string]: `${f.drift}px`, ["--sf-o" as string]: f.opacity }}
        >
          {f.star
            ? <span className="sf-star" style={{ fontSize: f.size, ["--sf-sway" as string]: `${f.sway}px` }}>❄</span>
            : <span className="sf-dot" style={{ width: f.size, height: f.size, ["--sf-sway" as string]: `${f.sway}px` }} />}
        </div>
      ))}
    </div>
  );
}
