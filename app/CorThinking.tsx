"use client";

import { useState, useEffect, useRef } from "react";

/* ============================================================
   COR thinking indicator
   COR-H hovering beside a flowing CPB circuit (venous blue -> oxygenator -> arterial red)
   and a cycling line of perfusion phrases, with a "pump time" clock underneath that counts
   how long COR has been working. Long waits say so plainly (never a silent spinner).
   Usage:  <CorThinking />
   Props (all optional):
     phrases   array of strings to cycle through
     interval  ms each phrase stays up (default 2200)
     base      resting text color
     accentA   venous color   accentB  arterial color
   ============================================================ */

const DEFAULT_PHRASES = [
  "Priming the circuit",
  "De-airing the lines",
  "Zeroing the pressures",
  "Going on bypass",
  "Establishing full flow",
  "Holding the MAP steady",
  "Titrating the sweep",
  "Watching the venous sat",
  "Drawing an ACT",
  "Topping off the reservoir",
  "Cooling to target",
  "Cross-referencing AmSECT",
  "Checking the gas line",
  "Rewarming gently",
  "Filling the heart",
  "Weaning off bypass",
  "Asking the surgeon for one more minute",
  "Counting the clamps (twice)",
  "Labeling every line",
  "Checking the ACT again, just in case",
];

/** Seconds before the clock adds "long case" / "still going" notes. */
const LONG_AFTER = 20;
const VERY_LONG_AFTER = 90;

function pumpTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const ACCENT_A = "#3aa0ff"; // venous blue
const ACCENT_B = "#ff4d5e"; // arterial red

function CircuitFlow({ accentA, accentB }: { accentA: string; accentB: string }) {
  return (
    <svg width="58" height="34" viewBox="0 0 58 34" aria-hidden="true">
      <defs>
        <linearGradient id="corCircuitGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor={accentA} />
          <stop offset="100%" stopColor={accentB} />
        </linearGradient>
      </defs>
      {/* base loop: blue at the venous bottom, red at the arterial top */}
      <rect
        x="5" y="6" width="48" height="22" rx="11"
        fill="none" stroke="url(#corCircuitGrad)" strokeWidth="2.5"
      />
      {/* oxygenator: where blue becomes red */}
      <rect x="22" y="2.5" width="14" height="6" rx="1.5" fill={accentB} opacity="0.9" />
      {/* pump on the return limb */}
      <circle cx="29" cy="31" r="2.6" fill={accentA} />
      {/* flowing highlights traveling around the loop */}
      <rect
        className="corf-flow"
        x="5" y="6" width="48" height="22" rx="11"
        fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5"
        strokeLinecap="round" strokeDasharray="5 15"
      />
    </svg>
  );
}

type CorThinkingProps = {
  phrases?: string[];
  interval?: number;
  base?: string;
  accentA?: string;
  accentB?: string;
  /** Show COR-H hovering beside the circuit (default true). */
  robot?: boolean;
  /** Show the pump-time clock and the long-wait notes (default true). */
  clock?: boolean;
  /** Minutes COR waits before giving up, shown in the very-long-wait note (default 5). */
  limitMinutes?: number;
};

export default function CorThinking({
  phrases = DEFAULT_PHRASES,
  interval = 2200,
  base = "#8b97a6",
  accentA = ACCENT_A,
  accentB = ACCENT_B,
  robot = true,
  clock = true,
  limitMinutes = 5,
}: CorThinkingProps) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Pump-time clock: seconds since COR started on this request
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const note =
    elapsed >= VERY_LONG_AFTER
      ? `Still going. If nothing comes back in ${limitMinutes} minutes, COR will stop and tell you what happened.`
      : elapsed >= LONG_AFTER
        ? "Long case. Big questions take a little longer."
        : "";

  useEffect(() => {
    const id = setInterval(() => {
      setShown(false);
      const t = setTimeout(() => {
        setIndex((i) => (i + 1) % phrases.length);
        setShown(true);
      }, 280);
      timers.current.push(t);
    }, interval);
    return () => {
      clearInterval(id);
      timers.current.forEach(clearTimeout);
    };
  }, [phrases.length, interval]);

  return (
    <div className="cor-think" role="status" aria-live="polite">
      <style>{`
        .cor-think{
          display:inline-flex; align-items:center; gap:12px;
          font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        }
        .cor-think svg{ flex:none; overflow:visible }
        .cor-think-bot{ width:46px; height:auto; flex:none; animation: corHover 2.6s ease-in-out infinite; filter: drop-shadow(0 6px 10px rgba(58,160,255,.18)) }
        @keyframes corHover{ 0%,100%{ transform:translateY(0) } 50%{ transform:translateY(-5px) } }
        .cor-think-col{ display:flex; flex-direction:column; gap:4px; min-width:0 }
        .cor-think-row{ display:flex; align-items:center; gap:12px }
        .cor-clock{ font-size:11.5px; color:#64748b; letter-spacing:.2px; padding-left:70px; line-height:1.45 }
        .cor-clock b{ font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight:600; color:#94a3b8 }
        .cor-clock .cor-note{ color:#94a3b8 }
        .corf-flow{ animation: corfFlow 1.1s linear infinite }
        @keyframes corfFlow{ to{ stroke-dashoffset:-20 } }

        .cor-phrase{
          font-size:15px; font-weight:500; letter-spacing:.1px; color:${base};
          background: linear-gradient(90deg, ${base} 0%, ${base} 38%, ${accentA} 50%, ${accentB} 58%, ${base} 70%, ${base} 100%);
          background-size:220% 100%;
          -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent;
          animation: corFlow 4.5s linear infinite;
          transition: opacity .28s ease, transform .28s ease;
        }
        @keyframes corFlow{ 0%{ background-position:120% 0 } 100%{ background-position:-120% 0 } }
        .cor-phrase.out{ opacity:0; transform:translateY(4px) }
        .cor-phrase.in{ opacity:1; transform:translateY(0) }
        .cor-ellipsis{ color:${base}; opacity:.6 }

        @media (prefers-reduced-motion: reduce){
          .corf-flow, .cor-think-bot{ animation:none }
          .cor-phrase{ animation:none; -webkit-text-fill-color:${accentA}; color:${accentA} }
          .cor-phrase.out{ opacity:0 }
        }
      `}</style>

      {robot && <img className="cor-think-bot" src="/cor-h.webp" alt="" aria-hidden="true" draggable={false} />}
      <div className="cor-think-col">
        <div className="cor-think-row">
          <CircuitFlow accentA={accentA} accentB={accentB} />
          <span className={`cor-phrase ${shown ? "in" : "out"}`}>
            {phrases[index]}
            <span className="cor-ellipsis">…</span>
          </span>
        </div>
        {clock && (
          <div className="cor-clock">
            Pump time <b>{pumpTime(elapsed)}</b>
            {note && <><br /><span className="cor-note">{note}</span></>}
          </div>
        )}
      </div>
    </div>
  );
}
