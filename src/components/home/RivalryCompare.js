'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, ResponsiveContainer, Tooltip } from 'recharts';
import { LEAGUE_AVERAGES_2025_26 } from '@/lib/leagueAverages';
import { cachedJson } from '@/lib/apiCache';
import { hideOnError } from '@/lib/ui';

const RIVALS = [
  { id: 8478402 },
  { id: 8477492 },
];

const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

const METRICS = [
  { key: 'gamesPlayed', label: 'Games played', shortLabel: 'GP' },
  { key: 'goals', label: 'Goals', shortLabel: 'Goals' },
  { key: 'assists', label: 'Assists', shortLabel: 'Assists' },
  { key: 'points', label: 'Points', shortLabel: 'Points' },
  { key: 'projectedPoints', label: 'Projected next season', shortLabel: 'Proj. pts' },
];

// "Projected next season" reuses the points average as a stand-in, since a
// league-wide per-player projection isn't something we compute.
const LEAGUE_AVERAGES = {
  ...LEAGUE_AVERAGES_2025_26,
  projectedPoints: LEAGUE_AVERAGES_2025_26.points,
};

const COLOR_A = '#3b82f6';
const COLOR_B = '#f59e0b';
const COLOR_LEAGUE = '#94a3b8';

function RadarTooltip({ active, payload, names }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 font-semibold text-white">{d.metric}</p>
      <p style={{ color: COLOR_A }}>
        {names[0]}: <span className="font-mono font-semibold">{d.rawA ?? '-'}</span>
      </p>
      <p style={{ color: COLOR_B }}>
        {names[1]}: <span className="font-mono font-semibold">{d.rawB ?? '-'}</span>
      </p>
      <p style={{ color: COLOR_LEAGUE }}>
        League avg: <span className="font-mono font-semibold">{isNum(d.rawC) ? d.rawC.toFixed(1) : '-'}</span>
      </p>
    </div>
  );
}

export default function RivalryCompare({ onCompare, reduceMotion }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(RIVALS.map((r) => cachedJson(`/api/player/${r.id}/stats`)))
      .then((results) => {
        if (cancelled) return;
        setRows(
          results.map((d) => {
            const cur = d.stats?.find((s) => s.isCurrent) || d.stats?.[0] || {};
            return {
              id: d.playerId,
              name: d.name,
              headshot: d.headshot,
              team: d.team,
              gamesPlayed: cur.gamesPlayed ?? null,
              goals: cur.goals ?? null,
              assists: cur.assists ?? null,
              points: cur.points ?? null,
              projectedPoints: d.prediction?.points ?? null,
            };
          })
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const leaderIndex = (key) => {
    if (!rows) return -1;
    let best = -Infinity;
    let idx = -1;
    let ties = 0;
    rows.forEach((r, i) => {
      const v = r[key];
      if (!isNum(v)) return;
      if (v > best) {
        best = v;
        idx = i;
        ties = 1;
      } else if (v === best) {
        ties += 1;
      }
    });
    return ties === 1 ? idx : -1;
  };

  const radarData = useMemo(() => {
    if (!rows) return [];
    return METRICS.map((m) => {
      const a = rows[0][m.key];
      const b = rows[1][m.key];
      const c = LEAGUE_AVERAGES[m.key];
      const max = Math.max(isNum(a) ? a : 0, isNum(b) ? b : 0, isNum(c) ? c : 0) || 1;
      return {
        metric: m.shortLabel,
        a: isNum(a) ? Math.round((a / max) * 100) : 0,
        b: isNum(b) ? Math.round((b / max) * 100) : 0,
        c: isNum(c) ? Math.round((c / max) * 100) : 0,
        rawA: a ?? null,
        rawB: b ?? null,
        rawC: c ?? null,
      };
    });
  }, [rows]);

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-6">
        <h2 className="text-2xl font-semibold tracking-tight">Head to head</h2>
        <p className="mt-1.5 text-sm text-white/35">Two of the league&rsquo;s best, side by side.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Stat comparison card */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
          {!rows ? (
            <div className="h-72 animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
          ) : (
            <>
              <div className="mb-6 grid grid-cols-2 gap-4">
                {rows.map((r) => (
                  <div key={r.id} className="flex flex-col items-center text-center">
                    {r.headshot ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={r.headshot}
                        alt={r.name}
                        onError={hideOnError}
                        className="h-20 w-20 rounded-full bg-white/[0.06] object-cover object-top sm:h-24 sm:w-24"
                      />
                    ) : (
                      <div className="h-20 w-20 rounded-full bg-white/[0.06] sm:h-24 sm:w-24" />
                    )}
                    <p className="mt-3 text-sm font-semibold text-white">{r.name}</p>
                    <p className="text-xs text-white/35">{r.team?.name}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                {METRICS.map((m) => {
                  const li = leaderIndex(m.key);
                  return (
                    <div key={m.key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1.5">
                      <span
                        className={`text-right font-mono text-sm font-semibold tabular-nums ${
                          li === 0 ? 'text-blue-400' : 'text-white/60'
                        }`}
                      >
                        {rows[0][m.key] ?? '-'}
                      </span>
                      <span className="text-center text-[10px] uppercase tracking-wide text-white/30">{m.label}</span>
                      <span
                        className={`text-left font-mono text-sm font-semibold tabular-nums ${
                          li === 1 ? 'text-blue-400' : 'text-white/60'
                        }`}
                      >
                        {rows[1][m.key] ?? '-'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onCompare(rows.map((r) => ({ id: r.id, name: r.name, headshot: r.headshot, team: r.team })))}
                className="mt-6 w-full rounded-full border border-white/15 bg-white/[0.04] py-2.5 text-sm font-semibold text-white/70 transition-colors hover:border-blue-500/40 hover:text-white"
              >
                Open full comparison
              </button>
            </>
          )}
        </div>

        {/* Radar chart */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
          {!rows ? (
            <div className="h-72 animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-white/35">Relative production, against the league average skater</p>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <RadarChart data={radarData} outerRadius="72%">
                  <PolarGrid stroke="rgba(255,255,255,0.1)" />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} />
                  <Radar
                    name="League average"
                    dataKey="c"
                    stroke={COLOR_LEAGUE}
                    fill={COLOR_LEAGUE}
                    fillOpacity={0.08}
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                  <Radar
                    name={rows[0].name}
                    dataKey="a"
                    stroke={COLOR_A}
                    fill={COLOR_A}
                    fillOpacity={0.32}
                    strokeWidth={2}
                  />
                  <Radar
                    name={rows[1].name}
                    dataKey="b"
                    stroke={COLOR_B}
                    fill={COLOR_B}
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                  <Tooltip content={<RadarTooltip names={[rows[0].name, rows[1].name]} />} />
                </RadarChart>
              </ResponsiveContainer>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs">
                <span className="flex items-center gap-1.5" style={{ color: COLOR_A }}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_A }} />
                  {rows[0].name}
                </span>
                <span className="flex items-center gap-1.5" style={{ color: COLOR_B }}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLOR_B }} />
                  {rows[1].name}
                </span>
                <span className="flex items-center gap-1.5" style={{ color: COLOR_LEAGUE }}>
                  <span className="h-2 w-2 rounded-full border border-dashed" style={{ borderColor: COLOR_LEAGUE }} />
                  League average
                </span>
              </div>
              <p className="mt-3 text-center text-[10px] text-white/25">
                League average is a skater-only baseline from the 2025-26 season.
              </p>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}
