'use client';

// Game Day's arena: the host club's building (from the Facilities campus
// drawing) on a game night, ringed by fans. The crowd is the attendance
// model below: how full the building is depends on the arena, both teams'
// form, the opponent, the day of the week and the playoffs. Home games show
// the user's arena; road games the opponent's, in their colours. Clicking the
// arena drops the puck (plays the game live).

import { useState } from 'react';
import { PlayIcon, LightningIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import { dayDate, fmtDate, isToday } from '@/lib/sim/calendar';
import { btn, eyebrow } from './ui';
import { P, pts, Flat, Box } from './iso';
import { Arena, Tree, Person, SKIN } from './FacilitiesView';

// Real home arenas and their hockey capacities (2025-26).
const ARENAS = {
  ANA: ['Honda Center', 17174], BOS: ['TD Garden', 17850], BUF: ['KeyBank Center', 19070], CGY: ['Scotiabank Saddledome', 19289],
  CAR: ['Lenovo Center', 18680], CHI: ['United Center', 19717], COL: ['Ball Arena', 18007], CBJ: ['Nationwide Arena', 18144],
  DAL: ['American Airlines Center', 18532], DET: ['Little Caesars Arena', 19515], EDM: ['Rogers Place', 18347], FLA: ['Amerant Bank Arena', 19250],
  LAK: ['Crypto.com Arena', 18230], MIN: ['Grand Casino Arena', 17954], MTL: ['Bell Centre', 21105], NSH: ['Bridgestone Arena', 17159],
  NJD: ['Prudential Center', 16514], NYI: ['UBS Arena', 17255], NYR: ['Madison Square Garden', 18006], OTT: ['Canadian Tire Centre', 18652],
  PHI: ['Xfinity Mobile Arena', 19500], PIT: ['PPG Paints Arena', 18387], SJS: ['SAP Center', 17562], SEA: ['Climate Pledge Arena', 17151],
  STL: ['Enterprise Center', 18096], TBL: ['Benchmark International Arena', 19092], TOR: ['Scotiabank Arena', 18800], UTA: ['Delta Center', 16020],
  VAN: ['Rogers Arena', 18910], VGK: ['T-Mobile Arena', 17500], WSH: ['Capital One Arena', 18573], WPG: ['Canada Life Centre', 15225],
};
export const arenaOf = (lg, ab) => {
  const [name, cap] = ARENAS[ab] ?? [`${lg.teams[ab]?.name ?? ab} Arena`, 18000];
  // A bigger building seats a few more.
  const lv = lg.teams[ab]?.fac?.lv?.arena ?? 3;
  return { name, capacity: Math.round(cap * (1 + (lv - 3) * 0.02)) };
};

// The user's next game: { g, day, playoff, label } or null.
function nextGame(lg) {
  if (lg.phase === 'regular') {
    for (let d = lg.day; d < lg.nDays; d++) {
      const g = E.userGameOn(lg, d);
      if (g) return { h: g.h, a: g.a, day: d, playoff: false };
    }
    return null;
  }
  if (lg.phase === 'playoffs') {
    const round = lg.po.rounds[lg.po.round - 1];
    const se = round?.find((s) => E.inSeries(lg, s));
    if (!se || se.w) return null;
    const [h, a] = E.seriesHomeAway(se);
    return { h, a, day: null, playoff: true, label: `${E.ROUND_NAMES[lg.po.round - 1]} · Game ${se.hw + se.lw + 1}` };
  }
  return null;
}

// How full the building is, and why.
export function crowdFor(lg, game) {
  const host = game.h, opp = game.a;
  const { capacity } = arenaOf(lg, host);
  const factors = [];
  const add = (label, v) => { if (Math.abs(v) >= 0.005) factors.push({ label, v }); };
  let fill = 0.8;
  if (game.playoff) {
    add('Playoff hockey', 0.2);
    fill = 1;
  } else {
    const t = lg.teams[host];
    const lv = t.fac?.lv?.arena ?? 3;
    add(`Arena level ${lv}`, (lv - 3) * 0.03);
    add('Fan Plaza', (t.fac?.lv?.fanzone ?? 0) * 0.01);
    const pctOf = (ab) => { const r = lg.rec[ab]; const gp = E.gpOf(r); return gp >= 5 ? E.pts(r) / (gp * 2) : 0.55; };
    add(pctOf(host) >= 0.55 ? 'Team on a roll' : 'Team form', (pctOf(host) - 0.55) * 0.6);
    const strk = lg.rec[host].strk ?? '';
    const n = Number(strk.slice(1)) || 0;
    if (strk.startsWith('W') && n >= 3) add(`Won ${n} straight`, 0.03);
    if (strk.startsWith('L') && n >= 4) add(`Lost ${n} straight`, -0.03);
    add(`${lg.teams[opp].name} in town`, (pctOf(opp) - 0.55) * 0.25);
    if (lg.teams[opp].div === t.div) add('Division rival', 0.04);
    if (game.day != null) {
      const wd = dayDate(lg, game.day).getUTCDay();
      if (wd === 5 || wd === 6) add('Weekend game', 0.03);
      else if (wd === 1 || wd === 2) add('Early-week game', -0.02);
    }
    fill = 0.8 + factors.reduce((s, f) => s + f.v, 0);
  }
  fill = Math.max(0.55, Math.min(1, fill));
  const buzz = fill >= 0.995 ? 'Sold out' : fill >= 0.93 ? 'Electric' : fill >= 0.85 ? 'Loud' : fill >= 0.74 ? 'Steady' : 'Quiet';
  return { fill, capacity, attendance: Math.round(capacity * fill), buzz, factors: factors.sort((x, y) => Math.abs(y.v) - Math.abs(x.v)) };
}

// A small, repeatable random stream, so the crowd doesn't reshuffle on every
// render.
function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (str) => [...str].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

// Scene layout, in iso grid units.
const A = { cx: 10, cy: 7.6, a: 4.2, b: 3.5 };
const AVENUE = [0, 14.3, 21, 15.2];
const SIDE = [0.4, 0, 1.2, 16];
const LOT = { x: 17.6, y: 0.5, w: 3.2, d: 4.2 };
const onAvoid = (x, y) =>
  (y > AVENUE[1] - 0.3 && y < AVENUE[3] + 0.3) || (x > SIDE[0] - 0.3 && x < SIDE[2] + 0.3) ||
  (x > LOT.x - 0.3 && y < LOT.y + LOT.d + 0.3) || (x > 15.2 && x < 17.6 && y > 11 && y < 13.4);

function buildCrowd(seed, n, colors) {
  const r = rng(seed);
  const out = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 6) {
    // Half the crowd gathers at the doors (the front of the building).
    const t = r() < 0.5 ? Math.PI / 4 + (r() - 0.5) * 1.6 : r() * Math.PI * 2;
    const k = 1.12 + r() ** 1.6 * 0.75;
    const x = A.cx + A.a * k * Math.cos(t), y = A.cy + A.b * k * Math.sin(t);
    if (x < 0.3 || y < 0.3 || x > 20.5 || y > 14 || onAvoid(x, y)) continue;
    const c = r();
    const color = c < colors.home ? colors.a : c < colors.home + colors.away ? colors.b : c < 0.9 ? '#f8fafc' : '#64748b';
    out.push({ x, y, color, skin: SKIN[Math.floor(r() * SKIN.length)], delay: -(r() * 2).toFixed(2), sign: r() < 0.07 });
  }
  return out.sort((p, q) => p.x + p.y - (q.x + q.y));
}

function Fan({ f }) {
  const [sx, sy] = P(f.x, f.y);
  return (
    <g transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)}) scale(1.25)`}>
      <g className="fan" style={{ animationDelay: `${f.delay}s` }}>
        <rect x="-1.8" y="-6.2" width="3.6" height="6.2" rx="1.4" fill={f.color} />
        <circle cy="-8" r="1.9" fill={f.skin} />
        {f.sign && <rect x="-3.6" y="-16" width="7.2" height="4.6" rx="0.6" fill="#f8fafc" stroke={f.color} strokeWidth="0.8" />}
      </g>
    </g>
  );
}

function Skyline({ seed }) {
  const r = rng(seed);
  const out = [];
  for (let x = -600; x < 720; x += 28 + r() * 30) {
    const w = 26 + r() * 34, h = 60 + r() * 190, top = 170 - h;
    out.push(<rect key={`b${x}`} x={x} y={top} width={w} height={h + 200} fill={r() < 0.5 ? '#141a2a' : '#10151f'} />);
    for (let wy = top + 8; wy < 160; wy += 11) {
      for (let wx = x + 5; wx < x + w - 5; wx += 8) if (r() < 0.22) out.push(<rect key={`w${wx}-${wy}`} x={wx} y={wy} width="3" height="4" fill="rgba(253,224,71,0.55)" />);
    }
  }
  return <g aria-hidden="true">{out}</g>;
}

const BUZZ_TONE = { 'Sold out': 'bg-amber-300 text-[#1a1406]', Electric: 'bg-amber-300/90 text-[#1a1406]', Loud: 'bg-blue-500 text-white', Steady: 'bg-white/15 text-white', Quiet: 'bg-white/10 text-white/70' };

export default function ArenaScene({ lg, run }) {
  const [hover, setHover] = useState(false);
  const game = nextGame(lg);
  const host = game?.h ?? lg.user;
  const home = host === lg.user;
  const hostT = lg.teams[host];
  const arena = arenaOf(lg, host);
  const crowd = game ? crowdFor(lg, game) : null;
  const lv = hostT.fac?.lv?.arena ?? 3;
  const tonight = game && (game.playoff || isToday(lg, game.day));
  const when = !game ? null : game.playoff ? game.label : tonight ? 'Tonight' : fmtDate(dayDate(lg, game.day), { weekday: 'long', month: 'short', day: 'numeric' });
  const other = game ? (home ? game.a : game.h) : null;

  // Fans on the plaza: a full house fills it; an off night leaves a few.
  const n = crowd ? Math.round(50 + crowd.fill * 340) : 24;
  const colors = { a: hostT.accent, b: other ? lg.teams[other].accent : hostT.accent, home: 0.58, away: game ? 0.14 : 0 };
  const fans = buildCrowd(hash(`${host}-${game?.day ?? 'off'}-${lg.season}`), n, colors);
  const behind = fans.filter((f) => f.x + f.y < A.cx + A.cy - 1.5);
  const front = fans.filter((f) => f.x + f.y >= A.cx + A.cy - 1.5);
  const fast = crowd && crowd.fill >= 0.93;

  // Fans streaming in from the avenue and the parking lot.
  const door = P(A.cx + A.a * 1.05 * Math.cos(Math.PI / 4), A.cy + A.b * 1.05 * Math.sin(Math.PI / 4));
  const sources = [P(2, 14.75), P(20, 14.75), P(0.8, 3), P(0.8, 12), P(LOT.x + 1, LOT.y + LOT.d + 0.4), P(12, 14.75), P(6, 14.75)];
  const walkers = crowd ? Math.round(6 + crowd.fill * 22) : 3;
  const path = (a, b) => `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} L ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;

  const plaza = [];
  for (let i = 0; i <= 48; i++) { const t = (i / 48) * Math.PI * 2; plaza.push(P(A.cx + A.a * 1.95 * Math.cos(t), A.cy + A.b * 1.95 * Math.sin(t))); }
  const doorGlow = [];
  for (let i = 0; i <= 12; i++) { const t = 0.35 + (i / 12) * 0.9; doorGlow.push(P(A.cx + A.a * Math.cos(t), A.cy + A.b * Math.sin(t), 0)); }
  for (let i = 12; i >= 0; i--) { const t = 0.35 + (i / 12) * 0.9; doorGlow.push(P(A.cx + A.a * Math.cos(t), A.cy + A.b * Math.sin(t), 9)); }
  const roofTop = P(A.cx, A.cy, 34 + lv * 8 + 4);
  const [mx, my] = P(16.4, 12.2);
  const canPlay = !!game && lg.phase !== 'done';

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0a0e17]" aria-label={`${arena.name}${crowd ? `, ${crowd.buzz.toLowerCase()} crowd` : ''}`}>
      <svg viewBox="-520 40 1160 500" preserveAspectRatio="xMidYMid slice" className="block h-[300px] w-full sm:h-[380px]" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="as-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#070a14" />
            <stop offset="100%" stopColor="#1b1733" />
          </linearGradient>
          <radialGradient id="as-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={crowd ? 'rgba(253,224,71,0.35)' : 'rgba(148,163,184,0.12)'} />
            <stop offset="100%" stopColor="rgba(253,224,71,0)" />
          </radialGradient>
          <linearGradient id="as-beam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="rgba(254,249,195,0.6)" />
            <stop offset="100%" stopColor="rgba(254,249,195,0)" />
          </linearGradient>
          <style>{`
            .fan { animation: fanbob 1.7s ease-in-out infinite; transform-box: fill-box; transform-origin: bottom; }
            .fast .fan { animation-duration: 0.9s; }
            @keyframes fanbob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.6px); } }
            @media (prefers-reduced-motion: reduce) { .fan { animation: none; } .as-motion { display: none; } }
          `}</style>
        </defs>
        <rect x="-700" y="-100" width="1500" height="800" fill="url(#as-sky)" />
        <Skyline seed={hash(host)} />
        <polygon points={pts([P(0, 0), P(21, 0), P(21, 16), P(0, 16)])} fill="#122018" />
        <polygon points={pts(plaza)} fill="#232a35" />
        <Flat x={AVENUE[0]} y={AVENUE[1]} w={AVENUE[2] - AVENUE[0]} d={AVENUE[3] - AVENUE[1]} fill="#2b313b" />
        <Flat x={SIDE[0]} y={SIDE[1]} w={SIDE[2] - SIDE[0]} d={SIDE[3] - SIDE[1]} fill="#2b313b" />
        <Flat x={LOT.x} y={LOT.y} w={LOT.w} d={LOT.d} fill="#262b33" />
        {Array.from({ length: 12 }, (_, i) => {
          const c = ['#ef4444', '#e5e7eb', '#3b82f6', '#fbbf24', '#94a3b8', hostT.accent][i % 6];
          const on = crowd ? i < 4 + crowd.fill * 8 : i < 2;
          return on ? <Box key={`car${i}`} x={LOT.x + 0.35 + (i % 4) * 0.72} y={LOT.y + 0.4 + Math.floor(i / 4) * 1.3} w={0.32} d={0.6} h={3} color={c} /> : null;
        })}
        {[[3, 1.4], [6.5, 0.6], [2.2, 5], [2.4, 10.6], [19.6, 7.5], [20.2, 10.4], [14, 13.6], [4.2, 13.6]].map(([x, y]) => <Tree key={`${x}-${y}`} x={x} y={y} />)}
        <ellipse cx={P(A.cx, A.cy)[0]} cy={P(A.cx, A.cy)[1]} rx="330" ry="190" fill="url(#as-glow)" />

        <g className={fast ? 'fast' : ''}>{behind.map((f, i) => <Fan key={`b${i}`} f={f} />)}</g>

        <g
          role={canPlay ? 'button' : undefined}
          tabIndex={canPlay ? 0 : undefined}
          aria-label={canPlay ? 'Play the game live' : undefined}
          className={canPlay ? 'cursor-pointer outline-none' : ''}
          onClick={() => canPlay && run('playLive')}
          onKeyDown={(e) => { if (canPlay && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); run('playLive'); } }}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onFocus={() => setHover(true)}
          onBlur={() => setHover(false)}
        >
          <Arena ab={host} lg={lg} plan={{ arena: A }} lv={lv} hi={hover && canPlay} />
          <polygon points={pts(doorGlow)} fill={crowd ? 'rgba(253,224,71,0.45)' : 'rgba(148,163,184,0.2)'} />
        </g>

        {crowd && (
          <g className="as-motion" aria-hidden="true">
            {[[0, -1], [1, 1]].map(([i, dir]) => (
              <g key={i} opacity="0.5">
                <polygon points={`${roofTop[0]},${roofTop[1]} ${roofTop[0] - 16},${roofTop[1] - 240} ${roofTop[0] + 16},${roofTop[1] - 240}`} fill="url(#as-beam)" />
                <animateTransform attributeName="transform" type="rotate" values={`${dir * -30} ${roofTop[0]} ${roofTop[1]}; ${dir * 30} ${roofTop[0]} ${roofTop[1]}; ${dir * -30} ${roofTop[0]} ${roofTop[1]}`} dur={`${7 + i * 2.5}s`} repeatCount="indefinite" />
              </g>
            ))}
          </g>
        )}

        <g className={fast ? 'fast' : ''}>{front.map((f, i) => <Fan key={`f${i}`} f={f} />)}</g>

        <g className="as-motion">
          {Array.from({ length: walkers }, (_, i) => {
            const from = sources[i % sources.length];
            const c = i % 5 === 4 && other ? lg.teams[other].accent : i % 3 === 2 ? '#f8fafc' : hostT.accent;
            return <Person key={`w${i}`} path={path(from, door)} dur={14 + (i % 6) * 2.5} begin={(i * 2.3) % 18} color={c} skin={SKIN[i % SKIN.length]} scale={1.25} />;
          })}
        </g>

        {/* The marquee on the plaza. */}
        <g aria-hidden="true">
          <line x1={mx} y1={my} x2={mx} y2={my - 34} stroke="#64748b" strokeWidth="3" />
          <rect x={mx - 70} y={my - 86} width="140" height="54" rx="4" fill="#05070c" stroke={hostT.accent} strokeWidth="2" />
          <text x={mx} y={my - 70} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fde68a" letterSpacing="1.5">{game ? (game.playoff ? 'PLAYOFFS' : tonight ? 'TONIGHT' : 'NEXT GAME') : lg.phase === 'playoffs' ? 'SEASON OVER' : 'OFF NIGHT'}</text>
          <text x={mx} y={my - 50} textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff">{game ? `${game.a} @ ${game.h}` : E.recStr(lg, host)}</text>
          <text x={mx} y={my - 38} textAnchor="middle" fontSize="8.5" fill="rgba(255,255,255,0.65)">{arena.name.toUpperCase()}</text>
        </g>
      </svg>

      {/* Overlays */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 bg-gradient-to-b from-[#070a14]/90 to-transparent p-4 sm:p-5">
        <div className="min-w-0">
          <div className={eyebrow}>{when ?? 'No game scheduled'}{game ? ` · ${home ? 'Home' : 'Road'} game` : ''}</div>
          <div className="truncate text-xl font-semibold text-white sm:text-2xl">{arena.name}</div>
          <div className="text-[12.5px] text-white/65">
            {game ? (home ? `${lg.teams[game.a].name} visit` : `You visit the ${hostT.name}`) : `Home of the ${hostT.name}`}
          </div>
        </div>
        {crowd && (
          <div className="rounded-xl border border-white/[0.1] bg-[#070a14]/80 px-3.5 py-2.5 text-right backdrop-blur">
            <div className="flex items-center justify-end gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${BUZZ_TONE[crowd.buzz]}`}>{crowd.buzz}</span>
            </div>
            <div className="mt-1 font-mono text-[20px] font-semibold text-white">{crowd.attendance.toLocaleString()}</div>
            <div className="text-[11px] text-white/55">of {crowd.capacity.toLocaleString()} · {Math.round(crowd.fill * 100)}% full</div>
            <ul className="mt-1.5 hidden flex-col gap-0.5 sm:flex">
              {crowd.factors.slice(0, 4).map((f) => (
                <li key={f.label} className="flex justify-end gap-2 text-[11px]">
                  <span className="text-white/65">{f.label}</span>
                  <span className={`w-9 font-mono ${f.v > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{f.v > 0 ? '+' : ''}{Math.round(f.v * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 bg-gradient-to-t from-[#070a14]/90 to-transparent p-4 sm:p-5">
        {canPlay ? (
          <>
            <button type="button" className={btn.primary} onClick={() => run('playLive')}><PlayIcon size={14} weight="fill" /> Drop the puck</button>
            <button type="button" className={btn.ghost} onClick={() => run('playQuick')}>Quick sim</button>
            <span className={`ml-auto hidden items-center gap-1.5 text-[12px] text-white/60 transition-opacity sm:flex ${hover ? 'opacity-100' : 'opacity-70'}`}>
              <LightningIcon size={13} weight="fill" className="text-amber-300" /> {home ? 'Your fans are filing in.' : 'A road crowd waits.'} Click the arena to play live.
            </span>
          </>
        ) : (
          <span className="text-[12.5px] text-white/60">{lg.phase === 'done' ? 'The season is over. Head to the offseason.' : 'No game on the schedule right now.'}</span>
        )}
      </div>
    </section>
  );
}
