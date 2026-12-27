'use client';

// The GM's office, the top of Home: a flat, straight-on illustration from
// the GM's chair. The wall ahead holds the window (the club's own arena
// outside), the whiteboard (the top line), the TV (the next game, with the
// sim controls on its screen), the wall calendar (the next game), the trophy
// shelf and the door to the staff; the desk across the front holds the laptop, the phone (blinking with
// offers), the contract folders and the game-day clipboard. Every object is a
// button (click, Enter or Space) into its part of the game, with a label on
// hover or focus. Drawn in one 960 x 540 SVG, no perspective.

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LightningIcon, CaretRightIcon, FastForwardIcon, FlagCheckeredIcon, TrophyIcon, ArrowRightIcon, PaintBrushIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { dayDate, dateKey, fmtDate, currentDate, userGamesByDate } from '@/lib/sim/calendar';
import { shade } from './iso';
import * as OFF from '@/lib/sim/office';
import OfficeDecorator from './OfficeDecorator';

const W = 960, H = 540;
// The TV's screen, in scene units; the live screen is HTML laid over it.
const TV = { x: 588, y: 30, w: 352, h: 222 };
const WALL_BOTTOM = 400, DESK_TOP = 440;
const HAND = "'Segoe Print', 'Comic Sans MS', cursive";
const lastName = (p) => (p ? E.lastName(p) : '...');

// ---------------------------------------------------------------------------
// Objects
// ---------------------------------------------------------------------------

function Spot({ id, label, hint, at, hover, setHover, onOpen, children }) {
  const on = hover?.id === id;
  const show = () => setHover({ id, label, hint, at });
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${label}${hint ? `. ${hint}` : ''}`}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      onMouseEnter={show}
      onMouseLeave={() => setHover(null)}
      onFocus={show}
      onBlur={() => setHover(null)}
      className="cursor-pointer outline-none"
      style={{ filter: on ? 'brightness(1.18) drop-shadow(0 0 7px rgba(125,211,252,0.65))' : undefined, transition: 'filter 140ms ease-out' }}
    >
      {children}
    </g>
  );
}

// The club's arena from across the street, flat and front-on: a curved roof,
// a glass band lit at night, and a stripe in the club's colour.
function ArenaFront({ ab, accent, night }) {
  return (
    <g>
      <path d="M -105 150 L -105 70 Q 0 18 105 70 L 105 150 Z" fill={night ? '#2a3448' : '#56657d'} />
      <path d="M -105 72 Q 0 20 105 72 L 105 82 Q 0 32 -105 82 Z" fill={night ? '#3b4860' : '#7a8aa3'} />
      <rect x="-105" y="96" width="210" height="26" fill={night ? '#f2d58a' : '#9cc3e6'} opacity={night ? 0.75 : 0.9} />
      {Array.from({ length: 13 }, (_, i) => <rect key={i} x={-105 + i * 17.5} y="96" width="2" height="26" fill={night ? '#2a3448' : '#56657d'} />)}
      <rect x="-105" y="122" width="210" height="7" fill={accent} />
      <rect x="-22" y="128" width="44" height="22" fill={night ? '#f2d58a' : '#cfe0ef'} opacity="0.85" />
      <image href={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} x="-20" y="46" width="40" height="34" preserveAspectRatio="xMidYMid meet" />
    </g>
  );
}

function Window({ lg, night }) {
  const x = 330, y = 46, w = 226, h = 250;
  return (
    <g>
      <rect x={x - 10} y={y - 10} width={w + 20} height={h + 20} rx="3" fill="#cfd6df" />
      <svg x={x} y={y} width={w} height={h} viewBox="-135 -70 270 230" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="office-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={night ? '#0b1430' : '#6fb0e6'} />
            <stop offset="1" stopColor={night ? '#24335f' : '#d3e8f8'} />
          </linearGradient>
        </defs>
        <rect x="-135" y="-70" width="270" height="230" fill="url(#office-sky)" />
        {night && [[-110, -50], [-60, -58], [20, -52], [90, -60], [115, -36], [-20, -42]].map(([sx, sy], i) => <circle key={i} cx={sx} cy={sy} r="1.2" fill="#fff" opacity="0.8" />)}
        {[[-135, 40, 28, 80], [-105, 20, 22, 100], [-80, 55, 30, 70], [70, 25, 26, 95], [98, 45, 40, 80], [40, 60, 24, 60]].map(([bx, by, bw, bh], i) => (
          <g key={i}>
            <rect x={bx} y={by} width={bw} height={bh} fill={night ? '#1b2440' : '#8a9bb3'} />
            {Array.from({ length: Math.floor(bh / 10) }, (_, r) => <rect key={r} x={bx + 4} y={by + 5 + r * 10} width={bw - 8} height="2.5" fill={night ? '#f4d27a' : '#b9c7da'} opacity={night ? 0.55 : 0.7} />)}
          </g>
        ))}
        <rect x="-135" y="140" width="270" height="20" fill={night ? '#17202f' : '#5f7a5a'} />
        <ArenaFront ab={lg.user} accent={lg.teams[lg.user].accent ?? '#3b82f6'} night={night} />
      </svg>
      {/* Panes and sill. */}
      <rect x={x + w / 2 - 3} y={y} width="6" height={h} fill="#cfd6df" />
      <rect x={x} y={y + h * 0.42 - 3} width={w} height="6" fill="#cfd6df" />
      <rect x={x - 18} y={y + h + 8} width={w + 36} height="10" rx="2" fill="#9aa5b4" />
    </g>
  );
}

function Whiteboard({ lg, ink }) {
  const t = lg.teams[lg.user];
  const P_ = lg.players;
  const x = 36, y = 56, w = 262, h = 156;
  const line = t.fwd.slice(0, 3).map((id) => lastName(P_[id])).join(' - ');
  const pair = t.def.slice(0, 2).map((id) => lastName(P_[id])).join(' - ');
  const g1 = lastName(P_[t.g[t.starter || 0]]);
  const fit = (s) => ({ textLength: Math.min(w - 32, s.length * 9.2), lengthAdjust: 'spacingAndGlyphs' });
  return (
    <g>
      <rect x={x - 6} y={y - 6} width={w + 12} height={h + 12} rx="4" fill="#9aa5b4" />
      <rect x={x} y={y} width={w} height={h} fill="#f1f5f9" />
      <text x={x + 16} y={y + 26} fontSize="13" fontWeight="800" fill="#1e293b">LINE 1</text>
      <text x={x + 16} y={y + 50} fontSize="17" fontWeight="700" fill={ink} fontFamily={HAND} {...fit(line)}>{line}</text>
      <text x={x + 16} y={y + 78} fontSize="13" fontWeight="800" fill="#1e293b">PAIR 1</text>
      <text x={x + 16} y={y + 102} fontSize="17" fontWeight="700" fill={ink} fontFamily={HAND} {...fit(pair)}>{pair}</text>
      <text x={x + 16} y={y + 130} fontSize="13" fontWeight="800" fill="#1e293b">IN NET</text>
      <text x={x + 82} y={y + 130} fontSize="17" fontWeight="700" fill={ink} fontFamily={HAND}>{g1}</text>
      {[0.6, 0.72, 0.84, 0.94].map((k, i) => <circle key={i} cx={x + w * k} cy={y + 18} r="5" fill={['#ef4444', '#3b82f6', '#22c55e', '#eab308'][i]} />)}
      <rect x={x + 20} y={y + h + 6} width={w - 40} height="6" rx="2" fill="#64748b" />
    </g>
  );
}

// The TV's frame and stand (the screen itself is TvScreen, in HTML).
function TvFrame({ tonight }) {
  return (
    <g pointerEvents="none">
      <rect x={TV.x - 8} y={TV.y - 8} width={TV.w + 16} height={TV.h + 16} rx="7" fill="#0a0d12" />
      <rect x={TV.x} y={TV.y} width={TV.w} height={TV.h} fill={tonight ? '#2a0c16' : '#0c1b31'} />
      <rect x={TV.x + TV.w / 2 - 4} y={TV.y + TV.h + 8} width="8" height="12" fill="#0a0d12" />
    </g>
  );
}

// The next game on the TV, with the sim buttons that were on the Next game
// card: play it (Game Day) or sim ahead. Sized in container units so it
// scales with the office.
function TvScreen({ lg, ng, run, onNav, reduce }) {
  const playoffs = lg.phase === 'playoffs';
  const sims = playoffs
    ? [[ng?.none ? 'Sim next day' : 'Quick sim', LightningIcon, 'playQuick'], ['Sim round', FastForwardIcon, 'simRound'], ['To the Cup', TrophyIcon, 'simPlayoffs']]
    : [['Quick sim', LightningIcon, 'playQuick'], ['Next day', CaretRightIcon, 'simDay'], ['1 week', FastForwardIcon, 'sim7'], ['To playoffs', FlagCheckeredIcon, 'simSeason']];
  const pos = { left: `${(TV.x / W) * 100}%`, top: `${(TV.y / H) * 100}%`, width: `${(TV.w / W) * 100}%`, height: `${(TV.h / H) * 100}%` };
  const simBtn = 'inline-flex min-w-0 items-center justify-center gap-[0.35em] rounded-[0.5em] bg-white/[0.08] px-[0.5em] py-[0.32em] font-medium text-white/85 outline-none transition-colors hover:bg-white/[0.16] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300/70 active:scale-[0.97]';
  const logo = (ab) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} alt="" className="h-[2.1em] w-[2.1em] shrink-0 object-contain" />
  );
  if (!ng) return null;
  return (
    <div className="absolute overflow-hidden [container-type:size]" style={pos} aria-label="Next game" role="region">
      <div className="flex h-full flex-col justify-between gap-[0.3em] p-[0.7em] text-white" style={{ fontSize: 'clamp(10.5px, 4.5cqw, 17px)' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[0.8em] font-extrabold tracking-[0.08em] text-sky-300">{playoffs ? 'PLAYOFFS' : ng.today ? 'GAME NIGHT' : 'NEXT GAME'}</span>
          {!ng.none && (
            <span className={`inline-flex shrink-0 items-center gap-[0.35em] rounded-full px-[0.55em] py-[0.1em] text-[0.75em] font-semibold ${ng.today ? 'bg-rose-500/25 text-rose-100' : 'bg-white/10 text-white/75'}`}>
              {ng.today && <motion.span className="h-[0.5em] w-[0.5em] rounded-full bg-rose-400" animate={reduce ? undefined : { opacity: [1, 0.3, 1] }} transition={{ duration: 1.2, repeat: Infinity }} />}
              {ng.when}
            </span>
          )}
        </div>
        {ng.none ? (
          <p className="text-center text-[0.85em] leading-snug text-white/75">{ng.none}</p>
        ) : (
          <>
            <div className="flex items-center justify-center gap-[0.5em]">
              {logo(ng.away)}
              <span className="text-[1.35em] font-extrabold">{ng.away}</span>
              <span className="text-[0.85em] text-white/50">@</span>
              <span className="text-[1.35em] font-extrabold">{ng.home}</span>
              {logo(ng.home)}
            </div>
            <div className="truncate text-center text-[0.72em] text-white/55">{ng.label.replace(' · ', ', ')}</div>
            <button
              type="button"
              onClick={() => onNav('gameday')}
              className="inline-flex w-full items-center justify-center gap-[0.4em] rounded-[0.55em] bg-blue-600 py-[0.35em] text-[0.9em] font-semibold outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-sky-300/70 active:scale-[0.98]"
            >
              {ng.today ? 'Head to the arena' : 'Go to Game Day'} <ArrowRightIcon className="h-[1em] w-[1em]" weight="bold" />
            </button>
          </>
        )}
        <div className={`grid gap-[0.3em] text-[0.82em] ${sims.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {sims.map(([label, Icon, what]) => (
            <button key={what} type="button" onClick={() => run(what)} className={simBtn}>
              <Icon className="h-[1em] w-[1em] shrink-0 text-white/60" weight="fill" /> <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function WallCalendar({ lg, next, deadlineThisMonth }) {
  const x = 604, y = 282, w = 58, h = 84;
  const d = next?.date ?? currentDate(lg);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#f8fafc" />
      <rect x={x} y={y} width={w} height="18" fill="#dc2626" />
      <circle cx={x + 14} cy={y - 2} r="3" fill="#475569" />
      <circle cx={x + w - 14} cy={y - 2} r="3" fill="#475569" />
      <text x={x + w / 2} y={y + 13} textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">{fmtDate(d, { month: 'short' }).toUpperCase()}</text>
      {next ? (
        <>
          <circle cx={x + w / 2} cy={y + 41} r="16" fill="none" stroke="#2563eb" strokeWidth="2.4" />
          <text x={x + w / 2} y={y + 48} textAnchor="middle" fontSize="20" fontWeight="800" fill="#0f172a">{d.getUTCDate()}</text>
          <text x={x + w / 2} y={y + 73} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">{next.home ? 'vs' : '@'} {next.opp}</text>
        </>
      ) : (
        <text x={x + w / 2} y={y + 52} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">No games</text>
      )}
      {deadlineThisMonth && <text x={x + w / 2} y={y + h + 13} textAnchor="middle" fontSize="9" fontWeight="800" fill="#fda4af">Deadline {deadlineThisMonth}</text>}
    </g>
  );
}

// The bookcase: Cups won this career on the top shelf (up to four), plaques
// for division titles and Presidents' Trophies, and books.
function Shelf({ hist }) {
  const x = 40, y = 236, w = 140, h = 164;
  const cups = Math.min(4, hist?.cups?.length ?? 0);
  const plaques = Math.min(4, (hist?.divisions?.length ?? 0) + (hist?.presidents?.length ?? 0));
  const cup = (cx, base, key) => (
    <g key={key}>
      <rect x={cx - 9} y={base - 10} width="18" height="10" fill="#cbd5e1" />
      <rect x={cx - 7} y={base - 22} width="14" height="12" fill="#e2e8f0" />
      <rect x={cx - 5} y={base - 32} width="10" height="10" fill="#cbd5e1" />
      <ellipse cx={cx} cy={base - 33} rx="11" ry="3.5" fill="#f8fafc" />
    </g>
  );
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#5a4130" />
      <rect x={x + 8} y={y + 8} width={w - 16} height={h - 16} fill="#3b2a1f" />
      {[y + 58, y + 108].map((sy) => <rect key={sy} x={x + 8} y={sy} width={w - 16} height="6" fill="#5a4130" />)}
      {Array.from({ length: cups }, (_, i) => cup(x + 26 + i * 30, y + 58, i))}
      {!cups && <text x={x + w / 2} y={y + 40} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.4)">space for a Cup</text>}
      {Array.from({ length: plaques }, (_, i) => <rect key={i} x={x + 18 + i * 27} y={y + 76} width="20" height="28" rx="2" fill="#c9a961" />)}
      {['#b91c1c', '#1d4ed8', '#047857', '#a16207', '#6d28d9', '#be185d', '#0e7490', '#b45309'].map((c, i) => (
        <rect key={c} x={x + 16 + i * 13} y={y + 150 - (34 + (i % 3) * 5)} width="11" height={34 + (i % 3) * 5} fill={c} />
      ))}
    </g>
  );
}

// The frame on the wall beside the shelf (office.js `art`): the club crest,
// a framed jersey with the top scorer's number, a pennant, or a championship
// banner for the club's latest Cup.
function WallArt({ lg, art, accent }) {
  const ab = lg.user;
  const x = 200, y = 244, w = 92, h = 74;
  const logo = (lx, ly, lw, lh) => <image href={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} x={lx} y={ly} width={lw} height={lh} preserveAspectRatio="xMidYMid meet" />;
  if (art === 'jersey') {
    const t = lg.teams[ab];
    const star = [...t.fwd, ...t.def].map((id) => lg.players[id]).filter(Boolean).sort((p, q) => ((q.s?.g ?? 0) + (q.s?.a ?? 0)) - ((p.s?.g ?? 0) + (p.s?.a ?? 0)) || (q.ovr ?? 0) - (p.ovr ?? 0))[0];
    const cx = x + w / 2;
    return (
      <g pointerEvents="none">
        <rect x={x - 4} y={y - 14} width={w + 8} height={h + 22} fill="#141922" stroke="#c9a961" strokeWidth="3" />
        <path d={`M ${cx - 20} ${y - 4} L ${cx - 38} ${y + 8} L ${cx - 30} ${y + 24} L ${cx - 22} ${y + 18} L ${cx - 22} ${y + 66} L ${cx + 22} ${y + 66} L ${cx + 22} ${y + 18} L ${cx + 30} ${y + 24} L ${cx + 38} ${y + 8} L ${cx + 20} ${y - 4} Q ${cx} ${y + 6} ${cx - 20} ${y - 4} Z`} fill={accent} />
        <rect x={cx - 22} y={y + 52} width="44" height="5" fill="rgba(255,255,255,0.75)" />
        <text x={cx} y={y + 30} textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">{star ? E.lastName(star).toUpperCase().slice(0, 10) : ''}</text>
        <text x={cx} y={y + 49} textAnchor="middle" fontSize="18" fontWeight="900" fill="#fff">{star?.no ?? ''}</text>
      </g>
    );
  }
  if (art === 'pennant') {
    return (
      <g pointerEvents="none">
        <rect x={x - 2} y={y + 6} width="6" height="58" fill="#7c5a43" />
        <path d={`M ${x + 4} ${y + 8} L ${x + w + 4} ${y + 32} L ${x + 4} ${y + 56} Z`} fill={accent} />
        <path d={`M ${x + 4} ${y + 8} L ${x + w + 4} ${y + 32} L ${x + 4} ${y + 56} Z`} fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" />
        {logo(x + 8, y + 16, 34, 32)}
        <text x={x + 48} y={y + 36} fontSize="12" fontWeight="900" fill="#fff">{ab}</text>
      </g>
    );
  }
  if (art === 'banner') {
    const cups = lg.teams[ab].fac?.hist?.cups ?? [];
    const yr = cups[cups.length - 1];
    return (
      <g pointerEvents="none">
        <path d={`M ${x + 6} ${y - 12} L ${x + w - 6} ${y - 12} L ${x + w - 6} ${y + 70} L ${x + w / 2} ${y + 84} L ${x + 6} ${y + 70} Z`} fill={accent} stroke="#e9d38f" strokeWidth="2" />
        {logo(x + w / 2 - 18, y - 6, 36, 30)}
        <text x={x + w / 2} y={y + 38} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fff">STANLEY CUP</text>
        <text x={x + w / 2} y={y + 49} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fff">CHAMPIONS</text>
        <text x={x + w / 2} y={y + 64} textAnchor="middle" fontSize="11" fontWeight="900" fill="#fde68a">{yr ? `${yr - 1}-${String(yr).slice(2)}` : ''}</text>
      </g>
    );
  }
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={w} height={h} fill="#141922" stroke="#c9a961" strokeWidth="3" />
      {logo(x + 8, y + 6, w - 16, h - 12)}
    </g>
  );
}

function Door() {
  const x = 804, y = 280, w = 112, h = 120;
  return (
    <g>
      <rect x={x - 8} y={y - 8} width={w + 16} height={h + 8} fill="#1e2530" />
      <rect x={x} y={y} width={w} height={h} fill="#6b4a33" />
      <rect x={x + 16} y={y + 12} width={w - 32} height="32" fill="#9fb7cf" opacity="0.55" />
      <rect x={x + 22} y={y + 54} width={w - 44} height="18" rx="2" fill="#e2c88a" />
      <text x={x + w / 2} y={y + 67} textAnchor="middle" fontSize="10" fontWeight="800" fill="#3b2a12">STAFF</text>
      <circle cx={x + w - 16} cy={y + h * 0.55} r="5" fill="#e5c07b" />
    </g>
  );
}

function Plant({ x, kind }) {
  if (kind === 'none') return null;
  const base = WALL_BOTTOM;
  return (
    <g pointerEvents="none">
      <rect x={x - 18} y={base - 42} width="36" height="42" fill={kind === 'cactus' ? '#b45f3c' : '#7c5a43'} />
      {kind === 'cactus' && (
        <g fill="#3f8a4a">
          <rect x={x - 9} y={base - 112} width="18" height="72" rx="9" />
          <rect x={x - 30} y={base - 92} width="14" height="34" rx="7" />
          <rect x={x - 22} y={base - 66} width="16" height="10" />
          <rect x={x + 16} y={base - 102} width="14" height="30" rx="7" />
          <rect x={x + 6} y={base - 80} width="14" height="10" />
        </g>
      )}
      {kind === 'snake' && [[-12, 66, -8], [-4, 92, -3], [5, 80, 4], [13, 60, 10]].map(([dx, len, lean], i) => (
        <path key={i} d={`M ${x + dx - 4} ${base - 40} Q ${x + dx + lean / 2} ${base - 40 - len / 2} ${x + dx + lean} ${base - 40 - len} Q ${x + dx + lean / 2 + 4} ${base - 40 - len / 2} ${x + dx + 4} ${base - 40} Z`} fill={i % 2 ? '#3c7a3a' : '#2f6331'} stroke="#c9d36a" strokeWidth="1" />
      ))}
      {kind === 'fern' && [[-18, -58, 18], [14, -66, 16], [0, -84, 20], [-24, -84, 13], [22, -90, 14]].map(([dx, dy, r], i) => <circle key={i} cx={x + dx} cy={base + dy} r={r} fill={i % 2 ? '#2f7a45' : '#24613a'} />)}
    </g>
  );
}

// A desk lamp at the left end of the desk (office.js `lamp`).
function Lamp({ kind, accent }) {
  if (kind === 'none') return null;
  const metal = kind === 'brass' ? '#c9a24f' : '#9ca3af';
  const shadeColor = kind === 'brass' ? '#2f5d3a' : accent;
  return (
    <g pointerEvents="none">
      <ellipse cx="96" cy="512" rx="30" ry="7" fill={metal} />
      <path d="M 96 508 L 82 452 L 118 410" fill="none" stroke={metal} strokeWidth="6" strokeLinecap="round" />
      <path d="M 100 392 L 150 402 L 140 432 L 96 420 Z" fill={shadeColor} />
      <ellipse cx="120" cy="430" rx="22" ry="5" fill="#fde68a" opacity="0.55" />
    </g>
  );
}

// Desk items, along the front.
// The computer (office.js `computer`): a laptop, or a desktop with one, two
// or three monitors. The main screen always has the scouting reports; the
// extra screens an analytics chart and a trade-market feed.
function ScoutingScreen({ lg, x, y, w, h }) {
  const pool = lg.fo?.draft?.pool?.length ?? null;
  const rows = ['Draft class reports', pool ? `${pool} prospects ranked` : 'Prospect rankings', 'Regional coverage'];
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#0f2238" />
      <rect x={x} y={y} width={w} height="16" fill="#1d4ed8" />
      <text x={x + 8} y={y + 12} fontSize="9.5" fontWeight="800" fill="#fff">SCOUTING</text>
      {rows.map((r, i) => (
        <g key={r}>
          <rect x={x + 8} y={y + 28 + i * 22} width="8" height="8" fill="#38bdf8" />
          <text x={x + 22} y={y + 36 + i * 22} fontSize="10" fill="#cbd5e1">{r}</text>
        </g>
      ))}
    </g>
  );
}
function ChartScreen({ x, y, w, h, accent }) {
  const bars = [0.45, 0.7, 0.55, 0.85, 0.6, 0.95];
  const bw = (w - 20) / bars.length;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#0f1d2e" />
      <text x={x + 8} y={y + 13} fontSize="9" fontWeight="800" fill="#93c5fd">ANALYTICS</text>
      {bars.map((v, i) => <rect key={i} x={x + 10 + i * bw} y={y + h - 8 - (h - 30) * v} width={bw - 5} height={(h - 30) * v} fill={i === bars.length - 1 ? accent : '#38bdf8'} opacity={i === bars.length - 1 ? 1 : 0.7} />)}
      <polyline points={bars.map((v, i) => `${x + 10 + i * bw + (bw - 5) / 2},${y + h - 14 - (h - 30) * v}`).join(' ')} fill="none" stroke="#fde68a" strokeWidth="1.5" />
    </g>
  );
}
function MarketScreen({ x, y, w, h }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#1a1626" />
      <text x={x + 8} y={y + 13} fontSize="9" fontWeight="800" fill="#c4b5fd">TRADE MARKET</text>
      {[0.85, 0.6, 0.75, 0.5].map((v, i) => (
        <g key={i}>
          <rect x={x + 8} y={y + 24 + i * 17} width={(w - 16) * v} height="5" rx="2" fill="#a78bfa" opacity="0.6" />
          <rect x={x + 8} y={y + 32 + i * 17} width={(w - 16) * v * 0.6} height="4" rx="2" fill="#475569" />
        </g>
      ))}
    </g>
  );
}
// A monitor on a stand: bezel, screen (children), neck and foot.
function Monitor({ x, y, w, h, children }) {
  return (
    <g>
      <rect x={x + w / 2 - 5} y={y + h} width="10" height={DESK_TOP + 6 - (y + h)} fill="#374151" />
      <rect x={x + w / 2 - 26} y={DESK_TOP + 2} width="52" height="7" rx="3" fill="#4b5563" />
      <rect x={x} y={y} width={w} height={h} rx="5" fill="#111827" />
      {children}
    </g>
  );
}
function Computer({ lg, kind, accent }) {
  if (kind === 'laptop') {
    const x = 330, y = 316, w = 190, h = 126;
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx="6" fill="#1f2937" />
        <ScoutingScreen lg={lg} x={x + 8} y={y + 8} w={w - 16} h={h - 16} />
        <rect x={x - 22} y={y + h} width={w + 44} height="16" rx="4" fill="#9ca3af" />
        <rect x={x + w / 2 - 26} y={y + h + 4} width="52" height="6" rx="2" fill="#6b7280" />
      </g>
    );
  }
  const keyboard = (cx) => <rect x={cx - 70} y={DESK_TOP + 18} width="140" height="12" rx="3" fill="#d1d5db" />;
  if (kind === 'desktop') {
    const x = 318, y = 300, w = 214, h = 122;
    return (
      <g>
        <Monitor x={x} y={y} w={w} h={h}><ScoutingScreen lg={lg} x={x + 7} y={y + 7} w={w - 14} h={h - 14} /></Monitor>
        {keyboard(x + w / 2)}
      </g>
    );
  }
  if (kind === 'dual') {
    const y = 314, h = 106;
    return (
      <g>
        <Monitor x={286} y={y} w={158} h={h}><ScoutingScreen lg={lg} x={293} y={y + 7} w={144} h={h - 14} /></Monitor>
        <Monitor x={450} y={y + 4} w={146} h={h - 6}><ChartScreen x={457} y={y + 11} w={132} h={h - 20} accent={accent} /></Monitor>
        {keyboard(365)}
      </g>
    );
  }
  // Command centre: three screens, between the clipboard and the calendar.
  const y = 316, h = 100;
  return (
    <g>
      <Monitor x={228} y={y + 6} w={112} h={h - 8}><ChartScreen x={234} y={y + 12} w={100} h={h - 20} accent={accent} /></Monitor>
      <Monitor x={346} y={y} w={132} h={h}><ScoutingScreen lg={lg} x={352} y={y + 6} w={120} h={h - 12} /></Monitor>
      <Monitor x={484} y={y + 6} w={112} h={h - 8}><MarketScreen x={490} y={y + 12} w={100} h={h - 20} /></Monitor>
      {keyboard(412)}
    </g>
  );
}

function Phone({ offers, reduce }) {
  const x = 580, y = 450, w = 104, h = 52;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="8" fill="#1f2937" />
      <rect x={x - 6} y={y - 14} width={w + 12} height="20" rx="10" fill="#111827" />
      {Array.from({ length: 9 }, (_, i) => <rect key={i} x={x + 14 + (i % 3) * 18} y={y + 14 + Math.floor(i / 3) * 11} width="12" height="7" rx="1.5" fill="#374151" />)}
      {offers > 0 ? (
        <>
          <motion.circle cx={x + w - 16} cy={y + 18} r="6" fill="#fbbf24" animate={reduce ? undefined : { opacity: [1, 0.25, 1] }} transition={{ duration: 1.1, repeat: Infinity }} />
          <circle cx={x + w + 6} cy={y - 18} r="13" fill="#f59e0b" />
          <text x={x + w + 6} y={y - 12.5} textAnchor="middle" fontSize="15" fontWeight="800" fill="#1a1406">{offers}</text>
        </>
      ) : <circle cx={x + w - 16} cy={y + 18} r="6" fill="#374151" />}
    </g>
  );
}

function Folders() {
  return (
    <g>
      <rect x={712} y={474} width={124} height={30} rx="2" fill="#c9a24f" />
      <rect x={718} y={462} width={124} height={30} rx="2" fill="#e4c47c" />
      <rect x={724} y={454} width={40} height={12} rx="2" fill="#e4c47c" />
      <text x={780} y={482} textAnchor="middle" fontSize="10" fontWeight="800" fill="#5b4310">CONTRACTS</text>
    </g>
  );
}

function Clipboard({ tonight, next }) {
  const x = 172, y = 420, w = 110, h = 110;
  const g = tonight ?? next;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="5" fill="#a16207" />
      <rect x={x + 9} y={y + 14} width={w - 18} height={h - 22} fill="#f8fafc" />
      <rect x={x + w / 2 - 20} y={y - 4} width="40" height="14" rx="3" fill="#94a3b8" />
      <text x={x + w / 2} y={y + 34} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a">GAME DAY</text>
      <text x={x + w / 2} y={y + 58} textAnchor="middle" fontSize="15" fontWeight="800" fill="#1d4ed8" fontFamily={HAND}>{g ? `${g.home ? 'vs' : '@'} ${g.opp}` : 'No game'}</text>
      <text x={x + w / 2} y={y + 78} textAnchor="middle" fontSize="9.5" fill="#475569">{tonight ? 'Tonight' : g ? fmtDate(g.date) : ''}</text>
    </g>
  );
}

function Mug({ kind, accent }) {
  if (kind === 'none') return null;
  const c = kind === 'white' ? '#e5e7eb' : kind === 'black' ? '#1f2329' : accent;
  accent = c;
  return (
    <g pointerEvents="none">
      <rect x={878} y={466} width={40} height={46} rx="5" fill={accent} />
      <path d="M 918 476 q 16 0 16 14 q 0 14 -16 14" fill="none" stroke={accent} strokeWidth="6" />
      <rect x={878} y={466} width={40} height={8} rx="3" fill="rgba(255,255,255,0.25)" />
    </g>
  );
}

// ---------------------------------------------------------------------------
// The room
// ---------------------------------------------------------------------------

export default function GmOffice({ lg, onNav, run, ng, act }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(null);
  const [decorating, setDecorating] = useState(false);
  const decor = OFF.officeStyle(lg);
  const t = lg.teams[lg.user];
  const accent = t.accent ?? '#3b82f6';
  const offers = (lg.fo?.offers ?? []).length;

  const games = userGamesByDate(lg);
  const sorted = [...games.values()].sort((a, b) => a.date - b.date);
  const next = lg.phase === 'regular' ? sorted.find((e) => !e.result) ?? null : null;
  const todayKey = lg.phase === 'regular' && lg.day < lg.nDays ? dateKey(currentDate(lg)) : null;
  const today = todayKey ? games.get(todayKey) : null;
  const tonight = today && !today.result ? today : null;
  const night = decor.view === 'night' || (decor.view === 'auto' && !!tonight);
  // Walls, floor and desk from the decor; the club colour options are the
  // accent, darkened to sit behind everything else.
  const wallBase = OFF.OFFICE_OPTIONS.wall.options[decor.wall].color ?? shade(accent, -0.68);
  const wall = night ? shade(wallBase, -0.14) : wallBase;
  const floorOpt = OFF.OFFICE_OPTIONS.floor.options[decor.floor];
  const floor = floorOpt.color ?? shade(accent, -0.55);
  const desk = OFF.OFFICE_OPTIONS.desk.options[decor.desk];
  const dl = lg.phase === 'regular' && lg.fo?.deadline != null && lg.day <= lg.fo.deadline ? dayDate(lg, lg.fo.deadline) : null;
  const deadlineThisMonth = dl && next && dl.getUTCMonth() === next.date.getUTCMonth() ? fmtDate(dl) : null;

  const spot = (id, label, hint, at, tab, children) => (
    <Spot id={id} label={label} hint={hint} at={at} hover={hover} setHover={setHover} onOpen={() => onNav(tab)}>{children}</Spot>
  );

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0d1118]" aria-label="Your office">
      <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group" aria-label="Office. Each object opens part of the front office.">
        {/* Wall, wainscot, floor, and the desk across the front. */}
        <rect x="0" y="0" width={W} height={WALL_BOTTOM} fill={wall} />
        <rect x="0" y="0" width={W} height="14" fill={shade(wall, 0.14)} />
        <rect x="0" y="330" width={W} height={WALL_BOTTOM - 330} fill={shade(wall, -0.2)} />
        <rect x="0" y="326" width={W} height="5" fill={shade(wall, 0.16)} />
        <rect x="0" y={WALL_BOTTOM} width={W} height={DESK_TOP - WALL_BOTTOM} fill={floor} />
        {floorOpt.line && [150, 330, 520, 700, 870].map((x) => <line key={x} x1={x} y1={WALL_BOTTOM} x2={x - 20} y2={DESK_TOP} stroke={floorOpt.line} strokeWidth="2" />)}

        {spot('board', 'Lines', 'Your lines, on the whiteboard', [167, 50], 'lines', <Whiteboard lg={lg} ink={shade(accent, -0.3)} />)}
        {spot('window', 'Facilities', 'Your arena, out the window', [443, 36], 'facilities', <Window lg={lg} night={night} />)}
        <TvFrame tonight={!!tonight} />
        {spot('calendar', 'Schedule', next ? `Next: ${next.home ? 'vs' : '@'} ${next.opp}, ${fmtDate(next.date)}` : 'No games scheduled', [633, 276], 'schedule', <WallCalendar lg={lg} next={next} deadlineThisMonth={deadlineThisMonth} />)}
        {spot('shelf', 'Playoffs and history', `${t.fac?.hist?.cups?.length ?? 0} Stanley Cups this career`, [110, 230], 'playoffs', <Shelf hist={t.fac?.hist} />)}
        <WallArt lg={lg} art={decor.art} accent={accent} />
        <Plant x={724} kind={decor.plant} />
        {spot('door', 'Coaches and scouts', 'Down the hall to your staff', [860, 272], 'staff', <Door />)}

        {/* The desk. */}
        <rect x="0" y={DESK_TOP} width={W} height={H - DESK_TOP} fill={desk.body} />
        <rect x="0" y={DESK_TOP} width={W} height="8" fill={desk.top} />
        <rect x="0" y={H - 10} width={W} height="10" fill={desk.edge} />
        <Lamp kind={decor.lamp} accent={accent} />
        <Mug kind={decor.mug} accent={accent} />
        {spot('laptop', 'Scouting', 'Reports on the draft class', [decor.computer === 'command' ? 412 : decor.computer === 'dual' ? 365 : 425, decor.computer === 'laptop' ? 308 : 296], 'scouting', <Computer lg={lg} kind={decor.computer} accent={accent} />)}
        {spot('clipboard', 'Game Day', tonight ? 'Your game is tonight' : 'Your next game', [227, 412], 'gameday', <Clipboard tonight={tonight} next={next} />)}
        {spot('phone', 'Trades', offers ? `${offers} ${offers === 1 ? 'offer' : 'offers'} waiting` : 'No calls right now', [632, 430], 'trades', <Phone offers={offers} reduce={reduce} />)}
        {spot('folders', 'Roster and cap', 'Contracts and the cap', [777, 448], 'roster', <Folders />)}
      </svg>

      <TvScreen lg={lg} ng={ng} run={run} onNav={onNav} reduce={reduce} />

      {hover && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full" style={{ left: `${(hover.at[0] / W) * 100}%`, top: `${(hover.at[1] / H) * 100}%` }}>
          <div className="mb-1 whitespace-nowrap rounded-lg border border-white/15 bg-[#0b0f16]/95 px-2.5 py-1.5 text-center shadow-lg">
            <div className="text-[12.5px] font-semibold text-white">{hover.label}</div>
            {hover.hint && <div className="text-[11px] text-white/60">{hover.hint}</div>}
          </div>
        </div>
      )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-white/[0.07] bg-[#0b0f16]/70 px-4 py-2.5 text-[12px]">
        <span className="text-white/75">
          <span className="font-semibold text-white">{fmtDate(currentDate(lg), { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          {tonight && <span className="ml-2 text-rose-200">Game night</span>}
        </span>
        <span className="flex items-center gap-3">
          <span className="hidden text-white/50 sm:inline">Click anything in the office to open it.</span>
          {act && (
            <button
              type="button"
              onClick={() => setDecorating(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 font-medium text-white/85 outline-none transition-colors hover:bg-white/[0.1] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400/60"
            >
              <PaintBrushIcon size={14} /> Decorate
            </button>
          )}
        </span>
      </div>
      {decorating && <OfficeDecorator lg={lg} act={act} onClose={() => setDecorating(false)} />}
    </section>
  );
}
