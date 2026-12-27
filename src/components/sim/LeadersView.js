'use client';

// League stats: every player's numbers in one sortable table, skaters or
// goalies, filtered by period (season or playoffs), team, position and name.
// Picking a team shows its stat sheet with the team's totals above it.
// (The sidebar tab keeps its old key, 'leaders'.)

import { useState } from 'react';
import { MagnifyingGlassIcon, CaretUpIcon, CaretDownIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { Segmented, TeamLogo, Headshot, posOf } from './ui';

const POS = [['sk', 'Skaters'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const inPos = (p, pos) => (pos === 'G' ? p.pos === 'G' : p.pos !== 'G' && (pos === 'sk' || (pos === 'D' ? p.pos === 'D' : p.pos !== 'D')));
const PAGE = 50;

// Stats for a period ('s' season, 'ps' playoffs), with the rates worked out.
function line(p, k) {
  const s = p[k] ?? {};
  if (p.pos === 'G') {
    return { gp: s.gp ?? 0, w: s.w ?? 0, l: s.l ?? 0, otl: s.otl ?? 0, sa: s.sa ?? 0, ga: s.ga ?? 0, so: s.so ?? 0, sv: s.sa ? (s.sa - s.ga) / s.sa : null, gaa: s.gp ? s.ga / s.gp : null };
  }
  const pts = (s.g ?? 0) + (s.a ?? 0);
  return { gp: s.gp ?? 0, g: s.g ?? 0, a: s.a ?? 0, pts, sog: s.sog ?? 0, pim: s.pim ?? 0, hit: s.hit ?? 0, blk: s.blk ?? 0, ppg: s.gp ? pts / s.gp : null, shp: s.sog ? (s.g ?? 0) / s.sog : null };
}
const ovr = (p) => p.ovr ?? E.playerOvr(p);
const n0 = (v) => String(v);
const f3 = (v) => (v == null ? '–' : v.toFixed(3).replace(/^0/, ''));
const f2 = (v) => (v == null ? '–' : v.toFixed(2));
const pct = (v) => (v == null ? '–' : (v * 100).toFixed(1));

// Columns: { k, label, group, get(line, p), fmt, title, key (always bold),
// low (lower is better) }.
const SKATER_COLS = [
  { k: 'gp', label: 'GP', group: '', get: (l) => l.gp, fmt: n0, title: 'Games played' },
  { k: 'g', label: 'G', group: 'Scoring', get: (l) => l.g, fmt: n0, title: 'Goals' },
  { k: 'a', label: 'A', group: 'Scoring', get: (l) => l.a, fmt: n0, title: 'Assists' },
  { k: 'pts', label: 'P', group: 'Scoring', get: (l) => l.pts, fmt: n0, title: 'Points', key: true },
  { k: 'ppg', label: 'P/GP', group: 'Scoring', get: (l) => l.ppg, fmt: f2, title: 'Points per game' },
  { k: 'sog', label: 'SOG', group: 'Shooting', get: (l) => l.sog, fmt: n0, title: 'Shots on goal' },
  { k: 'shp', label: 'SH%', group: 'Shooting', get: (l) => l.shp, fmt: pct, title: 'Shooting percentage' },
  { k: 'hit', label: 'HIT', group: 'Physical', get: (l) => l.hit, fmt: n0, title: 'Hits' },
  { k: 'blk', label: 'BLK', group: 'Physical', get: (l) => l.blk, fmt: n0, title: 'Blocked shots' },
  { k: 'pim', label: 'PIM', group: '', get: (l) => l.pim, fmt: n0, title: 'Penalty minutes' },
  { k: 'ovr', label: 'OVR', group: '', get: (l, p) => ovr(p), fmt: n0, title: 'Overall rating' },
];
const GOALIE_COLS = [
  { k: 'gp', label: 'GP', group: '', get: (l) => l.gp, fmt: n0, title: 'Games played' },
  { k: 'w', label: 'W', group: 'Record', get: (l) => l.w, fmt: n0, title: 'Wins', key: true },
  { k: 'l', label: 'L', group: 'Record', get: (l) => l.l, fmt: n0, title: 'Losses' },
  { k: 'otl', label: 'OTL', group: 'Record', get: (l) => l.otl, fmt: n0, title: 'Overtime losses' },
  { k: 'sa', label: 'SA', group: 'Shots', get: (l) => l.sa, fmt: n0, title: 'Shots against' },
  { k: 'ga', label: 'GA', group: 'Shots', get: (l) => l.ga, fmt: n0, title: 'Goals against' },
  { k: 'sv', label: 'SV%', group: 'Shots', get: (l) => l.sv, fmt: f3, title: 'Save percentage', key: true },
  { k: 'gaa', label: 'GAA', group: '', get: (l) => l.gaa, fmt: f2, title: 'Goals-against average', low: true },
  { k: 'so', label: 'SO', group: '', get: (l) => l.so, fmt: n0, title: 'Shutouts' },
  { k: 'ovr', label: 'OVR', group: '', get: (l, p) => ovr(p), fmt: n0, title: 'Overall rating' },
];
// Consecutive columns sharing a group, for the header's group row.
const groupsOf = (cols) => cols.reduce((out, c) => {
  const last = out.at(-1);
  if (last && last.name === c.group) last.span++;
  else out.push({ name: c.group, span: 1 });
  return out;
}, []);
const MEDAL = ['bg-amber-400 text-[#1a1406]', 'bg-slate-300 text-[#0f172a]', 'bg-orange-400/90 text-[#1a0f06]'];
const RATES = new Set(['sv', 'gaa', 'ppg', 'shp']);

// A team's totals, when the table is filtered to one club.
function TeamStrip({ lg, ab, k }) {
  const t = lg.teams[ab];
  const r = lg.rec[ab];
  const gp = E.gpOf(r);
  const cell = (label, v) => (
    <div className="leading-tight">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">{label}</div>
      <div className="font-mono text-[15px] font-semibold text-white">{v}</div>
    </div>
  );
  return (
    <div className="relative flex flex-wrap items-center gap-x-8 gap-y-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] px-5 py-4">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: t.accent }} />
      <div className="flex items-center gap-3">
        <TeamLogo ab={ab} className="h-11 w-11" />
        <div>
          <div className="text-[16px] font-semibold text-white">{t.name}</div>
          <div className="text-[11.5px] text-white/55">{k === 's' ? 'Regular season' : 'Playoffs'}</div>
        </div>
      </div>
      {k === 's' && (
        <>
          {cell('Record', E.recStr(lg, ab))}
          {cell('Points', E.pts(r))}
          {cell('GF / game', gp ? (r.gf / gp).toFixed(2) : '–')}
          {cell('GA / game', gp ? (r.ga / gp).toFixed(2) : '–')}
          {cell('Power play', r.ppo ? `${((r.ppg / r.ppo) * 100).toFixed(1)}%` : '–')}
          {cell('Penalty kill', r.pkt ? `${((1 - r.pkga / r.pkt) * 100).toFixed(1)}%` : '–')}
        </>
      )}
    </div>
  );
}

export default function LeadersView({ lg, view, setView, onProfile }) {
  const k = view;
  const [team, setTeam] = useState('');
  const [pos, setPos] = useState('sk');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ sk: 'pts', G: 'sv' });
  const [desc, setDesc] = useState(true);
  const [regulars, setRegulars] = useState(false);
  const [all, setAll] = useState(false);

  const goalies = pos === 'G';
  const cols = goalies ? GOALIE_COLS : SKATER_COLS;
  const sortKey = sort[goalies ? 'G' : 'sk'];
  const col = cols.find((c) => c.k === sortKey) ?? cols[0];
  const teams = Object.keys(lg.teams).sort((a, b) => lg.teams[a].name.localeCompare(lg.teams[b].name));
  const needle = q.trim().toLowerCase();
  const pool = Object.values(lg.players).filter((p) => lg.teams[p.t] && inPos(p, pos) && (!team || p.t === team));
  // "Regulars": a third of the most games anyone in the pool has played.
  const maxGp = Math.max(1, ...pool.map((p) => line(p, k).gp));
  const minGp = Math.max(1, Math.floor(maxGp * (goalies ? 0.3 : 0.33)));
  // Rates rank regulars only, so a hot two-game start can't top SV% or P/GP.
  const rate = RATES.has(col.k);
  const val = (p) => {
    const l = line(p, k);
    if (rate && l.gp < minGp) return null;
    return col.get(l, p);
  };
  const list = pool
    .filter((p) => (!needle || p.n.toLowerCase().includes(needle)) && (!regulars || line(p, k).gp >= minGp))
    .sort((x, y) => {
      const a = val(x), b = val(y);
      if (a == null && b == null) return ovr(y) - ovr(x);
      if (a == null) return 1;
      if (b == null) return -1;
      return (desc !== !!col.low ? b - a : a - b) || ovr(y) - ovr(x);
    });
  const shown = all ? list : list.slice(0, PAGE);
  const choose = (c) => {
    if (c === sortKey) setDesc((v) => !v);
    else { setSort((s) => ({ ...s, [goalies ? 'G' : 'sk']: c })); setDesc(true); }
    setAll(false);
  };
  const reset = (fn) => (v) => { fn(v); setAll(false); };
  const medals = desc && !needle;
  const groups = groupsOf(cols);
  const fixedCols = team ? 2 : 3; // rank, player (, team)
  const rowCell = 'border-b border-white/[0.04] transition-colors group-hover:bg-white/[0.04]';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-white">{team ? `${lg.teams[team].name} stats` : 'League stats'}</h1>
          <p className="text-[12.5px] text-white/50">{E.seasonLabelOf(lg.season)} · simulated stats · click a column to sort</p>
        </div>
        <Segmented label="Stat period" value={view} onChange={reset(setView)} options={[['s', 'Regular season'], ['ps', 'Playoffs']]} />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
        <select value={team} onChange={(e) => { setTeam(e.target.value); setAll(false); }} aria-label="Team" className="rounded-lg border border-white/10 bg-[#0f141c] px-3 py-1.5 text-[12.5px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60">
          <option value="">All teams</option>
          <option value={lg.user}>{lg.teams[lg.user].name} (your team)</option>
          <option disabled>──────────</option>
          {teams.map((ab) => <option key={ab} value={ab}>{lg.teams[ab].name}</option>)}
        </select>
        <Segmented label="Position" value={pos} onChange={reset(setPos)} options={POS} />
        <label className="relative flex min-w-[180px] flex-1 items-center sm:max-w-[260px]">
          <MagnifyingGlassIcon size={14} className="pointer-events-none absolute left-3 text-white/45" />
          <span className="sr-only">Search players</span>
          <input value={q} onChange={(e) => { setQ(e.target.value); setAll(false); }} placeholder="Search players" className="w-full rounded-full border border-white/10 bg-[#0f141c] py-1.5 pl-8 pr-3 text-[12.5px] text-white outline-none placeholder:text-white/35 focus-visible:ring-2 focus-visible:ring-blue-500/60" />
        </label>
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 px-1 text-[12px] text-white/65">
          <input type="checkbox" className="accent-blue-500" checked={regulars} onChange={(e) => { setRegulars(e.target.checked); setAll(false); }} />
          Regulars only <span className="text-white/40">(min {minGp} GP)</span>
        </label>
      </div>

      {team && <TeamStrip lg={lg} ab={team} k={k} />}

      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f16]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[12px] text-white/55">
          <span><span className="font-semibold text-white">{list.length}</span> {goalies ? 'goalies' : 'skaters'} · sorted by <span className="text-blue-200">{col.title.toLowerCase()}</span>{rate ? ` (min ${minGp} GP to rank)` : ''}</span>
          {!team && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500/60" /> Your players</span>}
        </div>
        {/* Scrolls inside, so the header stays in view. */}
        <div className="max-h-[72vh] overflow-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[13px]">
            <thead className="sticky top-0 z-10 bg-[#111723]">
              <tr>
                <th colSpan={fixedCols} />
                {groups.map((g, i) => (
                  <th key={i} colSpan={g.span} className={`px-3 pt-2 text-center text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/35 ${g.name ? 'border-l border-white/[0.06]' : ''}`}>
                    {g.name && <span className="block border-b border-white/[0.08] pb-1">{g.name}</span>}
                  </th>
                ))}
              </tr>
              <tr className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                <th className="w-12 border-b border-white/[0.08] px-3 py-2 text-right text-white/45">#</th>
                <th className="border-b border-white/[0.08] px-3 py-2 text-left text-white/45">Player</th>
                {!team && <th className="border-b border-white/[0.08] px-3 py-2 text-left text-white/45">Team</th>}
                {cols.map((c, i) => {
                  const on = c.k === sortKey;
                  const edge = c.group && c.group !== cols[i - 1]?.group;
                  return (
                    <th key={c.k} aria-sort={on ? (desc ? 'descending' : 'ascending') : 'none'} className={`border-b border-white/[0.08] px-1 py-1 text-right ${on ? 'bg-blue-500/[0.12]' : ''} ${edge ? 'border-l border-l-white/[0.06]' : ''}`}>
                      <button type="button" onClick={() => choose(c.k)} title={`Sort by ${c.title.toLowerCase()}`} className={`inline-flex w-full items-center justify-end gap-0.5 rounded px-2 py-1 uppercase outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'text-blue-200' : 'text-white/55 hover:bg-white/[0.05] hover:text-white'}`}>
                        {c.label}
                        {on ? (desc !== !!c.low ? <CaretDownIcon size={10} weight="bold" /> : <CaretUpIcon size={10} weight="bold" />) : <span className="inline-block w-[10px]" />}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => {
                const l = line(p, k);
                const mine = p.t === lg.user && !team;
                const rank = i + 1;
                const tint = mine ? 'bg-blue-500/[0.06]' : '';
                return (
                  <tr key={p.id} className="group">
                    <td className={`${rowCell} ${tint} px-3 py-2 text-right ${mine ? 'shadow-[inset_3px_0_0_rgba(59,130,246,0.8)]' : ''}`}>
                      {medals && val(p) != null && rank <= 3
                        ? <span className={`inline-grid h-6 w-6 place-items-center rounded-full font-mono text-[11px] font-bold ${MEDAL[rank - 1]}`}>{rank}</span>
                        : <span className="font-mono text-[12px] text-white/40">{rank}</span>}
                    </td>
                    <td className={`${rowCell} ${tint} max-w-[260px] px-3 py-2`}>
                      <button type="button" onClick={() => onProfile?.(p.id)} className="flex min-w-0 max-w-full items-center gap-2.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60">
                        <Headshot src={p.head} seed={p.id} className="h-8 w-8 shrink-0" />
                        <span className="min-w-0">
                          <span className={`block truncate font-medium hover:underline ${mine ? 'text-blue-100' : 'text-white'}`}>{p.n}</span>
                          <span className="block text-[11px] text-white/45">{posOf(p)} · {p.age ?? '–'}</span>
                        </span>
                      </button>
                    </td>
                    {!team && (
                      <td className={`${rowCell} ${tint} px-3 py-2`}>
                        <span className="flex items-center gap-2 font-mono text-[12px] text-white/70"><TeamLogo ab={p.t} className="h-5 w-5 shrink-0" />{p.t}</span>
                      </td>
                    )}
                    {cols.map((c, j) => {
                      const v = c.get(l, p);
                      const on = c.k === sortKey;
                      const edge = c.group && c.group !== cols[j - 1]?.group;
                      const tone = on ? 'bg-blue-500/[0.08] font-semibold text-white' : c.key ? `${tint} font-semibold text-white/90` : v === 0 || v == null ? `${tint} text-white/30` : `${tint} text-white/75`;
                      return (
                        <td key={c.k} className={`${rowCell} ${tone} px-3 py-2 text-right font-mono tabular-nums ${edge ? 'border-l border-l-white/[0.05]' : ''}`}>
                          {c.fmt(v)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={cols.length + fixedCols} className="px-3 py-10 text-center text-white/50">Nobody matches.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5 text-[11.5px] text-white/45">
          <span>{cols.map((c) => `${c.label} ${c.title.toLowerCase()}`).join(' · ')}</span>
          {list.length > PAGE && (
            <button type="button" onClick={() => setAll((v) => !v)} className="rounded font-medium text-blue-300 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
              {all ? `Show the top ${PAGE}` : `Show all ${list.length}`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
