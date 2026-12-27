'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  ZAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import Link from 'next/link';
import PlayerModal from '@/components/PlayerModal';
import ShotChart from '@/components/ShotChart';
import TeamEdgeSection from '@/components/TeamEdgeSection';
import EdgeLeaderboardBuilder from '@/components/EdgeLeaderboardBuilder';
import { cachedJson } from '@/lib/apiCache';
import { hideOnError, positionLabel } from '@/lib/ui';
import { ordinal, goalsAboveExpected } from '@/lib/edgeStats';
import { StatBar, standingColor } from '@/components/EdgePanels';
import { BURST_THRESHOLD_STUDY } from '@/lib/burstThresholdStudy';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#12141a',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: '10px',
  fontSize: 12,
};
const CHART_TOOLTIP_LABEL_STYLE = { color: '#fff', fontWeight: 600, marginBottom: 4 };
const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };

function lastName(name) {
  const parts = (name ?? '').trim().split(' ');
  return parts[parts.length - 1] ?? name;
}

function IconBolt({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}
function IconTarget({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.5" fill="currentColor" />
    </svg>
  );
}
function IconRoute({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className}>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h7a3 3 0 0 0 3-3v-1a3 3 0 0 0-3-3H9a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h7" strokeDasharray="1 3" />
    </svg>
  );
}
function IconFlag({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 21V4" />
      <path d="M4 4h13l-2.5 4L17 12H4" />
    </svg>
  );
}
function IconShield({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5l-8-3z" />
    </svg>
  );
}
function IconChart({ className }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-6 4 3 5-8" />
    </svg>
  );
}

const METRIC_ICONS = { speed: IconBolt, shotSpeed: IconTarget, distance: IconRoute, zoneTime: IconFlag };

function IconArrow({ className }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={className}>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

// `href` turns the heading into a link — same treatment as the clickable
// section titles on the leaderboards page (arrow icon, blue hover, pointer
// cursor) so a clickable heading looks the same everywhere in the app.
function SectionHeading({ icon: Icon, color, children, subtitle, href, linkHint }) {
  return (
    <div className="mt-14 flex items-start gap-3">
      <div
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset"
        style={{ backgroundColor: `${color}1a`, color, borderColor: `${color}40` }}
      >
        <Icon />
      </div>
      <div>
        {href ? (
          <Link
            href={href}
            className="group flex cursor-pointer items-center gap-1.5 text-lg font-bold tracking-tight text-white transition-colors hover:text-blue-400"
          >
            {children}
            <IconArrow className="text-white/30 transition-all group-hover:translate-x-0.5 group-hover:text-blue-400" />
          </Link>
        ) : (
          <h2 className="text-lg font-bold tracking-tight text-white">{children}</h2>
        )}
        {subtitle && <p className="mt-0.5 text-sm text-white/40">{subtitle}</p>}
        {href && linkHint && <p className="mt-0.5 text-[11.5px] text-white/30">{linkHint}</p>}
      </div>
    </div>
  );
}

function RecordTile({ metric, label, color, icon: Icon }) {
  const [state, setState] = useState({ status: 'loading', leader: null, unit: '' });

  useEffect(() => {
    let cancelled = false;
    cachedJson(`/api/nhl/edge-top10?metric=${metric}`)
      .then((json) => {
        if (!cancelled) setState({ status: 'ready', leader: json.leaders?.[0] ?? null, unit: json.unit ?? '' });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', leader: null, unit: '' });
      });
    return () => {
      cancelled = true;
    };
  }, [metric]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full blur-3xl"
        style={{ backgroundColor: color, opacity: 0.14 }}
      />
      <div className="relative flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider" style={{ color }}>
        <Icon />
        {label}
      </div>

      {state.status === 'ready' && state.leader ? (
        <>
          <p className="relative mt-3 font-mono text-[32px] font-bold leading-none tracking-tight text-white tabular-nums">
            {formatValue(state.leader.value, state.unit)}
          </p>
          <div className="relative mt-3 flex items-center gap-2">
            {state.leader.headshot ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={state.leader.headshot}
                alt={state.leader.name}
                onError={hideOnError}
                className="h-6 w-6 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
              />
            ) : (
              <div className="h-6 w-6 shrink-0 rounded-full bg-white/[0.06]" />
            )}
            <span className="truncate text-[13px] text-white/55">{state.leader.name}</span>
          </div>
        </>
      ) : (
        <div className="relative mt-3 h-[70px] animate-pulse rounded-lg bg-white/[0.04] motion-reduce:animate-none" />
      )}
    </div>
  );
}

function RecordsStrip() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {METRICS.map((m) => (
        <RecordTile key={m.key} metric={m.key} label={m.title} color={m.color} icon={METRIC_ICONS[m.key]} />
      ))}
    </div>
  );
}

const SPEED_TIER_KEYS = [
  { key: 'tier18', breakdownKey: '18-20 mph', label: '18-20 mph', color: '#1d4ed8' },
  { key: 'tier20', breakdownKey: '20-22 mph', label: '20-22 mph', color: '#3b82f6' },
  { key: 'tier22', breakdownKey: '22+ mph', label: '22+ mph', color: '#93c5fd' },
];

const SHOT_TIER_KEYS = [
  { key: 'tier70', breakdownKey: '70-80 mph', label: '70-80 mph', color: '#7f1d1d' },
  { key: 'tier80', breakdownKey: '80-90 mph', label: '80-90 mph', color: '#b91c1c' },
  { key: 'tier90', breakdownKey: '90-100 mph', label: '90-100 mph', color: '#ef4444' },
  { key: 'tier100', breakdownKey: '100+ mph', label: '100+ mph', color: '#fca5a5' },
];

const ZONE_KEYS = [
  { key: 'off', breakdownKey: 'Offensive', label: 'Offensive zone', color: '#3b82f6' },
  { key: 'neu', breakdownKey: 'Neutral', label: 'Neutral zone', color: '#6b7280' },
  { key: 'def', breakdownKey: 'Defensive', label: 'Defensive zone', color: '#f59e0b' },
];

const METRICS = [
  { key: 'speed', title: 'Fastest skaters', subtitle: 'Top recorded skating speed this season', color: '#3b82f6' },
  { key: 'shotSpeed', title: 'Hardest shots', subtitle: 'Top recorded shot speed this season', color: '#ef4444' },
  { key: 'distance', title: 'Most ground covered', subtitle: 'Total distance skated this season', color: '#10b981' },
  { key: 'zoneTime', title: 'Most offensive zone time', subtitle: 'Share of shifts spent in the offensive zone', color: '#f59e0b' },
];

function formatValue(value, unit) {
  if (value == null) return '—';
  const rounded = unit === '%' ? value.toFixed(1) : value.toFixed(1);
  return `${rounded} ${unit}`;
}

const COLLAPSED_ROWS = 5;
const EXPANDED_ROWS = 10;

function EdgeBarList({ metric, title, subtitle, color, icon: Icon, onOpenPlayer }) {
  const [state, setState] = useState({ status: 'loading', leaders: [], unit: '' });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', leaders: [], unit: '' });
    cachedJson(`/api/nhl/edge-top10?metric=${metric}`)
      .then((json) => {
        if (cancelled) return;
        setState({ status: 'ready', leaders: json.leaders ?? [], unit: json.unit ?? '' });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', leaders: [], unit: '' });
      });
    return () => {
      cancelled = true;
    };
  }, [metric]);

  const maxValue = Math.max(1, ...state.leaders.map((l) => l.value ?? 0));
  const visible = state.leaders.slice(0, expanded ? EXPANDED_ROWS : COLLAPSED_ROWS);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ backgroundColor: color, opacity: 0.5 }} />
      <header className="mb-5 flex items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset"
          style={{ backgroundColor: `${color}1a`, color, borderColor: `${color}40` }}
        >
          {Icon && <Icon />}
        </div>
        <div>
          <h2 className="text-base font-bold text-white">{title}</h2>
          <p className="mt-0.5 text-xs text-white/40">{subtitle}</p>
        </div>
      </header>

      {state.status === 'loading' && (
        <div className="space-y-2.5">
          {Array.from({ length: COLLAPSED_ROWS }).map((_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-white/[0.05] motion-reduce:animate-none" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load this leaderboard.</p>
      )}

      {state.status === 'ready' && (
        <>
          <div className="space-y-2">
            {visible.map((p) => {
              const isTop = p.rank === 1;
              return (
              <button
                key={p.id ?? p.rank}
                type="button"
                onClick={() =>
                  onOpenPlayer({
                    id: p.id,
                    name: p.name,
                    headshot: p.headshot,
                    position: p.position,
                    team: { abbrev: p.team, logo: p.teamLogo },
                  })
                }
                disabled={!p.id}
                className={`group flex w-full items-center gap-3 rounded-lg py-1.5 text-left transition-colors hover:bg-white/[0.04] disabled:cursor-default ${
                  isTop ? 'px-2 ring-1 ring-inset' : ''
                }`}
                style={isTop ? { backgroundColor: `${color}10`, borderColor: `${color}30` } : undefined}
              >
                {isTop ? (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                    style={{ backgroundColor: color, color: '#0f1117' }}
                  >
                    1
                  </span>
                ) : (
                  <span className="w-5 shrink-0 text-right font-mono text-[11px] text-white/30">{p.rank}</span>
                )}
                {p.headshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.headshot}
                    alt={p.name}
                    onError={hideOnError}
                    className={`shrink-0 rounded-full bg-white/[0.06] object-cover object-top ${isTop ? 'h-8 w-8' : 'h-7 w-7'}`}
                  />
                ) : (
                  <div className={`shrink-0 rounded-full bg-white/[0.06] ${isTop ? 'h-8 w-8' : 'h-7 w-7'}`} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <span
                      className={`truncate font-medium text-white transition-colors ${isTop ? 'text-[13.5px]' : 'text-[12.5px]'}`}
                      style={isTop ? { color } : undefined}
                    >
                      {p.name}
                    </span>
                    <span className={`shrink-0 font-mono font-semibold text-white/70 ${isTop ? 'text-[12.5px]' : 'text-[11px]'}`}>
                      {formatValue(p.value, state.unit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ backgroundColor: color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${((p.value ?? 0) / maxValue) * 100}%` }}
                      transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
              </button>
              );
            })}
          </div>

          {state.leaders.length > COLLAPSED_ROWS && (
            <div className="mt-3 flex justify-center">
              <button
                onClick={() => setExpanded((e) => !e)}
                className="flex items-center gap-1 text-xs font-medium text-white/40 transition-colors hover:text-white"
              >
                {expanded ? 'Show less' : `Show top ${EXPANDED_ROWS}`}
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  className={`transition-transform ${expanded ? 'rotate-180' : ''}`}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function formatGoalieValue(value, unit) {
  if (value == null) return '—';
  if (unit === 'pct') return value.toFixed(3).replace(/^0/, '');
  return value;
}

function GoalieEdgeLeaders({ onOpenPlayer }) {
  const [state, setState] = useState({ status: 'loading', leaders: [] });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/nhl/edge-goalie-leaders')
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load');
        return r.json();
      })
      .then((json) => {
        if (!cancelled) setState({ status: 'ready', leaders: json.leaders ?? [] });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', leaders: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-violet-400/50" />
      <header className="mb-5">
        <p className="text-xs text-white/40">
          League leader in each category this season. Edge doesn&apos;t expose a full ranked list for goalies —
          only who&apos;s #1.
        </p>
      </header>

      {state.status === 'loading' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-[132px] animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load goalie leaders.</p>
      )}

      {state.status === 'ready' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {state.leaders.map((l) => (
            <button
              key={l.key}
              type="button"
              onClick={() =>
                l.id &&
                onOpenPlayer({
                  id: l.id,
                  name: l.name,
                  headshot: l.headshot,
                  position: 'G',
                  team: { abbrev: l.team, logo: l.teamLogo },
                })
              }
              disabled={!l.id}
              className="group flex flex-col items-center rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-center transition-colors hover:border-violet-400/30 hover:bg-white/[0.04] disabled:cursor-default"
            >
              {l.headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={l.headshot}
                  alt={l.name}
                  onError={hideOnError}
                  className="h-12 w-12 rounded-full bg-white/[0.06] object-cover object-top"
                />
              ) : (
                <div className="h-12 w-12 rounded-full bg-white/[0.06]" />
              )}
              <p className="mt-2 truncate text-xs font-semibold text-white transition-colors group-hover:text-violet-300">
                {l.name ?? '—'}
              </p>
              <p className="font-mono text-lg font-bold text-violet-300">{formatGoalieValue(l.value, l.unit)}</p>
              <p className="mt-0.5 text-[10px] leading-tight text-white/35">{l.label}</p>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function StackedTierChart({ endpoint, dataKeys, title, subtitle, accentColor, icon: Icon, onOpenPlayer }) {
  const [state, setState] = useState({ status: 'loading', rows: [] });

  useEffect(() => {
    let cancelled = false;
    cachedJson(endpoint)
      .then((json) => {
        if (cancelled) return;
        const rows = (json.leaders ?? []).slice(0, 8).map((p) => {
          const row = {
            name: lastName(p.name),
            id: p.id,
            headshot: p.headshot,
            team: p.team,
            teamLogo: p.teamLogo,
            position: p.position,
          };
          dataKeys.forEach(({ key, breakdownKey }) => {
            row[key] = p.breakdown?.[breakdownKey] ?? 0;
          });
          return row;
        });
        setState({ status: 'ready', rows });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', rows: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint, dataKeys]);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
      {accentColor && <div className="absolute inset-x-0 top-0 h-[2px]" style={{ backgroundColor: accentColor, opacity: 0.5 }} />}
      <header className="mb-5 flex items-center gap-2.5">
        {Icon && (
          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset"
            style={{ backgroundColor: `${accentColor}1a`, color: accentColor, borderColor: `${accentColor}40` }}
          >
            <Icon />
          </div>
        )}
        <div>
          <h2 className="text-base font-bold text-white">{title}</h2>
          <p className="mt-0.5 text-xs text-white/40">{subtitle}</p>
        </div>
      </header>

      {state.status === 'loading' && (
        <div className="h-[280px] animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
      )}
      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load this chart.</p>
      )}
      {state.status === 'ready' && (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            data={state.rows}
            margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
            onClick={(e) => {
              const row = e?.activePayload?.[0]?.payload;
              if (row?.id) {
                onOpenPlayer({
                  id: row.id,
                  name: row.name,
                  headshot: row.headshot,
                  position: row.position,
                  team: { abbrev: row.team, logo: row.teamLogo },
                });
              }
            }}
            className="cursor-pointer"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey="name" stroke={AXIS_STROKE} tick={AXIS_TICK} />
            <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} />
            <Tooltip contentStyle={CHART_TOOLTIP_STYLE} labelStyle={CHART_TOOLTIP_LABEL_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {dataKeys.map(({ key, label, color }) => (
              <Bar key={key} dataKey={key} name={label} stackId="a" fill={color} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
    </section>
  );
}

function ScatterTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      {d.headshot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={d.headshot} alt={d.name} className="h-8 w-8 rounded-full bg-white/[0.06] object-cover object-top" />
      )}
      <div>
        <p className="font-semibold text-white">{d.name}</p>
        <p className="text-white/40">{d.team}</p>
        <p className="mt-0.5 font-mono text-cyan-300">
          {d.speed.toFixed(1)} mph · {d.points} pts
        </p>
      </div>
    </div>
  );
}


// ---------------------------------------------------------------------------
// Featured research chart.
//
// The five cards below this are all live current-season Edge data: who is
// fastest, who shoots hardest, where the shifts happen. None of them can answer
// whether any of it actually relates to scoring, because that needs three
// seasons and a population, not a top-10 snapshot. This is that answer, pulled
// from the frozen burst-thresholds study, and it is deliberately the first
// thing in the section so the live leaderboards underneath are read with it in
// mind.
//
// COLOUR: forwards blue / defence amber-600, not the blue/violet the study page
// itself uses. Measured with the data-viz palette validator against this
// surface: blue vs violet scores OKLab dE 5.7 under protanopia and only 13.5
// under normal vision, i.e. the two groups are genuinely hard to separate.
// Blue vs #d97706 scores 30.2 protan / 34.2 normal and passes every check.
// Shape is carried as a second channel on top of hue, so the split survives
// greyscale and colour-blind viewing.
const BURST_FWD = '#3b82f6';
const BURST_DEF = '#d97706';

function BurstScatterTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.n}</p>
      <p className="text-white/50">
        {positionLabel(d.p)} · {d.t}
      </p>
      <p className="mt-1 text-white/70">
        <span className="font-mono">{d.x.toFixed(1)}</span> bursts/game ·{' '}
        <span className="font-mono">{d.y.toFixed(2)}</span> points/60
      </p>
    </div>
  );
}

function ResearchScatterFeature() {
  const { scatter, byPosition, predictive, meta } = BURST_THRESHOLD_STUDY;
  const forwards = scatter.filter((r) => r.f === 1);
  const defence = scatter.filter((r) => r.f === 0);
  const fwdR = byPosition.find((g) => g.group === 'Forwards')?.perGamePoints;
  const defR = byPosition.find((g) => g.group === 'Defence')?.perGamePoints;
  const bursts = predictive.find((p) => p.label === 'Bursts per game');
  const peak = predictive.find((p) => p.label === 'Peak speed');

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] lg:col-span-2">
      <div className="grid grid-cols-1 gap-0 lg:grid-cols-[1.55fr_1fr]">
        <div className="border-b border-white/[0.06] p-5 lg:border-b-0 lg:border-r">
          <header className="mb-4">
            <h2 className="text-base font-bold text-white">Does skating fast actually mean scoring?</h2>
            <p className="mt-0.5 text-xs text-white/50">
              {scatter.length.toLocaleString()} player-seasons, {meta.seasons[0]} to{' '}
              {meta.seasons[meta.seasons.length - 1]}. Each mark is one player&apos;s season.
            </p>
          </header>

          <ResponsiveContainer width="100%" height={310}>
            <ScatterChart margin={{ top: 8, right: 14, bottom: 22, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis
                type="number"
                dataKey="x"
                name="Bursts per game"
                stroke={AXIS_STROKE}
                tick={AXIS_TICK}
                label={{
                  value: '20+ mph bursts per game',
                  position: 'insideBottom',
                  offset: -14,
                  fill: 'rgba(255,255,255,0.4)',
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name="Points per 60"
                stroke={AXIS_STROKE}
                tick={AXIS_TICK}
                width={42}
                label={{
                  value: 'Points per 60',
                  angle: -90,
                  position: 'insideLeft',
                  fill: 'rgba(255,255,255,0.4)',
                  fontSize: 11,
                }}
              />
              {/* 52px^2 gives an ~8px mark, the readable floor, and 0.45 opacity
                  keeps the overlap legible as density rather than a solid mass. */}
              <ZAxis range={[52, 52]} />
              <Tooltip
                content={<BurstScatterTip />}
                cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Scatter name="Forwards" data={forwards} fill={BURST_FWD} fillOpacity={0.45} shape="circle" />
              <Scatter name="Defence" data={defence} fill={BURST_DEF} fillOpacity={0.55} shape="diamond" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-col justify-center gap-4 p-5">
          <p className="text-[13px] leading-6 text-white/70">
            Almost none of it, for forwards. The same burst count that tracks scoring for a defenceman barely
            moves with it up front, which is why the speed leaderboards below are a measure of role as much as
            of talent.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/[0.04] p-3">
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: BURST_DEF }}>
                {defR?.toFixed(2)}
              </p>
              <p className="mt-0.5 text-[11.5px] font-medium text-white/70">Defence</p>
              <p className="text-[11px] leading-tight text-white/50">bursts vs points</p>
            </div>
            <div className="rounded-xl bg-white/[0.04] p-3">
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: BURST_FWD }}>
                {fwdR?.toFixed(2)}
              </p>
              <p className="mt-0.5 text-[11.5px] font-medium text-white/70">Forwards</p>
              <p className="text-[11px] leading-tight text-white/50">bursts vs points</p>
            </div>
          </div>

          <p className="text-[11.5px] leading-5 text-white/50">
            Burst frequency also forecasts next season far better than peak speed does ({bursts?.predicts.toFixed(2)}{' '}
            against {peak?.predicts.toFixed(2)}), and it is the more repeatable number of the two.
          </p>

          <Link
            href="/advanced-stats/research/burst-thresholds"
            className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/[0.12] px-3.5 py-2 text-[12.5px] font-semibold text-white outline-none transition-colors hover:border-blue-500/50 hover:bg-blue-500/10 focus-visible:ring-2 focus-visible:ring-blue-500/60"
          >
            Read the study
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

function SpeedPointsScatter({ onOpenPlayer }) {
  const [state, setState] = useState({ status: 'loading', points: [] });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/nhl/edge-scatter?limit=20')
      .then((r) => {
        if (!r.ok) throw new Error('Failed to load');
        return r.json();
      })
      .then((json) => {
        if (!cancelled) setState({ status: 'ready', points: json.points ?? [] });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error', points: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 lg:col-span-2">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-cyan-400/50" />
      <header className="mb-5 flex items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-400/10 text-cyan-300 ring-1 ring-inset ring-cyan-400/25">
          <IconChart />
        </div>
        <div>
          <h2 className="text-base font-bold text-white">Speed vs. points</h2>
          <p className="mt-0.5 text-xs text-white/40">
            Are the league&apos;s top scorers also its fastest skaters? Top 20 point-scorers this season.
          </p>
        </div>
      </header>

      {state.status === 'loading' && (
        <div className="h-[320px] animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
      )}
      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load this chart.</p>
      )}
      {state.status === 'ready' && (
        <ResponsiveContainer width="100%" height={320}>
          <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis
              type="number"
              dataKey="speed"
              name="Top speed"
              unit=" mph"
              stroke={AXIS_STROKE}
              tick={AXIS_TICK}
              domain={['dataMin - 0.3', 'dataMax + 0.3']}
            />
            <YAxis type="number" dataKey="points" name="Points" stroke={AXIS_STROKE} tick={AXIS_TICK} />
            <Tooltip cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} content={<ScatterTooltip />} />
            <Scatter
              data={state.points}
              fill="#22d3ee"
              onClick={(d) =>
                onOpenPlayer({
                  id: d.id,
                  name: d.name,
                  headshot: d.headshot,
                  team: { abbrev: d.team },
                })
              }
            />
          </ScatterChart>
        </ResponsiveContainer>
      )}
    </section>
  );
}

// Live player lookup under the search box. This is a search, not a filter —
// the leaderboards below are deliberately left alone while typing, since
// Edge only publishes a top 10 per metric and filtering them just emptied
// the page out. Any name resolves against the full-league search endpoint
// and links to that player's own Edge page.
function PlayerSearchResults({ query, onSelect, label = 'Open Edge profile' }) {
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      fetch('/api/nhl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: q }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (cancelled) return;
          setResults((json?.data ?? []).filter(Boolean).slice(0, 6));
          setOpen(true);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (!open || results.length === 0) return null;

  return (
    <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1119] p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
      <p className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/30">
        {label}
      </p>
      {results.map((p) => {
        const rowClass =
          'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] focus:outline-none focus-visible:bg-white/[0.08]';
        const Row = onSelect
          ? ({ children }) => (
              <button type="button" onClick={() => onSelect(p)} className={rowClass}>
                {children}
              </button>
            )
          : ({ children }) => (
              <Link href={`/advanced-stats/${p.id}`} className={rowClass}>
                {children}
              </Link>
            );
        return (
        <Row key={p.id}>
          {p.headshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.headshot}
              alt=""
              onError={hideOnError}
              className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
            />
          ) : (
            <span className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06]" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-white">{p.name}</span>
            <span className="block truncate text-[11px] text-white/35">
              {[p.team?.abbrev, positionLabel(p.position)].filter(Boolean).join(' · ')}
            </span>
          </span>
        </Row>
        );
      })}
    </div>
  );
}

// Example shot map on this page: the league's hardest shooter, so the chart
// ties back to the shot-speed leaderboard above it. Chained fetch (leaders ->
// that player's Edge detail) because sogDetails only exists on the per-player
// Edge report, not on any leaderboard endpoint.
function FeaturedShotChart({ onOpenPlayer }) {
  const [state, setState] = useState({ status: 'loading', player: null, details: [] });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // shotSpeed leaders are already fetched by RecordsStrip, EdgeBarList
        // and StackedTierChart — cachedJson means this reuses that response.
        const json = await cachedJson('/api/nhl/edge-top10?metric=shotSpeed');
        const leader = (json.leaders ?? [])[0];
        if (!leader?.id) throw new Error('No leader id');

        const edge = await cachedJson(`/api/player/${leader.id}/edge`);

        if (!cancelled) {
          setState({ status: 'ready', player: leader, details: edge?.data?.sogDetails ?? [] });
        }
      } catch {
        if (!cancelled) setState({ status: 'error', player: null, details: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-red-500/50" />
      <header className="mb-5 flex items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-500/10 text-red-300 ring-1 ring-inset ring-red-500/25">
          <IconTarget />
        </div>
        <div>
          <h2 className="text-base font-bold text-white">Shot locations</h2>
          <p className="mt-0.5 text-xs text-white/40">
            Where the league&apos;s hardest shooter actually puts the puck on net.
          </p>
        </div>
      </header>

      {state.status === 'loading' && (
        <div className="mx-auto aspect-[1448/1086] w-full max-w-sm animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
      )}
      {state.status === 'error' && (
        <p className="py-6 text-center text-[13px] italic text-white/40">Couldn&apos;t load this chart.</p>
      )}
      {state.status === 'ready' && state.details.length === 0 && (
        <p className="py-6 text-center text-[13px] italic text-white/40">No shot-location data available.</p>
      )}
      {state.status === 'ready' && state.details.length > 0 && (
        <>
          {state.player && (
            <button
              type="button"
              onClick={() =>
                onOpenPlayer({
                  id: state.player.id,
                  name: state.player.name,
                  headshot: state.player.headshot,
                  team: { abbrev: state.player.team },
                })
              }
              className="mx-auto mb-4 flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] py-1.5 pr-4 pl-1.5 transition-colors hover:border-red-500/40"
            >
              {state.player.headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={state.player.headshot}
                  alt=""
                  className="h-7 w-7 rounded-full bg-white/[0.06] object-cover object-top"
                />
              ) : (
                <span className="h-7 w-7 rounded-full bg-white/[0.06]" />
              )}
              <span className="text-[13px] font-semibold text-white">{state.player.name}</span>
              {state.player.team && <span className="text-[11px] text-white/40">{state.player.team}</span>}
            </button>
          )}
          <ShotChart details={state.details} />
        </>
      )}
    </section>
  );
}

const ordinalPct = (p) => ordinal(Math.min(99, Math.max(1, Math.round(p * 100))));

// What an individual player profile contains. Shown on the Players tab so the
// feature is demonstrated rather than described: each card pulls that player's
// real category percentiles, so the examples are live, not screenshots.

// Chosen to show range rather than just star power: a burner, a defenceman, a
// high-volume shooter, and a goalie (whose profile renders differently).
const EXAMPLE_PLAYERS = [
  { id: 8478402, note: 'Elite skating profile' },
  { id: 8480069, note: 'Defenceman profile' },
  { id: 8479318, note: 'Shot-volume profile' },
  { id: 8476883, note: 'Goalie profile, save map instead of shot map' },
];

function ExampleCard({ id, note }) {
  const [data, setData] = useState({ status: 'loading', player: null, categories: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [pRes, cRes] = await Promise.all([
          fetch(`/api/player/${id}/stats`),
          fetch(`/api/player/${id}/edge-categories`).catch(() => null),
        ]);
        const player = pRes.ok ? await pRes.json() : null;
        const categories = cRes?.ok ? await cRes.json() : null;
        if (!cancelled) setData({ status: 'ready', player, categories });
      } catch {
        if (!cancelled) setData({ status: 'error', player: null, categories: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const { status, player, categories } = data;

  // Lead with whatever this player is actually best at, so the card shows why
  // they are worth opening rather than a fixed metric that may be unremarkable.
  const top = categories?.available
    ? [...categories.categories].filter((c) => c.percentile != null).sort((a, b) => b.percentile - a.percentile).slice(0, 2)
    : [];

  if (status === 'loading') {
    return <div className="h-[132px] animate-pulse rounded-2xl bg-white/[0.03] motion-reduce:animate-none" />;
  }

  return (
    <Link
      href={`/advanced-stats/${id}`}
      className="group flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 transition-colors duration-150 hover:border-blue-500/40 hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
    >
      <div className="flex items-center gap-3">
        {player?.headshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={player.headshot}
            alt=""
            onError={hideOnError}
            className="h-12 w-12 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
          />
        ) : (
          <div className="h-12 w-12 shrink-0 rounded-full bg-white/[0.06]" />
        )}
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium text-white group-hover:text-blue-200">
            {player?.name ?? 'Player'}
          </p>
          <p className="mt-0.5 truncate text-[11.5px] text-white/40">
            {[positionLabel(player?.position), player?.team?.name].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>

      {top.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {top.map((c) => (
            <span key={c.key} className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-white/60">
              {c.label} {ordinalPct(c.percentile)}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-white/30">{note}</p>
      )}

      <p className="mt-auto pt-3 text-[11.5px] text-blue-400 transition-colors group-hover:text-blue-300">
        Open profile &rarr;
      </p>
    </Link>
  );
}

// One player, shown four ways, and the subject is swappable. Using a single
// subject across all four panels makes this a guided tour of one profile
// rather than four unrelated fragments; letting the reader change it turns the
// section from a brochure into the feature itself.
//
// cachedJson de-dupes in flight, so the example cards above and these panels
// share requests for the same player rather than doubling them.
const DEFAULT_SUBJECT = { id: 8478402, name: 'Connor McDavid' };

function DemoPanel({ title, detail, children, className = '' }) {
  return (
    <section className={`flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 ${className}`}>
      <h3 className="text-[14px] font-semibold text-white">{title}</h3>
      <p className="mt-1 text-[12px] leading-5 text-white/40">{detail}</p>
      <div className="mt-4 flex-1">{children}</div>
    </section>
  );
}

function Unavailable({ what }) {
  return <p className="text-[12px] text-white/30">No {what} for this player.</p>;
}

function ProfileAnatomy() {
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [search, setSearch] = useState('');
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      // Each source is optional: categories and comparables are sample
      // dependent and goalies have neither, so a miss blanks one panel rather
      // than taking down the section.
      const [player, edge, categories, similar] = await Promise.all([
        cachedJson(`/api/player/${subject.id}/stats`).catch(() => null),
        cachedJson(`/api/player/${subject.id}/edge`).catch(() => null),
        cachedJson(`/api/player/${subject.id}/edge-categories`).catch(() => null),
        cachedJson(`/api/player/${subject.id}/similar?limit=3`).catch(() => null),
      ]);
      if (!cancelled) setState({ status: 'ready', player, edge, categories, similar });
    })();
    return () => {
      cancelled = true;
    };
  }, [subject.id]);

  const picker = (
    <div className="relative mt-4 max-w-md">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/35"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Preview a different player…"
        aria-label="Change the example player"
        className="w-full rounded-xl border border-white/[0.1] bg-white/[0.05] py-2.5 pl-11 pr-4 text-[13.5px] text-white outline-none transition-all placeholder:text-white/30 focus:border-blue-500/50 focus:ring-2 focus:ring-blue-500/25"
      />
      <PlayerSearchResults
        query={search}
        label="Preview this player"
        onSelect={(p) => {
          setSubject({ id: p.id, name: p.name });
          setSearch('');
        }}
      />
    </div>
  );

  if (state.status === 'loading') {
    return (
      <>
        {picker}
        <div className="mt-6 space-y-5">
          <div className="h-56 animate-pulse rounded-2xl bg-white/[0.03] motion-reduce:animate-none" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-64 animate-pulse rounded-2xl bg-white/[0.03] motion-reduce:animate-none" />
            ))}
          </div>
        </div>
      </>
    );
  }

  const { player, edge, categories, similar } = state;
  const isGoalie = edge?.type === 'goalie';
  const gax = goalsAboveExpected(edge?.data?.sogSummary);
  const allCategories = categories?.available
    ? [...categories.categories].filter((c) => c.percentile != null).sort((a, b) => b.percentile - a.percentile)
    : [];
  const comps = similar?.available ? similar.comparables.slice(0, 3) : [];

  // stats[] comes back newest-first and flags the live season.
  const season = player?.stats?.find((x) => x.isCurrent) ?? player?.stats?.[0] ?? null;

  // Goalies report their locations under a different key and count saves.
  const shotDetails = isGoalie ? edge?.data?.shotLocationDetails : edge?.data?.sogDetails;

  return (
    <>
      {picker}

      {/* Identity first, so the four panels below read as one player's
          profile rather than four loose charts. The link out is stated
          plainly here instead of being buried in a caption. */}
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
        {player?.headshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={player.headshot}
            alt=""
            onError={hideOnError}
            className="h-16 w-16 shrink-0 rounded-full bg-white/[0.06] object-cover object-top ring-2 ring-blue-500/25"
          />
        ) : (
          <div className="h-16 w-16 shrink-0 rounded-full bg-white/[0.06]" />
        )}

        <div className="min-w-0 flex-1">
          <p className="text-[19px] font-semibold leading-tight tracking-tight text-white">
            {player?.name ?? subject.name}
          </p>
          <p className="mt-0.5 text-[12.5px] text-white/45">
            {[player?.team?.name, positionLabel(player?.position)].filter(Boolean).join(' · ') ||
              'NHL Edge profile'}
          </p>
          {season && (
            <p className="mt-1.5 font-mono text-[11.5px] text-white/35">
              {[
                `${season.gamesPlayed} GP`,
                season.goals != null && `${season.goals} G`,
                season.assists != null && `${season.assists} A`,
                season.points != null && `${season.points} P`,
              ]
                .filter(Boolean)
                .join('  ·  ')}
              <span className="ml-2 text-white/25">{season.season}</span>
            </p>
          )}
        </div>

        <Link
          href={`/advanced-stats/${subject.id}`}
          className="group inline-flex shrink-0 items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-4 py-2 text-[12.5px] font-semibold text-blue-300 transition-colors hover:border-blue-500/60 hover:bg-blue-500/20 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
        >
          More detailed view
          <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">
            &rarr;
          </span>
        </Link>
      </div>

      <div className="mt-5 space-y-5">
        <DemoPanel
          title="Category rankings"
          detail="Every tracked group collapses to a single percentile against the league, with the underlying metrics behind each one. To see a more click the more detailed view button"
        >
          {allCategories.length ? (
            <div className="grid grid-cols-1 gap-x-8 gap-y-3.5 sm:grid-cols-2">
              {allCategories.map((c) => (
                <StatBar key={c.key} label={c.label} value={ordinalPct(c.percentile)} percentile={c.percentile} />
              ))}
            </div>
          ) : (
            <Unavailable what="category rankings" />
          )}
        </DemoPanel>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <DemoPanel
            title={isGoalie ? 'Save locations' : 'Shot locations'}
            detail={
              isGoalie
                ? 'Where this goalie stops pucks, across the same 17 tracked zones.'
                : 'Every shot on net mapped to the 17 tracked zones of the ice.'
            }
          >
            {shotDetails ? (
              <ShotChart
                details={shotDetails}
                valueKey={isGoalie ? 'saves' : undefined}
                valueLabel={isGoalie ? 'saves' : undefined}
              />
            ) : (
              <Unavailable what="shot location data" />
            )}
          </DemoPanel>

          <DemoPanel
            title="Goals above expected"
            detail="Finishing measured against what an average shooter converts from the same spots."
          >
            {gax ? (
              <div>
                <p
                  className="font-mono text-[32px] font-bold leading-none"
                  style={{ color: gax.diff >= 0 ? '#10b981' : '#ef4444' }}
                >
                  {gax.diff >= 0 ? '+' : ''}
                  {gax.diff.toFixed(1)}
                </p>
                <p className="mt-1.5 text-[11px] text-white/35">goals above expected</p>

                <div className="mt-4 flex gap-6">
                  <div>
                    <p className="font-mono text-[15px] font-semibold text-white">{gax.goals}</p>
                    <p className="mt-0.5 text-[10.5px] text-white/30">actual</p>
                  </div>
                  <div>
                    <p className="font-mono text-[15px] font-semibold text-white/60">{gax.expected.toFixed(1)}</p>
                    <p className="mt-0.5 text-[10.5px] text-white/30">expected</p>
                  </div>
                </div>

                <p className="mt-4 text-[11px] leading-4 text-white/25">
                  Over the {gax.shots} shots Edge grades into danger zones. Bad-angle attempts carry no league
                  shooting rate, so they are excluded from both sides rather than inflating the estimate.
                </p>
              </div>
            ) : (
              <Unavailable what="graded shot data" />
            )}
          </DemoPanel>

          <DemoPanel
            title="Closest comparables"
            detail="The most statistically similar players, and which areas they match on."
          >
            {comps.length ? (
              <div className="divide-y divide-white/[0.06]">
                {comps.map((c) => (
                  <Link
                    key={c.id}
                    href={`/advanced-stats/${c.id}`}
                    className="flex items-center gap-3 py-2.5 transition-colors hover:bg-white/[0.03]"
                  >
                    <span
                      className="w-8 shrink-0 text-right font-mono text-[15px] font-bold leading-none"
                      style={{ color: standingColor(c.score / 100) }}
                    >
                      {c.score}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-white">{c.name}</span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-white/35">
                        like: {c.closest.join(', ')}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <Unavailable what="comparables" />
            )}
          </DemoPanel>
        </div>
      </div>

      <p className="mt-4 text-[11px] text-white/25">
        Category rankings and comparables cover skaters with 40+ games in the current season snapshot.
        Goalies get a save map and their own ranked metrics instead.
      </p>
    </>
  );
}

function PlayersShowcase({ onSearchFocus }) {
  return (
    <div className="mt-2">
      <SectionHeading
        icon={IconBolt}
        color="#3b82f6"
        subtitle="Open any of these to see the full layout, or search for anyone from the Home tab."
      >
        What a player profile looks like
      </SectionHeading>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {EXAMPLE_PLAYERS.map((p) => (
          <ExampleCard key={p.id} id={p.id} note={p.note} />
        ))}
      </div>

      <div className="mt-12">
        <SectionHeading
          icon={IconBolt}
          color="#3b82f6"
          subtitle="The four views every profile is built from, shown with real numbers rather than described."
        >
          Preview inside a profile
        </SectionHeading>

        <ProfileAnatomy />
      </div>

      <p className="mt-8 text-[11px] leading-4 text-white/25">
        Category percentiles cover skaters with 40+ games in the current season snapshot. Goalies get their own
        layout, ranked against qualified goalies, with save locations in place of the shot map.
      </p>
    </div>
  );
}

const VIEWS = [
  { key: 'home', label: 'Home' },
  { key: 'players', label: 'Players' },
  { key: 'leaderboard', label: 'Leaderboard' },
  { key: 'teams', label: 'Teams' },
  { key: 'research', label: 'Research' },
];

// The header copy follows the tab, so each view reads as its own destination
// rather than the same page with different content underneath.
const VIEW_BLURBS = {
  home:
    "League-wide leaderboards and charts built from NHL's puck & player tracking system — skating speed, shot velocity, distance covered, and zone time.",
  players:
    "Every skater and goalie has a full tracking profile. Here is what one contains, with live examples.",
  leaderboard:
    "Rank every qualified skater by any tracking metric. Edge only publishes a top 10 per category — this goes the whole way down, with position, team and per-60 filters.",
  teams:
    'Club-level tracking data: where each team ranks against all 32 for speed, shot volume, zone time and high-danger chances.',
  research:
    "Original statistical studies run against this site's own data — each one published with its dataset, method and caveats.",
};

// Index of the written studies. Add an entry here when a new article ships —
// the underlying data and reproduction scripts live in research/<slug>/.
const STUDIES = [
  {
    slug: 'league-evolution',
    title: 'How has the league changed across seasons?',
    finding:
      'Scoring is at a 30-year high while shots sit at a 25-year low — the recovery is entirely shooting percentage. Players attempt more and land less. And a 2024-25 scorekeeping change broke takeaways and giveaways, so comparing them across that season is meaningless.',
    sample: '1,226 team-seasons · 1980-2026',
    stats: [
      { label: 'Of the scoring recovery is Sh%', value: '104%' },
      { label: 'Giveaway break, 2024-25', value: '11.3 sigma' },
      { label: 'Burst frequency repeatability', value: '0.92' },
    ],
    accent: '#38bdf8',
  },
  {
    slug: 'burst-thresholds',
    title: 'Is how often you skate fast better than how fast you can skate?',
    finding:
      'Frequency beats peak speed on every measure — nearly twice as predictive of next season. But most of that edge is position: burst rate rises from 16% to 100% forwards across its range.',
    sample: '1,823 player-seasons',
    stats: [
      { label: 'Bursts/game → next season', value: 'r = 0.41' },
      { label: 'Peak speed → next season', value: 'r = 0.24' },
      { label: 'Bursts/60 vs pts — forwards', value: '−0.07' },
    ],
    accent: '#f59e0b',
  },
  {
    slug: 'best-offensive-indicator',
    title: 'What is the best indicator of offensive success?',
    finding:
      'Past points forecast next season best — but expected goals is the better indicator: nearly as predictive, far more repeatable, and it edges out actual goals at predicting future goals. Shooting % is the least trustworthy signal.',
    sample: '991 year-over-year pairs',
    stats: [
      { label: 'Past points → next points', value: 'r = 0.85' },
      { label: 'xG repeatability', value: '0.93' },
      { label: 'Shooting % repeatability', value: '0.65' },
    ],
    accent: '#22d3ee',
  },
  {
    slug: 'playoff-vs-nonplayoff',
    title: 'What do playoff teams have in common?',
    finding:
      'More offensive zone time, less time in their own end, and better high-danger conversion. They burst faster too — but that vanishes once you control for goals, and they skate no farther.',
    sample: '95 team-seasons · 3 seasons',
    stats: [
      { label: 'Goals — effect size', value: 'd = 1.67' },
      { label: 'O-zone time gap', value: '+1.30%' },
      { label: 'Bursts after controls', value: '−0.06' },
    ],
    accent: '#a78bfa',
  },
  {
    slug: 'speed-vs-offense',
    title: 'Does skating speed drive offensive production?',
    finding:
      'Position-dependent. Real signal for defencemen, essentially none for forwards — where skating more is a sign of a checking role, not scoring.',
    sample: '1,823 player-seasons · 3 seasons',
    stats: [
      { label: 'Defence: bursts/60 vs points', value: '+0.32' },
      { label: 'Forwards: distance/60 vs points', value: '−0.15' },
      { label: 'R² skating adds over controls', value: '+0.005' },
    ],
    accent: '#10b981',
  },
  {
    slug: 'speed-vs-shots',
    title: 'Does skating speed predict how much a player shoots?',
    finding:
      'Barely. Top speed explains ~3% of shot volume; distance skated and offensive zone time predict about three times better.',
    sample: '150 skaters · 2025-26',
    stats: [
      { label: 'Top speed vs shots/game', value: 'r = 0.18' },
      { label: 'Distance/game vs shots/game', value: 'r = 0.58' },
      { label: 'Variance explained', value: '3%' },
    ],
    accent: '#3b82f6',
  },
];

function ResearchIndex() {
  return (
    <div className="space-y-6">
      <SectionHeading
        icon={IconChart}
        color="#10b981"
        subtitle="Statistical studies run against this site's own data. Each one ships with its dataset and reproduction scripts."
      >
        Research
      </SectionHeading>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {STUDIES.map((s) => (
          <Link
            key={s.slug}
            href={`/advanced-stats/research/${s.slug}`}
            className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 transition-colors hover:border-white/20"
          >
            <div className="absolute inset-x-0 top-0 h-[2px]" style={{ backgroundColor: `${s.accent}80` }} />
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: s.accent }}
            >
              {s.sample}
            </span>
            <h3 className="mt-2 text-base font-bold leading-snug text-white">{s.title}</h3>
            <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-white/45">{s.finding}</p>

            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
              {s.stats.map((st) => (
                <div key={st.label}>
                  <p className="font-mono text-sm font-bold text-white">{st.value}</p>
                  <p className="mt-0.5 text-[10px] leading-tight text-white/35">{st.label}</p>
                </div>
              ))}
            </div>

            <span className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: s.accent }}>
              Read the study
              <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>
            </span>
          </Link>
        ))}
      </div>

      <p className="text-center text-[11px] text-white/25">
        Findings are also readable by the AI Analyst — ask it an analytical question and it cites these studies.
      </p>
    </div>
  );
}

function AdvancedStatsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [search, setSearch] = useState('');

  // The view is driven by the URL so the dashboard's Advanced Stats submenu and
  // the article back-links can deep-link straight into a tab, and so the back
  // button works between them.
  const requested = searchParams.get('view');
  const view = VIEWS.some((v) => v.key === requested) ? requested : 'home';
  const setView = (next) => {
    // 'home' is the default view, so it gets the bare URL. This special case
    // used to name 'players' back when that was the default; leaving it there
    // meant the Players tab pushed a param-less URL and bounced to Home.
    router.push(next === 'home' ? '/advanced-stats' : `/advanced-stats?view=${next}`, { scroll: false });
  };

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      {/* Ambient header glow */}
      <div className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
          style={{
            background:
              'radial-gradient(80% 100% at 50% 0%, rgba(59,130,246,0.14) 0%, rgba(15,17,23,0) 60%)',
          }}
        />
        <div className="relative mx-auto max-w-6xl px-6 pt-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-300">
              <IconBolt />
              NHL Edge tracking data
            </span>

            {/* Players / Teams / Research — the section's primary navigation,
                mirrored by the dashboard's Advanced Stats submenu. */}
            <div className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.06] bg-white/[0.03] p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => setView(v.key)}
                  className={`cursor-pointer rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    view === v.key ? 'bg-white/[0.09] text-white' : 'text-white/50 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <h1 className="mt-5 text-[32px] font-bold leading-tight tracking-tight text-white sm:text-[40px]">
            Advanced stats
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-white/45">{VIEW_BLURBS[view]}</p>

          {/* Primary search — deliberately the largest interactive element on
              the page, since looking up a specific player is the most common
              reason to land here. */}
          {view === 'home' && (
            <div className="relative mt-7 max-w-2xl">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-white/35"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search any NHL player for their full Edge profile…"
                className="w-full rounded-2xl border border-white/[0.1] bg-white/[0.06] py-4 pl-14 pr-4 text-[15px] text-white shadow-[0_8px_30px_-12px_rgba(0,0,0,0.6)] outline-none transition-all placeholder:text-white/30 focus:border-blue-500/50 focus:bg-white/[0.08] focus:ring-2 focus:ring-blue-500/30"
              />

              <PlayerSearchResults query={search} />

              <p className="mt-2 pl-1 text-[11.5px] text-white/30">
                Shot maps, percentile ranks and goals above expected for any skater or goalie.
              </p>
            </div>
          )}

          {view === 'home' && (
            <div className="mt-8">
              <RecordsStrip />
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-6 pb-10">
        {view === 'players' && <PlayersShowcase />}

        {view === 'teams' && <TeamEdgeSection />}

        {view === 'research' && <ResearchIndex />}

        {view === 'leaderboard' && (
          <div className="mt-2">
            <EdgeLeaderboardBuilder onOpenPlayer={setSelectedPlayer} />
          </div>
        )}

        {view === 'home' && (
        <>
        <SectionHeading
          icon={IconBolt}
          color="#3b82f6"
          subtitle="Full leaderboards for each tracked metric."
          href="/advanced-stats?view=leaderboard"
          linkHint="Open the custom builder to rank every skater, not just the top 10"
        >
          Skater leaderboards
        </SectionHeading>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {METRICS.map((m) => (
            <EdgeBarList
              key={m.key}
              metric={m.key}
              title={m.title}
              subtitle={m.subtitle}
              color={m.color}
              icon={METRIC_ICONS[m.key]}
              onOpenPlayer={setSelectedPlayer}
            />
          ))}
        </div>

        <SectionHeading icon={IconShield} color="#a78bfa" subtitle="Edge tracking data for goaltenders.">
          Goalies
        </SectionHeading>
        <div className="mt-6">
          <GoalieEdgeLeaders onOpenPlayer={setSelectedPlayer} />
        </div>

        <SectionHeading
          icon={IconChart}
          color="#22d3ee"
          subtitle="What three seasons of tracking data say, then this season's live charts. Click any player to open their profile."
        >
          Charts
        </SectionHeading>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ResearchScatterFeature />
          <StackedTierChart
            endpoint="/api/nhl/edge-top10?metric=speed"
            dataKeys={SPEED_TIER_KEYS}
            title="Speed burst breakdown"
            subtitle="How often the fastest skaters hit each speed tier"
            accentColor="#3b82f6"
            icon={IconBolt}
            onOpenPlayer={setSelectedPlayer}
          />
          <StackedTierChart
            endpoint="/api/nhl/edge-top10?metric=shotSpeed"
            dataKeys={SHOT_TIER_KEYS}
            title="Shot speed breakdown"
            subtitle="How often the hardest shooters hit each velocity tier"
            accentColor="#ef4444"
            icon={IconTarget}
            onOpenPlayer={setSelectedPlayer}
          />
          <StackedTierChart
            endpoint="/api/nhl/edge-top10?metric=zoneTime"
            dataKeys={ZONE_KEYS}
            title="Zone time split"
            subtitle="Offensive vs. neutral vs. defensive zone share"
            accentColor="#f59e0b"
            icon={IconFlag}
            onOpenPlayer={setSelectedPlayer}
          />
          <FeaturedShotChart onOpenPlayer={setSelectedPlayer} />
          {/* Spans both columns so the section ends on a full row rather than
              an orphan, and a scatter reads better wide than square. */}
          <div className="lg:col-span-2">
            <SpeedPointsScatter onOpenPlayer={setSelectedPlayer} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setView('research')}
          className="group mt-6 flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-5 text-left transition-colors hover:border-emerald-500/40"
        >
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">Research</span>
            <h3 className="mt-1 text-base font-bold text-white">
              {STUDIES.length} statistical studies run on this data
            </h3>
            <p className="mt-1 max-w-2xl text-xs text-white/45">
              Including whether skating speed actually drives offence — it depends almost entirely on position — and
              what predicts shot volume better than speed does.
            </p>
          </div>
          <span className="text-xl text-emerald-300 transition-transform duration-300 group-hover:translate-x-1">
            →
          </span>
        </button>
        </>
        )}
      </div>

      <PlayerModal player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </div>
  );
}

// useSearchParams needs a Suspense boundary; the inner component holds the page.
export default function AdvancedStatsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0f1117]" />}>
      <AdvancedStatsInner />
    </Suspense>
  );
}
