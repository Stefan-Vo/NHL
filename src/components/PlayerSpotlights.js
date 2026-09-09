'use client';

/**
 * PlayerSpotlights - search-first NHL player page.
 *
 * Design system:
 *   theme    dark only (bg #070b12)
 *   accent   blue-500 / blue-600 (matches nav, chat widget, submit button)
 *   radius   surfaces rounded-2xl · controls rounded-full · meta chips rounded-lg
 *   motion   entrance stagger, scroll reveal, hover feedback; all gated on prefers-reduced-motion
 *
 * The API contract is unchanged: POST /api/nhl { name } -> { data: player | player[] }.
 */

import Image from 'next/image';
import { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

const POPULAR_PLAYERS = [
  {
    name: 'Connor McDavid',
    team: 'Edmonton Oilers',
    tricode: 'EDM',
    mug: 'https://assets.nhle.com/mugs/nhl/20242025/EDM/8478402.png',
  },
  {
    name: 'Nathan MacKinnon',
    team: 'Colorado Avalanche',
    tricode: 'COL',
    mug: 'https://assets.nhle.com/mugs/nhl/20242025/COL/8477492.png',
  },
  {
    name: 'Auston Matthews',
    team: 'Toronto Maple Leafs',
    tricode: 'TOR',
    mug: 'https://assets.nhle.com/mugs/nhl/20242025/TOR/8479318.png',
  },
];

const QUICK_SEARCHES = ['Sidney Crosby', 'Cale Makar', 'Quinn Hughes'];

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.06 } },
};
const rise = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
};

function initials(name) {
  return name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function hideOnError(e) {
  e.currentTarget.style.visibility = 'hidden';
}

function ResultCard({ player, index, reduceMotion }) {
  const { name, team, headshot, position, stats, career } = player;
  const line = stats?.points != null ? stats : career ?? {};
  const cols = [
    { key: 'GP', val: line.gamesPlayed },
    { key: 'G', val: line.goals },
    { key: 'A', val: line.assists },
    { key: 'PTS', val: line.points },
  ].filter((c) => c.val != null);

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5"
    >
      {headshot ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={headshot}
          alt={name}
          onError={hideOnError}
          className="h-14 w-14 shrink-0 rounded-full bg-white/[0.06] object-cover"
        />
      ) : (
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-sm font-semibold text-white/50">
          {initials(name)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-semibold text-white">{name}</p>
          {position && (
            <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-white/50">
              {position}
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          {team?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={team.logo} alt="" aria-hidden="true" className="h-4 w-4 shrink-0 object-contain" />
          )}
          {team?.name && <p className="truncate text-sm text-white/40">{team.name}</p>}
        </div>
      </div>

      {cols.length > 0 && (
        <div className="flex shrink-0 items-center gap-4 sm:gap-6">
          {cols.map((c) => (
            <div key={c.key} className="text-center">
              <p className="font-semibold tabular-nums text-white">{c.val}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wide text-white/30">{c.key}</p>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function ResultSkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
      <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-white/[0.06] motion-reduce:animate-none" />
      <div className="flex-1 space-y-2">
        <div className="h-3.5 w-40 animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none" />
        <div className="h-3 w-24 animate-pulse rounded bg-white/[0.05] motion-reduce:animate-none" />
      </div>
      <div className="hidden gap-6 sm:flex">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-8 w-8 animate-pulse rounded bg-white/[0.05] motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

export default function PlayerSpotlights() {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const reduceMotion = useReducedMotion();

  const runSearch = async (name) => {
    const q = (name ?? query).trim();
    if (!q || loading) return;

    setLoading(true);
    setError('');
    setActiveQuery(q);

    try {
      const res = await fetch('/api/nhl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: q }),
      });
      if (!res.ok) throw new Error('Player not found');

      const json = await res.json();
      const rows = Array.isArray(json.data) ? json.data : [json.data];
      setPlayers(rows.filter(Boolean));
    } catch (err) {
      console.error('Player search failed:', err);
      setError("We couldn't find that player. Try another name.");
      setPlayers(null);
    } finally {
      setLoading(false);
    }
  };

  const clearResults = () => {
    setPlayers(null);
    setError('');
    setActiveQuery('');
  };

  const showResults = players || loading;

  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-[#070b12] text-white">
      {/* HERO */}
      <section className="relative flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center overflow-hidden px-6 pb-16 pt-16">
        <div className="pointer-events-none absolute inset-0">
          <Image
            src="/hockeybacktest2.png"
            alt=""
            fill
            priority
            className="object-cover object-center opacity-30"
          />
          <div className="absolute inset-0 bg-[#070b12]/70" />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(125% 90% at 50% 8%, transparent 0%, rgba(7,11,18,0.55) 46%, #070b12 82%)',
            }}
          />
        </div>

        <motion.div
          variants={stagger}
          initial={reduceMotion ? false : 'hidden'}
          animate="show"
          className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center"
        >
          <motion.span
            variants={rise}
            className="mb-6 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-white/55"
          >
            NHL Player Database
          </motion.span>

          <motion.h1
            variants={rise}
            className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl"
          >
            Know the numbers
            <span className="block text-white/40">behind the game.</span>
          </motion.h1>

          <motion.p variants={rise} className="mt-5 max-w-md text-[15px] leading-7 text-white/55">
            Search any NHL player and explore their stats, performance, and career history.
          </motion.p>

          <motion.div variants={rise} className="mt-9 w-full">
            <div className="flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.05] p-1.5 pl-5 shadow-xl shadow-black/20 transition-colors focus-within:border-blue-500/70 focus-within:bg-white/[0.07]">
              <svg
                className="h-5 w-5 shrink-0 text-white/35"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m21 21-4.35-4.35m2.1-5.15a7.25 7.25 0 1 1-14.5 0 7.25 7.25 0 0 1 14.5 0Z"
                />
              </svg>

              <input
                type="text"
                aria-label="Search a player"
                placeholder="Search a player"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
                className="min-w-0 flex-1 bg-transparent py-3 text-[15px] text-white outline-none placeholder:text-white/30"
              />

              <button
                type="button"
                onClick={() => runSearch()}
                disabled={loading || !query.trim()}
                className="flex shrink-0 items-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? (
                  <>
                    <svg
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" className="opacity-20" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" />
                    </svg>
                    Searching
                  </>
                ) : (
                  'Search'
                )}
              </button>
            </div>

            <AnimatePresence>
              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="mt-3 text-sm text-red-400"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              <span className="mr-1 text-xs text-white/30">Try</span>
              {QUICK_SEARCHES.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setQuery(name);
                    runSearch(name);
                  }}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-white/50 transition-colors hover:border-white/20 hover:text-white"
                >
                  {name}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      </section>

      {/* BODY */}
      <section className="relative mx-auto max-w-5xl px-6 pb-28 pt-4">
        <AnimatePresence mode="wait">
          {showResults && (
            <motion.div
              key="results"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="mb-24"
            >
              <div className="mb-5 flex items-baseline justify-between gap-4">
                <h2 className="text-xl font-semibold tracking-tight">
                  {loading ? 'Searching' : 'Results'}
                  {activeQuery && (
                    <span className="ml-2 font-normal text-white/35">for &ldquo;{activeQuery}&rdquo;</span>
                  )}
                </h2>
                {players && !loading && (
                  <button
                    type="button"
                    onClick={clearResults}
                    className="shrink-0 text-xs text-white/40 transition-colors hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2.5">
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => <ResultSkeleton key={i} />)
                ) : players.length === 0 ? (
                  <p className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-10 text-center text-sm text-white/40">
                    No players matched that search.
                  </p>
                ) : (
                  players.map((p, i) => (
                    <ResultCard key={p.id ?? i} player={p} index={i} reduceMotion={reduceMotion} />
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* POPULAR PLAYERS */}
        <div>
          <div className="mb-6">
            <h2 className="text-2xl font-semibold tracking-tight">Popular players</h2>
            <p className="mt-1.5 text-sm text-white/35">Tap a player to pull their latest numbers.</p>
          </div>

          <motion.div
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            initial={reduceMotion ? false : 'hidden'}
            animate={reduceMotion ? 'show' : undefined}
            whileInView={reduceMotion ? undefined : 'show'}
            viewport={{ once: true, amount: 0.2 }}
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
          >
            {POPULAR_PLAYERS.map((player) => (
              <motion.button
                key={player.name}
                type="button"
                variants={{
                  hidden: { opacity: 0, y: 24 },
                  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
                }}
                whileHover={reduceMotion ? undefined : { y: -4 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                onClick={() => {
                  setQuery(player.name);
                  runSearch(player.name);
                }}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] text-left transition-colors hover:border-blue-500/40 hover:bg-white/[0.05]"
              >
                <div className="relative flex h-56 items-end overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`https://assets.nhle.com/logos/nhl/svg/${player.tricode}_light.svg`}
                    alt=""
                    aria-hidden="true"
                    className="absolute left-4 top-4 h-7 w-7 opacity-70"
                  />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={player.mug}
                    alt={player.name}
                    onError={hideOnError}
                    className="absolute -right-1 top-3 h-44 w-44 object-contain opacity-90 transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a0f18] via-[#0a0f18]/20 to-transparent" />
                  <div className="relative z-10 p-5">
                    <p className="text-xs text-white/40">{player.team}</p>
                    <h3 className="mt-1 text-lg font-semibold">{player.name}</h3>
                  </div>
                </div>

                <div className="flex items-center justify-between px-5 py-3.5">
                  <span className="text-sm text-white/40">View statistics</span>
                  <span className="text-white/40 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-white">
                    &rarr;
                  </span>
                </div>
              </motion.button>
            ))}
          </motion.div>
        </div>
      </section>
    </main>
  );
}
