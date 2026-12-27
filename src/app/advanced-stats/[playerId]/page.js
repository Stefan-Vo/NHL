'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import ShotChart from '@/components/ShotChart';
import { pct, ordinal, goalsAboveExpected } from '@/lib/edgeStats';
import { Section, StatBar, GoalsAboveExpectedPanel, standingColor } from '@/components/EdgePanels';
import AskAnalystButton, { playerAnalystQuestion } from '@/components/AskAnalystButton';
import { hideOnError, positionLabel } from '@/lib/ui';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };

// Nobody is at the 0th or 100th percentile — the top player is "better than
// everyone else", not "better than themselves". Clamping keeps the headline
// number honest without hiding how extreme it is (the rank does that).
function percentileNumber(p) {
  return Math.min(99, Math.max(1, Math.round(p * 100)));
}

// "2025-26" -> "25-26" — full year is redundant repeated 6 times across bars
// this small.
function shortSeason(season) {
  return season?.replace(/^\d{2}(\d{2})-/, '$1-') ?? season;
}

// Points-by-season trend for the identity panel. It pairs with the rink
// beside it: the rink shows WHERE a player produces, this shows HOW that
// production has trended — a genuinely different dimension from the
// category cards below, not a restatement of them.
//
// `flex-1` + `min-h` (not a fixed px height) is deliberate: the grid stretches
// this panel to match the rink panel's height, and how much slack that leaves
// varies by player (a longer name wraps, a GP-only skater has fewer stat
// chips). A fixed height either under-fills that gap on some players or
// overflows it on others — growing to fill whatever is actually left is the
// only version that's correct for every player, not just the one being eyeballed.
function SeasonTrendChart({ stats }) {
  if (!stats || stats.length < 2) return null;

  // stats[] comes back newest-first; a trend reads naturally oldest -> newest.
  const rows = stats.slice().reverse().map((s) => ({ label: shortSeason(s.season), points: s.points ?? 0 }));
  const delta = rows[rows.length - 1].points - rows[0].points;

  return (
    <div className="mt-4 flex flex-1 flex-col">
      <div className="mb-1 flex items-baseline justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/25">Points by season</p>
        {delta !== 0 && (
          <p className={`font-mono text-[11px] ${delta > 0 ? 'text-emerald-400/80' : 'text-red-400/70'}`}>
            {delta > 0 ? '+' : ''}
            {delta} since {rows[0].label}
          </p>
        )}
      </div>

      {/* min-h is a floor for the very first paint, before the flex parent
          has resolved a height for `flex-1` to fill — ResponsiveContainer
          would otherwise measure 0 and render nothing that frame. */}
      <div className="min-h-[84px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="seasonTrendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={{ fontSize: 9.5, fill: 'rgba(255,255,255,0.25)' }}
            />
            {/* Domain starts at 0 rather than auto-zooming to the data's own
                range — an auto-zoomed axis exaggerates small season-to-season
                swings into a dramatic-looking line that isn't really there. */}
            <YAxis hide domain={[0, 'auto']} />
            <Tooltip
              cursor={{ stroke: 'rgba(255,255,255,0.15)' }}
              contentStyle={{ backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, fontSize: 12 }}
              labelStyle={{ color: '#fff', fontWeight: 600 }}
              formatter={(v) => [v, 'Points']}
            />
            <Area
              type="monotone"
              dataKey="points"
              stroke="#3b82f6"
              strokeWidth={2}
              fill="url(#seasonTrendFill)"
              dot={{ fill: '#3b82f6', stroke: '#0f1117', strokeWidth: 1, r: 3 }}
              activeDot={{ r: 5 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Chevron({ open }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// Collapsed, this is a scorecard row: name + percentile only. Expanded, it
// shows the metrics the composite is built from.
function CategoryCard({ category, open, onToggle, reduceMotion }) {
  const { label, blurb, percentile, rank, population, metrics } = category;
  // The only colour here is the percentile's own green-to-red tier. A separate
  // per-category hue competed with it, so the same card was using colour to
  // mean two different things at once.
  const color = standingColor(percentile);

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-4 py-3 text-left transition-colors duration-150 hover:bg-white/[0.02]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold text-white">{label}</span>
          {/* The blurb is detail, not scannable at a glance — it only earns
              space once the card is open, and at three-up there isn't room
              for it otherwise. */}
          {open && <span className="mt-0.5 block text-[11px] leading-4 text-white/35">{blurb}</span>}
        </span>

        {percentile != null && (
          <span className="shrink-0 text-right">
            <span className="block font-mono text-[20px] font-bold leading-none" style={{ color }}>
              {ordinal(percentileNumber(percentile))}
            </span>
            <span className="mt-0.5 block font-mono text-[9.5px] text-white/25">#{rank}</span>
          </span>
        )}

        <span className="shrink-0 text-white/30">
          <Chevron open={open} />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 px-4 pb-4">
              {metrics.map((m) => (
                <StatBar key={m.key} label={m.label} value={m.display} percentile={m.percentile} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function CategoryPercentiles({ data }) {
  const reduceMotion = useReducedMotion();
  // Open on arrival: the metrics are the substance, and this is now the only
  // place on the page they appear. Collapsing is for tidying away what you've
  // already read, not the default state.
  const [openKeys, setOpenKeys] = useState(() => new Set((data?.categories ?? []).map((c) => c.key)));

  if (!data?.available || !data.categories?.length) return null;

  const allOpen = openKeys.size === data.categories.length;
  const toggle = (key) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section>
      <header className="mb-3 flex items-baseline gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-white">Category rankings</h2>
        <button
          type="button"
          onClick={() => setOpenKeys(allOpen ? new Set() : new Set(data.categories.map((c) => c.key)))}
          className="ml-auto shrink-0 text-[11px] font-medium text-white/35 transition-colors hover:text-blue-400"
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </header>

      {/* Three across at most — wider than that and the metric bars stretch
          into unreadable ribbons. items-start so a two-metric card doesn't
          stretch to match a four-metric one in the same row. */}
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.categories.map((c) => (
          <CategoryCard
            key={c.key}
            category={c}
            open={openKeys.has(c.key)}
            onToggle={() => toggle(c.key)}
            reduceMotion={reduceMotion}
          />
        ))}
      </div>

      {/* The composite is our own index, not something Edge publishes — say so
          rather than letting it read as an official NHL number. */}
      <p className="mt-3 text-[11px] leading-4 text-white/25">
        Ranked against {data.population} skaters with {data.minGamesPlayed}+ games in {data.seasonLabel}.
        Calculated by this site, not published by NHL Edge: each metric becomes a z-score, those are
        averaged, then re-ranked — averaging the individual percentiles instead would understate elite
        players, because a percentile is a rank rather than a quantity. Totals that grow with ice time
        (bursts, distance, shots) are converted to per-60 rates first.
      </p>
    </section>
  );
}

// Nearest-neighbour comparables. The per-comp "like / unlike" line is the
// point: a similarity score on its own is a black box, but naming the two
// categories that match and the one that does not makes the comp arguable.
function Comparables({ data }) {
  if (!data?.available || !data.comparables?.length) return null;

  return (
    <Section
      title="Closest comparables"
      subtitle={`Most similar of ${data.pool} ${data.positionGroup} with ${data.minGamesPlayed}+ games in ${data.seasonLabel}.`}
    >
      <div className="divide-y divide-white/[0.06]">
        {data.comparables.map((c) => (
          <Link
            key={c.id}
            href={`/advanced-stats/${c.id}`}
            className="group flex items-center gap-4 py-3 transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500/60"
          >
            <span
              className="w-9 shrink-0 text-right font-mono text-[17px] font-bold leading-none"
              style={{ color: standingColor(c.score / 100) }}
            >
              {c.score}
            </span>

            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium text-white group-hover:text-blue-200">
                {c.name}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-white/40">
                {[positionLabel(c.pos), c.team, `${c.points} pts in ${c.gp} gp`].filter(Boolean).join('  ·  ')}
              </span>
            </span>

            <span className="hidden shrink-0 text-right text-[10.5px] leading-4 text-white/35 sm:block">
              <span className="block">like: {c.closest.join(', ')}</span>
              <span className="block text-white/25">unlike: {c.differs}</span>
            </span>
          </Link>
        ))}
      </div>

      <p className="mt-4 text-[11px] leading-4 text-white/25">
        Similarity is calculated by this site across skating, shooting, finishing, playmaking, defensive,
        physical and usage metrics, all rate-adjusted per 60 minutes. Each of those groups counts equally,
        so a category with more inputs does not dominate. 50 is the typical distance between two
        {' '}{data.positionGroup}, which means a low top score is itself informative: it says this player
        has no close comparable rather than that the match is wrong.
      </p>
    </Section>
  );
}

function SkaterProfile({ data, categories, comparables }) {
  const gax = goalsAboveExpected(data?.sogSummary);

  // Danger-zone shooting: player vs league shooting % from the same spots.
  const dangerRows = (data?.sogSummary ?? [])
    .filter((s) => s.locationCode !== 'all')
    .map((s) => ({
      zone: s.locationCode === 'high' ? 'High danger' : s.locationCode === 'mid' ? 'Mid range' : 'Long range',
      shots: s.shots,
      goals: s.goals ?? 0,
      player: +((s.shootingPctg ?? 0) * 100).toFixed(1),
      league: +((s.shootingPctgLeagueAvg ?? 0) * 100).toFixed(1),
    }));

  const hasCategories = Boolean(categories?.available && categories.categories?.length);

  return (
    <div className="space-y-6">
      {hasCategories && <CategoryPercentiles data={categories} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Comparables data={comparables} />
        <GoalsAboveExpectedPanel gax={gax} />

        {dangerRows.length > 0 && (
          <Section
            title="Finishing by danger zone"
            subtitle="Shooting % from each zone vs. the league average from that same zone."
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={dangerRows} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="zone" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} unit="%" />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{ backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 }}
                  labelStyle={{ color: '#fff', fontWeight: 600 }}
                  formatter={(v, name) => [`${v}%`, name === 'player' ? 'This player' : 'League avg']}
                />
                <Bar dataKey="league" name="league" fill="rgba(255,255,255,0.18)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="player" name="player" radius={[4, 4, 0, 0]}>
                  {dangerRows.map((r, i) => (
                    <Cell key={i} fill={r.player >= r.league ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-3 text-center text-[11px] text-white/30">
              Grey = league average, coloured = this player. Green means they finish above average from that zone.
            </p>
          </Section>
        )}
      </div>
    </div>
  );
}

function GoalieProfile({ data }) {
  const s = data?.stats ?? {};
  const all = data?.shotLocationSummary?.find((x) => x.locationCode === 'all');
  const high = data?.shotLocationSummary?.find((x) => x.locationCode === 'high');

  return (
    <Section title="Where they rank" subtitle="Percentile against every qualified goalie this season.">
      <div className="grid gap-4 sm:grid-cols-2">
          <StatBar
            label="Goals against average"
            value={s.goalsAgainstAvg?.value?.toFixed(2)}
            percentile={s.goalsAgainstAvg?.percentile}
            leagueAvg={s.goalsAgainstAvg?.leagueAvg?.toFixed(2)}
          />
          <StatBar
            label="Point %"
            value={pct(s.pointPctg?.value)}
            percentile={s.pointPctg?.percentile}
            leagueAvg={pct(s.pointPctg?.leagueAvg)}
          />
          <StatBar
            label="Games above .900"
            value={pct(s.gamesAbove900?.value)}
            percentile={s.gamesAbove900?.percentile}
            leagueAvg={pct(s.gamesAbove900?.leagueAvg)}
          />
          <StatBar
            label="Goal differential / 60"
            value={s.goalDifferentialPer60?.value?.toFixed(2)}
            percentile={s.goalDifferentialPer60?.percentile}
            leagueAvg={s.goalDifferentialPer60?.leagueAvg?.toFixed(2)}
          />
          <StatBar
            label="Goal support average"
            value={s.goalSupportAvg?.value?.toFixed(2)}
            percentile={s.goalSupportAvg?.percentile}
            leagueAvg={s.goalSupportAvg?.leagueAvg?.toFixed(2)}
          />
          {all && (
            <StatBar
              label="Save %"
              value={pct(all.savePctg)}
              percentile={all.savePctgPercentile}
              leagueAvg={pct(all.savePctgLeagueAvg)}
            />
          )}
          {high && (
            <StatBar
              label="High-danger save %"
              value={pct(high.savePctg)}
              percentile={high.savePctgPercentile}
              leagueAvg={pct(high.savePctgLeagueAvg)}
            />
          )}
      </div>
    </Section>
  );
}

export default function EdgePlayerPage({ params }) {
  const { playerId } = use(params);
  const [state, setState] = useState({ status: 'loading', edge: null, player: null, categories: null, comparables: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setState({ status: 'loading', edge: null, player: null, categories: null, comparables: null });
      try {
        const [edgeRes, statsRes, catRes, simRes] = await Promise.all([
          fetch(`/api/player/${playerId}/edge`),
          fetch(`/api/player/${playerId}/stats`),
          // Goalies and low-GP skaters simply aren't in the census; these
          // routes answer 200 with available:false, so a failure here must
          // never block the rest of the page.
          fetch(`/api/player/${playerId}/edge-categories`).catch(() => null),
          fetch(`/api/player/${playerId}/similar?limit=5`).catch(() => null),
        ]);

        const player = statsRes.ok ? await statsRes.json() : null;
        const categories = catRes?.ok ? await catRes.json() : null;
        const comparables = simRes?.ok ? await simRes.json() : null;

        if (!edgeRes.ok) {
          if (!cancelled) setState({ status: 'no-edge', edge: null, player, categories, comparables });
          return;
        }
        const edge = await edgeRes.json();
        if (!cancelled) setState({ status: 'ready', edge, player, categories, comparables });
      } catch {
        if (!cancelled) setState({ status: 'error', edge: null, player: null, categories: null, comparables: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  const { status, edge, player, categories, comparables } = state;
  const name = player?.name ?? `Player ${playerId}`;

  // stats[] comes back newest-first and flags the live season.
  const season = player?.stats?.find((s) => s.isCurrent) ?? player?.stats?.[0] ?? null;

  // Skaters and goalies report shot locations under different keys, and the
  // goalie view counts saves rather than shots.
  const shotChart =
    edge?.type === 'goalie'
      ? {
          title: 'Save locations',
          subtitle: 'Where this goalie is stopping pucks, by area of the ice.',
          details: edge?.data?.shotLocationDetails,
          valueKey: 'saves',
          valueLabel: 'saves',
        }
      : {
          title: 'Shot locations',
          subtitle: 'Every shot on net this season, by area of the ice.',
          details: edge?.data?.sogDetails,
          valueKey: undefined,
          valueLabel: undefined,
        };

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <Link
          href="/advanced-stats"
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-white/45 transition-colors hover:text-white"
        >
          <span aria-hidden="true">←</span> Back to Advanced Stats
        </Link>

        <header className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Identity panel — same chrome (rounded-2xl border, bg, top accent
              stripe) as the Section component the rest of the page uses, so
              this reads as one of a matched pair rather than a bespoke box. */}
          <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 flex flex-col">
            <div className="absolute inset-x-0 top-0 h-[2px] bg-blue-500/50" />

            <div className="flex items-start gap-4">
              {player?.headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={player.headshot}
                  alt={name}
                  onError={hideOnError}
                  className="h-16 w-16 shrink-0 rounded-full bg-white/[0.06] object-cover object-top ring-2 ring-blue-500/25 sm:h-20 sm:w-20"
                />
              ) : (
                <div className="h-16 w-16 shrink-0 rounded-full bg-white/[0.06] sm:h-20 sm:w-20" />
              )}

              <div className="min-w-0 flex-1 pt-0.5">
                <h1 className="text-[24px] font-semibold leading-tight tracking-tight sm:text-[26px]">{name}</h1>
                <p className="mt-0.5 text-[13px] text-white/45">
                  {[player?.team?.name, positionLabel(player?.position)].filter(Boolean).join(' · ') || 'NHL Edge profile'}
                </p>
              </div>

              {player?.team?.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={player.team.logo} alt="" onError={hideOnError} className="hidden h-9 w-9 shrink-0 opacity-50 sm:block" />
              )}
            </div>

            {/* Stat chips instead of a dense mono caption line — same pattern
                the team roster header uses for W/L/OTL/Pts, so a counting
                stat looks like a counting stat everywhere in the app. */}
            {season && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {[
                  { label: 'GP', value: season.gamesPlayed },
                  { label: 'G', value: season.goals },
                  { label: 'A', value: season.assists },
                  { label: 'P', value: season.points },
                  { label: 'SOG', value: season.shots },
                ]
                  .filter((s) => s.value != null)
                  .map((s) => (
                    <div key={s.label} className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-white/50">
                      {s.label} <span className="font-semibold text-white">{s.value}</span>
                    </div>
                  ))}
                <span className="text-[11px] text-white/25">{season.season}</span>
              </div>
            )}

            <SeasonTrendChart stats={player?.stats} />

            {/* mt-auto pins this to the bottom, so it lines up with the rink
                panel's bottom edge instead of trailing right under the chips
                at whatever height that happens to land. With the trend chart
                now filling most of that space, this margin absorbs whatever
                is left rather than doing all the work. */}
            <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-4">
              {/* Only once the name has actually resolved — the fallback is
                  "Player 8478402", which makes a nonsense question. */}
              {player?.name && (
                <AskAnalystButton question={playerAnalystQuestion(player.name)} label="Ask the AI Analyst" />
              )}

              {/* Opens the generated PNG in a new tab, where it can be saved
                  or dragged straight into a post. A plain link rather than a
                  fetch-and-blob download: the endpoint already returns a real
                  image, so the browser handles it natively. */}
              <a
                href={`/api/player/${playerId}/card`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] px-4 py-2 text-[12.5px] font-semibold text-white/60 transition-colors hover:border-white/25 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <path d="M21 15l-5-5L5 21" />
                </svg>
                Share card
              </a>
            </div>
          </div>

          {/* Rink panel — Section gives it the exact same chrome as the
              identity panel (border, bg, rounded-2xl, blue top stripe) plus a
              real heading of equal visual weight to the player's name, rather
              than a small caption trailing underneath a thumbnail. */}
          <Section title={shotChart.title} subtitle={shotChart.subtitle}>
            {status === 'ready' && shotChart.details ? (
              <ShotChart details={shotChart.details} valueKey={shotChart.valueKey} valueLabel={shotChart.valueLabel} />
            ) : (
              <div className="aspect-[1448/1086] w-full animate-pulse rounded-xl bg-white/[0.03] motion-reduce:animate-none" />
            )}
          </Section>
        </header>

        {status === 'loading' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-96 animate-pulse rounded-2xl bg-white/[0.03] motion-reduce:animate-none" />
            ))}
          </div>
        )}

        {status === 'error' && (
          <p className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center text-sm text-white/40">
            Couldn&apos;t load Edge stats for this player.
          </p>
        )}

        {status === 'no-edge' && (
          <p className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center text-sm text-white/40">
            NHL Edge doesn&apos;t publish tracking data for {name} this season. Edge only covers players with enough
            qualifying ice time.
          </p>
        )}

        {status === 'ready' && edge?.type === 'skater' && <SkaterProfile data={edge.data} categories={categories} comparables={comparables} />}
        {status === 'ready' && edge?.type === 'goalie' && <GoalieProfile data={edge.data} />}

        {status === 'ready' && (
          <p className="mt-6 text-center text-[11px] text-white/25">
            NHL Edge puck &amp; player tracking data. Percentiles are relative to all qualified players this season.
          </p>
        )}
      </div>
    </div>
  );
}
