'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatHeight, positionLabel } from '@/lib/ui';

const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);

const METRICS = [
  { key: 'season', label: 'Season', fmt: (v) => v ?? '-' },
  { key: 'gamesPlayed', label: 'Games Played', higherBetter: true },
  { key: 'goals', label: 'Goals', higherBetter: true },
  { key: 'assists', label: 'Assists', higherBetter: true },
  { key: 'points', label: 'Points', higherBetter: true },
  { key: 'pointsPerGame', label: 'Points / Game', higherBetter: true },
  { key: 'projectedPoints', label: 'Projected Pts', higherBetter: true },
  { key: 'height', label: 'Height', fmt: (v) => formatHeight(v) ?? '-' },
  { key: 'weight', label: 'Weight', fmt: (v) => (isNum(v) ? `${v} lbs` : '-') },
];

export default function PlayerCompare({ players, open, onClose }) {
  const [rows, setRows] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const ids = players.map((p) => p.id).join(',');

  useEffect(() => {
    if (!open || players.length < 2) return;
    let cancelled = false;

    const run = async () => {
      try {
        setLoading(true);
        setError(null);
        const results = await Promise.all(
          players.map(async (p) => {
            const res = await fetch(`/api/player/${p.id}/stats`);
            if (!res.ok) throw new Error('Failed to load a player');
            return res.json();
          })
        );
        if (cancelled) return;

        setRows(
          results.map((d) => {
            const cur = d.stats?.find((s) => s.isCurrent) || d.stats?.[0] || {};
            const gp = cur.gamesPlayed;
            const pts = cur.points;
            return {
              id: d.playerId,
              name: d.name,
              position: d.position,
              headshot: d.headshot,
              team: d.team,
              season: cur.season,
              gamesPlayed: isNum(gp) ? gp : null,
              goals: isNum(cur.goals) ? cur.goals : null,
              assists: isNum(cur.assists) ? cur.assists : null,
              points: isNum(pts) ? pts : null,
              pointsPerGame:
                isNum(gp) && gp > 0 && isNum(pts) ? Number((pts / gp).toFixed(2)) : null,
              projectedPoints: d.prediction?.points ?? null,
              height: d.height?.inches ?? null,
              weight: d.weight?.lbs ?? null,
            };
          })
        );
      } catch {
        if (!cancelled) setError('Could not load comparison data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [ids, open, players]);

  const leaderIndex = (metric) => {
    if (!metric.higherBetter || !rows) return -1;
    let best = -Infinity;
    let idx = -1;
    let ties = 0;
    rows.forEach((r, i) => {
      const v = r[metric.key];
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

  const gridCols = rows ? `140px repeat(${rows.length}, minmax(110px, 1fr))` : '140px 1fr';

  return (
    <AnimatePresence>
      {open && players.length >= 2 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0f1117] p-6 sm:p-8"
          >
            <button
              onClick={onClose}
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:text-white"
              aria-label="Close"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            <h2 className="mb-1 text-2xl font-semibold text-white">Player Comparison</h2>
            <p className="mb-6 text-sm text-white/40">Current season &middot; leader highlighted per stat</p>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <svg
                  className="h-6 w-6 animate-spin text-white/40 motion-reduce:animate-none"
                  viewBox="0 0 24 24"
                  fill="none"
                >
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" className="opacity-20" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" />
                </svg>
              </div>
            ) : error ? (
              <p className="py-10 text-center text-sm text-red-400">{error}</p>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[420px]">
                  {/* Player headers */}
                  <div className="grid items-end gap-1" style={{ gridTemplateColumns: gridCols }}>
                    <div />
                    {rows.map((r) => (
                      <div key={r.id} className="flex flex-col items-center gap-2 p-2 text-center">
                        {r.headshot ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.headshot}
                            alt={r.name}
                            className="h-16 w-16 rounded-full border border-white/10 bg-white/[0.06] object-cover"
                          />
                        ) : (
                          <div className="h-16 w-16 rounded-full bg-white/[0.06]" />
                        )}
                        <p className="text-sm font-semibold leading-tight text-white">{r.name}</p>
                        <div className="flex items-center gap-1.5">
                          {r.team?.logo && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.team.logo} alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
                          )}
                          {r.position && <span className="text-xs text-white/40">{positionLabel(r.position)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Metric rows */}
                  {METRICS.map((m) => {
                    const li = leaderIndex(m);
                    return (
                      <div
                        key={m.key}
                        className="grid items-stretch gap-1 border-t border-white/10"
                        style={{ gridTemplateColumns: gridCols }}
                      >
                        <div className="flex items-center px-2 py-3 text-[11px] font-semibold uppercase tracking-wide text-white/40">
                          {m.label}
                        </div>
                        {rows.map((r, i) => {
                          const raw = r[m.key];
                          const display = m.fmt ? m.fmt(raw) : isNum(raw) ? raw : '-';
                          const isLeader = li === i;
                          return (
                            <div
                              key={r.id}
                              className={`m-0.5 flex items-center justify-center rounded-lg px-2 py-3 text-sm font-semibold tabular-nums ${
                                isLeader
                                  ? 'bg-blue-600/15 text-blue-300 ring-1 ring-inset ring-blue-500/30'
                                  : 'text-white'
                              }`}
                            >
                              {display}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
