'use client';

// Power play and penalty kill units, set on the ice. Each unit is drawn on
// the offensive zone (HalfRink, the tactics board's rink) with a spot for each position:
// a 1-3-1 on the power play, a box on the kill. Drag a skater from the bench
// onto a spot (or between spots to swap), or click a player and then a spot.
// Each spot shows how well its player fits it, from his ratings; that's
// guidance only: the engine plays a unit on its players, not their spots.
//
// A unit is an array of player ids (team.pp / team.pk); index j is spot j.
//
// Each kind has strategies (engine.js PP_SYSTEMS / PK_SYSTEMS), each with its
// own formation of spots: preview one, then "Use this strategy". The engine
// scores the strategy on the unit's players (stFit); spot fit stays a guide.
//
// "Watch the play" swaps the editor for the unit in motion: on the power
// play your 1-3-1 moves the puck point, half-wall, bumper, one-timer, shot,
// against a box that slides with it; on the kill the other team runs that
// 1-3-1 and your box slides and pressures. Positions loop through six
// keyframes (framer-motion); with reduced motion the play stands still.

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowsClockwiseIcon, PlusIcon, PlayIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { btn, eyebrow, Panel, Segmented, Headshot, posOf } from './ui';
import { HalfRink } from './RinkSvg';

const ordinal = E.ord;
const at = (p, k) => p?.at?.[k] ?? (k === 'dfn' || k === 'phy' ? p?.def : p?.off) ?? 60;

// Spots, in unit order, placed as a share of the rink image (1448 x 1086:
// the net at the top, the blue line along the bottom). `fit` scores a
// player for the spot on the 0-100 ratings scale.
const f2 = (k1, w1, k2, w2, k3 = null, w3 = 0) => (p) => at(p, k1) * w1 + at(p, k2) * w2 + (k3 ? at(p, k3) * w3 : 0);
const FORMATIONS = {
  pp: {
    '131': [
      { name: 'Left flank', x: 16, y: 49, role: 'Half-wall: runs the play, shoots off the pass', fit: f2('ply', 0.5, 'sht', 0.5) },
      { name: 'Bumper', x: 50, y: 52, role: 'The slot: quick hands in traffic', fit: f2('ply', 0.45, 'sht', 0.35, 'skt', 0.2) },
      { name: 'Right flank', x: 84, y: 49, role: 'The one-timer spot', fit: f2('sht', 0.7, 'ply', 0.3) },
      { name: 'Net front', x: 50, y: 27, role: 'Screens, tips and rebounds', fit: f2('phy', 0.55, 'sht', 0.3, 'ply', 0.15) },
      { name: 'Point', x: 50, y: 80, role: 'The quarterback at the blue line', fit: f2('ply', 0.5, 'sht', 0.25, 'skt', 0.25) },
    ],
    umbrella: [
      { name: 'Left point', x: 22, y: 64, role: 'Shoots from the top of the circle', fit: f2('sht', 0.7, 'ply', 0.3) },
      { name: 'Top point', x: 50, y: 80, role: 'Runs the umbrella and fires through traffic', fit: f2('sht', 0.6, 'ply', 0.4) },
      { name: 'Right point', x: 78, y: 64, role: 'Shoots from the top of the circle', fit: f2('sht', 0.7, 'ply', 0.3) },
      { name: 'Net front', x: 44, y: 27, role: 'Screens the goalie', fit: f2('phy', 0.55, 'sht', 0.3, 'ply', 0.15) },
      { name: 'Back door', x: 62, y: 31, role: 'Tips and rebounds at the far post', fit: f2('sht', 0.5, 'phy', 0.3, 'skt', 0.2) },
    ],
    overload: [
      { name: 'Half-wall', x: 16, y: 48, role: 'Starts the cycle and finds the seam', fit: f2('ply', 0.6, 'skt', 0.2, 'sht', 0.2) },
      { name: 'Low corner', x: 22, y: 30, role: 'Wins the puck low and walks out', fit: f2('skt', 0.45, 'ply', 0.35, 'phy', 0.2) },
      { name: 'Net front', x: 48, y: 27, role: 'Screens and finishes in tight', fit: f2('phy', 0.55, 'sht', 0.3, 'ply', 0.15) },
      { name: 'Point', x: 38, y: 76, role: 'Holds the line on the strong side', fit: f2('ply', 0.5, 'sht', 0.3, 'skt', 0.2) },
      { name: 'Weak side', x: 82, y: 48, role: 'Waits for the cross-ice pass', fit: f2('sht', 0.7, 'ply', 0.3) },
    ],
  },
  pk: {
    box: [
      { name: 'High left', x: 33, y: 68, role: 'Pressures the point and the half-wall', fit: f2('dfn', 0.45, 'skt', 0.35, 'phy', 0.2) },
      { name: 'High right', x: 67, y: 68, role: 'Pressures the point and the half-wall', fit: f2('dfn', 0.45, 'skt', 0.35, 'phy', 0.2) },
      { name: 'Low left', x: 38, y: 36, role: 'Boxes out the net front', fit: f2('dfn', 0.55, 'phy', 0.45) },
      { name: 'Low right', x: 62, y: 36, role: 'Boxes out the net front', fit: f2('dfn', 0.55, 'phy', 0.45) },
    ],
    diamond: [
      { name: 'Top', x: 50, y: 70, role: 'Takes away the point', fit: f2('skt', 0.5, 'iq', 0.3, 'dfn', 0.2) },
      { name: 'Left', x: 30, y: 52, role: 'Shuts the seam to the flank', fit: f2('dfn', 0.5, 'skt', 0.3, 'iq', 0.2) },
      { name: 'Right', x: 70, y: 52, role: 'Shuts the seam to the flank', fit: f2('dfn', 0.5, 'skt', 0.3, 'iq', 0.2) },
      { name: 'Bottom', x: 50, y: 34, role: 'Owns the net front', fit: f2('dfn', 0.6, 'phy', 0.4) },
    ],
    pressure: [
      { name: 'High left', x: 30, y: 72, role: 'Chases the puck up top', fit: f2('skt', 0.55, 'dfn', 0.3, 'phy', 0.15) },
      { name: 'High right', x: 70, y: 72, role: 'Chases the puck up top', fit: f2('skt', 0.55, 'dfn', 0.3, 'phy', 0.15) },
      { name: 'Low left', x: 40, y: 46, role: 'Attacks the half-wall', fit: f2('dfn', 0.5, 'skt', 0.3, 'phy', 0.2) },
      { name: 'Low right', x: 60, y: 46, role: 'Attacks the half-wall', fit: f2('dfn', 0.5, 'skt', 0.3, 'phy', 0.2) },
    ],
  },
};
const SYSTEMS = { pp: () => [E.PP_SYSTEMS, E.PP_ORDER, '131', 'ppSys', E.bestPp], pk: () => [E.PK_SYSTEMS, E.PK_ORDER, 'box', 'pkSys', E.bestPk] };

// The play, in percent of the rink image: the puck's route for each power
// play. The attacker nearest each stop takes the puck there, the rest drift
// toward it; the kill slides with the puck and its nearest man pressures
// (harder in the pressure kill).
const PUCK_ROUTES = {
  '131': [[50, 78], [18, 47], [50, 50], [82, 47], [50, 24]],
  umbrella: [[50, 78], [24, 62], [50, 78], [76, 62], [50, 28]],
  overload: [[18, 47], [24, 32], [40, 74], [18, 47], [50, 26]],
};
function attackPaths(spots, route) {
  return spots.map((sp, j) => route.map(([px, py]) => {
    const nearest = spots.reduce((bi, s2, i) => (Math.hypot(s2.x - px, s2.y - py) < Math.hypot(spots[bi].x - px, spots[bi].y - py) ? i : bi), 0);
    return nearest === j ? [px, py + 2] : [sp.x + (px - sp.x) * 0.08, sp.y + (py - sp.y) * 0.08];
  }));
}
function killPaths(spots, route, press) {
  return spots.map((sp) => route.map(([px, py]) => [sp.x + (px - 50) * 0.22, sp.y + (py - sp.y) * 0.12])).map((path, j, all) => path.map(([x, y], i) => {
    const [px, py] = route[i];
    const nearest = all.reduce((bi, p2, k) => (Math.hypot(p2[i][0] - px, p2[i][1] - py) < Math.hypot(all[bi][i][0] - px, all[bi][i][1] - py) ? k : bi), 0);
    return nearest === j ? [x + (px - x) * press, y + (py - y) * press] : [x, y];
  }));
}
const PRESS = { box: 0.3, diamond: 0.4, pressure: 0.6 };
const RING = { Ideal: '#34d399', Good: '#38bdf8', OK: '#fbbf24', 'Out of place': '#fb7185' };
const PLAY_SECONDS = 7.5;

// A token gliding through a path (percent coordinates), looped.
function Glide({ path, still, className, children }) {
  const loop = [...path, path[0]];
  return (
    <motion.div
      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 ${className ?? ''}`}
      initial={false}
      animate={still ? { left: `${path[0][0]}%`, top: `${path[0][1]}%` } : { left: loop.map(([x]) => `${x}%`), top: loop.map(([, y]) => `${y}%`) }}
      transition={still ? { duration: 0.3 } : { duration: PLAY_SECONDS, times: loop.map((_, i) => i / (loop.length - 1)), repeat: Infinity, ease: 'easeInOut' }}
    >
      {children}
    </motion.div>
  );
}

// Your unit and theirs in motion over the rink. On the power play you run
// the strategy in view against a box; on the kill they run a 1-3-1 against
// the kill in view.
function PlayLayer({ kind, sys, ids, P, spots, accent, reduce }) {
  const route = PUCK_ROUTES[kind === 'pp' ? sys : '131'];
  const mine = kind === 'pp' ? attackPaths(spots, route) : killPaths(spots, route, PRESS[sys] ?? 0.3);
  const theirs = kind === 'pp' ? killPaths(FORMATIONS.pk.box, route, PRESS.box) : attackPaths(FORMATIONS.pp['131'], route);
  return (
    <>
      {theirs.map((path, i) => (
        <Glide key={`o${i}`} path={path} still={reduce}>
          <span className="block h-7 w-7 rounded-full border-[3px] border-rose-400 bg-white/90 shadow sm:h-8 sm:w-8" />
        </Glide>
      ))}
      {mine.map((path, j) => {
        const p = P[ids[j]];
        const [label] = p ? fitTier(Math.round(spots[j].fit(p))) : ['OK'];
        return (
          <Glide key={`m${j}`} path={path} still={reduce} className="z-10">
            <span className="flex flex-col items-center gap-0.5">
              <span className="relative grid h-11 w-11 place-items-center rounded-full sm:h-12 sm:w-12" style={{ boxShadow: `0 0 0 3px ${RING[label]}, 0 4px 14px rgba(0,0,0,0.5)` }}>
                {p ? <Headshot src={p.head} seed={p.id} className="h-full w-full rounded-full" /> : <span className="h-full w-full rounded-full bg-white/10" />}
                {p?.no != null && <span className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-[#0b1220] px-0.5 font-mono text-[9.5px] font-bold text-white" style={{ background: accent }}>{p.no}</span>}
              </span>
              {p && <span className="rounded bg-[#0b1220]/85 px-1.5 text-[10.5px] font-semibold text-white">{E.lastName(p)}</span>}
            </span>
          </Glide>
        );
      })}
      <Glide path={route} still={reduce} className="z-20">
        <span className="block h-3 w-3 rounded-full bg-[#0b0f16] ring-2 ring-white/80" />
      </Glide>
    </>
  );
}

// The strategies for this kind: pick one to preview its formation (the rink
// below follows), with the unit's fit and what it does; apply it with the
// button.
function StrategyPicker({ lg, act, kind, view, setView, ids }) {
  const [SYS, ORDER, def, field] = SYSTEMS[kind]();
  const t = lg.teams[lg.user];
  const inUse = SYS[t[field]] ? t[field] : def;
  const best = SYSTEMS[kind]()[4](lg, lg.user);
  const unit = ids.map((id) => lg.players[id]).filter(Boolean);
  const S = SYS[view];
  const eff = E.stEff(S, E.stFit(unit, S));
  const fx = E.stEffect(S, E.stFit(unit, S));
  const fl = (e) => (e >= 0.5 ? ['Great fit', 'text-emerald-300', '#34d399'] : e >= 0 ? ['Good fit', 'text-sky-300', '#38bdf8'] : e >= -0.5 ? ['Shaky fit', 'text-amber-300', '#fbbf24'] : ['Poor fit', 'text-rose-300', '#fb7185']);
  const pct = (v) => `${v >= 0 ? '+' : '-'}${Math.abs(Math.round(v * 100))}%`;
  const good = (v, higherIsGood) => ((higherIsGood ? v >= 0 : v <= 0) ? 'text-emerald-300' : 'text-rose-300');
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-white">{kind === 'pp' ? 'Power-play strategy' : 'Penalty-kill strategy'}</h2>
        <span className="text-[12px] text-white/45">Fit is for the unit you're editing below</span>
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-wrap content-start gap-2" role="tablist" aria-label="Strategies">
          {ORDER.map((k) => {
            const e = E.stEff(SYS[k], E.stFit(unit, SYS[k]));
            const [l, , c] = fl(e);
            const on = view === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setView(k)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'border-blue-500 bg-blue-500/[0.1]' : 'border-white/[0.08] hover:border-white/20'}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c }} />
                <span>
                  <span className="block text-[13px] font-semibold text-white">{SYS[k].name}</span>
                  <span className="block text-[11px] text-white/50">{l}{k === best ? ', recommended' : ''}{k === inUse ? ', in use' : ''}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-[12.5px] leading-relaxed text-white/70">{S.blurb}</p>
          <p className="text-[12px] text-white/50">Needs: <span className="text-white/80">{S.needs}</span> · This unit: <span className={`font-semibold ${fl(eff)[1]}`}>{fl(eff)[0]}</span></p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px]">
            {kind === 'pp' ? (
              <>
                <span>Shots <span className={good(fx.shots, true)}>{pct(fx.shots)}</span></span>
                <span>Goal chance <span className={good(fx.q, true)}>{pct(fx.q)}</span></span>
              </>
            ) : (
              <>
                <span>Shots against <span className={good(fx.allow, false)}>{pct(fx.allow)}</span></span>
                <span>Chance against <span className={good(fx.qa, false)}>{pct(fx.qa)}</span></span>
                {fx.sh > 0.005 && <span>Shorthanded shots <span className="text-emerald-300">{pct(fx.sh)}</span></span>}
              </>
            )}
          </p>
          <button
            type="button"
            disabled={view === inUse}
            onClick={() => act((l) => { l.teams[l.user][field] = view; })}
            className="mt-1 inline-flex w-fit items-center gap-2 rounded-full bg-blue-600 px-4 py-1.5 text-[12.5px] font-semibold text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400/70 disabled:cursor-default disabled:bg-white/[0.06] disabled:text-white/60"
          >
            {view === inUse ? 'In use' : `Use the ${S.name.toLowerCase()}`}
          </button>
        </div>
      </div>
    </section>
  );
}

const fitTier = (v) => (v >= 86 ? ['Ideal', 'bg-emerald-400', 'text-emerald-200'] : v >= 78 ? ['Good', 'bg-sky-400', 'text-sky-200'] : v >= 70 ? ['OK', 'bg-amber-400', 'text-amber-200'] : ['Out of place', 'bg-rose-400', 'text-rose-200']);

const SPECIAL = {
  pp: {
    title: 'Power play',
    weights: E.PPW,
    stat: 'off',
    statLabel: 'OFF',
    unitName: (i) => `PP${i + 1}`,
    help: 'Offence decides the power play: it drives how often the unit shoots and how often those shots go in.',
  },
  pk: {
    title: 'Penalty kill',
    weights: E.PKW,
    stat: 'def',
    statLabel: 'DEF',
    unitName: (i) => `PK${i + 1}`,
    help: 'Defence decides the penalty kill: it suppresses the other team’s shots while you are a man down.',
  },
};

const avgOf = (lg, ids, stat) => (ids.length ? Math.round(ids.reduce((a, id) => a + (lg.players[id]?.[stat] ?? 0), 0) / ids.length) : 0);

// A unit's average rating, and where it sits among the same unit on all 32 clubs.
function unitStanding(lg, kind, u) {
  const { stat } = SPECIAL[kind];
  const mine = avgOf(lg, lg.teams[lg.user][kind]?.[u] ?? [], stat);
  const all = Object.values(lg.teams).map((t) => avgOf(lg, t[kind]?.[u] ?? [], stat));
  return { avg: mine, rank: all.filter((v) => v > mine).length + 1, of: all.length };
}

// Season PP% or PK%, and its league rank. Null until there has been a chance.
function seasonSpecial(lg, kind) {
  const pct = (r) => {
    if (kind === 'pp') return r.ppo ? r.ppg / r.ppo : null;
    return r.pkt ? 1 - r.pkga / r.pkt : null;
  };
  const mine = pct(lg.rec[lg.user]);
  if (mine == null) return null;
  const all = Object.values(lg.rec).map(pct).filter((v) => v != null);
  const r = lg.rec[lg.user];
  return {
    pct: mine,
    made: kind === 'pp' ? r.ppg : r.pkt - r.pkga,
    chances: kind === 'pp' ? r.ppo : r.pkt,
    rank: all.filter((v) => v > mine).length + 1,
    of: all.length,
  };
}

// The placement of a unit's players over its spots with the best total fit
// (every ordering: 5! is 120).
function bestArrangement(P, ids, spots) {
  let best = ids, bestScore = -Infinity;
  const perm = (rest, acc) => {
    if (!rest.length) {
      const s = acc.reduce((t, id, j) => t + spots[j].fit(P[id]), 0);
      if (s > bestScore) { bestScore = s; best = acc; }
      return;
    }
    rest.forEach((id, i) => perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, id]));
  };
  perm(ids, []);
  return best;
}

// One spot on the ice: the player's headshot in a jersey ring, his number,
// his name and how well he fits. A drop target, and draggable when filled.
function Spot({ spot, p, accent, selected, over, onClick, onDragStart, onDragOver, onDragLeave, onDrop }) {
  const fit = p ? Math.round(spot.fit(p)) : null;
  const [label, dot, text] = p ? fitTier(fit) : [];
  return (
    <div
      className="absolute z-10 flex w-28 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 sm:w-32"
      style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span className="rounded-full bg-[#0b1220]/85 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/70 backdrop-blur" title={spot.role}>{spot.name}</span>
      <button
        type="button"
        draggable={!!p}
        onDragStart={onDragStart}
        onClick={onClick}
        aria-pressed={selected}
        aria-label={p ? `${spot.name}: ${p.n}, ${label} fit. Click to select, or drag to another spot.` : `${spot.name}: empty. Click, then pick a player.`}
        className={`relative grid h-16 w-16 place-items-center rounded-full outline-none transition-transform duration-150 focus-visible:ring-4 focus-visible:ring-blue-500/60 sm:h-[72px] sm:w-[72px] ${p ? 'cursor-grab active:cursor-grabbing' : ''} ${over ? 'scale-110' : 'hover:scale-105'}`}
        style={{ boxShadow: over ? '0 0 0 3px #fbbf24, 0 0 24px rgba(251,191,36,0.55)' : selected ? '0 0 0 3px #3b82f6, 0 0 22px rgba(59,130,246,0.6)' : p ? `0 0 0 3px ${accent}, 0 6px 18px rgba(0,0,0,0.55)` : 'none' }}
      >
        {p ? (
          <>
            <Headshot src={p.head} seed={p.id} className="h-full w-full rounded-full" />
            {p.no != null && <span className="absolute -bottom-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full border-2 border-[#0b1220] px-1 font-mono text-[10.5px] font-bold text-white" style={{ background: accent }}>{p.no}</span>}
          </>
        ) : (
          <span className={`grid h-full w-full place-items-center rounded-full border-2 border-dashed ${over ? 'border-amber-300 bg-amber-300/10' : 'border-white/40 bg-white/[0.04]'}`}><PlusIcon size={20} className="text-white/60" /></span>
        )}
      </button>
      {p && (
        <span className="flex max-w-full flex-col items-center rounded-lg bg-[#0b1220]/85 px-2 py-1 text-center backdrop-blur">
          <span className="max-w-full truncate text-[12px] font-semibold text-white">{E.lastName(p)}</span>
          <span className="flex items-center gap-1 text-[10px]"><span className={`h-1.5 w-1.5 rounded-full ${dot}`} /><span className={text}>{label}</span><span className="font-mono text-white/45">{fit}</span></span>
        </span>
      )}
    </div>
  );
}

export default function SpecialTeamsEditor({ lg, act, kind, onProfile }) {
  const cfg = SPECIAL[kind];
  const t = lg.teams[lg.user];
  const [SYS_, , DEF_, FIELD_] = SYSTEMS[kind]();
  const [view, setView] = useState(SYS_[t[FIELD_]] ? t[FIELD_] : DEF_);
  const spots = FORMATIONS[kind][view];
  const P = lg.players;
  const units = t[kind] ?? [[], []];
  const [u, setU] = useState(0);
  const [sel, setSel] = useState(null); // { slot } | { id }
  const [over, setOver] = useState(null); // spot index under a drag
  const [group, setGroup] = useState('all');
  const [watch, setWatch] = useState(false);
  const reduce = useReducedMotion();
  const ids = units[u] ?? [];
  const accent = t.accent;

  // Which unit each player is on, for the bench badges.
  const membership = new Map(units.flatMap((us, ui) => us.map((id) => [id, ui])));

  // Put a player in spot j of this unit. One already on either unit trades
  // places with whoever is there, so nobody is on both units at once.
  const assign = (j, id) =>
    act((l) => {
      const us = l.teams[l.user][kind];
      const prev = us[u][j];
      if (prev === id) return;
      for (const unit of us) {
        const k = unit.indexOf(id);
        if (k >= 0) unit[k] = prev;
      }
      us[u][j] = id;
      // A slot left empty (the player came off the bench into a spot that
      // was empty) is refilled with the best available.
      E.syncSpecialTeams(l, l.user);
    });
  const swap = (a, b) =>
    act((l) => {
      const us = l.teams[l.user][kind][u];
      [us[a], us[b]] = [us[b], us[a]];
    });

  const clickSpot = (j) => {
    if (sel && 'slot' in sel) {
      if (sel.slot !== j) swap(sel.slot, j);
      return setSel(null);
    }
    if (sel && 'id' in sel) { assign(j, sel.id); return setSel(null); }
    setSel({ slot: j });
  };
  const clickPlayer = (id) => {
    if (sel && 'slot' in sel) { assign(sel.slot, id); return setSel(null); }
    setSel(sel && sel.id === id ? null : { id });
  };

  // Drag and drop: the payload says where the player came from.
  const drag = (payload) => (e) => { e.dataTransfer.setData('text/plain', JSON.stringify(payload)); e.dataTransfer.effectAllowed = 'move'; setSel(null); };
  const dropOn = (j) => (e) => {
    e.preventDefault();
    setOver(null);
    let d;
    try { d = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
    if (d.slot != null) { if (d.slot !== j) swap(d.slot, j); } else if (d.id != null) assign(j, d.id);
  };
  const arrange = () => act((l) => {
    const us = l.teams[l.user][kind];
    us[u] = bestArrangement(l.players, us[u].filter((id) => l.players[id]), spots);
  });

  const season = seasonSpecial(lg, kind);
  const st = unitStanding(lg, kind, u);
  const nD = ids.filter((id) => P[id]?.pos === 'D').length;
  const avgFit = ids.length ? Math.round(ids.reduce((s, id, j) => s + (P[id] && spots[j] ? spots[j].fit(P[id]) : 0), 0) / ids.length) : 0;
  const bestFit = ids.length === spots.length ? Math.round(bestArrangement(P, ids, spots).reduce((s, id, j) => s + spots[j].fit(P[id]), 0) / ids.length) : avgFit;

  // The bench: dressed skaters, by rating, or by fit for the selected spot.
  const target = sel && 'slot' in sel ? spots[sel.slot] : null;
  const inGroup = (p) => group === 'all' || (group === 'D' ? p.pos === 'D' : p.pos !== 'D');
  const pool = [...t.fwd, ...t.def].filter((id) => P[id] && inGroup(P[id]))
    .sort((a, b) => (target ? target.fit(P[b]) - target.fit(P[a]) : P[b][cfg.stat] - P[a][cfg.stat]));
  const hint = sel
    ? 'slot' in sel
      ? `${spots[sel.slot].name}: pick a player on the bench (sorted by fit), or another spot to swap.`
      : `Now click a spot for ${E.lastName(P[sel.id])}.`
    : 'Drag a player onto a spot, or between spots to swap. Or click a player, then a spot.';

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <div>
            <div className={eyebrow}>This season</div>
            {season ? (
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-semibold text-white">{(season.pct * 100).toFixed(1)}%</span>
                <span className="text-[12.5px] text-white/55">
                  {kind === 'pp' ? `${season.made} goals on ${season.chances} chances` : `${season.made} of ${season.chances} kills`}
                  {' · '}
                  {ordinal(season.rank)} of {season.of}
                </span>
              </div>
            ) : (
              <div className="mt-1 text-[13px] text-white/55">{kind === 'pp' ? 'No power plays yet this season.' : 'Not shorthanded yet this season.'}</div>
            )}
          </div>
          <p className="max-w-md text-[12.5px] leading-relaxed text-white/55">{cfg.help}</p>
        </div>
      </Panel>

      <StrategyPicker lg={lg} act={act} kind={kind} view={view} setView={setView} ids={ids} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Unit" value={u} onChange={(v) => { setU(v); setSel(null); }} options={units.map((_, i) => [i, `${cfg.unitName(i)} · ${Math.round(cfg.weights[i] * 100)}%`])} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-white/60">
              <span>{ids.length - nD}F · {nD}D</span>
              <span>avg {cfg.statLabel} <span className="font-mono text-white">{st.avg}</span> <span className="text-white/45">({ordinal(st.rank)} of {st.of})</span></span>
              <span>fit <span className={`font-mono ${fitTier(avgFit)[2]}`}>{avgFit}</span></span>
              <button type="button" className={btn.small} onClick={() => { setWatch((w) => !w); setSel(null); }}>
                {watch ? <><PencilSimpleIcon size={13} className="mr-1" /> Edit the unit</> : <><PlayIcon size={13} weight="fill" className="mr-1" /> Watch the play</>}
              </button>
              <button type="button" className={btn.small} onClick={arrange} disabled={bestFit <= avgFit} title={bestFit > avgFit ? `Best placement of these players: fit ${bestFit}` : 'Already in their best spots'}>
                <ArrowsClockwiseIcon size={13} className="mr-1" /> Arrange by fit
              </button>
            </div>
          </div>

          {/* The offensive zone, as the unit sees it: the net at the top. */}
          <div className="relative mx-auto aspect-[4/3] w-full max-w-[860px] select-none overflow-hidden rounded-xl border border-white/10" onDragEnd={() => setOver(null)}>
            {/* The same rink as the tactics board (RinkSvg.js). */}
            <svg viewBox="0 0 200 150" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
              <HalfRink width={200} height={150} label={kind === 'pp' ? 'THEIR NET' : 'YOUR NET'} />
            </svg>
            {watch && <PlayLayer kind={kind} sys={view} ids={ids} P={P} spots={spots} accent={accent} reduce={reduce} />}
            {!watch && spots.map((spot, j) => (
              <Spot
                key={spot.name}
                spot={spot}
                p={P[ids[j]]}
                accent={accent}
                selected={!!sel && 'slot' in sel && sel.slot === j}
                over={over === j}
                onClick={() => clickSpot(j)}
                onDragStart={drag({ slot: j })}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== j) setOver(j); }}
                onDragLeave={() => setOver((o) => (o === j ? null : o))}
                onDrop={dropOn(j)}
              />
            ))}
          </div>
          <p className="mt-3 text-center text-[12px] text-white/55">
            {watch
              ? kind === 'pp'
                ? `Your unit running the ${SYS_[view].name.toLowerCase()} against a box. Rings show how well each player suits his spot.`
                : `Their 1-3-1 against your ${SYS_[view].name.toLowerCase()}: it slides with the puck and the nearest man pressures. Rings show how well each killer suits his spot.`
              : hint}
          </p>
          <p className="mt-1 text-center text-[11px] text-white/40">Fit is how well a player's ratings suit the spot. It's a guide for setting the unit; the sim plays the unit on its players' ratings.</p>
        </section>

        <aside className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-white">Bench</h2>
            <Segmented label="Position" value={group} onChange={setGroup} options={[['all', 'All'], ['F', 'F'], ['D', 'D']]} />
          </div>
          <p className="mb-2 text-[11.5px] text-white/50">{target ? `Sorted by fit at ${target.name.toLowerCase()}.` : `Dressed skaters by ${cfg.statLabel}.`} Drag onto the rink.</p>
          <ul className="flex max-h-[640px] flex-col gap-1.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
            {pool.map((id) => {
              const p = P[id];
              const on = membership.get(id);
              const picked = !!sel && sel.id === id;
              const fit = target ? Math.round(target.fit(p)) : null;
              return (
                <li key={id}>
                  <div
                    role="button"
                    tabIndex={0}
                    draggable
                    onDragStart={drag({ id })}
                    onClick={() => clickPlayer(id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickPlayer(id); } }}
                    aria-pressed={picked}
                    className={`flex cursor-grab items-center gap-2.5 rounded-xl border px-2 py-1.5 outline-none transition-colors active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-blue-500/60 ${picked ? 'border-blue-500 bg-blue-500/[0.12]' : 'border-white/[0.06] bg-white/[0.03] hover:border-white/[0.18]'}`}
                  >
                    <Headshot src={p.head} seed={p.id} className="h-9 w-9 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[12.5px] font-medium text-white">{p.n}</span>
                        {on != null && <span className={`shrink-0 rounded px-1 text-[9.5px] font-semibold ${on === u ? 'bg-blue-500/25 text-blue-100' : 'bg-white/[0.08] text-white/60'}`}>{cfg.unitName(on)}</span>}
                      </span>
                      <span className="block font-mono text-[10.5px] text-white/45">{posOf(p)}{p.no != null ? ` · #${p.no}` : ''} · SHT {at(p, 'sht')} · PLY {at(p, 'ply')} · {kind === 'pk' ? `DFN ${at(p, 'dfn')}` : `PHY ${at(p, 'phy')}`}</span>
                    </span>
                    <span className="shrink-0 text-right font-mono leading-tight">
                      {fit != null ? (
                        <><span className={`block text-[14px] font-semibold ${fitTier(fit)[2]}`}>{fit}</span><span className="block text-[9.5px] text-white/45">FIT</span></>
                      ) : (
                        <><span className="block text-[14px] font-semibold text-white">{p[cfg.stat]}</span><span className="block text-[9.5px] text-white/45">{cfg.statLabel}</span></>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {onProfile && sel && 'id' in sel && (
            <button type="button" className={`${btn.small} mt-3`} onClick={() => onProfile(sel.id)}>View {E.lastName(P[sel.id])}&apos;s profile</button>
          )}
        </aside>
      </div>
    </div>
  );
}
