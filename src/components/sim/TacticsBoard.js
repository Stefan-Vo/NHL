'use client';

// The tactics board for the club's systems (engine.js FORECHECKS and
// COVERAGES): pick a system to preview it, and watch the unit you choose
// play it on a rink, each player ringed by how well he suits it. "Use this
// system" applies it. The forecheck is drawn in the offensive zone with the
// other team breaking out from its net (top); coverage in your own zone with
// your net at the top and the other team cycling.
//
// The motion is three positions per skater, looped (framer-motion keyframes);
// with reduced motion the board shows the first. Coordinates are a 200 x 140
// half rink.

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { PlayIcon, PauseIcon, CheckIcon, CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { Segmented } from './ui';
import { HalfRink } from './RinkSvg';

const BW = 200, BH = 140;
const LOOP = 5.4;

// Positions in a 100 x 70 box (doubled when drawn), three phases each.
// Forecheck: the other team's D starts behind its net with the puck, goes
// to the corner, then rims it up the wall.
const FC_PUCK = [[50, 8], [20, 12], [12, 40]];
const FC_OPP = [[[50, 8], [20, 12], [14, 38]], [[78, 14], [74, 18], [66, 22]], [[14, 40], [12, 42], [12, 40]], [[86, 40], [84, 40], [80, 36]], [[50, 30], [44, 30], [36, 28]]];
const FC_MOVES = {
  '1-2-2': { F: [[[50, 16], [26, 18], [18, 34]], [[28, 40], [22, 38], [16, 46]], [[72, 40], [64, 40], [56, 44]]], D: [[[30, 56], [28, 56], [24, 56]], [[70, 56], [68, 56], [62, 56]]] },
  '2-1-2': { F: [[[40, 12], [24, 14], [16, 30]], [[60, 12], [40, 12], [26, 24]], [[50, 36], [40, 36], [26, 44]]], D: [[[26, 56], [22, 54], [16, 50]], [[74, 56], [66, 56], [56, 56]]] },
  '1-3-1': { F: [[[50, 18], [36, 20], [30, 30]], [[20, 42], [18, 42], [16, 42]], [[80, 42], [78, 42], [70, 42]]], D: [[[50, 44], [46, 46], [38, 46]], [[50, 56], [48, 56], [44, 56]]] },
  lwl: { F: [[[60, 14], [34, 16], [22, 30]], [[62, 34], [50, 34], [42, 40]], [[22, 58], [20, 58], [18, 56]]], D: [[[48, 56], [46, 56], [42, 56]], [[76, 56], [72, 56], [66, 56]]] },
};
// Coverage: the other team cycles low and works it to the point.
const COV_OPP = [[[20, 30], [30, 20], [22, 40]], [[80, 30], [78, 40], [70, 24]], [[50, 44], [44, 36], [56, 40]], [[28, 62], [36, 60], [26, 58]], [[72, 62], [64, 60], [74, 58]]];
const COV_PUCK = [[20, 30], [30, 20], [70, 24]];
// Coverage roles, in the board's skater order (LW, C, RW, LD, RD): the D take
// the low corners and the net front, the centre the slot, the wingers the
// points. Man-to-man: whom each one marks (COV_OPP: low left, low right,
// slot, left point, right point). Zone: where each one stands in the box.
const COV_MARK = [3, 2, 4, 0, 1];
const ZONE_BASE = [[28, 54], [50, 38], [72, 54], [36, 24], [64, 24]];
function coverageMoves(k) {
  if (k === 'man') return COV_MARK.map((a) => COV_OPP[a].map(([x, y]) => [x + (50 - x) * 0.12, y - 6]));
  // Zone: hold the box and slide toward the puck.
  return ZONE_BASE.map(([x, y]) => COV_PUCK.map(([px, py]) => [x + (px - 50) * 0.22, y + (py - 30) * 0.08]));
}

const FIT = (eff) => (eff >= 0.5 ? ['Great fit', '#34d399', 'text-emerald-300'] : eff >= 0 ? ['Good fit', '#38bdf8', 'text-sky-300'] : eff >= -0.5 ? ['Shaky fit', '#fbbf24', 'text-amber-300'] : ['Poor fit', '#fb7185', 'text-rose-300']);
const pctText = (v) => `${v >= 0 ? '+' : '-'}${Math.abs(Math.round(v * 100))}%`;
const attrOf = (p, k) => (k === 'iq' ? E.iqOf(p) : p.at?.[k] ?? (k === 'dfn' || k === 'phy' ? p.def : p.off));

// A skater moving through three positions, looped.
function Mover({ path, play, reduce, children }) {
  const pts = path.map(([x, y]) => [x * 2, y * 2]);
  const still = !play || reduce;
  return (
    <motion.g
      initial={false}
      animate={still ? { x: pts[0][0], y: pts[0][1] } : { x: [pts[0][0], pts[1][0], pts[2][0], pts[2][0], pts[0][0]], y: [pts[0][1], pts[1][1], pts[2][1], pts[2][1], pts[0][1]] }}
      transition={still ? { duration: 0.4 } : { duration: LOOP, times: [0, 0.32, 0.66, 0.86, 1], repeat: Infinity, ease: 'easeInOut' }}
    >
      {children}
    </motion.g>
  );
}

function Token({ p, accent, ring, isD }) {
  return (
    <g>
      <circle r="8.4" fill={ring} />
      <circle r="6.6" fill={isD ? '#1e3a8a' : accent} stroke="#0b1220" strokeWidth="0.8" />
      <text y="2.4" textAnchor="middle" fontSize="6.6" fontWeight="800" fill="#fff">{p?.no ?? '?'}</text>
      <text y="16" textAnchor="middle" fontSize="5.2" fontWeight="700" fill="#1e293b">{p ? E.lastName(p).slice(0, 11) : ''}</text>
    </g>
  );
}

export default function TacticsBoard({ lg, act, kind }) {
  const reduce = useReducedMotion();
  const t = lg.teams[lg.user];
  const isFc = kind === 'forecheck';
  const SYS = isFc ? E.FORECHECKS : E.COVERAGES;
  const ORDER = isFc ? E.FORECHECK_ORDER : E.COVERAGE_ORDER;
  const inUse = isFc ? t.forecheck ?? '1-2-2' : t.coverage ?? 'zone';
  const best = isFc ? E.bestForecheck(lg, lg.user) : E.bestCoverage(lg, lg.user);
  const [view, setView] = useState(inUse);
  const [line, setLine] = useState(0);
  const [play, setPlay] = useState(true);
  const S = SYS[view];
  const accent = t.accent ?? '#3b82f6';

  // The unit on the board: a forward line and the pair that usually joins it.
  const pair = Math.min(line, 2);
  const F = t.fwd.slice(line * 3, line * 3 + 3).map((id) => lg.players[id] ?? null);
  const D = t.def.slice(pair * 2, pair * 2 + 2).map((id) => lg.players[id] ?? null);
  const fitEff = (p) => {
    if (!p) return -1;
    if (isFc) return p.pos === 'D' ? null : E.fcEff(view, E.fcFit([p], view));
    return E.covEff(view, E.covFit([p], view));
  };
  const teamFit = isFc ? E.teamFcFit(lg, lg.user, view) : E.teamCovFit(lg, lg.user, view);
  const teamEff = isFc ? E.fcEff(view, teamFit) : E.covEff(view, teamFit);
  const unitEff = isFc ? E.fcEff(view, E.fcFit(F.filter(Boolean), view)) : E.covEff(view, E.covFit([...F, ...D].filter(Boolean), view));
  const [tLabel, , tTone] = FIT(teamEff);
  const [uLabel, , uTone] = FIT(unitEff);
  const fx = isFc ? E.fcEffect(view, teamFit) : E.covEffect(view, teamFit);

  // Who goes where: forwards then D, against the system's moves.
  const moves = isFc ? FC_MOVES[view] : null;
  const covMoves = isFc ? null : coverageMoves(view);
  const skaters = isFc
    ? [...F.map((p, i) => ({ p, path: moves.F[i], isD: false })), ...D.map((p, i) => ({ p, path: moves.D[i], isD: true }))]
    : [...F, ...D].map((p, i) => ({ p, path: covMoves[i], isD: i >= 3 }));
  const opp = isFc ? FC_OPP : COV_OPP;
  const puck = isFc ? FC_PUCK : COV_PUCK;
  const keys = Object.keys(S.w);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        {/* The systems to choose from. */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={isFc ? 'Forechecks' : 'Coverages'}>
          {ORDER.map((k) => {
            const eff = isFc ? E.fcEff(k, E.teamFcFit(lg, lg.user, k)) : E.covEff(k, E.teamCovFit(lg, lg.user, k));
            const [fl, color] = FIT(eff);
            const on = view === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setView(k)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'border-blue-500 bg-blue-500/[0.1]' : 'border-white/[0.08] bg-white/[0.02] hover:border-white/20'}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} title={fl} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-white">{isFc ? `${SYS[k].label} ${SYS[k].name}` : SYS[k].name}</span>
                  <span className="block text-[11px] text-white/50">
                    {fl}{k === best ? ', recommended' : ''}{k === inUse ? ', in use' : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* The board. */}
        <div className="relative overflow-hidden rounded-xl border border-white/10">
          <svg viewBox={`0 0 ${BW} ${BH}`} className="block w-full" role="img" aria-label={`${S.name}: your line ${line + 1} ${isFc ? 'forechecking' : 'defending'}`}>
            <HalfRink width={BW} height={BH} label={isFc ? 'THEIR NET' : 'YOUR NET'} />
            {/* Your shape: dashed links between the five, so the structure reads. */}
            {opp.map((path, i) => (
              <Mover key={`o${i}`} path={path} play={play} reduce={reduce}>
                <circle r="6" fill="#fff" stroke="#ef4444" strokeWidth="1.8" />
              </Mover>
            ))}
            {skaters.map(({ p, path, isD }, i) => {
              const eff = fitEff(p);
              const ring = eff == null ? 'rgba(148,163,184,0.7)' : FIT(eff)[1];
              return (
                <Mover key={`s${i}`} path={path} play={play} reduce={reduce}>
                  <Token p={p} accent={accent} ring={ring} isD={isD} />
                </Mover>
              );
            })}
            <Mover path={puck} play={play} reduce={reduce}>
              <circle r="2.6" fill="#0f172a" />
            </Mover>
          </svg>
          <div className="absolute left-2 top-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlay((v) => !v)}
              aria-label={play ? 'Pause' : 'Play'}
              className="grid h-7 w-7 place-items-center rounded-full bg-[#0b1220]/85 text-white outline-none hover:bg-[#0b1220] focus-visible:ring-2 focus-visible:ring-blue-500/60"
            >
              {play && !reduce ? <PauseIcon size={13} weight="fill" /> : <PlayIcon size={13} weight="fill" />}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented label="Unit on the board" value={line} onChange={setLine} options={[0, 1, 2, 3].map((l) => [l, `Line ${l + 1}`])} />
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/55">
            {[['Great', '#34d399'], ['Good', '#38bdf8'], ['Shaky', '#fbbf24'], ['Poor', '#fb7185']].map(([l, c]) => (
              <span key={l} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>
            ))}
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-2 border-red-400 bg-white" />Them</span>
          </span>
        </div>
      </div>

      {/* What the system does, and how your players suit it. */}
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <h3 className="text-[17px] font-semibold text-white">{isFc ? `${S.label} ${S.name}` : S.name}</h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-white/65">{S.blurb}</p>
          <p className="mt-1.5 text-[12px] text-white/50">Needs: <span className="text-white/80">{S.needs}</span></p>
        </div>
        {!isFc && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              {S.pros.map((x) => <span key={x} className="flex gap-1.5 text-[11.5px] leading-snug text-white/75"><CheckCircleIcon size={13} weight="fill" className="mt-0.5 shrink-0 text-emerald-400" />{x}</span>)}
            </div>
            <div className="flex flex-col gap-1">
              {S.cons.map((x) => <span key={x} className="flex gap-1.5 text-[11.5px] leading-snug text-white/75"><WarningCircleIcon size={13} weight="fill" className="mt-0.5 shrink-0 text-amber-400" />{x}</span>)}
            </div>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-white/[0.03] p-3 text-[12px]">
          <div><dt className="text-white/45">Whole roster</dt><dd className={`font-semibold ${tTone}`}>{tLabel}</dd></div>
          <div><dt className="text-white/45">Line {line + 1}{isFc ? '' : ` with pair ${pair + 1}`}</dt><dd className={`font-semibold ${uTone}`}>{uLabel}</dd></div>
          {isFc ? (
            <>
              <div><dt className="text-white/45">Shots for</dt><dd className={`font-mono font-semibold ${fx.own >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pctText(fx.own)}</dd></div>
              <div><dt className="text-white/45">Shots against</dt><dd className={`font-mono font-semibold ${fx.allow <= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pctText(fx.allow)}</dd></div>
            </>
          ) : (
            <>
              <div><dt className="text-white/45">Shots against</dt><dd className={`font-mono font-semibold ${fx.shots <= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pctText(fx.shots)}</dd></div>
              <div><dt className="text-white/45">Goal chance against</dt><dd className={`font-mono font-semibold ${fx.quality <= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pctText(fx.quality)}</dd></div>
            </>
          )}
        </dl>
        <div>
          <h4 className="mb-1.5 text-[12.5px] font-semibold text-white">Line {line + 1}{isFc ? ' (forwards do the forechecking)' : ''}</h4>
          <ul className="divide-y divide-white/[0.06] rounded-xl bg-white/[0.02]">
            {(isFc ? F : [...F, ...D]).map((p, i) => {
              if (!p) return <li key={i} className="px-3 py-2 text-[12px] text-white/40">Empty slot</li>;
              const eff = fitEff(p);
              const [fl, color, tone] = FIT(eff ?? 0);
              return (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-white">{p.n}</span>
                    <span className="block font-mono text-[11px] text-white/50">
                      {keys.map((k, j) => <span key={k}>{j > 0 && ', '}{E.ATTR_LABELS[k] ?? k} {attrOf(p, k)}</span>)}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[11px] font-semibold ${tone}`}>{fl}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <button
          type="button"
          disabled={view === inUse}
          onClick={() => act((l) => { l.teams[l.user][isFc ? 'forecheck' : 'coverage'] = view; })}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400/70 disabled:cursor-default disabled:bg-white/[0.06] disabled:text-white/60"
        >
          {view === inUse ? <><CheckIcon size={14} weight="bold" /> In use</> : `Use the ${isFc ? S.label : S.name.toLowerCase()}`}
        </button>
      </div>
    </div>
  );
}
