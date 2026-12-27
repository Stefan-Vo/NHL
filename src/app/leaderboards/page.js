'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import PlayerModal from '@/components/PlayerModal';
import { NHL_TEAMS } from '@/lib/teams';
import { positionLabel } from '@/lib/ui';
import {
  SKATER_STATS,
  GOALIE_STATS,
  statOptionGroups,
  formatStatValue,
  availableStats,
} from '@/lib/leaderboardStats';

// Zebra striping for the full leaderboard.
//
// These are solid hex values rather than a white overlay because the rank and
// player columns are position:sticky. A sticky cell needs an opaque background
// or the cells scrolling underneath show through it, so the stripe has to be a
// real colour that those frozen cells can carry too. #16181e is #0f1117 lifted
// by about 3%.
//
// Written as complete literal class strings: Tailwind scans source text, so a
// class assembled at runtime from fragments would never be generated.
const ROW_BG = ['bg-[#0f1117]', 'bg-[#16181e]'];
const ROW_HOVER = 'hover:bg-[#1e2027]';
const CELL_HOVER = 'group-hover:bg-[#1e2027]';

const POSITION_OPTIONS = [
  { key: '', label: 'All positions' },
  { key: 'C', label: 'Center' },
  { key: 'L', label: 'Left Wing' },
  { key: 'R', label: 'Right Wing' },
  { key: 'D', label: 'Defense' },
];

function CustomLeaderboardBuilder({ initialType = 'skater', season, onOpenPlayer }) {
  const [type, setType] = useState(initialType);
  const [stat, setStat] = useState('points');
  const [position, setPosition] = useState('');
  const [team, setTeam] = useState('');
  const [minGames, setMinGames] = useState(10);
  const [rows, setRows] = useState(null);
  const [statLabel, setStatLabel] = useState('Points');
  const [status, setStatus] = useState('idle');
  // Set when the route enforced a higher games-played floor than was asked for.
  const [raisedMin, setRaisedMin] = useState(null);

  const statFields = type === 'goalie' ? GOALIE_STATS : SKATER_STATS;

  // Stats the chosen season actually recorded. Picking 1995 drops hits,
  // blocks, takeaways and every per-60 from both the dropdown and the table —
  // the API would answer for them, but every value would be zero.
  const seasonStatKeys = useMemo(() => availableStats(statFields, season), [statFields, season]);
  const statGroups = useMemo(() => statOptionGroups(statFields, season), [statFields, season]);

  // Derive rather than just correcting in an effect: a render where `stat` is
  // one the season lacks would fire a request the route answers with a 400.
  const activeStat = seasonStatKeys.includes(stat) ? stat : seasonStatKeys[0];

  const [group, setGroup] = useState('all');
  const groupNames = statGroups.map((g) => g.group).filter(Boolean);
  const activeGroup = group === 'all' || groupNames.includes(group) ? group : 'all';

  // Keep state in step with what is being shown, so the dropdown and the
  // pressed column-group chip don't disagree with the table.
  useEffect(() => {
    if (stat !== activeStat) setStat(activeStat);
  }, [stat, activeStat]);
  useEffect(() => {
    if (group !== activeGroup) setGroup(activeGroup);
  }, [group, activeGroup]);

  const droppedCount = Object.keys(statFields).length - seasonStatKeys.length;

  // Narrowing to one group is the real cure for the wide table: 8 scoring or
  // 4 per-60 columns usually fit without any horizontal scroll at all. The
  // column being sorted by always stays visible, even when it belongs to a
  // group that is currently filtered out, or the sort would look broken.
  const statOrder = seasonStatKeys.filter(
    (key) => activeGroup === 'all' || statFields[key].group === activeGroup || key === activeStat
  );

  const handleTypeChange = (nextType) => {
    setType(nextType);
    setStat(nextType === 'goalie' ? 'wins' : 'points');
    if (nextType === 'goalie') setPosition('');
  };

  const runQuery = useCallback(async () => {
    setStatus('loading');
    try {
      // columns=all returns every stat per row, not just the sorted one, so
      // the table can show the whole picture and only the ORDER changes when
      // the user picks a different stat.
      const params = new URLSearchParams({
        type,
        stat: activeStat,
        minGames: String(minGames),
        limit: '25',
        columns: 'all',
      });
      if (position) params.set('position', position);
      if (team) params.set('team', team);
      if (season) params.set('season', String(season));

      const res = await fetch(`/api/nhl/custom-leaderboard?${params.toString()}`);
      if (!res.ok) throw new Error('Custom leaderboard request failed');
      const json = await res.json();
      setRows(json.rows ?? []);
      setStatLabel(json.statLabel ?? '');
      setRaisedMin(json.minGamesRaised !== undefined ? json.minGames : null);
      setStatus('ready');
    } catch (err) {
      console.error('Custom leaderboard error:', err);
      setStatus('error');
    }
  }, [type, activeStat, position, team, minGames, season]);

  useEffect(() => {
    // Small debounce so typing in "Min games" doesn't fire a request per keystroke.
    const id = setTimeout(runQuery, 300);
    return () => clearTimeout(id);
  }, [runQuery]);

  return (
    <section>
      <header className="border-b border-white/[0.08] pb-2 mb-5">
        <h2 className="text-xl font-bold text-white">Build your own leaderboard</h2>
        <p className="text-white/40 text-sm mt-1">
          Pick a stat, filter by position or team, and set a minimum games-played threshold.
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-3 mb-6">
        <div className="flex rounded-full border border-white/[0.08] bg-white/[0.02] p-1">
          {['skater', 'goalie'].map((t) => (
            <button
              key={t}
              onClick={() => handleTypeChange(t)}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-medium capitalize transition-colors ${
                type === t ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {t}s
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] uppercase tracking-wide text-white/35">Stat</span>
          <select
            value={activeStat}
            onChange={(e) => setStat(e.target.value)}
            className="bg-white/[0.05] border border-white/[0.08] text-sm text-white rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-blue-500/60"
          >
            {statGroups.map((g) =>
              g.group ? (
                <optgroup key={g.group} label={g.group} className="bg-[#0f1117]">
                  {g.options.map((o) => (
                    <option key={o.key} value={o.key} className="bg-[#0f1117]">
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ) : (
                g.options.map((o) => (
                  <option key={o.key} value={o.key} className="bg-[#0f1117]">
                    {o.label}
                  </option>
                ))
              )
            )}
          </select>
        </label>

        {type === 'skater' && (
          <label className="flex flex-col gap-1">
            <span className="text-[10.5px] uppercase tracking-wide text-white/35">Position</span>
            <select
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="bg-white/[0.05] border border-white/[0.08] text-sm text-white rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-blue-500/60"
            >
              {POSITION_OPTIONS.map((p) => (
                <option key={p.key} value={p.key} className="bg-[#0f1117]">
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] uppercase tracking-wide text-white/35">Team</span>
          <select
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            className="bg-white/[0.05] border border-white/[0.08] text-sm text-white rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-blue-500/60"
          >
            <option value="" className="bg-[#0f1117]">
              All teams
            </option>
            {NHL_TEAMS.map((t) => (
              <option key={t.slug} value={t.slug} className="bg-[#0f1117]">
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10.5px] uppercase tracking-wide text-white/35">Min games</span>
          <input
            type="number"
            min={1}
            max={82}
            value={minGames}
            onChange={(e) => setMinGames(Number(e.target.value) || 1)}
            className="w-20 bg-white/[0.05] border border-white/[0.08] text-sm text-white rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-blue-500/60"
          />
        </label>

        {status === 'loading' && (
          <span className="flex items-center gap-1.5 text-xs text-white/40 pb-1.5">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
              <circle cx="12" cy="12" r="9" strokeOpacity="0.2" />
              <path d="M21 12a9 9 0 0 0-9-9" />
            </svg>
            Updating…
          </span>
        )}
      </div>

      {/* Column-group filter. Sits directly above the table because it
          changes the table's width, which is the thing it exists to fix. */}
      {groupNames.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-[10.5px] uppercase tracking-wide text-white/35">Columns</span>
          {["all", ...groupNames].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              aria-pressed={activeGroup === g}
              className={`rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${
                activeGroup === g
                  ? "border-blue-500/45 bg-blue-500/10 text-blue-300"
                  : "border-white/10 text-white/45 hover:border-white/25 hover:text-white/75"
              }`}
            >
              {g === "all" ? `All ${seasonStatKeys.length}` : g}
            </button>
          ))}
        </div>
      )}

      {raisedMin != null && (
        <p className="mb-3 text-[11.5px] text-white/35">
          Showing goalies with at least {raisedMin} games — the NHL&apos;s own cutoff for
          ranking this stat. Without it the leader is whoever played once and stopped
          everything.
        </p>
      )}

      {droppedCount > 0 && (
        <p className="mb-3 text-[11.5px] text-white/35">
          {droppedCount} {droppedCount === 1 ? 'stat is' : 'stats are'} hidden: the NHL
          didn&apos;t track hits, blocks, takeaways or giveaways before 2005-06, or faceoffs
          and ice time before 1997-98.
        </p>
      )}

      {status === 'error' && (
        <p className="text-[13px] text-white/40 italic px-1 py-2">Couldn&apos;t build that leaderboard. Try again.</p>
      )}

      {/* Horizontal scroll only. The table height is left to the page so the
          view never has a scrollbar inside a scrollbar. The Columns filter
          above is what keeps the table narrow enough to rarely need this.
          Note: a sticky header cannot work here, because overflow-x makes
          this the scroll container and there is no height for it to stick
          within. Sticky LEFT columns do still work, and are kept. */}
      {status !== 'error' && (
        <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                <th className="sticky left-0 z-20 w-10 bg-[#161920] px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">#</th>
                <th className="sticky left-10 z-20 bg-[#161920] px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">Player</th>
                <th className="px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">Team</th>
                <th className="px-3 py-2 text-right text-[10.5px] uppercase tracking-wide text-white/35">GP</th>
                {statOrder.map((key) => (
                  <th
                    key={key}
                    onClick={() => setStat(key)}
                    title={`Sort by ${statFields[key].label}`}
                    className={`cursor-pointer whitespace-nowrap px-3 py-2 text-right text-[10.5px] uppercase tracking-wide transition-colors hover:text-white ${
                      key === activeStat ? 'text-blue-300' : 'text-white/35'
                    }`}
                  >
                    {statFields[key].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {status === 'loading' &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-white/[0.04]">
                    <td colSpan={4 + statOrder.length} className="px-3 py-3">
                      <div className="h-4 w-full rounded bg-white/[0.06] animate-pulse" />
                    </td>
                  </tr>
                ))}

              {status === 'ready' && rows?.length === 0 && (
                <tr>
                  <td colSpan={4 + statOrder.length} className="px-3 py-6 text-center text-white/40 italic text-[13px]">
                    No players match those filters.
                  </td>
                </tr>
              )}

              {status === 'ready' &&
                rows?.map((r, i) => {
                  // The stripe index, and the same background repeated on the
                  // two sticky columns so the band runs unbroken across the
                  // frozen edge as the table scrolls sideways.
                  const stripe = ROW_BG[i % 2];
                  const hover = r.id ? CELL_HOVER : '';
                  return (
                  // The row is clickable for the mouse; the name inside is a
                  // real button so the same action is reachable by keyboard.
                  <tr
                    key={r.id}
                    onClick={r.id ? () => onOpenPlayer(rowToModalPlayer(r)) : undefined}
                    className={`group border-b border-white/[0.04] transition-colors ${stripe} ${
                      r.id ? `cursor-pointer ${ROW_HOVER}` : ''
                    }`}
                  >
                    {/* white/55 = 6.2:1 here; the previous white/40 was 3.8:1, under AA. */}
                    <td className={`sticky left-0 z-10 w-10 px-3 py-2 font-mono text-xs text-white/55 transition-colors ${stripe} ${hover}`}>{r.rank}</td>
                    <td className={`sticky left-10 z-10 px-3 py-2 transition-colors ${stripe} ${hover}`}>
                      <div className="flex items-center gap-2.5">
                        {r.headshot ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.headshot}
                            alt={r.name}
                            onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                            className="h-7 w-7 rounded-full bg-white/[0.06] object-cover object-top"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-white/[0.06]" />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (r.id) onOpenPlayer(rowToModalPlayer(r));
                          }}
                          className="rounded font-medium text-white outline-none transition-colors hover:text-blue-300 focus-visible:ring-2 focus-visible:ring-blue-500/60"
                        >
                          {r.name}
                        </button>
                        <span className="text-[10px] text-white/45">{positionLabel(r.position)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        {r.teamLogo && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={r.teamLogo} alt={r.team} className="h-4 w-4 object-contain opacity-70" />
                        )}
                        <span className="text-white/50 text-xs">{r.team}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-white/50">{r.gamesPlayed}</td>
                    {statOrder.map((key) => (
                      <td
                        key={key}
                        className={`whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums ${
                          key === activeStat ? 'font-semibold text-blue-300' : 'text-white/55'
                        }`}
                      >
                        {formatStatValue(statFields, key, r.stats ? r.stats[key] : null)}
                      </td>
                    ))}
                  </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// The home tab's categories. Keys are the ?stat= values accepted by
// /api/nhl/custom-leaderboard, which is what feeds this now.
//
// It used to read GET /api/nhl, which wraps the NHL's curated
// *-stats-leaders/current endpoint. That endpoint only knows six categories
// and only the live season, which is why hits, blocked shots and takeaways
// were absent from this view even though the Full Leaderboard has carried
// them for a while — and why no season filter was possible here. Pointing
// both tabs at the same route fixes both at once and means one place decides
// what a stat is called and how it's formatted.
const HOME_SECTIONS = [
  {
    key: 'skaters',
    title: 'Skaters',
    type: 'skater',
    stats: ['points', 'goals', 'assists'],
  },
  {
    key: 'physical',
    title: 'Physical & defensive',
    type: 'skater',
    stats: ['hits', 'blockedShots', 'takeaways'],
  },
  {
    key: 'goalies',
    title: 'Goalies',
    type: 'goalie',
    stats: ['wins', 'savePct', 'goalsAgainstAverage'],
  },
];

const fieldsFor = (type) => (type === 'goalie' ? GOALIE_STATS : SKATER_STATS);

// custom-leaderboard returns a flat row; the column components want a nested
// team object. Adapting here keeps that shape in one place.
//
// position and team.abbrev are carried for PlayerModal, which reads
// { id, name, headshot, position, team } off whatever it is handed and uses it
// for the header while it fetches the full profile.
const toLeader = (row) => ({
  id: row.id,
  name: row.name,
  headshot: row.headshot,
  position: row.position,
  value: row.value,
  team: { abbrev: row.team, name: row.team, logo: row.teamLogo },
});

// The same shape, built from a raw custom-leaderboard row.
const rowToModalPlayer = (r) => ({
  id: r.id,
  name: r.name,
  headshot: r.headshot,
  position: r.position,
  team: { abbrev: r.team, name: r.team, logo: r.teamLogo },
});

const RANK_STYLES = [
  'bg-yellow-500/15 text-yellow-400 border-yellow-500/30', // 1st
  'bg-gray-300/15 text-gray-300 border-gray-300/30',       // 2nd
  'bg-orange-500/15 text-orange-400 border-orange-500/30', // 3rd
];

function FeaturedLeader({ name, headshot, teamLogo, teamName, statValue, statLabel, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!onSelect}
      aria-label={`Open ${name}`}
      className="relative mb-3 block w-full overflow-hidden rounded-2xl border border-yellow-500/20 bg-gradient-to-br from-yellow-500/[0.10] via-white/[0.02] to-transparent p-4 text-left outline-none transition-colors enabled:hover:border-yellow-500/40 disabled:cursor-default focus-visible:ring-2 focus-visible:ring-blue-500/60">
      <div className="flex items-center gap-3.5">
        <div className="relative shrink-0">
          {headshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={headshot}
              alt={name}
              className="h-16 w-16 rounded-full border-2 border-yellow-500/40 bg-white/[0.06] object-cover object-top"
            />
          ) : (
            <div className="h-16 w-16 rounded-full border-2 border-yellow-500/40 bg-white/[0.06]" />
          )}
          <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-yellow-500/40 bg-[#0f1117] text-[10px] font-bold text-yellow-400">
            1
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-white">{name}</span>
          <div className="mt-1 flex items-center gap-1.5">
            {teamLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={teamLogo} alt={teamName} className="h-4 w-4 shrink-0 object-contain" />
            )}
            <span className="truncate text-xs text-white/55">{teamName}</span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span className="block text-2xl font-bold tabular-nums text-blue-400">{statValue}</span>
          <span className="block text-[10px] uppercase tracking-wide text-white/55">{statLabel}</span>
        </div>
      </div>
    </button>
  );
}

// The outer element is a button rather than a div: this row carried
// cursor-pointer but no handler, so it looked clickable and did nothing.
function PlayerRow({ index, name, headshot, teamImage, teamName, statValue, onSelect }) {
  const medal = RANK_STYLES[index];
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!onSelect}
      aria-label={`Open ${name}`}
      className="flex w-full justify-between items-center px-3 py-2 mb-1.5 bg-white/[0.02] border border-white/[0.06] enabled:hover:bg-white/[0.05] enabled:hover:border-white/[0.12] rounded-xl transition-colors text-left outline-none disabled:cursor-default focus-visible:ring-2 focus-visible:ring-blue-500/60">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`flex items-center justify-center text-[11px] font-bold w-5 h-5 rounded-md border shrink-0
            ${medal ?? 'text-white/40 border-transparent'}`}
        >
          {index + 1}
        </span>
        {headshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={headshot}
            alt={name}
            className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
          />
        ) : (
          <div className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06]" />
        )}
        <span className="text-sm font-medium text-white truncate">{name}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0 ml-2">
        {teamImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={teamImage} alt={teamName} className="h-4 w-4 object-contain opacity-60" />
        )}
        <span className="text-sm font-semibold text-blue-400">{statValue}</span>
      </div>
    </button>
  );
}

function RowSkeleton() {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2 mb-1.5 bg-white/[0.02] border border-white/[0.06] rounded-xl animate-pulse">
      <div className="w-5 h-5 rounded-md bg-white/[0.08]" />
      <div className="w-7 h-7 rounded-full bg-white/[0.08]" />
      <div className="h-3 w-28 rounded bg-white/[0.08]" />
      <div className="h-3 w-8 rounded bg-white/[0.08] ml-auto" />
    </div>
  );
}

function LeaderboardColumn({ title, players, status, statKey, statFields, search, limit, onOpenPlayer }) {
  const filtered = useMemo(() => {
    if (!players) return [];
    const q = search.trim().toLowerCase();
    const base = q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players;
    return base.slice(0, limit);
  }, [players, search, limit]);

  const isSearching = search.trim().length > 0;
  const [leader, ...rest] = filtered;
  const showFeatured = status === 'ready' && !isSearching && Boolean(leader);
  const rows = showFeatured ? rest : filtered;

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

      {showFeatured && (
        <FeaturedLeader
          name={leader.name}
          headshot={leader.headshot}
          teamLogo={leader.team?.logo}
          teamName={leader.team?.name}
          statValue={formatStatValue(statFields, statKey, leader.value)}
          statLabel={title}
          onSelect={leader.id ? () => onOpenPlayer(leader) : undefined}
        />
      )}

      {status === 'ready' &&
        rows.map((player, i) => {
          const index = showFeatured ? i + 1 : i;
          return (
            <PlayerRow
              key={player.id ?? index}
              index={index}
              name={player.name}
              headshot={player.headshot}
              teamImage={player.team?.logo}
              teamName={player.team?.name}
              statValue={formatStatValue(statFields, statKey, player.value)}
              onSelect={player.id ? () => onOpenPlayer(player) : undefined}
            />
          );
        })}
    </div>
  );
}

const COLLAPSED_ROWS = 5;
const EXPANDED_ROWS = 10;

function LeaderboardSection({ section, statKeys, data, status, search, onViewFull, onOpenPlayer }) {
  const [expanded, setExpanded] = useState(false);
  const limit = expanded ? EXPANDED_ROWS : COLLAPSED_ROWS;
  const statFields = fieldsFor(section.type);

  return (
    <section>
      <header className="border-b border-white/[0.08] pb-2 mb-5">
        <button
          type="button"
          onClick={onViewFull}
          className="group flex cursor-pointer items-center gap-1.5 text-xl font-bold text-white transition-colors hover:text-blue-400"
        >
          {section.title}
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="text-white/30 transition-all group-hover:translate-x-0.5 group-hover:text-blue-400"
          >
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
        <p className="mt-0.5 text-[11.5px] text-white/30">View the full leaderboard</p>
      </header>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        {statKeys.map((key) => (
          <LeaderboardColumn
            key={key}
            title={statFields[key].label}
            statKey={key}
            statFields={statFields}
            players={data[key]}
            status={status[key] ?? 'loading'}
            search={search}
            limit={limit}
            onOpenPlayer={onOpenPlayer}
          />
        ))}
      </div>
      <div className="mt-4 flex justify-center">
        <button
          onClick={() => setExpanded((e) => !e)}
          className="text-xs font-medium text-white/40 hover:text-white transition-colors flex items-center gap-1"
        >
          {expanded ? 'Show less' : `Show More`}
          <svg
            width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            className={`transition-transform ${expanded ? 'rotate-180' : ''}`}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>
    </section>
  );
}

export default function Leaderboards() {
  const [tab, setTab] = useState('home'); // 'home' | 'custom'
  const [customType, setCustomType] = useState('skater');
  const [data, setData] = useState({});
  const [status, setStatus] = useState({});
  const [search, setSearch] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  // null until the season list loads, which means "current season" to the API.
  const [seasons, setSeasons] = useState([]);
  const [season, setSeason] = useState(null);
  const [selectedPlayer, setSelectedPlayer] = useState(null);

  const goToFullLeaderboard = (type) => {
    setCustomType(type);
    setTab('custom');
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/nhl/seasons');
        if (!res.ok) throw new Error('season list request failed');
        const json = await res.json();
        if (cancelled) return;
        setSeasons(json.seasons ?? []);
        setSeason(json.currentSeasonId ?? null);
      } catch (err) {
        // A missing season list is not fatal: everything still works against
        // the current season, the picker just doesn't appear.
        console.error('Season list error:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sections the chosen season has data for. Before 2005-06 the physical
  // section disappears rather than rendering three columns of zeros.
  const visibleSections = useMemo(
    () =>
      HOME_SECTIONS.map((section) => ({
        section,
        statKeys: section.stats.filter((key) =>
          availableStats(fieldsFor(section.type), season).includes(key)
        ),
      })).filter((entry) => entry.statKeys.length > 0),
    [season]
  );

  const fetchAll = useCallback(async () => {
    const jobs = visibleSections.flatMap(({ section, statKeys }) =>
      statKeys.map((key) => ({ key, type: section.type }))
    );
    if (!jobs.length) return;

    setStatus(Object.fromEntries(jobs.map((j) => [j.key, 'loading'])));

    await Promise.all(
      jobs.map(async ({ key, type }) => {
        try {
          const params = new URLSearchParams({
            type,
            stat: key,
            limit: String(EXPANDED_ROWS),
            minGames: '1',
          });
          if (season) params.set('season', String(season));

          const res = await fetch(`/api/nhl/custom-leaderboard?${params}`);
          if (!res.ok) throw new Error(`Stat "${key}" request failed`);
          const json = await res.json();
          setData((prev) => ({ ...prev, [key]: (json.rows ?? []).map(toLeader) }));
          setStatus((prev) => ({ ...prev, [key]: 'ready' }));
        } catch (err) {
          console.error(`Error fetching stat "${key}":`, err);
          setStatus((prev) => ({ ...prev, [key]: 'error' }));
        }
      })
    );

    setLastUpdated(new Date());
  }, [visibleSections, season]);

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

          {tab === 'home' && (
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
          )}
        </div>

        <div className="mb-8 flex flex-wrap items-center gap-3">
          <div className="flex w-fit rounded-full border border-white/[0.08] bg-white/[0.02] p-1">
            {[
              { key: 'home', label: 'Home' },
              { key: 'custom', label: 'Full Leaderboard' },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  tab === t.key ? 'bg-white/[0.1] text-white' : 'text-white/50 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {seasons.length > 0 && (
            <label className="flex items-center gap-2">
              <span className="text-[10.5px] uppercase tracking-wide text-white/35">Season</span>
              <select
                value={season ?? ''}
                onChange={(e) => setSeason(Number(e.target.value))}
                className="rounded-full border border-white/[0.08] bg-white/[0.05] px-3 py-1.5 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500/60"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0f1117]">
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {tab === 'home' && (
          <div className="flex flex-col gap-12">
            {visibleSections.map(({ section, statKeys }) => (
              <LeaderboardSection
                key={section.key}
                section={section}
                statKeys={statKeys}
                data={data}
                status={status}
                search={search}
                onViewFull={() => goToFullLeaderboard(section.type)}
                onOpenPlayer={setSelectedPlayer}
              />
            ))}
          </div>
        )}

        {tab === 'custom' && (
          <CustomLeaderboardBuilder initialType={customType} season={season} onOpenPlayer={setSelectedPlayer} />
        )}
      </div>

      <PlayerModal player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </div>
  );
}