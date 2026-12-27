'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';

function IconTrend() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}
function IconBars() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V10" />
      <path d="M12 20V4" />
      <path d="M20 20v-7" />
    </svg>
  );
}
function IconScatter() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="6" cy="17" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="10" cy="8" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="14" cy="13" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none" />
      <path d="M3 20h18" strokeOpacity="0.3" />
    </svg>
  );
}

const GRAPHIC_TYPES = [
  {
    key: 'trend',
    label: 'Trend lines',
    color: '#10b981',
    icon: IconTrend,
    description: 'Season-by-season points and goals, plotted against the league average, with next season projected.',
    Glyph: () => (
      <svg viewBox="0 0 120 60" className="h-full w-full">
        <polyline points="4,46 26,30 48,36 70,16 92,22 116,6" fill="none" stroke="#10b981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {[4, 26, 48, 70, 92, 116].map((x, i) => (
          <circle key={x} cx={x} cy={[46, 30, 36, 16, 22, 6][i]} r="3" fill="#10b981" />
        ))}
      </svg>
    ),
  },
  {
    key: 'tiers',
    label: 'Tier breakdowns',
    color: '#f59e0b',
    icon: IconBars,
    description: 'Skating speed and shot velocity, bucketed into tiers so you can see how deep the league’s speed really goes.',
    Glyph: () => (
      <svg viewBox="0 0 120 60" className="h-full w-full">
        {[
          [4, 22, 38],
          [22, 34, 26],
          [40, 14, 46],
          [58, 44, 16],
          [76, 26, 34],
          [94, 38, 22],
        ].map(([x, h, y], i) => (
          <rect key={i} x={x} y={y} width="14" height={h} rx="2" fill="#f59e0b" fillOpacity={0.55 + i * 0.07} />
        ))}
      </svg>
    ),
  },
  {
    key: 'scatter',
    label: 'Scatter comparisons',
    color: '#22d3ee',
    icon: IconScatter,
    description: 'Speed vs. points, side by side. Are the league’s top scorers also its fastest skaters?',
    Glyph: () => (
      <svg viewBox="0 0 120 60" className="h-full w-full">
        {[
          [14, 40],
          [30, 20],
          [46, 34],
          [58, 12],
          [72, 26],
          [88, 44],
          [102, 18],
        ].map(([cx, cy], i) => (
          <circle key={i} cx={cx} cy={cy} r="4" fill="#22d3ee" fillOpacity={0.85} />
        ))}
      </svg>
    ),
  },
];

function GraphicTypeCardBody({ type }) {
  const Icon = type.icon;
  const Glyph = type.Glyph;
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ backgroundColor: `${type.color}26`, color: type.color }}
        >
          <Icon />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">{type.label}</p>
      </div>

      <div className="mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-white/[0.03] p-3">
        <Glyph />
      </div>

      <p className="text-[12px] leading-5 text-white/55">{type.description}</p>
    </>
  );
}

// Same diagonal stacked-deck "product shot" pattern as StatsBanner and
// ClipsBanner. The chart types are static (they're a fixed set of visuals
// the site offers, not live data), so this just auto-rotates through them.
function GraphicsPreviewCard({ reduceMotion }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduceMotion || paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % GRAPHIC_TYPES.length), 4500);
    return () => clearInterval(id);
  }, [reduceMotion, paused]);

  const total = GRAPHIC_TYPES.length;
  const activeType = GRAPHIC_TYPES[index];

  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative w-full max-w-sm pb-8 pr-8">
        <div className="invisible rounded-2xl border border-white/10 p-5" aria-hidden="true">
          <GraphicTypeCardBody type={activeType} />
        </div>

        {GRAPHIC_TYPES.map((type, i) => {
          const diff = (i - index + total) % total;
          const isFront = diff === 0;
          return (
            <motion.div
              key={type.key}
              onClick={() => !isFront && setIndex(i)}
              initial={false}
              animate={{
                x: diff * 22,
                y: diff * 26,
                scale: 1 - diff * 0.035,
                opacity: isFront ? 1 : Math.max(0.45, 0.75 - (diff - 1) * 0.18),
                zIndex: total - diff,
              }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute inset-0 overflow-hidden rounded-2xl border p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)] ${
                isFront ? 'border-emerald-500/30 bg-[#0d1119]' : 'cursor-pointer border-white/10 bg-[#0d1119] hover:brightness-125'
              }`}
            >
              <GraphicTypeCardBody type={type} />
            </motion.div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-center gap-2">
        {GRAPHIC_TYPES.map((t, i) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show ${t.label}`}
            className="h-1.5 rounded-full transition-all duration-300"
            style={{
              width: i === index ? 20 : 6,
              backgroundColor: i === index ? GRAPHIC_TYPES[index].color : 'rgba(255,255,255,0.15)',
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function GraphicsBanner({ reduceMotion }) {
  return (
    // Same full-bleed background approach as StatsBanner/ClipsBanner: a
    // plain, always-visible wrapper (not the animated motion.div) with
    // `isolate` so the -z-10 layer stays scoped here.
    <div className="relative isolate py-24">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[#0b0f18]" />
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2"
        style={{
          background: 'radial-gradient(60% 90% at 15% 40%, rgba(16,185,129,0.12) 0%, rgba(11,15,24,0) 65%)',
        }}
      />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8"
      >
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <span className="mb-6 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-white/55">
            Built-in charts
          </span>

          <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Don&apos;t just read the numbers.
            <span className="block text-white/40">See them.</span>
          </h2>

          <p className="mt-5 max-w-md text-[15px] leading-7 text-white/55">
            Trend lines, tier breakdowns, scatter comparisons. Every stat on this site is one click
            away from a graphic that makes the pattern obvious. Here&apos;s one, live below.
          </p>

          <Link
            href="/advanced-stats"
            className="group mt-9 flex items-center gap-2 rounded-full bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 active:scale-[0.98]"
          >
            See more charts
            <span className="transition-transform duration-300 group-hover:translate-x-1">&rarr;</span>
          </Link>
        </div>

        <div className="flex justify-center lg:justify-end">
          <GraphicsPreviewCard reduceMotion={reduceMotion} />
        </div>
      </motion.div>
    </div>
  );
}
