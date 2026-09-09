'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';

// Keys map 1:1 to the ?stat= values accepted by GET /api/nhl.
const STAT_GROUPS = {
  skaters: [
    { key: 'points', label: 'Points' },
    { key: 'goals', label: 'Goals' },
    { key: 'assists', label: 'Assists' },
  ],
  goalies: [
    { key: 'wins', label: 'Wins' },
    { key: 'savePctg', label: 'Save %' },
    { key: 'goalsAgainstAverage', label: 'GAA' },
  ],
};

function formatStat(key, value) {
  if (value == null) return '-';
  if (key === 'savePctg') return Number(value).toFixed(3).replace(/^0/, '');
  if (key === 'goalsAgainstAverage') return Number(value).toFixed(2);
  return value;
}

const RANK_STYLES = [
  'bg-yellow-500/15 text-yellow-400 border-yellow-500/30', // 1st
  'bg-gray-300/15 text-gray-300 border-gray-300/30',       // 2nd
  'bg-orange-500/15 text-orange-400 border-orange-500/30', // 3rd
];

function PlayerRow({ index, name, teamImage, teamName, statValue }) {
  const medal = RANK_STYLES[index];
  return (
    <div className="flex justify-between items-center px-3 py-2 mb-1.5 bg-white/[0.02] border border-white/[0.06] hover:bg-white/[0.05] hover:border-white/[0.12] rounded-xl transition-colors cursor-pointer">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`flex items-center justify-center text-[11px] font-bold w-5 h-5 rounded-md border shrink-0
            ${medal ?? 'text-white/40 border-transparent'}`}
        >
          {index + 1}
        </span>
        {teamImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={teamImage} alt={teamName} className="h-6 w-auto shrink-0" />
        )}
        <span className="text-sm font-medium text-white truncate">{name}</span>
      </div>
      <span className="text-sm font-semibold text-blue-400 shrink-0 ml-2">{statValue}</span>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2 mb-1.5 bg-white/[0.02] border border-white/[0.06] rounded-xl animate-pulse">
      <div className="w-5 h-5 rounded-md bg-white/[0.08]" />
      <div className="w-6 h-6 rounded bg-white/[0.08]" />
      <div className="h-3 w-28 rounded bg-white/[0.08]" />
      <div className="h-3 w-8 rounded bg-white/[0.08] ml-auto" />
    </div>
  );
}

function LeaderboardColumn({ title, players, status, statKey, search }) {
  const filtered = useMemo(() => {
    if (!players) return [];
    const q = search.trim().toLowerCase();
    const base = q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players;
    return base.slice(0, 10);
  }, [players, search]);

  return (
    <div className="flex-1 min-w-0">
      <h3 className="text-xs font-semibold uppercase tracking-widest text-white/40 mb-3">{title}</h3>

      {status === 'loading' && Array.from({ length: 6 }).map((_, i) => <RowSkeleton key={i} />)}

      {status === 'error' && (
        <p className="text-[13px] text-white/40 italic px-1 py-2">Stat unavailable right now.</p>
      )}

      {status === 'ready' && filtered.length === 0 && (
        <p className="text-[13px] text-white/40 italic px-1 py-2">No players match &quot;{search}&quot;.</p>
      )}

      {status === 'ready' &&
        filtered.map((player, index) => (
          <PlayerRow
            key={player.id ?? index}
            index={index}
            name={player.name}
            teamImage={player.team?.logo}
            teamName={player.team?.name}
            statValue={formatStat(statKey, player.value)}
          />
        ))}
    </div>
  );
}

function LeaderboardSection({ title, group, data, status, search }) {
  return (
    <section>
      <header className="border-b border-white/[0.08] pb-2 mb-5">
        <h2 className="text-xl font-bold text-white">{title}</h2>
      </header>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        {STAT_GROUPS[group].map((col) => (
          <LeaderboardColumn
            key={col.key}
            title={col.label}
            statKey={col.key}
            players={data[col.key]}
            status={status[col.key] ?? 'loading'}
            search={search}
          />
        ))}
      </div>
    </section>
  );
}

export default function Leaderboards() {
  const [data, setData] = useState({});
  const [status, setStatus] = useState({});
  const [search, setSearch] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const allStatKeys = useMemo(
    () => [...new Set([...STAT_GROUPS.skaters, ...STAT_GROUPS.goalies].map((s) => s.key))],
    []
  );

  const fetchAll = useCallback(async () => {
    setStatus(Object.fromEntries(allStatKeys.map((k) => [k, 'loading'])));

    await Promise.all(
      allStatKeys.map(async (key) => {
        try {
          const res = await fetch(`/api/nhl?stat=${key}`);
          if (!res.ok) throw new Error(`Stat "${key}" not found`);
          const json = await res.json();
          setData((prev) => ({ ...prev, [key]: json.data }));
          setStatus((prev) => ({ ...prev, [key]: 'ready' }));
        } catch (err) {
          console.error(`Error fetching stat "${key}":`, err);
          setStatus((prev) => ({ ...prev, [key]: 'error' }));
        }
      })
    );

    setLastUpdated(new Date());
  }, [allStatKeys]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const anyLoading = Object.values(status).some((s) => s === 'loading');

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="max-w-6xl mx-auto px-6 py-10">
        <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-semibold">Leaderboards</h1>
            <p className="text-white/40 text-sm mt-1">
              {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Loading current standings…'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30"
              >
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search players…"
                className="bg-white/[0.05] border border-white/[0.08] text-sm text-white placeholder-white/30 rounded-full pl-9 pr-4 py-2 outline-none focus:ring-1 focus:ring-blue-500/60 w-52"
              />
            </div>
            <button
              onClick={fetchAll}
              disabled={anyLoading}
              className="w-9 h-9 rounded-full border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-40 flex items-center justify-center transition-colors"
              aria-label="Refresh leaderboards"
            >
              <svg
                width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"
                className={anyLoading ? 'animate-spin' : ''}
              >
                <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-12">
          <LeaderboardSection title="Skaters" group="skaters" data={data} status={status} search={search} />
          <LeaderboardSection title="Goalies" group="goalies" data={data} status={status} search={search} />
        </div>
      </div>
    </div>
  );
}