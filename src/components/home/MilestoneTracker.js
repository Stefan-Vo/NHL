'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { staggerContainer, revealItem } from './scrollReveal';
import { cachedJson } from '@/lib/apiCache';
import { hideOnError } from '@/lib/ui';

// Curated list of notable players with a realistic career milestone within
// reach. Career totals are fetched live (cheap, a handful of landing-page
// calls, same pattern as TrendSpotlight/RivalryCompare), so gaps stay
// accurate as the season progresses.
const MILESTONE_PLAYERS = [
  { id: 8477934, name: 'Leon Draisaitl' },
  { id: 8479318, name: 'Auston Matthews' },
  { id: 8476883, name: 'Andrei Vasilevskiy' },
  { id: 8477492, name: 'Nathan MacKinnon' },
  { id: 8471675, name: 'Sidney Crosby' },
  { id: 8478402, name: 'Connor McDavid' },
];

const STAT_META = {
  goals: { label: 'career goals', step: 50 },
  wins: { label: 'career wins', step: 50 },
  assists: { label: 'career assists', step: 100 },
  points: { label: 'career points', step: 100 },
};

// Finds whichever counting stat (goals/assists/points/wins) this player is
// nearest to a round-number milestone in, rounding up to the next multiple
// of that stat's step (50 for goals/wins, 100 for assists/points).
function closestMilestone(career) {
  if (!career) return null;
  const candidates = [];
  for (const [stat, meta] of Object.entries(STAT_META)) {
    const value = career[stat];
    if (typeof value !== 'number') continue;
    const target = Math.ceil((value + 1) / meta.step) * meta.step;
    candidates.push({ stat, label: meta.label, current: value, target, prev: target - meta.step, gap: target - value });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.gap - b.gap);
  return candidates[0];
}

export default function MilestoneTracker({ onOpenPlayer, reduceMotion }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      MILESTONE_PLAYERS.map((p) =>
        cachedJson(`/api/player/${p.id}/stats`)
          .then((d) => ({ ...d, milestone: closestMilestone(d.career) }))
      )
    )
      .then((results) => {
        if (cancelled) return;
        setRows(
          results
            .filter((r) => r.milestone)
            .sort((a, b) => a.milestone.gap - b.milestone.gap)
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-6">
        <h2 className="text-2xl font-semibold tracking-tight">Milestone watch</h2>
        <p className="mt-1.5 text-sm text-white/35">Career milestones the league&rsquo;s stars are closing in on.</p>
      </div>

      <motion.div
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        variants={reduceMotion ? undefined : staggerContainer}
        initial={reduceMotion ? undefined : 'hidden'}
        whileInView={reduceMotion ? undefined : 'show'}
        viewport={{ once: true, amount: 0.2 }}
      >
        {(rows ?? Array.from({ length: 6 })).map((r, i) =>
          r ? (
            <motion.button
              key={r.playerId}
              type="button"
              variants={reduceMotion ? undefined : revealItem}
              onClick={() =>
                onOpenPlayer({ id: r.playerId, name: r.name, headshot: r.headshot, team: r.team })
              }
              className="group rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition-colors hover:border-blue-500/40 hover:bg-white/[0.05]"
            >
              <div className="flex items-center gap-3">
                {r.headshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={r.headshot}
                    alt={r.name}
                    onError={hideOnError}
                    className="h-12 w-12 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
                  />
                ) : (
                  <div className="h-12 w-12 shrink-0 rounded-full bg-white/[0.06]" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{r.name}</p>
                  <p className="truncate text-xs text-white/35">{r.team?.name}</p>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-white/40">
                    {r.milestone.current} {r.milestone.label}
                  </span>
                  <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-blue-400">
                    {r.milestone.gap} to {r.milestone.target}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <motion.div
                    className="h-full rounded-full bg-blue-500"
                    initial={reduceMotion ? false : { width: 0 }}
                    whileInView={{
                      width: `${Math.round(
                        ((r.milestone.current - r.milestone.prev) / (r.milestone.target - r.milestone.prev)) * 100
                      )}%`,
                    }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </div>
            </motion.button>
          ) : (
            <div key={i} className="h-[124px] animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.02] motion-reduce:animate-none" />
          )
        )}
      </motion.div>
    </motion.div>
  );
}
