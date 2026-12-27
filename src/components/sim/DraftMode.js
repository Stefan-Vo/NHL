'use client';

// The Draft tab outside Draft Day: its own full-screen mode, like Facilities,
// built around next summer's class.
//
//   Big board      the consensus board with your scouts' read beside it:
//                  search and filters, tier dividers, your projected picks
//                  marked where they fall, and the selected prospect in
//                  detail (scouting report, rating ranges, character)
//   Mock draft     two rounds in today's order, the board dropped in
//   Your picks     where each lands, lottery odds, who's in range
//   History        past first rounds, and everyone your club has drafted
//
// Draft Day itself (the offseason's draft phase) is DraftDay.js. Your
// prospects live on the Roster & Cap page.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SignOutIcon, StarIcon, ListNumbersIcon, ShuffleIcon, TicketIcon, ClockCounterClockwiseIcon, MagnifyingGlassIcon, UserIcon, ChatsCircleIcon, BinocularsIcon } from '@phosphor-icons/react';
import * as GM from '@/lib/sim/gm';
import * as E from '@/lib/sim/engine';
import * as ST from '@/lib/sim/staff';
import { potentialTier, likelihoodTier, currentTier, POTENTIAL_TIERS } from '@/lib/sim/potential';
import { scoutingReport } from '@/lib/sim/reports';
import * as OFF from '@/lib/sim/offseason';
import { btn, Panel, Segmented, TeamLogo, Headshot, posOf } from './ui';
import { TIER_COLOR, PotentialBadge, ovrOf } from './gmUi';
import { CharacterGrid } from './OffseasonHub';

const VIEWS = [['board', 'Big board', ListNumbersIcon], ['mock', 'Mock draft', ShuffleIcon], ['picks', 'Your picks', TicketIcon], ['history', 'History', ClockCounterClockwiseIcon]];
const GROUPS = [['all', 'All'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const inGroup = (p, g) => g === 'all' || (g === 'G' ? p.pos === 'G' : g === 'D' ? p.pos === 'D' : p.pos !== 'G' && p.pos !== 'D');
const PAGE = 60;

// ---------------------------------------------------------------------------
// Shared reads
// ---------------------------------------------------------------------------

// The draft order if the season ended today: worst points percentage first.
// The bottom 16 are the lottery clubs (the real order also depends on who
// makes the playoffs and on the lottery draws; this is the rough picture).
function orderToday(lg) {
  const pct = (ab) => { const r = lg.rec[ab]; const gp = E.gpOf(r); return gp ? E.pts(r) / (gp * 2) : 0.5; };
  return Object.keys(lg.teams).sort((a, b) => pct(a) - pct(b) || E.pts(lg.rec[a]) - E.pts(lg.rec[b]) || a.localeCompare(b));
}
// The consensus board, best first.
const boardOf = (lg, cls) => (cls ? cls.pool.filter((id) => lg.players[id]).sort((a, b) => (cls.rank[a] ?? 999) - (cls.rank[b] ?? 999)) : []);
// Your picks in next summer's draft, with their overall number today.
function myPicks(lg, order, y) {
  return GM.picksOf(lg, lg.user).filter((pk) => pk.y === y).map((pk) => ({ pk, n: (pk.r - 1) * 32 + order.indexOf(pk.o) + 1 })).sort((a, b) => a.n - b.n);
}
// Your scouts' read, falling back to the consensus.
const readOf = (p) => p.sv ?? { pot: p.pot, lik: p.lik };
const tierIdx = (t) => POTENTIAL_TIERS.indexOf(t);

function KnownBar({ kn, wide = false }) {
  const v = Math.round((kn ?? 0) * 100);
  return (
    <span className="inline-flex items-center gap-1.5" title={ST.knowLabel(kn)}>
      <span className={`inline-block h-1.5 overflow-hidden rounded-full bg-white/[0.08] ${wide ? 'w-28' : 'w-12'}`}><span className="block h-full rounded-full bg-emerald-400" style={{ width: `${v}%` }} /></span>
      <span className="font-mono text-[10.5px] text-white/55">{v}</span>
    </span>
  );
}

function Badges({ p }) {
  return (
    <>
      {p.sv?.raw && <span className="rounded border border-amber-300/40 bg-amber-300/10 px-1 text-[9.5px] font-semibold uppercase text-amber-200">Boom/bust</span>}
      {p.sv?.gem && <span className="rounded border border-emerald-300/40 bg-emerald-300/10 px-1 text-[9.5px] font-semibold uppercase text-emerald-200">Gem</span>}
      {GM.traitsKnown(p).flag && p.tr?.flag && <span className="rounded border border-rose-400/40 bg-rose-400/10 px-1 text-[9.5px] font-semibold uppercase text-rose-200">Red flag</span>}
    </>
  );
}

function WatchButton({ lg, act, cls, id, size = 16 }) {
  const on = cls.watch.includes(id);
  const p = lg.players[id];
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); act((l) => GM.toggleNextWatch(l, id)); }}
      aria-pressed={on}
      aria-label={on ? `Remove ${p.n} from your watch list` : `Add ${p.n} to your watch list`}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/45 outline-none transition-colors hover:bg-white/[0.06] hover:text-amber-200 focus-visible:ring-2 focus-visible:ring-blue-500/60"
    >
      <StarIcon size={size} weight={on ? 'fill' : 'regular'} className={on ? 'text-amber-300' : ''} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Big board
// ---------------------------------------------------------------------------

// A rating as your staff knows it: a band that narrows as knowledge grows.
function RangeBar({ label, value, range }) {
  const at = (v) => Math.max(2, Math.min(100, ((v - 40) / 55) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="text-white/70">{label}</span>
        <span className="font-mono font-semibold text-white">{range ? `${range[0]}–${range[1]}` : value}</span>
      </div>
      <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        {range
          ? <div className="absolute inset-y-0 rounded-full bg-blue-400/70" style={{ left: `${at(range[0])}%`, width: `${Math.max(2, at(range[1]) - at(range[0]))}%` }} />
          : <div className="h-full rounded-full bg-blue-500" style={{ width: `${at(value)}%` }} />}
      </div>
    </div>
  );
}

// The selected prospect, in full.
function ProspectDetail({ lg, act, cls, id, onProfile, setMsg }) {
  const p = lg.players[id];
  if (!p) return null;
  const r = scoutingReport(lg, p);
  const read = readOf(p);
  const pot = potentialTier({ pos: p.pos, pot: read.pot });
  const cons = potentialTier(p);
  const lik = likelihoodTier(read.lik);
  const now = ST.knownRange(p, ovrOf(p), 'ovr');
  const cover = ST.coverOf(lg, lg.user, p);
  const ivOpen = GM.interviewOpen(lg);
  const ivLeft = GM.IV_SLOTS - (cls.iv?.length ?? 0);
  const keys = p.pos === 'G' ? [] : ['sht', 'ply', 'skt', 'dfn', 'iq', 'phy', ...(p.pos === 'C' ? ['fo'] : [])];
  const stat = (label, value, cls2 = 'text-white') => (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">{label}</div>
      <div className={`mt-0.5 text-[14px] font-semibold ${cls2}`}>{value}</div>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <Headshot src={p.head} seed={p.id} className="h-20 w-20" />
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">#{cls.rank[p.id]} on the board</div>
          <h2 className="truncate text-[20px] font-bold text-white">{p.n}</h2>
          <div className="text-[12.5px] text-white/65">{posOf(p)} · {p.age} · {p.club ?? '–'}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span className="rounded bg-white/[0.06] px-1.5 text-white/70">{ST.REGIONS[ST.regionOf(p)]}</span>
            {cover ? <span className="text-emerald-200/85">Scouted by {cover.n}</span> : <span className="text-white/45">No scout in the region</span>}
            <Badges p={p} />
          </div>
        </div>
        <WatchButton lg={lg} act={act} cls={cls} id={p.id} size={20} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        {stat('Your read', <>{pot}{pot !== cons && <span className="ml-1.5 text-[11px] font-normal text-white/45">board: {cons}</span>}</>, TIER_COLOR[pot] ?? 'text-white')}
        {stat('Likelihood', lik)}
        {stat('Now', now ? `${now[0]}–${now[1]}` : ovrOf(p))}
        {stat('Known', <span className="flex items-center gap-2"><KnownBar kn={p.kn} wide /><span className="text-[11px] font-normal text-white/55">{ST.knowLabel(p.kn)}</span></span>)}
      </div>

      <section>
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/50">Ratings as your staff sees them</h3>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {p.pos === 'G'
            ? <RangeBar label="Goaltending" value={ovrOf(p)} range={now} />
            : keys.map((k) => <RangeBar key={k} label={E.ATTR_LABELS[k]} value={p.at?.[k]} range={ST.knownRange(p, p.at?.[k], k)} />)}
        </div>
      </section>

      <section className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] leading-relaxed text-white/80">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[14px] font-semibold text-white">{r.archetype}</span>
          <span className="text-[11px] text-white/50">{r.author} · {r.confidence}</span>
        </div>
        {r.thin && <p className="text-white/55">Only a few viewings so far: a first impression.</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-[10.5px] uppercase tracking-[0.08em] text-emerald-300/80">Strengths</div>
            <ul className="mt-1 list-disc pl-4">{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div>
            <div className="text-[10.5px] uppercase tracking-[0.08em] text-rose-300/80">Concerns</div>
            <ul className="mt-1 list-disc pl-4">{r.weaknesses.length ? r.weaknesses.map((x) => <li key={x}>{x}</li>) : <li>Nothing that stands out</li>}</ul>
          </div>
        </div>
        <div className="mt-2">
          <span className="text-white/55">Plays like: </span>
          {r.comps.length ? r.comps.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<button type="button" onClick={() => onProfile?.(c.id)} className="rounded text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{c.n}</button> <span className="text-white/45">({c.t})</span></span>) : <span className="text-white/50">not enough viewings to compare</span>}
        </div>
      </section>

      <section className="flex flex-col gap-2 text-[12.5px]">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/50">Character</h3>
        <CharacterGrid p={p} />
        {p.iv ? <p className="text-emerald-200/85">Interviewed at the Draft Combine. Ask more in the offseason boardroom.</p>
          : ivOpen ? (
            <button type="button" disabled={ivLeft <= 0} className={`${btn.ghost} self-start`} onClick={() => { const err = act((l) => OFF.quickInterview(l, p.id)); setMsg(err ? { kind: 'error', text: err } : null); }}>
              <ChatsCircleIcon size={15} /> Interview him ({ivLeft} left)
            </button>
          ) : <p className="text-white/45">Draft Combine interviews open when the regular season ends.</p>}
      </section>

      <button type="button" className={`${btn.ghost} self-start`} onClick={() => onProfile?.(p.id)}><UserIcon size={15} /> Full profile</button>
    </div>
  );
}

function BigBoard({ lg, act, cls, order, selected, onSelect, onProfile, setMsg }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [region, setRegion] = useState('all');
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('rank');
  const [all, setAll] = useState(false);
  const P = lg.players;
  const mine = myPicks(lg, order, cls.y);
  const ivOpen = GM.interviewOpen(lg);
  const nearMine = (id) => mine.some((m) => Math.abs((cls.rank[id] ?? 999) - m.n) <= 6);
  const needle = q.trim().toLowerCase();
  const list = boardOf(lg, cls)
    .filter((id) => {
      const p = P[id];
      if (needle && !p.n.toLowerCase().includes(needle) && !(p.club ?? '').toLowerCase().includes(needle)) return false;
      if (!inGroup(p, group)) return false;
      if (region !== 'all' && ST.regionOf(p) !== region) return false;
      if (show === 'watch' && !cls.watch.includes(id)) return false;
      if (show === 'range' && !nearMine(id)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === 'read') return tierIdx(potentialTier({ pos: P[b].pos, pot: readOf(P[b]).pot })) - tierIdx(potentialTier({ pos: P[a].pos, pot: readOf(P[a]).pot })) || (readOf(P[b]).lik ?? 0) - (readOf(P[a]).lik ?? 0) || cls.rank[a] - cls.rank[b];
      if (sort === 'known') return (P[b].kn ?? 0) - (P[a].kn ?? 0) || cls.rank[a] - cls.rank[b];
      return cls.rank[a] - cls.rank[b];
    });
  const shown = all ? list : list.slice(0, PAGE);
  const regionOptions = [['all', 'All regions'], ...ST.REGION_ORDER.map((r) => [r, ST.REGIONS[r]])];
  const th = 'px-2 pb-2 text-left text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/55';

  // Rows, with tier dividers and your picks marked in board order.
  const rows = [];
  let prevTier = null, prevRank = 0;
  for (const id of shown) {
    const p = P[id];
    const rank = cls.rank[id];
    if (sort === 'rank') {
      for (const m of mine) if (m.n > prevRank && m.n <= rank) rows.push({ kind: 'pick', key: `pick-${m.pk.id}`, m });
      const tier = potentialTier(p);
      if (tier !== prevTier) rows.push({ kind: 'tier', key: `tier-${rank}`, tier });
      prevTier = tier; prevRank = rank;
    }
    rows.push({ kind: 'p', key: id, id });
  }
  const cols = ivOpen ? 8 : 7;

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_440px]">
      <Panel className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="relative flex min-w-[200px] flex-1 items-center sm:max-w-xs">
            <MagnifyingGlassIcon size={14} className="pointer-events-none absolute left-3 text-white/45" />
            <span className="sr-only">Search the board</span>
            <input value={q} onChange={(e) => { setQ(e.target.value); setAll(false); }} placeholder="Search name or club" className="w-full rounded-full border border-white/10 bg-[#0f141c] py-1.5 pl-8 pr-3 text-[12.5px] text-white outline-none placeholder:text-white/35 focus-visible:ring-2 focus-visible:ring-blue-500/60" />
          </label>
          <Segmented label="Position" value={group} onChange={(v) => { setGroup(v); setAll(false); }} options={GROUPS} />
          <select value={region} onChange={(e) => { setRegion(e.target.value); setAll(false); }} aria-label="Region" className="rounded-lg border border-white/10 bg-[#0f141c] px-2.5 py-1.5 text-[12.5px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60">
            {regionOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented label="Show" value={show} onChange={(v) => { setShow(v); setAll(false); }} options={[['all', 'Whole class'], ['watch', `Watch list (${cls.watch.length})`], ['range', 'Near your picks']]} />
          <Segmented label="Sort" value={sort} onChange={setSort} options={[['rank', 'Board rank'], ['read', 'Your read'], ['known', 'Best known']]} />
        </div>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[760px] text-[12.5px]">
            <thead>
              <tr>
                <th className={`${th} w-10 text-right`}>#</th>
                <th className={th}>Prospect</th>
                <th className={th}>Region</th>
                <th className={th}>Now</th>
                <th className={th}>Known</th>
                <th className={th}>Your read</th>
                {ivOpen && <th className={th}>Interview</th>}
                <th className={th}><span className="sr-only">Watch</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                if (r.kind === 'tier') return (
                  <tr key={r.key}><td colSpan={cols} className="px-2 pb-1 pt-4"><span className={`text-[10.5px] font-bold uppercase tracking-[0.16em] ${TIER_COLOR[r.tier] ?? 'text-white/60'}`}>{r.tier} tier</span><span className="ml-2 inline-block h-px w-24 bg-white/10 align-middle" /></td></tr>
                );
                if (r.kind === 'pick') return (
                  <tr key={r.key}>
                    <td colSpan={cols} className="px-2 py-1">
                      <div className="flex items-center gap-2 rounded-lg border border-dashed border-blue-400/50 bg-blue-500/[0.08] px-3 py-1.5 text-[12px] text-blue-100">
                        <TeamLogo ab={r.m.pk.o} className="h-5 w-5" />
                        <span className="font-semibold">Your pick · #{r.m.n} overall</span>
                        <span className="text-blue-100/60">{GM.pickLabel(lg, r.m.pk)} · if the season ended today</span>
                      </div>
                    </td>
                  </tr>
                );
                const p = P[r.id];
                const read = readOf(p);
                const pot = potentialTier({ pos: p.pos, pot: read.pot });
                const cur = currentTier(ST.seenOvr(p, ovrOf(p)).as);
                const now = ST.knownRange(p, ovrOf(p), 'ovr');
                const cover = ST.coverOf(lg, lg.user, p);
                const sel = selected === r.id;
                return (
                  <tr key={r.key} onClick={() => onSelect(r.id)} className={`cursor-pointer border-t border-white/[0.05] transition-colors ${sel ? 'bg-blue-500/[0.12]' : 'hover:bg-white/[0.03]'}`}>
                    <td className="px-2 py-2 text-right font-mono text-white/60">{cls.rank[r.id]}</td>
                    <td className="px-2 py-2">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(r.id); }} aria-pressed={sel} className="flex min-w-0 items-center gap-2.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60">
                        <Headshot src={p.head} seed={p.id} className="h-8 w-8" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5"><span className="truncate font-medium text-white">{p.n}</span><Badges p={p} /></span>
                          <span className="block truncate text-[11px] text-white/50">{posOf(p)} · {p.age} · {p.club ?? '–'}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-2 py-2">
                      <span className="block text-white/75">{ST.REGION_SHORT[ST.regionOf(p)]}</span>
                      <span className={`block text-[10.5px] ${cover ? 'text-emerald-200/80' : 'text-white/40'}`}>{cover ? lastName(cover.n) : 'No scout'}</span>
                    </td>
                    <td className="px-2 py-2">
                      <span className="font-mono text-white">{now ? `${now[0]}–${now[1]}` : ovrOf(p)}</span>
                      <span className={`block text-[10.5px] ${TIER_COLOR[cur]}`}>{cur}</span>
                    </td>
                    <td className="px-2 py-2"><KnownBar kn={p.kn} /></td>
                    <td className="px-2 py-2">
                      <span className={`font-semibold ${TIER_COLOR[pot] ?? 'text-white'}`}>{pot}</span>
                      <span className="block text-[10.5px] text-white/50">{likelihoodTier(read.lik)}</span>
                    </td>
                    {ivOpen && (
                      <td className="px-2 py-2">
                        {p.iv ? <span className="text-[11.5px] text-emerald-200">Done</span>
                          : <button type="button" onClick={(e) => { e.stopPropagation(); const err = act((l) => OFF.quickInterview(l, p.id)); setMsg(err ? { kind: 'error', text: err } : null); }} className="rounded-full border border-white/15 px-2.5 py-1 text-[11.5px] text-white/80 outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-blue-500/60">Interview</button>}
                      </td>
                    )}
                    <td className="px-2 py-2 text-right"><WatchButton lg={lg} act={act} cls={cls} id={r.id} /></td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={cols} className="px-2 py-8 text-center text-[12.5px] text-white/55">{show === 'watch' ? 'Nobody on your watch list yet. Star prospects to follow them to Draft Day.' : 'No prospects match.'}</td></tr>}
            </tbody>
          </table>
        </div>
        {list.length > PAGE && (
          <button type="button" onClick={() => setAll((v) => !v)} className="mt-3 rounded text-[12.5px] text-blue-300 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
            {all ? `Show the top ${PAGE}` : `Show all ${list.length}`}
          </button>
        )}
        <p className="mt-4 max-w-4xl text-[12px] leading-relaxed text-white/50">
          Ranked by the consensus board; tiers are the board&apos;s ceiling. <span className="text-white/70">Your read</span> is your scouts&apos; early look, and
          ratings show as ranges until your staff knows him well (<span className="text-white/70">Known</span>), which grows where your scouts work and at
          events. The final read is made when the class is announced for the draft. Star prospects to follow them to Draft Day.
        </p>
      </Panel>

      <aside className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#0b1018]/90 p-5 xl:sticky xl:top-[84px] xl:max-h-[calc(100dvh-100px)] xl:overflow-y-auto [scrollbar-width:thin]">
        {selected ? <ProspectDetail lg={lg} act={act} cls={cls} id={selected} onProfile={onProfile} setMsg={setMsg} />
          : <p className="text-[13px] text-white/55">Pick a prospect on the board to see him in full.</p>}
      </aside>
    </div>
  );
}
const lastName = (n) => n.split(' ').slice(-1)[0];

// ---------------------------------------------------------------------------
// Mock draft, your picks, history
// ---------------------------------------------------------------------------

function MockDraft({ lg, cls, order, onPick }) {
  const [round, setRound] = useState(1);
  const P = lg.players;
  const top = boardOf(lg, cls);
  const ownerOf = (o, r) => lg.fo.picks.find((pk) => pk.y === cls.y && pk.r === r && pk.o === o)?.ow ?? o;
  const rows = order.map((o, i) => { const n = (round - 1) * 32 + i + 1; return { n, o, ow: ownerOf(o, round), pid: top[n - 1] }; }).filter((r) => r.pid);
  return (
    <Panel title={`Mock draft · ${cls.y}`} aside={<Segmented label="Round" value={round} onChange={setRound} options={[[1, 'Round 1'], [2, 'Round 2']]} />}>
      <p className="-mt-1 mb-4 text-[12.5px] text-white/55">Today&apos;s order (worst record first) with the consensus board dropped in. No lottery, no team needs: a picture of where the talent sits. Click a prospect to see him on the big board.</p>
      <ol className="grid gap-x-5 gap-y-1.5 text-[12.5px] sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((r) => {
          const p = P[r.pid];
          const me = r.ow === lg.user;
          const pot = potentialTier({ pos: p.pos, pot: readOf(p).pot });
          return (
            <li key={r.n}>
              <button type="button" onClick={() => onPick(r.pid)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-blue-500/60 ${me ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-500/40' : ''}`}>
                <span className="w-7 shrink-0 font-mono text-white/55">{r.n}</span>
                <TeamLogo ab={r.ow} className="h-6 w-6 shrink-0" />
                <Headshot src={p.head} seed={p.id} className="h-7 w-7" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1"><span className="truncate text-white">{p.n}</span>{cls.watch.includes(r.pid) && <StarIcon size={11} weight="fill" className="shrink-0 text-amber-300" />}</span>
                  <span className="block truncate text-[10.5px] text-white/50">{posOf(p)} · {ST.REGION_SHORT[ST.regionOf(p)]} · <span className={TIER_COLOR[pot]}>{pot}</span>{r.ow !== r.o ? ` · via ${r.o}` : ''}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function PicksView({ lg, cls, order, onPick, onTrades }) {
  const P = lg.players;
  const picks = GM.picksOf(lg, lg.user);
  const top = boardOf(lg, cls);
  const years = [...new Set(picks.map((pk) => pk.y))];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Your picks" aside="If the season ended today">
        {picks.length ? (
          <div className="flex flex-col gap-5">
            {years.map((y) => (
              <div key={y}>
                <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">{y} draft</div>
                <ul className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
                  {picks.filter((pk) => pk.y === y).map((pk) => {
                    const projected = y === cls?.y;
                    const slot = order.indexOf(pk.o) + 1;
                    const n = (pk.r - 1) * 32 + slot;
                    const lottery = projected && pk.r === 1 && slot <= 16 ? GM.LOTTERY[slot - 1] : null;
                    const range = projected ? top.slice(Math.max(0, n - 3), n + 2) : [];
                    return (
                      <li key={pk.id} className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                        <div className="flex items-center gap-2.5">
                          <TeamLogo ab={pk.o} className="h-8 w-8" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13.5px] font-semibold text-white">{GM.pickLabel(lg, pk)}</div>
                            <div className="text-[11px] text-white/50">{pk.o === lg.user ? 'Your own pick' : `Acquired from ${lg.teams[pk.o]?.name ?? pk.o}`}</div>
                          </div>
                          {projected ? <span className="font-mono text-[18px] font-semibold text-white">#{n}</span> : <span className="text-[11px] text-white/45">Too early</span>}
                        </div>
                        {lottery != null && <div className="mt-2 inline-block rounded border border-amber-300/30 bg-amber-300/10 px-1.5 text-[11px] text-amber-100">Lottery · {lottery}% to win a draw</div>}
                        {range.length > 0 && (
                          <div className="mt-2">
                            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white/40">On the board around there</div>
                            <ul className="flex flex-col gap-0.5">
                              {range.map((id) => {
                                const p = P[id];
                                return (
                                  <li key={id}>
                                    <button type="button" onClick={() => onPick(id)} className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-[12px] outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                                      <span className="w-7 font-mono text-white/45">#{cls.rank[id]}</span>
                                      <span className="min-w-0 flex-1 truncate text-white/85">{p.n}</span>
                                      <span className="text-[10.5px] text-white/45">{posOf(p)}</span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : <p className="text-[12.5px] text-white/55">You&apos;ve traded away all your picks in the next two drafts.</p>}
      </Panel>
      <Panel title="How the draft works">
        <ul className="flex flex-col gap-2 text-[12.5px] leading-relaxed text-white/70">
          <li>{GM.DRAFT_ROUNDS} rounds, run after the Cup is won. Worst record picks first; playoff clubs follow by how far they went.</li>
          <li>The 16 clubs that miss the playoffs are in a two-draw lottery. A winner can jump up to 10 places.</li>
          <li>Your scouts take their final read when the class is announced. The better they know a prospect, the truer the read.</li>
          <li>Picks can be traded like players.</li>
        </ul>
        {onTrades && <button type="button" className={`${btn.ghost} mt-4`} onClick={onTrades}>Trade picks</button>}
      </Panel>
    </div>
  );
}

function HistoryView({ lg, onProfile }) {
  const P = lg.players;
  const hist = lg.fo.draftHistory ?? [];
  const [yi, setYi] = useState(0);
  const t = lg.teams[lg.user];
  // Everyone the club has drafted who's still in the league, newest first.
  const ours = Object.values(P).filter((p) => p.dr?.t === lg.user && !p.ret && (lg.teams[p.t] || p.t === 'FA')).sort((a, b) => b.dr.y - a.dr.y || a.dr.n - b.dr.n);
  const yr = hist[yi];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title={`Drafted by the ${t.name}`} aside={`${ours.length} in the league`}>
        {ours.length ? (
          <ul className="flex max-h-[70vh] flex-col gap-1 overflow-y-auto pr-1 [scrollbar-width:thin]">
            {ours.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onProfile?.(p.id)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                  <span className="w-20 shrink-0 font-mono text-[11px] text-white/50">{p.dr.y} #{p.dr.n}</span>
                  <Headshot src={p.head} seed={p.id} className="h-8 w-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-white">{p.n}</span>
                    <span className="block text-[11px] text-white/50">{posOf(p)} · {p.age} · {p.t === lg.user ? (t.pros.includes(p.id) ? 'your minors' : 'your roster') : p.t === 'FA' ? 'free agent' : `now with ${p.t}`}</span>
                  </span>
                  {p.t !== lg.user && p.t !== 'FA' && <TeamLogo ab={p.t} className="h-5 w-5" />}
                  <span className="w-8 text-right font-mono text-white">{ovrOf(p)}</span>
                  <span className="w-20 text-right text-[11.5px]"><PotentialBadge p={p} /></span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-[12.5px] text-white/55">Nobody yet.</p>}
      </Panel>
      <Panel title="First rounds" aside={hist.length ? <Segmented label="Year" value={yi} onChange={setYi} options={hist.map((h, i) => [i, String(h.y)])} /> : null}>
        {yr ? (
          <ol className="grid gap-x-5 gap-y-1 text-[12.5px] sm:grid-cols-2">
            {yr.first.map((s) => {
              const p = P[s.pid];
              return (
                <li key={s.n} className={`flex items-center gap-2 rounded-lg px-1.5 py-1 ${s.ow === lg.user ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-500/40' : ''}`}>
                  <span className="w-6 shrink-0 font-mono text-white/55">{s.n}</span>
                  <TeamLogo ab={s.ow} className="h-5 w-5" />
                  {p ? (
                    <button type="button" onClick={() => onProfile?.(s.pid)} className="min-w-0 flex-1 truncate rounded text-left text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
                      {p.n} <span className="text-white/50">{posOf(p)} · {ovrOf(p)}</span>
                    </button>
                  ) : <span className="text-white/50">Left the league</span>}
                </li>
              );
            })}
          </ol>
        ) : <p className="text-[12.5px] text-white/55">No drafts yet in this career. After your first Draft Day, each year&apos;s first round is kept here.</p>}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The mode
// ---------------------------------------------------------------------------

function Stats({ lg, cls, order }) {
  const mine = cls ? myPicks(lg, order, cls.y) : [];
  const first = mine.find((m) => m.pk.r === 1);
  const pool = cls ? cls.pool.map((id) => lg.players[id]).filter(Boolean) : [];
  const covered = pool.filter((p) => ST.coverOf(lg, lg.user, p)).length;
  const ivOpen = GM.interviewOpen(lg);
  const label = 'text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45';
  const cell = (t, v, sub) => (
    <div className="leading-tight">
      <dt className={label}>{t}</dt>
      <dd className="text-[13.5px] font-semibold text-white">{v}{sub && <span className="ml-1 text-[11px] font-normal text-white/50">{sub}</span>}</dd>
    </div>
  );
  if (!cls) return null;
  return (
    <dl className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
      {cell(`${cls.y} class`, `${cls.pool.length} prospects`)}
      {cell('Your first pick', first ? `#${first.n}` : 'None', first ? 'if the season ended today' : null)}
      {cell('Your picks', `${mine.length}`, `in ${cls.y}`)}
      {cell('Scouting coverage', `${pool.length ? Math.round((covered / pool.length) * 100) : 0}%`, `of the class`)}
      {cell('Watch list', cls.watch.length)}
      {ivOpen && cell('Interviews', `${GM.IV_SLOTS - (cls.iv?.length ?? 0)} left`)}
    </dl>
  );
}

export default function DraftMode({ lg, act, phase, onExit, onProfile, onTrades }) {
  const reduce = useReducedMotion();
  const ab = lg.user;
  const t = lg.teams[ab];
  const cls = GM.nextClass(lg);
  const [view, setView] = useState('board');
  const [msg, setMsg] = useState(null);
  const order = useMemo(() => orderToday(lg), [lg, lg.day]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState(() => (cls ? boardOf(lg, cls)[0] ?? null : null));
  const pick = (id) => { setSelected(id); setView('board'); };

  // The mode owns the screen: the page behind it doesn't scroll.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  // Escape leaves, unless something else (a dialog, a field) has it.
  const onKey = useCallback((e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [role="dialog"]')) return;
    if (document.querySelector('[role="dialog"]')) return;
    onExit();
  }, [onExit]);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onKey]);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#060a0e] bg-[linear-gradient(rgba(96,165,250,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(96,165,250,0.035)_1px,transparent_1px)] bg-[size:36px_36px] text-white"
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/[0.07] bg-[#060a0e]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6">
          <div className="order-1 flex min-w-0 flex-1 items-center gap-2.5 md:flex-none">
            <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: t.accent }} />
              <TeamLogo ab={ab} className="h-6 w-6" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-[14px] font-bold tracking-tight text-white">Draft</div>
              <div className="truncate font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/55">{t.name}{phase ? ` · ${phase}` : ''}</div>
            </div>
          </div>

          <nav aria-label="Draft views" className="order-3 -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 md:order-2 md:mx-0 md:w-auto md:px-0">
            <ul className="flex w-max gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5">
              {VIEWS.map(([k, label, Icon]) => (
                <li key={k}>
                  <button
                    type="button"
                    aria-current={view === k ? 'page' : undefined}
                    onClick={() => setView(k)}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${view === k ? 'bg-white/[0.12] text-white' : 'text-white/60 hover:text-white'}`}
                  >
                    <Icon size={14} weight={view === k ? 'fill' : 'regular'} className={view === k ? 'text-blue-300' : ''} />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="order-4 w-full min-w-0 2xl:order-3 2xl:ml-auto 2xl:w-auto">
            <Stats lg={lg} cls={cls} order={order} />
          </div>

          <div className="order-2 ml-auto flex shrink-0 items-center gap-2 md:order-3 2xl:order-4 2xl:ml-0">
            <button type="button" className={btn.ghost} onClick={onExit} title="Back to the franchise (Esc)">
              <SignOutIcon size={14} /> <span className="hidden sm:inline">Exit to franchise</span><span className="sm:hidden">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-4 py-4 sm:px-6">
        {msg && (
          <div role="status" className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-[13px] ${msg.kind === 'error' ? 'border-rose-400/30 bg-rose-500/10 text-rose-100' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'}`}>
            {msg.text}
            <button type="button" className={btn.small} onClick={() => setMsg(null)}>Dismiss</button>
          </div>
        )}
        {view === 'history' ? <HistoryView lg={lg} onProfile={onProfile} />
          : !cls ? (
            <Panel>
              <div className="flex items-center gap-3 text-[13px] text-white/65">
                <BinocularsIcon size={22} className="shrink-0 text-white/45" />
                Next summer&apos;s class is announced when the new season starts. Until then, look back at past drafts under History.
              </div>
            </Panel>
          )
            : view === 'board' ? <BigBoard lg={lg} act={act} cls={cls} order={order} selected={selected} onSelect={setSelected} onProfile={onProfile} setMsg={setMsg} />
              : view === 'mock' ? <MockDraft lg={lg} cls={cls} order={order} onPick={pick} />
                : <PicksView lg={lg} cls={cls} order={order} onPick={pick} onTrades={onTrades} />}
      </main>
    </motion.div>
  );
}
