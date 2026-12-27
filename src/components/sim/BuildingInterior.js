'use client';

// Inside a major building (Arena, Practice Facility): its rooms laid out as
// an isometric floor plan, each drawn with furniture that grows with its
// level and upgraded on its own. The Arena's Trophy Room shows the club's
// history: real Cups as banners, and everything won in this career as gold
// banners, trophies and retired numbers.

import { useState } from 'react';
import { ArrowLeftIcon, HammerIcon, TrophyIcon } from '@phosphor-icons/react';
import * as F from '@/lib/sim/facilities';
import { btn, surface, eyebrow, Panel } from './ui';
import { runAction } from './gmUi';
import { P, pts, Box, Flat, Ice, WallX, WallY, shade } from './iso';

const ROOM_W = 5, ROOM_D = 4.2, GAP = 0.35, WALL = 36;
const FLOOR = {
  trophy: '#2c2a22', locker: '#262d3a', gym: '#23282f', recovery: '#1f2a33', vip: '#2b2433', store: '#262b2a',
  rink: '#1f2733', skills: '#232b36', film: '#1d2230', weights: '#23282f',
};

function slotOf(i, cols) {
  return { x: (i % cols) * (ROOM_W + GAP), y: Math.floor(i / cols) * (ROOM_D + GAP) };
}

// ---------------------------------------------------------------------------
// Room contents
// ---------------------------------------------------------------------------

function Cup({ x, y, z, scale = 1 }) {
  const [cx, cy] = P(x, y, z);
  const s = scale;
  return (
    <g>
      <rect x={cx - 5 * s} y={cy - 7 * s} width={10 * s} height={7 * s} fill="#cbd5e1" />
      <rect x={cx - 4 * s} y={cy - 13 * s} width={8 * s} height={6 * s} fill="#e2e8f0" />
      <rect x={cx - 3 * s} y={cy - 18 * s} width={6 * s} height={5 * s} fill="#cbd5e1" />
      <ellipse cx={cx} cy={cy - 20 * s} rx={6.5 * s} ry={2.6 * s} fill="#f1f5f9" />
      <ellipse cx={cx} cy={cy - 20.5 * s} rx={4.5 * s} ry={1.4 * s} fill="#94a3b8" />
    </g>
  );
}

// A banner hanging on the back wall (the one along x at y0).
function Banner({ x, y0, top, fill, text, sub, w = 0.5 }) {
  const a = P(x, y0, top), b = P(x + w, y0, top), c = P(x + w, y0, top - 22), d = P(x, y0, top - 22);
  const tip = P(x + w / 2, y0, top - 27);
  const [tx, ty] = P(x + w / 2, y0, top - 11);
  return (
    <g>
      <polygon points={pts([a, b, c, tip, d])} fill={fill} stroke="rgba(255,255,255,0.25)" strokeWidth="0.6" />
      <text x={tx} y={ty - 2} textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#fff">{text}</text>
      {sub && <text x={tx} y={ty + 5} textAnchor="middle" fontSize="4.2" fill="rgba(255,255,255,0.85)">{sub}</text>}
    </g>
  );
}
// A banner on the left wall (along y at x0).
function SideBanner({ x0, y, top, fill, text }) {
  const w = 0.5;
  const a = P(x0, y, top), b = P(x0, y + w, top), c = P(x0, y + w, top - 22), d = P(x0, y, top - 22);
  const tip = P(x0, y + w / 2, top - 27);
  const [tx, ty] = P(x0, y + w / 2, top - 11);
  return (
    <g>
      <polygon points={pts([a, b, c, tip, d])} fill={fill} stroke="rgba(255,255,255,0.25)" strokeWidth="0.6" />
      <text x={tx} y={ty + 2} textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">{text}</text>
    </g>
  );
}

function TrophyRoom({ x, y, lv, hist, accent }) {
  const cap = 3 + lv * 3;
  const sim = hist.cups.map((yr) => ({ yr, gold: true }));
  const real = (hist.real ?? []).slice().reverse().map((yr) => ({ yr, gold: false }));
  const banners = [...sim, ...real].slice(0, Math.min(cap, 8));
  const hidden = sim.length + real.length - banners.length;
  const pedestals = Math.max(2, Math.min(lv + 1, 5));
  return (
    <g>
      {banners.map((b, i) => (
        <Banner key={`${b.yr}-${i}`} x={x + 0.25 + i * 0.58} y0={y} top={WALL - 3} fill={b.gold ? '#b8860b' : '#1e3a5f'} text={String(b.yr)} sub={b.gold ? 'CHAMPS' : 'CUP'} />
      ))}
      {hidden > 0 && (() => { const [tx, ty] = P(x + ROOM_W - 0.3, y, WALL - 4); return <text x={tx} y={ty} textAnchor="end" fontSize="6" fill="rgba(255,255,255,0.7)">+{hidden}</text>; })()}
      {hist.retired.slice(0, 5).map((r, i) => (
        <SideBanner key={r.n} x0={x} y={y + 0.3 + i * 0.7} top={WALL - 3} fill={accent} text={r.no ?? '★'} />
      ))}
      {Array.from({ length: pedestals }, (_, i) => {
        const px = x + 1.1 + i * 0.85, py = y + ROOM_D * 0.62;
        const won = i < hist.cups.length;
        return (
          <g key={i}>
            <Box x={px} y={py} w={0.5} d={0.5} h={9} color={won ? '#4b5563' : '#374151'} />
            {won ? <Cup x={px + 0.25} y={py + 0.25} z={9} /> : null}
          </g>
        );
      })}
      {hist.presidents.slice(0, 2).map((yr, i) => (
        <g key={yr}>
          <Box x={x + ROOM_W - 1.1} y={y + 1.1 + i * 0.8} w={0.45} d={0.45} h={7} color="#4b5563" />
          <Cup x={x + ROOM_W - 0.87} y={y + 1.32 + i * 0.8} z={7} scale={0.6} />
        </g>
      ))}
    </g>
  );
}

function roomContents(room, x, y, lv, ctx) {
  const out = [];
  const n = (a, b) => a + lv * b;
  switch (room) {
    case 'trophy':
      out.push(<TrophyRoom key="t" x={x} y={y} lv={lv} hist={ctx.hist} accent={ctx.accent} />);
      break;
    case 'locker': {
      for (let i = 0; i < Math.min(n(3, 1.5), 8); i++) {
        out.push(<Box key={`s${i}`} x={x + 0.2 + i * 0.58} y={y + 0.15} w={0.45} d={0.35} h={24} color="#6b4f2e" />);
        out.push(<Box key={`j${i}`} x={x + 0.25 + i * 0.58} y={y + 0.52} w={0.35} d={0.04} h={10} z0={9} color={ctx.accent} />);
      }
      out.push(<Box key="bench" x={x + 0.4} y={y + 1.2} w={Math.min(n(3, 1.5), 8) * 0.58 - 0.3} d={0.35} h={5} color="#7c5a36" />);
      const [lx, ly] = P(x + ROOM_W / 2, y + ROOM_D * 0.65, 0);
      out.push(<image key="logo" href={`https://assets.nhle.com/logos/nhl/svg/${ctx.ab}_light.svg`} x={lx - 18} y={ly - 12} width="36" height="24" opacity="0.8" />);
      break;
    }
    case 'gym':
    case 'weights':
      for (let i = 0; i < Math.min(n(2, 1), 6); i++) out.push(<Box key={`r${i}`} x={x + 0.4 + (i % 3) * 1.4} y={y + 0.5 + Math.floor(i / 3) * 1.5} w={0.9} d={0.35} h={16} color="#374151" />);
      for (let i = 0; i < Math.min(lv, 3); i++) out.push(<Box key={`t${i}`} x={x + 0.5 + i * 1.4} y={y + 3.0} w={0.8} d={0.45} h={5} color="#1f2937" />);
      break;
    case 'recovery':
      for (let i = 0; i < Math.min(n(2, 1), 5); i++) out.push(<Box key={`b${i}`} x={x + 0.4 + i * 0.9} y={y + 0.5} w={0.6} d={1.3} h={6} color="#cbd5e1" />);
      if (lv >= 2) out.push(<Box key="tub" x={x + 1} y={y + 2.6} w={1.4} d={0.9} h={7} color="#0ea5e9" />);
      if (lv >= 4) out.push(<Box key="tub2" x={x + 2.8} y={y + 2.6} w={1.4} d={0.9} h={7} color="#0284c7" />);
      break;
    case 'vip': {
      // Glass overlooking the ice, on an outer wall if the room has one.
      if (y === 0) {
        const glass = [P(x + 0.3, y, 10), P(x + ROOM_W - 0.3, y, 10), P(x + ROOM_W - 0.3, y, WALL - 4), P(x + 0.3, y, WALL - 4)];
        out.push(<polygon key="glass" points={pts(glass)} fill="rgba(186,230,253,0.25)" stroke="rgba(186,230,253,0.5)" />);
      }
      for (let i = 0; i < Math.min(n(1, 1), 5); i++) out.push(<Box key={`c${i}`} x={x + 0.4 + i * 0.9} y={y + 1.2} w={0.7} d={0.45} h={5} color={ctx.accent} />);
      out.push(<Box key="bar" x={x + 0.5} y={y + 3.1} w={3.2} d={0.4} h={9} color="#4b3621" />);
      break;
    }
    case 'store':
      for (let i = 0; i < Math.min(n(2, 1), 6); i++) {
        out.push(<Box key={`sh${i}`} x={x + 0.3 + (i % 3) * 1.55} y={y + 0.4 + Math.floor(i / 3) * 1.6} w={1.1} d={0.4} h={14} color="#3f3f46" />);
        out.push(<Box key={`jr${i}`} x={x + 0.35 + (i % 3) * 1.55} y={y + 0.45 + Math.floor(i / 3) * 1.6} w={1.0} d={0.3} h={4} z0={14} color={ctx.accent} />);
      }
      out.push(<Box key="counter" x={x + 3.2} y={y + 3.2} w={1.4} d={0.5} h={8} color="#57534e" />);
      break;
    case 'rink':
      out.push(<Ice key="ice" x={x + 0.3} y={y + 0.3} w={ROOM_W - 0.6} d={ROOM_D - 0.8} />);
      for (let i = 0; i < Math.min(lv, 4); i++) out.push(<Box key={`bn${i}`} x={x + 0.6 + i * 1.1} y={y + ROOM_D - 0.45} w={0.8} d={0.25} h={4} color="#475569" />);
      break;
    case 'skills':
      out.push(<Flat key="syn" x={x + 0.4} y={y + 0.4} w={ROOM_W - 0.8} d={ROOM_D - 1} fill="#c7d2fe" />);
      for (let i = 0; i < Math.min(n(1, 1), 4); i++) out.push(<Box key={`net${i}`} x={x + 0.6 + i * 1.1} y={y + 0.5} w={0.7} d={0.35} h={8} color="#dc2626" />);
      break;
    case 'film': {
      // The screen hangs on an outer wall, or stands on its own mid-building.
      if (y === 0) {
        out.push(<polygon key="scr" points={pts([P(x + 0.8, y, 12), P(x + ROOM_W - 0.8, y, 12), P(x + ROOM_W - 0.8, y, WALL - 5), P(x + 0.8, y, WALL - 5)])} fill="#60a5fa" opacity="0.85" />);
      } else if (x === 0) {
        out.push(<polygon key="scr" points={pts([P(x, y + 0.6, 12), P(x, y + ROOM_D - 0.6, 12), P(x, y + ROOM_D - 0.6, WALL - 5), P(x, y + ROOM_D - 0.6 - (ROOM_D - 1.2), WALL - 5)])} fill="#60a5fa" opacity="0.85" />);
      } else {
        out.push(<Box key="scr" x={x + 0.8} y={y + 0.3} w={ROOM_W - 1.6} d={0.08} h={16} z0={6} color="#3b82f6" />);
      }
      for (let r = 0; r < Math.min(n(1, 0.6), 3); r++) out.push(<Box key={`row${r}`} x={x + 0.8} y={y + 1.4 + r * 0.9} w={ROOM_W - 1.6} d={0.4} h={5} color="#334155" />);
      break;
    }
    default:
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Floor plan
// ---------------------------------------------------------------------------

function FloorPlan({ lg, ab, bkey, selected, onSelect }) {
  const f = lg.teams[ab].fac;
  const rooms = F.BUILDINGS[bkey].rooms;
  const cols = rooms.length > 4 ? 3 : 2;
  const rows = Math.ceil(rooms.length / cols);
  const W = cols * (ROOM_W + GAP), D = rows * (ROOM_D + GAP);
  const ctx = { ab, hist: f.hist, accent: lg.teams[ab].accent ?? '#3b82f6' };
  const [minX] = P(0, D), [maxX] = P(W, 0), [, minY] = P(0, 0, WALL + 30), [, maxY] = P(W, D);
  const pad = 30;
  const order = rooms.map((r, i) => ({ r, i, ...slotOf(i, cols) })).sort((a, b) => a.y - b.y || a.x - b.x);
  return (
    <svg viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`} className="h-auto w-full select-none" role="group" aria-label={`Inside the ${F.BUILDINGS[bkey].label}`}>
      <Flat x={-0.2} y={-0.2} w={W + 0.1} d={D + 0.1} z={-1} fill="#10141c" />
      {order.map(({ r, x, y }) => {
        const lv = f.rooms[bkey][r] ?? 0;
        const active = selected === r;
        const building = f.build?.key === bkey && f.build.room === r ? f.build : null;
        const select = () => onSelect(r);
        return (
          <g
            key={r}
            role="button"
            tabIndex={0}
            aria-label={`${F.ROOMS[r].label}, level ${lv}`}
            aria-pressed={active}
            onClick={select}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } }}
            className="cursor-pointer outline-none"
          >
            {/* Full walls on the building's outer back edges; low partitions between rooms. */}
            <WallX x={x} y={y} w={ROOM_W} h={y === 0 ? WALL : 8} fill={active ? '#35425a' : '#2a3342'} />
            <WallY x={x} y={y} d={ROOM_D} h={x === 0 ? WALL : 8} fill={active ? '#2c374b' : '#212835'} />
            <Flat x={x} y={y} w={ROOM_W} d={ROOM_D} fill={lv ? FLOOR[r] : 'rgba(255,255,255,0.02)'} stroke={active ? '#60a5fa' : lv ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.25)'} dash={lv ? undefined : '5 4'} />
            {lv > 0 ? roomContents(r, x, y, lv, ctx) : (
              (() => { const [cx, cy] = P(x + ROOM_W / 2, y + ROOM_D / 2, 0); return <text x={cx} y={cy} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.55)">Empty space</text>; })()
            )}
            {building && <Flat x={x + 0.1} y={y + 0.1} w={ROOM_W - 0.2} d={ROOM_D - 0.2} z={1} fill="rgba(251,191,36,0.12)" stroke="#fbbf24" dash="5 4" />}
          </g>
        );
      })}
      {/* Labels last, so no room's walls or furniture cover another's. */}
      {order.map(({ r, x, y }) => {
        const lv = f.rooms[bkey][r] ?? 0;
        const active = selected === r;
        const building = f.build?.key === bkey && f.build.room === r ? f.build : null;
        const [lx, ly] = P(x + ROOM_W * 0.5, y + ROOM_D, 0);
        const half = (F.ROOMS[r].label.length * 6.3 + 58) / 2;
        return (
          <g key={`l-${r}`} pointerEvents="none">
            <rect x={lx - half} y={ly + 4} width={half * 2} height="20" rx="10" fill={active ? '#2563eb' : 'rgba(11,15,22,0.9)'} stroke={active ? '#93c5fd' : 'rgba(255,255,255,0.18)'} />
            <text x={lx - half + 10} y={ly + 18} fontSize="10.5" fontWeight="600" fill="#fff">{F.ROOMS[r].label}</text>
            <text x={lx + half - 10} y={ly + 18} fontSize="10" fontWeight="700" textAnchor="end" fill={building ? '#fde68a' : active ? '#dbeafe' : '#93c5fd'}>
              {building ? `${Math.round((1 - building.left / building.total) * 100)}%` : `Lv ${lv}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------

function Pips({ lv, max }) {
  return (
    <span className="inline-flex gap-1" aria-label={`Level ${lv} of ${max}`}>
      {Array.from({ length: F.MAX_LEVEL }, (_, i) => (
        <span key={i} className={`h-2 w-5 rounded-full ${i < lv ? 'bg-blue-500' : i < max ? 'bg-white/[0.12]' : 'bg-white/[0.04] outline outline-1 outline-white/10'}`} />
      ))}
    </span>
  );
}

function RoomDetails({ lg, ab, bkey, room, act, setMsg }) {
  const f = lg.teams[ab].fac;
  const r = F.ROOMS[room];
  const lv = f.rooms[bkey][room] ?? 0;
  const cap = f.lv[bkey];
  const cost = F.roomCost(room, lv);
  const building = f.build?.key === bkey && f.build.room === room ? f.build : null;
  const other = f.build && !building;
  return (
    <section className={`${surface} flex flex-col gap-4`}>
      <div>
        <div className={eyebrow}>{F.BUILDINGS[bkey].label} · room</div>
        <h2 className="text-xl font-semibold text-white">{r.label}</h2>
        <div className="mt-2 flex items-center gap-3"><Pips lv={lv} max={cap} /><span className="text-[12.5px] text-white/70">{lv ? `Level ${lv}` : 'Not built'} · max {cap} (the building&apos;s level)</span></div>
      </div>
      <p className="text-[13px] leading-relaxed text-white/70">{r.blurb}</p>
      <dl className="grid gap-2 text-[12.5px]">
        <div className="rounded-xl bg-white/[0.04] px-3 py-2.5"><dt className="text-[10.5px] uppercase tracking-[0.08em] text-white/55">Now</dt><dd className="mt-0.5 text-white">{lv ? r.effect(lv) : 'Nothing yet'}</dd></div>
        {lv < cap && <div className="rounded-xl border border-blue-400/25 bg-blue-500/[0.07] px-3 py-2.5"><dt className="text-[10.5px] uppercase tracking-[0.08em] text-blue-200/80">At level {lv + 1}</dt><dd className="mt-0.5 text-white">{r.effect(lv + 1)}</dd></div>}
      </dl>
      {building ? (
        <div>
          <div className="flex justify-between text-[12.5px]"><span className="text-amber-200">Under construction</span><span className="text-white/70">{Math.max(0, Math.ceil(building.left))} days left</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-amber-400" style={{ width: `${(1 - building.left / building.total) * 100}%` }} /></div>
        </div>
      ) : lv >= cap ? (
        <p className="text-[12.5px] text-white/65">{cap >= F.MAX_LEVEL ? 'Top level.' : `As good as the ${F.BUILDINGS[bkey].label} allows. Upgrade the building to go further.`}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[12.5px] text-white/70"><span>Cost <span className="font-mono text-white">${cost}M</span></span><span>Build time <span className="text-white">{r.days} days</span></span></div>
          <button type="button" className={btn.primary} disabled={other || f.funds < cost} onClick={() => runAction(act, setMsg, (l) => F.startRoomUpgrade(l, ab, bkey, room), `Work started on the ${r.label}.`)}>
            <HammerIcon size={15} weight="fill" /> {lv ? `Upgrade to level ${lv + 1}` : 'Build it'}
          </button>
          {other && <p className="text-[12px] text-white/60">Another project is under construction. One at a time.</p>}
          {!other && f.funds < cost && <p className="text-[12px] text-white/60">You need ${(cost - f.funds).toFixed(1)}M more.</p>}
        </div>
      )}
    </section>
  );
}

function TrophyCase({ lg, ab }) {
  const h = lg.teams[ab].fac.hist;
  const row = (label, list, empty) => (
    <div className="flex flex-col gap-1">
      <dt className="text-[11px] uppercase tracking-[0.08em] text-white/55">{label}</dt>
      <dd className="text-[13px] text-white">{list.length ? list.join(' · ') : <span className="text-white/50">{empty}</span>}</dd>
    </div>
  );
  return (
    <Panel title={<span className="flex items-center gap-2"><TrophyIcon size={18} weight="fill" className="text-amber-300" /> Trophy case</span>}>
      <dl className="grid gap-4 md:grid-cols-2">
        {row('Stanley Cups, this career', h.cups, 'None yet. The pedestals are waiting.')}
        {row('Cup Final appearances', h.finals, 'None yet')}
        {row("Presidents' Trophies", h.presidents, 'None yet')}
        {row('Division titles', h.divisions, 'None yet')}
        {row('Retired numbers', h.retired.map((r) => `${r.no != null ? `#${r.no} ` : ''}${r.n}`), 'None yet')}
        {row(`Stanley Cups before this career (${h.real?.length ?? 0})`, h.real ?? [], 'Still chasing the first')}
      </dl>
      <p className="mt-4 text-[12px] text-white/55">
        {h.seasons} season{h.seasons === 1 ? '' : 's'} played · {h.playoffs} playoff appearance{h.playoffs === 1 ? '' : 's'}. The Trophy Room&apos;s level sets how
        much of this it can display.
      </p>
    </Panel>
  );
}

export default function BuildingInterior({ lg, ab, bkey, onBack, act, setMsg }) {
  const [room, setRoom] = useState(F.BUILDINGS[bkey].rooms[0]);
  const f = lg.teams[ab].fac;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btn.ghost} onClick={onBack}><ArrowLeftIcon size={15} /> Back to campus</button>
        <div>
          <div className={eyebrow}>Inside</div>
          <h2 className="text-lg font-semibold text-white">{F.BUILDINGS[bkey].label} <span className="text-[13px] font-normal text-white/60">· level {f.lv[bkey]} · rooms up to level {f.lv[bkey]}</span></h2>
        </div>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f16]">
          <FloorPlan lg={lg} ab={ab} bkey={bkey} selected={room} onSelect={setRoom} />
          <p className="border-t border-white/[0.06] px-4 py-2.5 text-[12px] text-white/55">Click a room to see it and upgrade it. Rooms can&apos;t be better than the building around them.</p>
        </section>
        <div className="xl:sticky xl:top-6">
          <RoomDetails key={room} lg={lg} ab={ab} bkey={bkey} room={room} act={act} setMsg={setMsg} />
        </div>
      </div>
      {bkey === 'arena' && <TrophyCase lg={lg} ab={ab} />}
    </div>
  );
}
