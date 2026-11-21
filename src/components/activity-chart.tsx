"use client";

import { useId, useState } from "react";
import { fmtMin } from "@/lib/text";

const W = 600;
const H = 220;
const TOP = 28; // espaço para o rótulo do ponto em destaque
const BOTTOM = 4; // a linha do zero não encosta na borda (o clip-path cortaria metade dela)


/** Curva suave (cardinal) que não passa do topo nem do chão do gráfico. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return "";
  const clampY = (y: number) => Math.max(TOP / 2, Math.min(H, y));
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    const t = 0.18;
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) * t, clampY(p1[1] + (p2[1] - p0[1]) * t)];
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) * t, clampY(p2[1] - (p3[1] - p1[1]) * t)];
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** Minutos por dia: período atual × anterior. Passe o mouse (ou o foco) para ver o dia. */
export function ActivityChart({ current, previous, labels, currentLabel, previousLabel }: { current: number[]; previous: number[]; labels: string[]; currentLabel: string; previousLabel: string }) {
  const id = useId();
  const n = current.length;
  const max = Math.max(30, ...current, ...previous);
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - BOTTOM - (v / max) * (H - TOP - BOTTOM);
  const pts = (vals: number[]) => vals.map((v, i) => [x(i), y(v)] as [number, number]);
  const [hover, setHover] = useState<number | null>(null);
  const focus = hover ?? current.reduce((best, v, i) => (v > current[best] ? i : best), 0);
  const series = [
    { vals: previous, color: "var(--muted)", key: "prev" },
    { vals: current, color: "var(--accent-2)", key: "cur" },
  ];
  const step = Math.max(1, Math.ceil(n / 7));

  return (
    <div>
      <div
        className="relative rounded-xl outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
        tabIndex={0}
        aria-label={`${currentLabel}: use as setas para ver cada dia`}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setHover(Math.max(0, Math.min(n - 1, focus + (e.key === "ArrowRight" ? 1 : -1))));
        }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="chart-draw block h-[200px] w-full overflow-visible" role="img" aria-label={`Minutos estudados por dia. ${currentLabel}: ${current.join(", ")}. ${previousLabel}: ${previous.join(", ")}.`}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {labels.map((_, i) => (i % step === 0 ? <line key={i} x1={x(i)} x2={x(i)} y1={TOP / 2} y2={H} stroke="var(--border)" strokeOpacity="0.45" vectorEffect="non-scaling-stroke" /> : null))}
          {series.map((s) => {
            const line = smooth(pts(s.vals));
            return (
              <g key={s.key}>
                <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${id}-${s.key})`} />
                <path d={line} fill="none" stroke={s.color} strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
              </g>
            );
          })}
          <line x1={x(focus)} x2={x(focus)} y1={y(current[focus])} y2={H} stroke="var(--accent-2)" strokeOpacity="0.5" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Ponto e rótulo em HTML: no SVG esticado eles ficariam ovais. */}
        <span className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent-2 transition-[left,top] duration-150" style={{ left: `${(x(focus) / W) * 100}%`, top: `${(y(current[focus]) / H) * 200}px` }} />
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-full bg-fg px-2.5 py-1 text-xs font-medium whitespace-nowrap text-bg tabular-nums transition-[left,top] duration-150"
          style={{ left: `clamp(40px, ${(x(focus) / W) * 100}%, calc(100% - 40px))`, top: `${(y(current[focus]) / H) * 200}px` }}
        >
          {fmtMin(current[focus])}
        </span>
        <span className="sr-only" aria-live="polite">
          {hover != null && `${labels[hover]}: ${fmtMin(current[hover])}; ${previousLabel.toLowerCase()}: ${fmtMin(previous[hover] ?? 0)}`}
        </span>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted tabular-nums">
        {labels.map((l, i) => (
          <span key={i} className={i % step === 0 ? (i === focus ? "text-fg" : "") : "invisible"} style={{ width: 0, display: "flex", justifyContent: "center" }}>
            {l}
          </span>
        ))}
      </div>
      <div className="mt-4 flex gap-5 text-xs text-muted">
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-accent-2" /> {currentLabel}
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-muted" /> {previousLabel}
        </span>
      </div>
    </div>
  );
}
