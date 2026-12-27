'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import ShotChart from '@/components/ShotChart';
import { hideOnError } from '@/lib/ui';

function IconBolt() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}
function IconTarget() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.5" fill="currentColor" />
    </svg>
  );
}
function IconRoute() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h7a3 3 0 0 0 3-3v-1a3 3 0 0 0-3-3H9a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h7" strokeDasharray="1 3" />
    </svg>
  );
}
function IconFlag() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 21V4" />
      <path d="M4 4h13l-2.5 4L17 12H4" />
    </svg>
  );
}

const CARD_METRICS = [
  { key: 'speed', label: 'Fastest skaters', color: '#3b82f6', icon: IconBolt },
  { key: 'shotSpeed', label: 'Hardest shots', color: '#ef4444', icon: IconTarget },
  { key: 'distance', label: 'Most ground covered', color: '#10b981', icon: IconRoute },
  { key: 'zoneTime', label: 'Most offensive zone time', color: '#f59e0b', icon: IconFlag },
];

// A fifth card in the deck that isn't a leaderboard, a real shot heat map
// for one player, so the deck shows off a chart type and not just ranked
// lists. Appended only once its data loads (see PreviewCard).
const SHOT_MAP_CARD = { key: 'shotMap', label: 'Shot locations', color: '#ef4444', icon: IconTarget };

function formatCardValue(value, unit) {
  if (value == null) return '-';
  return `${value.toFixed(1)} ${unit}`;
}

function ShotMapCardBody({ player, details }) {
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ backgroundColor: `${SHOT_MAP_CARD.color}26`, color: SHOT_MAP_CARD.color }}
        >
          <IconTarget />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">{SHOT_MAP_CARD.label}</p>
      </div>

      <div className="mx-auto w-full max-w-[232px]">
        <ShotChart details={details} caption={false} />
      </div>

      {player && (
        <p className="mt-3 truncate text-center text-[11px] text-white/40">
          <span className="font-medium text-white/70">{player.name}</span>
          {player.team ? ` · ${player.team}` : ''}, every shot on net this season
        </p>
      )}
    </>
  );
}

function MetricCardBody({ metric, data }) {
  const Icon = metric.icon;
  const leaders = data?.leaders ?? [];
  const unit = data?.unit ?? '';
  const maxValue = Math.max(1, ...leaders.map((l) => l.value ?? 0));

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ backgroundColor: `${metric.color}26`, color: metric.color }}
        >
          <Icon />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">{metric.label}</p>
      </div>

      {!data ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-white/[0.05] motion-reduce:animate-none" />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {leaders.map((p, i) => (
            <div key={p.id ?? i} className="flex items-center gap-2.5">
              <span className="w-3 shrink-0 text-right font-mono text-[10px] text-white/30">{p.rank}</span>
              {p.headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.headshot}
                  alt={p.name}
                  onError={hideOnError}
                  className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
                />
              ) : (
                <div className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12px] font-medium text-white">{p.name}</span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold" style={{ color: metric.color }}>
                    {formatCardValue(p.value, unit)}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: metric.color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${((p.value ?? 0) / maxValue) * 100}%` }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// A condensed, live "product shot" of the Advanced Stats page, real data,
// not a mockup. Rendered as a diagonal stacked deck (Apple Wallet style):
// the active metric's full card sits up front, the other 3 full cards fan
// out diagonally behind it at reduced opacity/scale, not hidden, clearly
// visible, and are clickable to bring one to the front. Diagonal stacking
// sidesteps the width problem a side-by-side layout would have here (the
// column is too narrow to fit multiple full-size cards next to each other).
// Same auto-rotate + pause-on-hover pattern as the Popular Players carousel.
function PreviewCard({ reduceMotion }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dataByMetric, setDataByMetric] = useState({});
  const [shotMap, setShotMap] = useState(null); // { player, details }

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      CARD_METRICS.map((m) =>
        fetch(`/api/nhl/edge-top10?metric=${m.key}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => [m.key, json ? { leaders: (json.leaders ?? []).slice(0, 4), unit: json.unit ?? '' } : null])
      )
    ).then(async (entries) => {
      if (cancelled) return;
      setDataByMetric(Object.fromEntries(entries));

      // Shot map reuses the hardest-shooter leader we just fetched, so this
      // costs one extra request rather than a second leaderboard call.
      const leader = Object.fromEntries(entries).shotSpeed?.leaders?.[0];
      if (!leader?.id) return;
      try {
        const res = await fetch(`/api/player/${leader.id}/edge`);
        if (!res.ok) return;
        const edge = await res.json();
        const details = edge?.data?.sogDetails ?? [];
        if (!cancelled && details.length) setShotMap({ player: leader, details });
      } catch {
        /* shot map card is simply omitted if this fails */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const cards = shotMap ? [...CARD_METRICS, SHOT_MAP_CARD] : CARD_METRICS;
  const total = cards.length;

  useEffect(() => {
    if (reduceMotion || paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % total), 4500);
    return () => clearInterval(id);
  }, [reduceMotion, paused, total]);

  const activeCard = cards[index] ?? cards[0];

  const bodyFor = (card) =>
    card.key === 'shotMap' ? (
      <ShotMapCardBody player={shotMap?.player} details={shotMap?.details} />
    ) : (
      <MetricCardBody metric={card} data={dataByMetric[card.key]} />
    );

  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative w-full max-w-sm pb-8 pr-8">
        {/* Invisible sizer: reserves real content height/width so the stacked
            cards below (all absolutely positioned) never clip. Sized to the
            shot map when present since it's the tallest card, that keeps the
            deck a constant height instead of jumping as it rotates. */}
        <div className="invisible rounded-2xl border border-white/10 p-5" aria-hidden="true">
          {shotMap ? bodyFor(SHOT_MAP_CARD) : bodyFor(activeCard)}
        </div>

        {cards.map((card, i) => {
          const diff = (i - index + total) % total;
          const isFront = diff === 0;
          return (
            <motion.div
              key={card.key}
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
                isFront ? 'border-blue-500/30 bg-[#0d1119]' : 'cursor-pointer border-white/10 bg-[#0d1119] hover:brightness-125'
              }`}
            >
              {bodyFor(card)}
            </motion.div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-center gap-2">
        {cards.map((m, i) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show ${m.label}`}
            className="h-1.5 rounded-full transition-all duration-300"
            style={{
              width: i === index ? 20 : 6,
              backgroundColor: i === index ? activeCard.color : 'rgba(255,255,255,0.15)',
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function StatsBanner({ reduceMotion }) {
  return (
    // Background lives on a plain, always-visible wrapper, not the animated
    // motion.div below, so it can never fade out/flash with the entrance
    // animation or a hydration hiccup on load.
    <div className="relative isolate py-24">
      {/* Full-bleed background, breaking out of the constrained content column.
          `isolate` gives this wrapper its own stacking context so the -z-10
          layers below stay scoped here instead of escaping behind ancestor
          content (which made the background invisible entirely). */}
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[#0b0f18]" />
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2"
        style={{
          background: 'radial-gradient(60% 90% at 15% 40%, rgba(59,130,246,0.14) 0%, rgba(11,15,24,0) 65%)',
        }}
      />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <span className="mb-6 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-white/55">
            Powered by NHL Edge
          </span>

          <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Advanced stats
            <span className="block text-white/40">made simple.</span>
          </h2>

          <p className="mt-5 max-w-md text-[15px] leading-7 text-white/55">
            Skating speed, shot velocity, distance covered, zone time. The same puck &amp; player
            tracking data the NHL itself uses, turned into leaderboards and charts anyone can read.
          </p>

          <Link
            href="/advanced-stats"
            className="group mt-9 flex items-center gap-2 rounded-full bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:scale-[0.98]"
          >
            Explore advanced stats
            <span className="transition-transform duration-300 group-hover:translate-x-1">&rarr;</span>
          </Link>
        </div>

        <div className="flex justify-center lg:justify-end">
          <PreviewCard reduceMotion={reduceMotion} />
        </div>
      </motion.div>
    </div>
  );
}
