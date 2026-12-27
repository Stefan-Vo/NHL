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
import { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import PlayerModal from './PlayerModal';
import PlayerCompare from './PlayerCompare';
import StatsBanner from './home/StatsBanner';
import ClipsBanner from './home/ClipsBanner';
import GraphicsBanner from './home/GraphicsBanner';
import LeagueLeaders from './home/LeagueLeaders';
import TrendSpotlight from './home/TrendSpotlight';
import RivalryCompare from './home/RivalryCompare';
import MilestoneTracker from './home/MilestoneTracker';
import ExploreLinks from './home/ExploreLinks';
import { hideOnError } from '@/lib/ui';

const MAX_COMPARE = 4;

const POPULAR_PLAYERS = [
  {
    id: 8478402,
    name: 'Connor McDavid',
    team: 'Edmonton Oilers',
    tricode: 'EDM',
    mug: 'https://assets.nhle.com/mugs/nhl/20242025/EDM/8478402.png',
  },
  {
    id: 8477492,
    name: 'Nathan MacKinnon',
    team: 'Colorado Avalanche',
    tricode: 'COL',
    mug: 'https://assets.nhle.com/mugs/nhl/20242025/COL/8477492.png',
  },
  {
    id: 8479318,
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

function ResultCard({ player, index, reduceMotion, onOpen, onToggleCompare, isComparing, compareDisabled }) {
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
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className="w-full cursor-pointer text-left flex items-center gap-3 sm:gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 hover:border-blue-500/40 hover:bg-white/[0.05] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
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
        <div className="hidden shrink-0 items-center gap-4 sm:flex sm:gap-6">
          {cols.map((c) => (
            <div key={c.key} className="text-center">
              <p className="font-semibold tabular-nums text-white">{c.val}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wide text-white/30">{c.key}</p>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleCompare();
        }}
        disabled={compareDisabled && !isComparing}
        aria-pressed={isComparing}
        className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
          isComparing
            ? 'border-blue-500 bg-blue-600 text-white'
            : 'border-white/15 text-white/50 hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30'
        }`}
      >
        {isComparing ? 'Added' : 'Compare'}
      </button>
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

function SpotlightCard({ player, role, onSelect, reduceMotion }) {
  const isActive = role === 'active';

  return (
    <motion.button
      type="button"
      layout
      onClick={onSelect}
      animate={{ scale: isActive ? 1 : 0.78, opacity: isActive ? 1 : 0.32 }}
      transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 28 }}
      style={{ order: role === 'prev' ? 0 : role === 'active' ? 1 : 2 }}
      aria-label={isActive ? `View ${player.name}` : `Show ${player.name}`}
      className={`group relative w-72 shrink-0 overflow-hidden rounded-2xl border text-left transition-colors ${
        isActive
          ? 'z-10 border-blue-500/40 bg-white/[0.05] shadow-[0_20px_50px_-20px_rgba(37,99,235,0.35)] hover:border-blue-500/60'
          : 'hidden border-white/10 bg-white/[0.03] saturate-[0.4] hover:opacity-55 lg:block'
      }`}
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

      {isActive && (
        <div className="flex items-center justify-between px-5 py-3.5">
          <span className="text-sm text-white/40">View statistics</span>
          <span className="text-white/40 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-white">
            &rarr;
          </span>
        </div>
      )}
    </motion.button>
  );
}

function CarouselArrow({ direction, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={direction === 'prev' ? 'Previous player' : 'Next player'}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-white/50 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {direction === 'prev' ? <polyline points="15 18 9 12 15 6" /> : <polyline points="9 18 15 12 9 6" />}
      </svg>
    </button>
  );
}

export default function PlayerSpotlights() {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [compareList, setCompareList] = useState([]);
  const [showCompare, setShowCompare] = useState(false);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [spotlightPaused, setSpotlightPaused] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion || spotlightPaused) return;
    const id = setInterval(() => {
      setSpotlightIndex((i) => (i + 1) % POPULAR_PLAYERS.length);
    }, 5000);
    return () => clearInterval(id);
  }, [reduceMotion, spotlightPaused]);

  const spotlightRole = (index) => {
    const total = POPULAR_PLAYERS.length;
    const diff = (index - spotlightIndex + total) % total;
    if (diff === 0) return 'active';
    if (diff === 1) return 'next';
    if (diff === total - 1) return 'prev';
    return 'hidden';
  };

  const spotlightNext = () => setSpotlightIndex((i) => (i + 1) % POPULAR_PLAYERS.length);
  const spotlightPrev = () => setSpotlightIndex((i) => (i - 1 + POPULAR_PLAYERS.length) % POPULAR_PLAYERS.length);

  const toggleCompare = (p) => {
    setCompareList((list) => {
      if (list.some((x) => x.id === p.id)) return list.filter((x) => x.id !== p.id);
      if (list.length >= MAX_COMPARE) return list;
      return [...list, p];
    });
  };

  const openCompareWith = (list) => {
    setCompareList(list.slice(0, MAX_COMPARE));
    setShowCompare(true);
  };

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
      <section className="relative flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center overflow-hidden px-6 pb-16 pt-0">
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
                aria-label={loading ? 'Searching' : 'Search'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white transition-colors hover:bg-blue-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? (
                  <svg
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" className="opacity-20" />
                    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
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
      <section className="relative mx-auto max-w-5xl px-6 pb-28 -mt-48">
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
                    <ResultCard
                      key={p.id ?? i}
                      player={p}
                      index={i}
                      reduceMotion={reduceMotion}
                      onOpen={() => setSelectedPlayer(p)}
                      onToggleCompare={() => toggleCompare(p)}
                      isComparing={compareList.some((x) => x.id === p.id)}
                      compareDisabled={compareList.length >= MAX_COMPARE}
                    />
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* POPULAR PLAYERS, rotating spotlight */}
        <div>
          <div className="mb-6">
            <h2 className="text-2xl font-semibold tracking-tight">Popular players</h2>
            <p className="mt-1.5 text-sm text-white/35">Click the spotlighted player to pull their latest numbers.</p>
          </div>

          <div
            onMouseEnter={() => setSpotlightPaused(true)}
            onMouseLeave={() => setSpotlightPaused(false)}
            className="flex items-center justify-center gap-3 sm:gap-5"
          >
            <CarouselArrow direction="prev" onClick={spotlightPrev} />

            <div className="flex items-center justify-center gap-4 sm:gap-6">
              {POPULAR_PLAYERS.map((player, i) => {
                const role = spotlightRole(i);
                if (role === 'hidden') return null;
                return (
                  <SpotlightCard
                    key={player.id}
                    player={player}
                    role={role}
                    reduceMotion={reduceMotion}
                    onSelect={() =>
                      role === 'active'
                        ? setSelectedPlayer({
                            id: player.id,
                            name: player.name,
                            headshot: player.mug,
                            team: { name: player.team, abbrev: player.tricode },
                          })
                        : setSpotlightIndex(i)
                    }
                  />
                );
              })}
            </div>

            <CarouselArrow direction="next" onClick={spotlightNext} />
          </div>

          <div className="mt-5 flex items-center justify-center gap-2">
            {POPULAR_PLAYERS.map((player, i) => (
              <button
                key={player.id}
                type="button"
                onClick={() => setSpotlightIndex(i)}
                aria-label={`Show ${player.name}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === spotlightIndex ? 'w-6 bg-blue-500' : 'w-1.5 bg-white/15 hover:bg-white/30'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Banners below each carry their own vertical padding (py-24/py-16)
            as breathing room, no extra margin here, otherwise the margin's
            plain page-bg shows through as an odd gap between the banners'
            own (very similarly colored) full-bleed backgrounds. */}
        <StatsBanner reduceMotion={reduceMotion} />

        {/* Same full-bleed background as the Advanced Stats banner above -
            visually continues that zone rather than breaking back to the
            page bg right away. */}
        <LeagueLeaders onOpenPlayer={setSelectedPlayer} reduceMotion={reduceMotion} />

        <ClipsBanner reduceMotion={reduceMotion} />

        <GraphicsBanner reduceMotion={reduceMotion} />

        {/* Same full-bleed background as the Graphics banner above -
            it's the "live below" example that banner points to. */}
        <TrendSpotlight reduceMotion={reduceMotion} />

        {/* FEED, additional content revealed as the user scrolls */}
        <div className="mt-8 flex flex-col gap-24">
          <MilestoneTracker onOpenPlayer={setSelectedPlayer} reduceMotion={reduceMotion} />
          <RivalryCompare onCompare={openCompareWith} reduceMotion={reduceMotion} />
          <ExploreLinks reduceMotion={reduceMotion} />
        </div>
      </section>

      <PlayerModal
        player={selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        onCompare={toggleCompare}
        isComparing={selectedPlayer ? compareList.some((x) => x.id === selectedPlayer.id) : false}
        compareDisabled={compareList.length >= MAX_COMPARE}
      />

      <AnimatePresence>
        {compareList.length > 0 && (
          <motion.div
            initial={{ y: 90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-0 bottom-6 z-[60] mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-4 rounded-full border border-white/15 bg-[#0f1117]/95 px-6 py-4 shadow-2xl shadow-black/40 backdrop-blur"
          >
            <div className="flex -space-x-3">
              {compareList.map((p) =>
                p.headshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={p.id}
                    src={p.headshot}
                    alt={p.name}
                    onError={hideOnError}
                    className="h-11 w-11 rounded-full border-2 border-[#0f1117] bg-white/10 object-cover object-top"
                  />
                ) : (
                  <div
                    key={p.id}
                    className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#0f1117] bg-white/10 text-xs font-semibold text-white/60"
                  >
                    {initials(p.name)}
                  </div>
                )
              )}
            </div>
            <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/70 sm:hidden">
              {compareList.length}/{MAX_COMPARE}
            </span>
            <div className="hidden sm:block">
              <p className="text-sm font-semibold text-white">
                {compareList.length} of {MAX_COMPARE} selected
              </p>
              <p className="text-xs text-white/40">Compare up to {MAX_COMPARE} players at once</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCompare(true)}
              disabled={compareList.length < 2}
              className="rounded-full bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Compare
            </button>
            <button
              type="button"
              onClick={() => setCompareList([])}
              className="text-sm text-white/40 transition-colors hover:text-white"
            >
              Clear
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <PlayerCompare
        players={compareList}
        open={showCompare}
        onClose={() => setShowCompare(false)}
      />
    </main>
  );
}
