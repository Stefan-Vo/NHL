'use client';

import { useCallback, useEffect, useState } from 'react';
import { NHL_TEAMS } from '@/lib/teams';
import { hideOnError } from '@/lib/ui';

// The Advanced Stats counterpart to the leaderboards page's Custom Leaderboard
// builder — same interaction model (pill group, labelled selects, debounced
// auto-refresh, skeleton table) deliberately reusing its styling so the two
// feel like one system. What differs is the subject: Edge tracking metrics,
// a per-60 rate toggle, and a season selector.

const METRIC_OPTIONS = [
  { key: 'speedMax', label: 'Top skating speed', group: 'Skating' },
  { key: 'bursts20', label: '20+ mph bursts', group: 'Skating' },
  { key: 'distance', label: 'Distance skated', group: 'Skating' },
  { key: 'shotSpeed', label: 'Top shot speed', group: 'Shooting' },
  { key: 'hdShots', label: 'High-danger shots', group: 'Shooting' },
  { key: 'hdGoals', label: 'High-danger goals', group: 'Shooting' },
  { key: 'xgLite', label: 'Expected goals (xG-lite)', group: 'Shooting' },
  { key: 'shots', label: 'Shots on goal', group: 'Production' },
  { key: 'goals', label: 'Goals', group: 'Production' },
  { key: 'points', label: 'Points', group: 'Production' },
  { key: 'ozone', label: 'Offensive zone time', group: 'Possession' },
];
const RATEABLE = new Set(['bursts20', 'distance', 'hdShots', 'hdGoals', 'xgLite', 'shots', 'goals', 'points']);

const POSITIONS = [
  { key: '', label: 'All skaters' },
  { key: 'F', label: 'Forwards' },
  { key: 'D', label: 'Defence' },
  { key: 'C', label: 'Centres only' },
  { key: 'L', label: 'Left wing' },
  { key: 'R', label: 'Right wing' },
];

const SEASON_OPTIONS = [
  { key: '20252026', label: '2025-26' },
  { key: '20242025', label: '2024-25' },
  { key: '20232024', label: '2023-24' },
];

const SELECT_CLASS =
  'bg-white/[0.05] border border-white/[0.08] text-sm text-white rounded-lg px-3 py-1.5 outline-none focus:ring-1 focus:ring-blue-500/60';
const LABEL_CLASS = 'text-[10.5px] uppercase tracking-wide text-white/35';

export default function EdgeLeaderboardBuilder({ onOpenPlayer }) {
  const [metric, setMetric] = useState('speedMax');
  const [position, setPosition] = useState('');
  const [team, setTeam] = useState('');
  const [season, setSeason] = useState('20252026');
  const [minGames, setMinGames] = useState(40);
  const [limit, setLimit] = useState(25);
  const [per60, setPer60] = useState(false);
  const [state, setState] = useState({ status: 'idle', rows: [], meta: null });

  const rateable = RATEABLE.has(metric);

  const runQuery = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const params = new URLSearchParams({
        metric, season, minGames: String(minGames), limit: String(limit),
        per60: String(per60 && RATEABLE.has(metric)),
      });
      if (position) params.set('position', position);
      if (team) params.set('team', team);

      const res = await fetch(`/api/nhl/edge-leaderboard?${params.toString()}`);
      if (!res.ok) throw new Error('Edge leaderboard request failed');
      const json = await res.json();
      setState({ status: 'ready', rows: json.rows ?? [], meta: json });
    } catch (err) {
      console.error('Edge leaderboard error:', err);
      setState({ status: 'error', rows: [], meta: null });
    }
  }, [metric, position, team, season, minGames, limit, per60]);

  useEffect(() => {
    // Debounced so typing in "Min games" doesn't fire a request per keystroke.
    const id = setTimeout(runQuery, 300);
    return () => clearTimeout(id);
  }, [runQuery]);

  const meta = state.meta;
  const fmt = (v) => {
    if (v == null) return '—';
    const dp = meta?.decimals ?? 2;
    return v.toFixed(dp);
  };

  const grouped = METRIC_OPTIONS.reduce((acc, m) => {
    (acc[m.group] ||= []).push(m);
    return acc;
  }, {});

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
      <header className="mb-5 border-b border-white/[0.08] pb-3">
        <h2 className="text-xl font-bold text-white">Build an Edge leaderboard</h2>
        <p className="mt-1 text-sm text-white/40">
          Rank every qualified skater by any tracking metric — not just the top 10 the NHL publishes. Filter by
          position, team and games played, or switch to per-60 rates.
        </p>
      </header>

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="flex rounded-full border border-white/[0.08] bg-white/[0.02] p-1">
          {[
            { key: false, label: 'Totals' },
            { key: true, label: 'Per 60' },
          ].map((opt) => (
            <button
              key={String(opt.key)}
              type="button"
              onClick={() => setPer60(opt.key)}
              disabled={!rateable && opt.key}
              title={!rateable && opt.key ? 'This metric is already a rate' : undefined}
              className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                per60 === opt.key && (rateable || !opt.key)
                  ? 'bg-white/[0.1] text-white'
                  : 'text-white/50 hover:text-white'
              } ${!rateable && opt.key ? 'cursor-not-allowed opacity-30 hover:text-white/50' : 'cursor-pointer'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Metric</span>
          <select value={metric} onChange={(e) => setMetric(e.target.value)} className={SELECT_CLASS}>
            {Object.entries(grouped).map(([group, opts]) => (
              <optgroup key={group} label={group}>
                {opts.map((m) => (
                  <option key={m.key} value={m.key} className="bg-[#0f1117]">
                    {m.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Position</span>
          <select value={position} onChange={(e) => setPosition(e.target.value)} className={SELECT_CLASS}>
            {POSITIONS.map((p) => (
              <option key={p.key} value={p.key} className="bg-[#0f1117]">
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Team</span>
          <select value={team} onChange={(e) => setTeam(e.target.value)} className={SELECT_CLASS}>
            <option value="" className="bg-[#0f1117]">All teams</option>
            {NHL_TEAMS.map((t) => (
              <option key={t.slug} value={t.slug} className="bg-[#0f1117]">
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Season</span>
          <select value={season} onChange={(e) => setSeason(e.target.value)} className={SELECT_CLASS}>
            {SEASON_OPTIONS.map((s) => (
              <option key={s.key} value={s.key} className="bg-[#0f1117]">
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Min games</span>
          <input
            type="number"
            min={1}
            max={82}
            value={minGames}
            onChange={(e) => setMinGames(Number(e.target.value) || 1)}
            className={`w-20 ${SELECT_CLASS}`}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Show</span>
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className={SELECT_CLASS}>
            {[25, 50, 100].map((n) => (
              <option key={n} value={n} className="bg-[#0f1117]">
                Top {n}
              </option>
            ))}
          </select>
        </label>

        {state.status === 'loading' && (
          <span className="flex items-center gap-1.5 pb-1.5 text-xs text-white/40">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
              <circle cx="12" cy="12" r="9" strokeOpacity="0.2" />
              <path d="M21 12a9 9 0 0 0-9-9" />
            </svg>
            Updating…
          </span>
        )}

        {state.status === 'ready' && meta && (
          <span className="pb-1.5 text-xs text-white/30">
            {meta.qualified} qualified · {meta.seasonLabel}
          </span>
        )}
      </div>

      {state.status === 'error' && (
        <p className="px-1 py-2 text-[13px] italic text-white/40">Couldn&apos;t build that leaderboard. Try again.</p>
      )}

      {state.status !== 'error' && (
        <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                <th className="px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">#</th>
                <th className="px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">Player</th>
                <th className="px-3 py-2 text-left text-[10.5px] uppercase tracking-wide text-white/35">Team</th>
                <th className="px-3 py-2 text-right text-[10.5px] uppercase tracking-wide text-white/35">GP</th>
                <th className="px-3 py-2 text-right text-[10.5px] uppercase tracking-wide text-white/35">Pts</th>
                <th className="px-3 py-2 text-right text-[10.5px] uppercase tracking-wide text-white/35">
                  {meta?.metricLabel ?? 'Value'}
                  {meta?.per60 ? ' /60' : ''}
                </th>
              </tr>
            </thead>
            <tbody>
              {state.status === 'loading' &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-white/[0.04]">
                    <td colSpan={6} className="px-3 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none" />
                    </td>
                  </tr>
                ))}

              {state.status === 'ready' && state.rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-[13px] italic text-white/40">
                    No skaters match those filters.
                  </td>
                </tr>
              )}

              {state.status === 'ready' &&
                state.rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onOpenPlayer?.({ id: r.id, name: r.name, headshot: r.headshot, team: { abbrev: r.team } })}
                    className="cursor-pointer border-b border-white/[0.04] transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="px-3 py-2 font-mono text-xs text-white/40">{r.rank}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        {r.headshot ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.headshot}
                            alt={r.name}
                            onError={hideOnError}
                            className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06] object-cover object-top"
                          />
                        ) : (
                          <span className="h-7 w-7 shrink-0 rounded-full bg-white/[0.06]" />
                        )}
                        <span className="truncate font-medium text-white">{r.name}</span>
                        <span className="shrink-0 text-[11px] text-white/30">{r.pos}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-white/50">{r.team}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-white/40">{r.gp}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-white/40">{r.points}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-blue-300">
                      {fmt(r.value)}
                      {meta?.unit ? <span className="ml-1 text-[10px] font-normal text-white/30">{meta.unit}</span> : null}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-3 text-[11px] text-white/25">
        Season snapshot of every skater with enough ice time — NHL Edge only publishes a top 10 per metric, so this
        is built from a full-season harvest rather than a live endpoint.
      </p>
    </section>
  );
}
