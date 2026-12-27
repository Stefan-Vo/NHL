'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { staggerContainer, revealItem } from './scrollReveal';
import { cachedJson } from '@/lib/apiCache';
import { hideOnError } from '@/lib/ui';

export default function LeagueLeaders({ onOpenPlayer, reduceMotion }) {
  const [leaders, setLeaders] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    cachedJson('/api/nhl?stat=points')
      .then((json) => {
        if (!cancelled) setLeaders((json.data ?? []).slice(0, 5));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    // Same full-bleed background as StatsBanner (#0b0f18), on a plain
    // always-visible wrapper with `isolate` so the -z-10 layer stays
    // scoped here instead of escaping behind ancestor content.
    <div className="relative isolate py-16">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[#0b0f18]" />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">League leaders</h2>
          <p className="mt-1.5 text-sm text-white/35">Points leaders across the NHL, right now.</p>
        </div>
        <Link href="/leaderboards" className="shrink-0 text-sm text-blue-400 transition-colors hover:text-blue-300">
          Full leaderboards →
        </Link>
      </div>

      {error ? (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center text-sm text-white/40">
          Leaders unavailable right now.
        </p>
      ) : (
        <motion.div
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
          variants={reduceMotion ? undefined : staggerContainer}
          initial={reduceMotion ? undefined : 'hidden'}
          whileInView={reduceMotion ? undefined : 'show'}
          viewport={{ once: true, amount: 0.2 }}
        >
          {(leaders ?? Array.from({ length: 5 })).map((p, i) =>
            p ? (
              <motion.button
                key={p.id ?? i}
                type="button"
                variants={reduceMotion ? undefined : revealItem}
                onClick={() => onOpenPlayer(p)}
                className="group flex flex-col items-center rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center transition-colors hover:border-blue-500/40 hover:bg-white/[0.05]"
              >
                <span className="mb-2 text-[11px] font-semibold text-white/25">#{i + 1}</span>
                {p.headshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.headshot}
                    alt={p.name}
                    onError={hideOnError}
                    className="h-16 w-16 rounded-full bg-white/[0.06] object-cover object-top"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-full bg-white/[0.06]" />
                )}
                <p className="mt-3 line-clamp-1 text-sm font-semibold text-white">{p.name}</p>
                <p className="text-xs text-white/35">{p.team?.abbrev}</p>
                <p className="mt-2 font-mono text-xl font-bold tabular-nums text-blue-400">{p.value}</p>
                <p className="text-[10px] uppercase tracking-wide text-white/25">points</p>
              </motion.button>
            ) : (
              <div key={i} className="h-[188px] animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.02] motion-reduce:animate-none" />
            )
          )}
        </motion.div>
      )}
      </motion.div>
    </div>
  );
}
