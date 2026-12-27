'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { LEAGUE_AVERAGES_2025_26 } from '@/lib/leagueAverages';
import { cachedJson } from '@/lib/apiCache';
import { hideOnError, positionLabel } from '@/lib/ui';

const SPOTLIGHT_PLAYERS = [
  { id: 8478402, name: 'Connor McDavid' },
  { id: 8477492, name: 'Nathan MacKinnon' },
  { id: 8479318, name: 'Auston Matthews' },
];

const COLOR_LEAGUE = '#94a3b8';

export default function TrendSpotlight({ reduceMotion }) {
  const [activeId, setActiveId] = useState(SPOTLIGHT_PLAYERS[0].id);
  const [dataById, setDataById] = useState({});
  const [loading, setLoading] = useState(true);

  // Fetch all 3 players' stats (headshot included) once up front, so the
  // toggle pills can show real photos immediately and switching between
  // them is instant instead of re-fetching + showing a loading skeleton
  // every time.
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      SPOTLIGHT_PLAYERS.map((p) =>
        cachedJson(`/api/player/${p.id}/stats`)
          .then((json) => [p.id, json])
          .catch(() => [p.id, null])
      )
    ).then((entries) => {
      if (!cancelled) {
        setDataById(Object.fromEntries(entries));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activePlayer = SPOTLIGHT_PLAYERS.find((p) => p.id === activeId);
  const data = dataById[activeId];

  const chartData = useMemo(() => {
    if (!data?.stats || data.stats.length < 2) return [];
    const rows = [...data.stats]
      .reverse()
      .map((s) => ({ season: s.season, points: s.points ?? null, goals: s.goals ?? null }));
    if (data.prediction && rows.length > 0) {
      const last = rows[rows.length - 1];
      last.pointsProjected = last.points;
      last.goalsProjected = last.goals;
      rows.push({
        season: data.prediction.season,
        points: null,
        goals: null,
        pointsProjected: data.prediction.points ?? null,
        goalsProjected: data.prediction.goals ?? null,
      });
    }
    return rows;
  }, [data]);

  return (
    // Same full-bleed background as the Graphics banner above it, this
    // chart is the "live below" example that banner points to, so it
    // stays in the same background zone instead of breaking back to the
    // page bg right away.
    <div className="relative isolate py-16">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[#0b0f18]" />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Trend spotlight</h2>
          <p className="mt-1.5 text-sm text-white/35">Season-by-season production, with next season projected.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SPOTLIGHT_PLAYERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveId(p.id)}
              className={`flex items-center gap-2 rounded-full border py-1.5 pr-3 pl-1.5 text-xs font-semibold transition-colors ${
                activeId === p.id
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/50 hover:border-white/20 hover:text-white'
              }`}
            >
              {dataById[p.id]?.headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={dataById[p.id].headshot}
                  alt=""
                  onError={hideOnError}
                  className="h-5 w-5 rounded-full bg-white/10 object-cover object-top"
                />
              ) : (
                <span className="h-5 w-5 rounded-full bg-white/10" />
              )}
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6">
        {!loading && data && (
          <div className="mb-5 flex items-center gap-3">
            {data.headshot ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.headshot}
                alt={activePlayer?.name}
                onError={hideOnError}
                className="h-14 w-14 rounded-full bg-white/[0.06] object-cover object-top ring-2 ring-blue-500/30"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-white/[0.06]" />
            )}
            <div>
              <p className="text-base font-semibold text-white">{data.name ?? activePlayer?.name}</p>
              <p className="text-xs text-white/40">
                {data.team?.name} {data.position ? `· ${positionLabel(data.position)}` : ''}
              </p>
            </div>
          </div>
        )}

        {loading ? (
          <div className="h-[300px] animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none" />
        ) : chartData.length > 1 ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="season" stroke="rgba(255,255,255,0.15)" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }} />
              <YAxis stroke="rgba(255,255,255,0.15)" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.4)' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f1117',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '12px',
                }}
                labelStyle={{ color: '#fff', fontWeight: 600 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine
                y={LEAGUE_AVERAGES_2025_26.points}
                stroke={COLOR_LEAGUE}
                strokeDasharray="4 3"
                strokeWidth={1.5}
                label={{ value: 'League Avg Points', position: 'insideBottomLeft', fill: COLOR_LEAGUE, fontSize: 10 }}
              />
              <ReferenceLine
                y={LEAGUE_AVERAGES_2025_26.goals}
                stroke={COLOR_LEAGUE}
                strokeDasharray="4 3"
                strokeWidth={1.5}
                label={{ value: 'League Avg Goals', position: 'insideTopLeft', fill: COLOR_LEAGUE, fontSize: 10 }}
              />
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
              {data?.prediction && (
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
        ) : (
          <p className="py-16 text-center text-sm text-white/30">Not enough season history to chart yet.</p>
        )}
      </div>
      {!loading && chartData.length > 1 && (
        <p className="mt-3 text-center text-[10px] text-white/25">
          Dashed gray lines mark the skater-only league average for the 2025-26 season.
        </p>
      )}
      </motion.div>
    </div>
  );
}
