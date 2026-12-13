"use client";

import { useEffect, useRef } from "react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function Sunrise({ still = false, rise = 0.15, className = "" }: { still?: boolean; rise?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let visible = true;
    const update = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, window.scrollY / Math.max(1, node.offsetHeight * 0.9)));
      node.style.setProperty("--rise", (rise + progress * (1 - rise)).toFixed(3));
    };
    const onScroll = () => { if (visible && !frame) frame = requestAnimationFrame(update); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(node);
    window.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => { observer.disconnect(); window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [still, rise]);

  return (
    <div ref={ref} aria-hidden="true" className={`sunrise ${className}`} style={{ ["--rise" as string]: rise }}>
      <svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" className="h-full w-full">
        <rect width="1200" height="520" className="sky" />
        <g className="sun-layer"><circle cx="820" cy="300" r="92" fill="var(--sun)" /></g>
        <path className="hill-far" d="M0 330 C180 280 330 300 470 320 S760 270 930 300 S1120 330 1200 310 V520 H0z" fill="var(--hill-far)" />
        <path className="hill-near" d="M0 380 C200 350 360 372 560 362 S900 340 1200 368 V520 H0z" fill="var(--hill-near)" />
        <g className="shift-row">
          {DAYS.map((day, i) => (
            <g key={day} transform={`translate(${70 + i * 152} 420)`}>
              <rect width="132" height="20" rx="10" className={`slot slot-${i}`} />
              <text x="66" y="48" textAnchor="middle" className="slot-label">{day}</text>
            </g>
          ))}
        </g>
        <path d="M0 470 H1200 V520 H0z" fill="var(--street)" />
      </svg>
    </div>
  );
}
