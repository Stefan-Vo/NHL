'use client';

import Link from 'next/link';
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import ShotChart from './ShotChart';
import { cachedJson } from '@/lib/apiCache';
import { percentileLabel, mph, miles, pct, goalsAboveExpected } from '@/lib/edgeStats';
import { formatHeight, positionLabel } from '@/lib/ui';

const statGridVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};
const statItemVariants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } },
};

function initials(name) {
  return (name ?? '')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Panel({ children, className = '' }) {
  return (
    <div className={`rounded-xl bg-white/[0.025] ring-1 ring-inset ring-white/[0.06] ${className}`}>{children}</div>
  );
}

function SectionLabel({ children, right }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/58">{children}</h3>
      {right}
    </div>
  );
}

function StatCard({ label, value, accent }) {
  return (
    <motion.div
      variants={statItemVariants}
      className={`rounded-xl p-3.5 ${accent ? 'bg-blue-500/[0.08] ring-1 ring-inset ring-blue-500/20' : 'bg-white/[0.04]'}`}
    >
      <p className={`text-[10px] font-medium uppercase tracking-[0.08em] ${accent ? 'text-blue-300/70' : 'text-white/55'}`}>
        {label}
      </p>
      <p className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${accent ? 'text-blue-300' : 'text-white'}`}>
        {value ?? '—'}
      </p>
    </motion.div>
  );
}

function EdgeStatCard({ label, value, percentile }) {
  const pLabel = percentileLabel(percentile);
  const strong = percentile != null && percentile >= 0.75;
  return (
    <motion.div variants={statItemVariants} className="rounded-xl bg-white/[0.04] p-3.5">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-white/55">{label}</p>
      <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-white">{value ?? '—'}</p>
      {pLabel && (
        <p className={`mt-1 text-[10px] font-medium ${strong ? 'text-emerald-400' : 'text-white/52'}`}>{pLabel}</p>
      )}
    </motion.div>
  );
}

function ZoneBar({ label, value, leagueAvg, percentile }) {
  const valuePct = Math.max(0, Math.min(100, (value ?? 0) * 100));
  const avgPct = leagueAvg != null ? Math.max(0, Math.min(100, leagueAvg * 100)) : null;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs font-medium text-white/60">{label}</span>
        <span className="font-mono text-xs font-semibold text-white">{pct(value) ?? '—'}</span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-blue-500" style={{ width: `${valuePct}%` }} />
        {avgPct != null && (
          <div
            className="absolute top-0 h-full w-px bg-white/50"
            style={{ left: `${avgPct}%` }}
            title={`League average: ${pct(leagueAvg)}`}
          />
        )}
      </div>
      {percentileLabel(percentile) && (
        <p className="mt-1 text-[10px] text-white/52">{percentileLabel(percentile)}</p>
      )}
    </div>
  );
}

function GoalsAboveExpected({ sogSummary }) {
  const gax = goalsAboveExpected(sogSummary);
  if (!gax) return null;

  const positive = gax.diff >= 0;
  const formatted = `${positive ? '+' : '−'}${Math.abs(gax.diff).toFixed(1)}`;

  return (
    <Panel className="mt-3 p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="flex shrink-0 items-baseline gap-3">
          <span
            className={`font-mono text-3xl font-bold tabular-nums ${positive ? 'text-emerald-400' : 'text-red-400'}`}
          >
            {formatted}
          </span>
          <div>
            <p className="text-xs font-semibold text-white">Goals above expected</p>
            <p className="text-[11px] text-white/58">
              {gax.totalGoals != null ? `${gax.goals} of ${gax.totalGoals} goals` : `${gax.goals} goals`} vs{' '}
              {gax.expected.toFixed(1)} expected
            </p>
            <p className="text-[10px] text-white/50">from danger-graded shots only</p>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-white/52 sm:border-l sm:border-white/[0.08] sm:pl-6">
          <span className="font-semibold text-white/50">Unofficial estimate.</span> Expected goals ={' '}
          shots from each danger zone × the league&apos;s shooting % from that zone. Edge only grades shots
          from the crease, slot, circles and points
          {gax.totalShots ? ` (${gax.shots} of ${gax.totalShots} shots)` : ''} — bad-angle attempts from
          behind the net, the corners, beside the net and out wide get no grade and no league baseline, so
          both sides of this comparison leave them out
          {gax.totalGoals != null && gax.totalGoals > gax.goals
            ? `, which is why ${gax.totalGoals - gax.goals} of this player's goals aren't counted here`
            : ''}
          . Not an official NHL statistic.
        </p>
      </div>
    </Panel>
  );
}

function MetaRow({ items }) {
  const visible = items.filter((i) => i.value);
  if (visible.length === 0) return null;
  return (
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/[0.06] pt-4">
      {visible.map((item) => (
        <div key={item.label}>
          <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-white/55">{item.label}</p>
          <p className="mt-0.5 font-mono text-[13px] font-medium text-white/85">{item.value}</p>
        </div>
      ))}
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[72px] animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
        ))}
      </div>
      <div className="h-[332px] animate-pulse rounded-xl bg-white/[0.025] ring-1 ring-inset ring-white/[0.06] motion-reduce:animate-none" />
      <div className="h-40 animate-pulse rounded-xl bg-white/[0.025] ring-1 ring-inset ring-white/[0.06] motion-reduce:animate-none" />
    </div>
  );
}

function ErrorState({ message, onRetry }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-red-500/[0.06] p-4 ring-1 ring-inset ring-red-500/20">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="shrink-0 text-red-400"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="8" x2="12" y2="13" />
        <line x1="12" y1="16.5" x2="12" y2="16.5" />
      </svg>
      <p className="text-sm text-red-300/90">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-auto shrink-0 rounded-full border border-red-400/30 px-3 py-1 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/10"
        >
          Try again
        </button>
      )}
    </div>
  );
}

// "This player has no Edge data" is a normal fact about older players, not a
// failure, so it gets a neutral panel rather than the red error treatment.
function EmptyState({ message }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-white/[0.08]">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="shrink-0 text-white/30"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="11" x2="12" y2="16.5" />
        <line x1="12" y1="7.5" x2="12" y2="7.5" />
      </svg>
      <p className="text-sm text-white/50">{message}</p>
    </div>
  );
}

// Sits in the tab row rather than at the bottom of the Edge tab, so it's
// reachable without scrolling and from either tab. It points at
// /advanced-stats/[id]: the same Edge numbers plus category percentiles,
// sub-metrics, shot locations and closest comparables.
//
// Shown regardless of whether this player has Edge data, because it lives
// outside the Edge tab now — gating it on the Edge fetch (which only runs when
// that tab is opened) would make it appear and disappear as you switch tabs.
function FullProfileLink({ playerId, onNavigate }) {
  if (!playerId) return null;
  return (
    <Link
      href={`/advanced-stats/${playerId}`}
      onClick={onNavigate}
      title="Category percentiles, shot locations and closest comparables"
      className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-3.5 py-1.5 text-xs font-semibold text-white/70 transition-colors hover:border-blue-500/40 hover:bg-blue-500/[0.08] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
    >
      Full Edge profile
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-white/30 transition-all group-hover:translate-x-0.5 group-hover:text-blue-400"
        aria-hidden="true"
      >
        <line x1="5" y1="12" x2="19" y2="12" />
        <polyline points="12 5 19 12 12 19" />
      </svg>
    </Link>
  );
}

function EdgeSkaterStats({ data }) {
  const speed = data?.skatingSpeed?.speedMax;
  const bursts = data?.skatingSpeed?.burstsOver20;
  const distance = data?.totalDistanceSkated;
  const shotSpeed = data?.topShotSpeed;
  const zone = data?.zoneTimeDetails;
  const sog = data?.sogSummary?.find((s) => s.locationCode === 'all');
  const shotDetails = data?.sogDetails;

  return (
    <>
      {shotDetails?.length > 0 && (
        <div className="mb-8">
          <SectionLabel>Shot locations</SectionLabel>
          <Panel className="p-4 sm:p-5">
            <ShotChart details={shotDetails} />
          </Panel>
        </div>
      )}

      <div className="mb-8">
        <SectionLabel>Speed &amp; distance</SectionLabel>
        <motion.div
          variants={statGridVariants}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <EdgeStatCard label="Top speed" value={mph(speed?.imperial)} percentile={speed?.percentile} />
          <EdgeStatCard label="20+ mph bursts" value={bursts?.value ?? '—'} percentile={bursts?.percentile} />
          <EdgeStatCard label="Distance skated" value={miles(distance?.imperial)} percentile={distance?.percentile} />
          <EdgeStatCard label="Top shot speed" value={mph(shotSpeed?.imperial)} percentile={shotSpeed?.percentile} />
        </motion.div>
      </div>

      {zone && (
        <div className="mb-8">
          <SectionLabel>Zone time</SectionLabel>
          <Panel className="space-y-4 p-4 sm:p-5">
            <ZoneBar
              label="Offensive zone"
              value={zone.offensiveZonePctg}
              leagueAvg={zone.offensiveZoneLeagueAvg}
              percentile={zone.offensiveZonePercentile}
            />
            <ZoneBar
              label="Neutral zone"
              value={zone.neutralZonePctg}
              leagueAvg={zone.neutralZoneLeagueAvg}
              percentile={zone.neutralZonePercentile}
            />
            <ZoneBar
              label="Defensive zone"
              value={zone.defensiveZonePctg}
              leagueAvg={zone.defensiveZoneLeagueAvg}
              percentile={zone.defensiveZonePercentile}
            />
          </Panel>
        </div>
      )}

      {sog && (
        <div className="mb-8">
          <SectionLabel>Shooting</SectionLabel>
          <motion.div
            variants={statGridVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-3 gap-3"
          >
            <EdgeStatCard label="Shots on goal" value={sog.shots} percentile={sog.shotsPercentile} />
            <EdgeStatCard label="Goals" value={sog.goals} percentile={sog.goalsPercentile} />
            <EdgeStatCard label="Shooting %" value={pct(sog.shootingPctg)} percentile={sog.shootingPctgPercentile} />
          </motion.div>

          <GoalsAboveExpected sogSummary={data?.sogSummary} />
        </div>
      )}

      <p className="mt-6 text-[11px] leading-relaxed text-white/50">
        NHL Edge puck/player tracking data. Percentiles are relative to all qualified skaters this season.
      </p>
    </>
  );
}

function EdgeGoalieStats({ data }) {
  const s = data?.stats ?? {};
  return (
    <>
      <div>
        <SectionLabel>Edge goalie stats</SectionLabel>
        <motion.div
          variants={statGridVariants}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          <EdgeStatCard label="GAA" value={s.goalsAgainstAvg?.value?.toFixed(2)} percentile={s.goalsAgainstAvg?.percentile} />
          <EdgeStatCard label="Point %" value={pct(s.pointPctg?.value)} percentile={s.pointPctg?.percentile} />
          <EdgeStatCard
            label="Games above .900"
            value={pct(s.gamesAbove900?.value)}
            percentile={s.gamesAbove900?.percentile}
          />
          <EdgeStatCard
            label="Goal diff / 60"
            value={s.goalDifferentialPer60?.value?.toFixed(2)}
            percentile={s.goalDifferentialPer60?.percentile}
          />
          <EdgeStatCard
            label="Goal support avg"
            value={s.goalSupportAvg?.value?.toFixed(2)}
            percentile={s.goalSupportAvg?.percentile}
          />
        </motion.div>
      </div>

      <p className="mt-6 text-[11px] leading-relaxed text-white/50">
        NHL Edge puck/player tracking data. Percentiles are relative to all qualified goalies this season.
      </p>
    </>
  );
}

export default function PlayerModal({ player, onClose, onCompare, isComparing, compareDisabled }) {
  const [playerData, setPlayerData] = useState(null);
  const [stats, setStats] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'edge'
  const [edge, setEdge] = useState(null); // { type: 'skater' | 'goalie', data }
  const [edgeLoading, setEdgeLoading] = useState(false);
  const [edgeError, setEdgeError] = useState(null); // { message, retryable }

  // Which player id Edge has already been requested for. This is the guard that
  // stops the tab re-fetching; see the effect below for why a state flag can't
  // do the job.
  const edgeRequestedFor = useRef(null);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        setLoading(true);
        setPlayerData(null);
        setStats(null);
        setPrediction(null);
        // Must reset on every player switch: without it, one failed fetch left
        // `error` set forever, so every player opened afterwards rendered the
        // error state even when their own request succeeded.
        setError(null);
        // `next: { revalidate }` was a no-op here — it only applies to
        // server-side fetches. cachedJson gives this the caching that option
        // implied, and de-dupes against the home page's prefetch of the same
        // player.
        const data = await cachedJson(`/api/player/${player.id}/stats`);
        setPlayerData(data);
        setStats(data.stats);
        setPrediction(data.prediction ?? null);
      } catch (err) {
        console.error('Stats fetch failed:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    if (player?.id) fetchStats();
    // Reset Edge tab state whenever a different player opens.
    setActiveTab('overview');
    setEdge(null);
    setEdgeError(null);
    edgeRequestedFor.current = null;
  }, [player?.id]);

  const loadEdge = useCallback(async () => {
    if (!player?.id) return;
    edgeRequestedFor.current = player.id;

    try {
      setEdgeLoading(true);
      setEdgeError(null);

      const res = await fetch(`/api/player/${player.id}/edge`, { cache: 'force-cache' });

      // 404 is the NHL saying it has no tracking for this player, which is the
      // normal answer for anyone who didn't play in the tracked era. It is not
      // worth retrying, and it is not an error worth alarming the user about.
      if (res.status === 404) {
        setEdge({ type: 'none' });
        return;
      }
      if (!res.ok) throw new Error('Could not load Edge stats.');

      setEdge(await res.json());
    } catch (err) {
      console.error('Edge stats fetch failed:', err);
      setEdgeError({ message: err.message, retryable: true });
    } finally {
      setEdgeLoading(false);
    }
  }, [player?.id]);

  // Lazy-load Edge stats only once the user actually opens that tab, rather
  // than fetching it on every modal open regardless of whether it's viewed.
  //
  // The attempt is tracked in a ref, deliberately. This used to guard on
  // `edge || edgeLoading` and depend on both, which spun forever for any player
  // the Edge API has no data for: the request fails, `edge` is never set,
  // `edgeLoading` flips back to false, that dependency change re-runs the
  // effect, and it fetches again — hammering the route (two upstream NHL calls
  // per attempt) while the tab flickers between its loading and error states.
  // A ref records that an attempt happened at all, which is the thing that
  // actually needs remembering, and it doesn't feed back into the deps.
  useEffect(() => {
    if (activeTab !== 'edge' || !player?.id) return;
    if (edgeRequestedFor.current === player.id) return;
    loadEdge();
  }, [activeTab, player?.id, loadEdge]);

  const currentStats = stats?.find((s) => s.isCurrent) || stats?.[0];

  const chartData = useMemo(() => {
    if (!stats || stats.length < 2) return [];
    const rows = [...stats]
      .reverse()
      .map((s) => ({ season: s.season, points: s.points ?? null, goals: s.goals ?? null }));
    if (prediction && rows.length > 0) {
      const last = rows[rows.length - 1];
      if (last) {
        last.pointsProjected = last.points;
        last.goalsProjected = last.goals;
      }
      rows.push({
        season: prediction.season,
        points: null,
        goals: null,
        pointsProjected: prediction.points ?? null,
        goalsProjected: prediction.goals ?? null,
      });
    }
    return rows;
  }, [stats, prediction]);

  const metaItems = playerData
    ? [
        {
          label: 'Height',
          value: playerData.height?.inches
            ? `${formatHeight(playerData.height.inches)}${playerData.height.cm ? ` · ${playerData.height.cm}cm` : ''}`
            : null,
        },
        {
          label: 'Weight',
          value: playerData.weight?.lbs
            ? `${playerData.weight.lbs} lbs${playerData.weight.kg ? ` · ${playerData.weight.kg}kg` : ''}`
            : null,
        },
        {
          label: 'Hometown',
          value: playerData.hometown?.city
            ? `${playerData.hometown.city}${playerData.hometown.state ? `, ${playerData.hometown.state}` : ''}`
            : null,
        },
        { label: 'Position', value: positionLabel(playerData.position) },
      ]
    : [];

  return (
    <AnimatePresence>
      {player && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: 'spring', stiffness: 340, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[28px] bg-[#0d0f14] p-6 shadow-[0_24px_70px_-20px_rgba(37,99,235,0.25),0_8px_24px_-8px_rgba(0,0,0,0.5)] ring-1 ring-inset ring-white/[0.06] font-[family-name:var(--font-geist-sans)] sm:p-9"
          >
            {/* Actions */}
            <div className="absolute right-5 top-5 flex items-center gap-2">
              {onCompare && (
                <button
                  type="button"
                  onClick={() => onCompare(player)}
                  disabled={compareDisabled && !isComparing}
                  aria-pressed={isComparing}
                  className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    isComparing
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-white/15 bg-white/[0.06] text-white/60 hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30'
                  }`}
                >
                  {isComparing ? 'Added' : 'Compare'}
                </button>
              )}
              <button
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/50 transition-all duration-200 hover:scale-105 hover:bg-white/[0.12] hover:text-white active:scale-95"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Header */}
            <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="relative shrink-0">
                <div className="absolute inset-0 rounded-full bg-blue-500/20 blur-xl" aria-hidden="true" />
                {player.headshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={player.headshot}
                    alt={player.name}
                    className="relative h-28 w-28 rounded-full bg-white/[0.04] object-cover ring-1 ring-white/10 sm:h-32 sm:w-32"
                  />
                ) : (
                  <div className="relative flex h-28 w-28 items-center justify-center rounded-full bg-white/[0.06] text-2xl font-semibold text-white/40 ring-1 ring-white/10 sm:h-32 sm:w-32">
                    {initials(player.name)}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 pt-1">
                <h2 className="text-[28px] font-bold leading-tight tracking-tight text-white sm:text-[32px]">
                  {player.name}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  {player.position && (
                    <span className="rounded-md bg-blue-500/15 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-blue-300 ring-1 ring-inset ring-blue-500/25">
                      {positionLabel(player.position)}
                    </span>
                  )}
                  {player.sweaterNumber && (
                    <span className="font-mono text-sm text-white/58">#{player.sweaterNumber}</span>
                  )}
                  {player.team?.name && (
                    <span className="text-sm font-medium text-white/55">{player.team.name}</span>
                  )}
                </div>

                <MetaRow items={metaItems} />
              </div>
            </div>

            {/* Tabs, with the link to the full profile alongside them */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1 rounded-full border border-white/[0.08] bg-white/[0.02] p-1 w-fit">
                {[
                  { key: 'overview', label: 'Overview' },
                  { key: 'edge', label: 'Edge stats' },
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                      activeTab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <FullProfileLink playerId={player?.id} onNavigate={onClose} />
            </div>

            {activeTab === 'overview' && (
            <>
            {/* Current season stats */}
            {loading ? (
              <LoadingSkeleton />
            ) : error ? (
              <ErrorState message={error} />
            ) : (
              <>
                {currentStats && (
                  <div className="mb-8">
                    <SectionLabel>{currentStats.season || 'Current season'} stats</SectionLabel>
                    <motion.div
                      variants={statGridVariants}
                      initial="hidden"
                      animate="show"
                      className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                    >
                      <StatCard label="Games" value={currentStats.gamesPlayed} />
                      <StatCard label="Goals" value={currentStats.goals} />
                      <StatCard label="Assists" value={currentStats.assists} />
                      <StatCard label="Points" value={currentStats.points} />
                    </motion.div>
                  </div>
                )}

                {/* Projected next season */}
                {prediction && (
                  <div className="mb-8">
                    <SectionLabel
                      right={
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-blue-400">
                          <span className="h-1 w-1 rounded-full bg-blue-400" />
                          Estimate
                        </span>
                      }
                    >
                      Projected {prediction.season}
                    </SectionLabel>
                    <motion.div
                      variants={statGridVariants}
                      initial="hidden"
                      animate="show"
                      className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                    >
                      <StatCard label="Games" value={prediction.gamesPlayed} accent />
                      <StatCard label="Goals" value={prediction.goals} accent />
                      <StatCard label="Assists" value={prediction.assists} accent />
                      <StatCard label="Points" value={prediction.points} accent />
                    </motion.div>
                    <p className="mt-3 text-xs leading-relaxed text-white/52">
                      Based on {prediction.basis} recent seasons — weighted form, season-over-season trend, and an
                      age adjustment. Not a guarantee.
                    </p>
                  </div>
                )}

                {/* Trend chart */}
                {chartData.length > 1 && (
                  <div className="mb-8">
                    <SectionLabel
                      right={
                        prediction && (
                          <span className="flex items-center gap-1.5 text-[10px] text-white/52">
                            <span className="h-px w-3 border-t border-dashed border-white/30" />
                            projected
                          </span>
                        )
                      }
                    >
                      Points &amp; goals trend
                    </SectionLabel>
                    <Panel className="p-4 sm:p-5">
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis
                            dataKey="season"
                            stroke="rgba(255,255,255,0.15)"
                            tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                          />
                          <YAxis
                            stroke="rgba(255,255,255,0.15)"
                            tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#12141a',
                              border: '1px solid rgba(255,255,255,0.08)',
                              borderRadius: '12px',
                              boxShadow: '0 12px 32px -8px rgba(0,0,0,0.5)',
                            }}
                            labelStyle={{ color: '#fff', fontWeight: 600 }}
                          />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Line
                            type="monotone"
                            dataKey="points"
                            name="Points"
                            stroke="#3b82f6"
                            strokeWidth={2}
                            dot={{ fill: '#3b82f6', r: 4 }}
                            activeDot={{ r: 6 }}
                            connectNulls={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="goals"
                            name="Goals"
                            stroke="#10b981"
                            strokeWidth={2}
                            dot={{ fill: '#10b981', r: 4 }}
                            activeDot={{ r: 6 }}
                            connectNulls={false}
                          />
                          {prediction && (
                            <>
                              <Line
                                type="monotone"
                                dataKey="pointsProjected"
                                name="Proj. points"
                                stroke="#3b82f6"
                                strokeWidth={2}
                                strokeDasharray="5 5"
                                dot={{ fill: '#3b82f6', r: 4 }}
                                connectNulls
                              />
                              <Line
                                type="monotone"
                                dataKey="goalsProjected"
                                name="Proj. goals"
                                stroke="#10b981"
                                strokeWidth={2}
                                strokeDasharray="5 5"
                                dot={{ fill: '#10b981', r: 4 }}
                                connectNulls
                              />
                            </>
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    </Panel>
                  </div>
                )}

                {/* All seasons table */}
                {stats && stats.length > 0 && (
                  <div>
                    <SectionLabel>Season history</SectionLabel>
                    <Panel>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-white/[0.06]">
                              <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
                                Season
                              </th>
                              <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
                                GP
                              </th>
                              <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
                                G
                              </th>
                              <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
                                A
                              </th>
                              <th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
                                Pts
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {stats.map((season, idx) => (
                              <tr
                                key={idx}
                                className={`border-b border-white/[0.04] transition-colors last:border-0 hover:bg-white/[0.03] ${
                                  season.isCurrent ? 'bg-blue-500/[0.05]' : ''
                                }`}
                              >
                                <td className="px-4 py-2.5 font-medium text-white">
                                  {season.season}
                                  {season.isCurrent && (
                                    <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-blue-400">
                                      Current
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white/55">
                                  {season.gamesPlayed ?? '—'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white/55">
                                  {season.goals ?? '—'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-white/55">
                                  {season.assists ?? '—'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-blue-400">
                                  {season.points ?? '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Panel>
                  </div>
                )}
              </>
            )}
            </>
            )}

            {activeTab === 'edge' && (
              <>
                {edgeLoading && <LoadingSkeleton />}

                {!edgeLoading && edgeError && (
                  <ErrorState
                    message={edgeError.message}
                    onRetry={edgeError.retryable ? loadEdge : undefined}
                  />
                )}

                {!edgeLoading && !edgeError && edge?.type === 'none' && (
                  <EmptyState message="The NHL doesn't publish Edge tracking data for this player. It only covers players active since tracking began." />
                )}

                {!edgeLoading && !edgeError && edge?.type === 'skater' && (
                  <EdgeSkaterStats data={edge.data} />
                )}

                {!edgeLoading && !edgeError && edge?.type === 'goalie' && (
                  <EdgeGoalieStats data={edge.data} />
                )}
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
