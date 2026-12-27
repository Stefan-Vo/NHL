'use client';

// Facilities: the club's grounds drawn as an isometric map, laid out its own
// way for each club: the Team Campus (hockey operations) and, down the
// boulevard, the Arena District (facilities.js AREAS). Buildings are clickable (or reachable by keyboard); the
// panel beside the map shows what each does and its next upgrade. Empty plots
// can be built on, locked ones say what it takes to unlock them, expansion
// land around the original campus can be bought for new plots, and the major
// buildings (Arena, Practice Facility) open into rooms of their own
// (BuildingInterior.js). In build mode the user moves buildings, paints roads
// and plazas, and places decorations (src/lib/sim/campus.js). The rules live
// in src/lib/sim/facilities.js.

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { HammerIcon, DoorOpenIcon, LockSimpleIcon, CheckCircleIcon, CircleIcon, MagnifyingGlassPlusIcon, MagnifyingGlassMinusIcon, CornersOutIcon, MapTrifoldIcon, CubeIcon, ArrowsOutCardinalIcon, BulldozerIcon, ArrowUUpLeftIcon, ArrowUUpRightIcon, ArrowCounterClockwiseIcon, ArrowClockwiseIcon, PaintBrushIcon, SelectionIcon } from '@phosphor-icons/react';
import * as F from '@/lib/sim/facilities';
import * as C from '@/lib/sim/campus';
import * as E from '@/lib/sim/engine';
import * as G from '@/lib/sim/gm';
import { btn, surface, eyebrow, Panel } from './ui';
import { Notice, runAction } from './gmUi';
import { P, TW, TH, pts, Box, Flat, Ice, GableRoof, BarrelRoof, Windows, Dish, shade, mix, TintContext } from './iso';
import BuildingInterior from './BuildingInterior';
import { SceneryBack, SceneryFront } from './CampusScenery';

// Height per level, by building.
const HEIGHT = {
  arena: [34, 8], practice: [18, 6], training: [14, 7], medical: [16, 7], hq: [28, 9], analytics: [10, 6], office: [10, 5],
  lounge: [14, 5], scouting: [10, 6], academy: [18, 5], fanzone: [8, 3], hall: [16, 6], community: [10, 3],
  parking: [12, 5], residences: [26, 9], goalie: [16, 5], broadcast: [16, 6], stadium: [12, 4],
};
export const heightOf = (key, lv) => HEIGHT[key][0] + lv * HEIGHT[key][1];

// The original roads and trees, and the user's own changes to the campus,
// are campus.js. The city and river around it are CampusScenery.js.

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

export function Tree({ x, y }) {
  const [sx, sy] = P(x, y, 0);
  return (
    <g pointerEvents="none">
      <line x1={sx} y1={sy} x2={sx} y2={sy - 9} stroke="#3f2e22" strokeWidth="2" />
      <circle cx={sx} cy={sy - 13} r="6.5" fill="#1f5135" />
      <circle cx={sx - 2} cy={sy - 15} r="3" fill="#2a6b46" />
    </g>
  );
}

// A round-topped tree in the given trunk and leaf colours.
function LeafTree({ sx, sy, trunk = '#3f2e22', leaf, light, h = 9, r = 6.5 }) {
  return (
    <g pointerEvents="none">
      <line x1={sx} y1={sy} x2={sx} y2={sy - h} stroke={trunk} strokeWidth="2" />
      <circle cx={sx} cy={sy - h - 4} r={r} fill={leaf} />
      <circle cx={sx - 2} cy={sy - h - 6} r={r * 0.46} fill={light} />
    </g>
  );
}

// A flat panel standing on the ground, centred on (x, y), `len` long, from
// z0 to z1: along x (turn 0 and 2) or along y (1 and 3). Turns 0 and 1 show
// the face toward the camera, 2 and 3 its back.
function Panel3({ x, y, len, z0, z1, turn, front, back = '#334155', stroke }) {
  const along = turn % 2 === 0;
  const h = len / 2;
  const q = along ? [P(x - h, y, z0), P(x + h, y, z0), P(x + h, y, z1), P(x - h, y, z1)] : [P(x, y - h, z0), P(x, y + h, z0), P(x, y + h, z1), P(x, y - h, z1)];
  return <polygon points={pts(q)} fill={turn < 2 ? front : back} stroke={stroke} strokeWidth={stroke ? 0.8 : undefined} />;
}
const CAR_COLORS = ['#ef4444', '#e5e7eb', '#3b82f6', '#fbbf24', '#10b981', '#64748b', '#f97316'];

// Decorations placed in build mode (campus.js DECOR), each standing on the
// point (x, y): the middle of its tile. `turn` is the way it faces, for the
// ones that face a way (campus.js DECOR turns).
export function Decor({ kind, x, y, accent = '#3b82f6', turn = 0 }) {
  const [sx, sy] = P(x, y, 0);
  const along = turn % 2 === 0;
  switch (kind) {
    case 'tree': return <Tree x={x} y={y} />;
    case 'birch':
      return (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={sx} y2={sy - 13} stroke="#e5e7eb" strokeWidth="2" />
          <line x1={sx - 1} y1={sy - 5} x2={sx + 1} y2={sy - 5.6} stroke="#374151" strokeWidth="1" />
          <line x1={sx - 1} y1={sy - 9} x2={sx + 1} y2={sy - 9.5} stroke="#374151" strokeWidth="1" />
          <ellipse cx={sx} cy={sy - 18} rx="5.2" ry="7.6" fill="#4d8b3f" />
          <ellipse cx={sx - 1.6} cy={sy - 20} rx="2.4" ry="3.4" fill="#79b45a" />
        </g>
      );
    case 'maple': return <LeafTree sx={sx} sy={sy} leaf="#c2410c" light="#f59e0b" />;
    case 'cherry': return <LeafTree sx={sx} sy={sy} trunk="#4a2c22" leaf="#f472b6" light="#fbcfe8" r={7} />;
    case 'palm': {
      const tx = sx + 4, ty = sy - 24;
      return (
        <g pointerEvents="none">
          <path d={`M ${sx} ${sy} Q ${sx - 1} ${sy - 14} ${tx} ${ty}`} stroke="#8a6a44" strokeWidth="2.4" fill="none" />
          {[[-11, 4], [-8, -5], [0, -9], [9, -4], [11, 5], [3, 8]].map(([dx, dy], i) => (
            <path key={i} d={`M ${tx} ${ty} q ${dx * 0.5} ${dy * 0.5 - 4} ${dx} ${dy}`} stroke={i % 2 ? '#2f7a3f' : '#3c9150'} strokeWidth="2.6" strokeLinecap="round" fill="none" />
          ))}
          <circle cx={tx} cy={ty + 1} r="1.6" fill="#5b4023" />
        </g>
      );
    }
    case 'planter':
      return (
        <g pointerEvents="none">
          <Box x={x - 0.3} y={y - 0.3} w={0.6} d={0.6} h={4} color={accent} />
          <circle cx={sx} cy={sy - 8} r="5" fill="#2f6b3f" />
          <circle cx={sx - 1.6} cy={sy - 9.5} r="2.2" fill="#4a9a5e" />
        </g>
      );
    case 'pond': {
      const ring = (r, z) => Array.from({ length: 18 }, (_, i) => P(x + Math.cos((i / 18) * Math.PI * 2) * r, y + Math.sin((i / 18) * Math.PI * 2) * r, z));
      const [kx, ky] = P(x + 0.1, y - 0.05, 1);
      return (
        <g pointerEvents="none">
          <polygon points={pts(ring(0.46, 0))} fill="#6b7280" />
          <polygon points={pts(ring(0.4, 0.6))} fill="#dbeafe" />
          <rect x={kx - 1.2} y={ky - 5} width="2.4" height="4" rx="1" fill={accent} />
          <circle cx={kx} cy={ky - 6.2} r="1.3" fill="#f1c9a5" />
        </g>
      );
    }
    case 'streetlight': {
      const a = along ? P(x - 0.22, y, 25) : P(x, y - 0.22, 25), b = along ? P(x + 0.22, y, 25) : P(x, y + 0.22, 25);
      return (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={sx} y2={sy - 27} stroke="#475569" strokeWidth="1.8" />
          <path d={`M ${a[0]} ${a[1]} L ${sx} ${sy - 27} L ${b[0]} ${b[1]}`} stroke="#475569" strokeWidth="1.4" fill="none" />
          {[a, b].map(([lx, ly], i) => <g key={i}><circle cx={lx} cy={ly + 1.5} r="6" fill="rgba(253,230,138,0.16)" /><circle cx={lx} cy={ly + 1.5} r="2.2" fill="#fde68a" /></g>)}
        </g>
      );
    }
    case 'busstop': {
      // The shelter's back wall on the side `turn` points away from, a roof,
      // and a sign pole.
      const back = [{ x: x - 0.4, y: y - 0.25, w: 0.8, d: 0.06 }, { x: x - 0.25, y: y - 0.4, w: 0.06, d: 0.8 }, { x: x - 0.4, y: y + 0.19, w: 0.8, d: 0.06 }, { x: x + 0.19, y: y - 0.4, w: 0.06, d: 0.8 }][turn];
      const roof = along ? { x: x - 0.42, y: y - 0.27, w: 0.84, d: 0.54 } : { x: x - 0.27, y: y - 0.42, w: 0.54, d: 0.84 };
      const [px, py] = along ? P(x + 0.48, y, 0) : P(x, y + 0.48, 0);
      return (
        <g pointerEvents="none">
          <Box {...back} h={11} color="#7dd3fc" />
          <Flat {...roof} z={12} fill="#475569" stroke="#1e293b" />
          <line x1={px} y1={py} x2={px} y2={py - 16} stroke="#94a3b8" strokeWidth="1.2" />
          <rect x={px - 3} y={py - 20} width="6" height="5" rx="1" fill={accent} />
        </g>
      );
    }
    case 'car': {
      const c = CAR_COLORS[Math.abs(Math.floor(x * 7 + y * 13)) % CAR_COLORS.length];
      const body = along ? { x: x - 0.36, y: y - 0.18, w: 0.72, d: 0.36 } : { x: x - 0.18, y: y - 0.36, w: 0.36, d: 0.72 };
      const cab = along ? { x: x - 0.18, y: y - 0.15, w: 0.34, d: 0.3 } : { x: x - 0.15, y: y - 0.18, w: 0.3, d: 0.34 };
      return (
        <g pointerEvents="none">
          <Box {...body} h={3.2} color={c} />
          <Box {...cab} z0={3.2} h={2.6} color="#1e293b" />
        </g>
      );
    }
    case 'banner': {
      const [tx, ty] = P(x, y, 32);
      return (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={tx} y2={ty} stroke="#cbd5e1" strokeWidth="1.4" />
          <line x1={tx} y1={ty + 2} x2={tx + 8} y2={ty + 2} stroke="#cbd5e1" strokeWidth="1.2" />
          <path d={`M ${tx + 1} ${ty + 2} h 6.5 v 15 l -3.25 -3 l -3.25 3 z`} fill={accent} stroke={shade(accent, -0.35)} strokeWidth="0.6" />
          <rect x={tx + 2.2} y={ty + 5} width="4" height="1.4" fill="rgba(255,255,255,0.8)" />
        </g>
      );
    }
    case 'billboard': {
      const len = 0.9;
      const posts = along ? [P(x - 0.3, y, 0), P(x + 0.3, y, 0)] : [P(x, y - 0.3, 0), P(x, y + 0.3, 0)];
      const mark = along ? [P(x - 0.3, y, 18), P(x + 0.3, y, 18)] : [P(x, y - 0.3, 18), P(x, y + 0.3, 18)];
      return (
        <g pointerEvents="none">
          {posts.map(([px, py], i) => <line key={i} x1={px} y1={py} x2={px} y2={py - 11} stroke="#64748b" strokeWidth="1.6" />)}
          <Panel3 x={x} y={y} len={len} z0={10} z1={24} turn={turn} front={accent} stroke={shade(accent, -0.4)} />
          {turn < 2 && <line x1={mark[0][0]} y1={mark[0][1]} x2={mark[1][0]} y2={mark[1][1]} stroke="rgba(255,255,255,0.85)" strokeWidth="2.2" />}
        </g>
      );
    }
    case 'statue': {
      // A bronze legend on a stone plinth, stick raised to one side.
      const [bx, by] = P(x, y, 7);
      const dir = turn === 0 || turn === 3 ? 1 : -1;
      return (
        <g pointerEvents="none">
          <Box x={x - 0.28} y={y - 0.28} w={0.56} d={0.56} h={7} color="#9ca3af" />
          <rect x={bx - 2.2} y={by - 11} width="4.4" height="8" rx="1.4" fill="#a16207" />
          <line x1={bx - 1.2} y1={by - 3} x2={bx - 1.4} y2={by} stroke="#854d0e" strokeWidth="1.6" />
          <line x1={bx + 1.2} y1={by - 3} x2={bx + 1.4} y2={by} stroke="#854d0e" strokeWidth="1.6" />
          <circle cx={bx} cy={by - 13} r="2.2" fill="#a16207" />
          <line x1={bx + dir * 2} y1={by - 10} x2={bx + dir * 8} y2={by - 19} stroke="#854d0e" strokeWidth="1.4" />
          <line x1={bx + dir * 8} y1={by - 19} x2={bx + dir * 10.5} y2={by - 18} stroke="#854d0e" strokeWidth="1.4" />
        </g>
      );
    }
    case 'pine':
      return (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={sx} y2={sy - 6} stroke="#3f2e22" strokeWidth="2" />
          <polygon points={`${sx - 8},${sy - 5} ${sx + 8},${sy - 5} ${sx},${sy - 17}`} fill="#1a4430" />
          <polygon points={`${sx - 6.5},${sy - 11} ${sx + 6.5},${sy - 11} ${sx},${sy - 22}`} fill="#205238" />
          <polygon points={`${sx - 4.5},${sy - 17} ${sx + 4.5},${sy - 17} ${sx},${sy - 26}`} fill="#286445" />
        </g>
      );
    case 'hedge':
      return <g pointerEvents="none">{along ? <Box x={x - 0.4} y={y - 0.16} w={0.8} d={0.32} h={6} color="#2f6b3f" /> : <Box x={x - 0.16} y={y - 0.4} w={0.32} d={0.8} h={6} color="#2f6b3f" />}</g>;
    case 'flowers': {
      const dots = [[-0.18, -0.12, '#f472b6'], [0.15, -0.16, '#fbbf24'], [0.02, 0.08, '#f87171'], [-0.2, 0.17, '#c084fc'], [0.2, 0.14, '#f472b6'], [0, -0.02, '#fde68a']];
      return (
        <g pointerEvents="none">
          <Flat x={x - 0.32} y={y - 0.32} w={0.64} d={0.64} z={1} fill="#4a3426" />
          {dots.map(([dx, dy, c], i) => { const [fx, fy] = P(x + dx, y + dy, 2.5); return <circle key={i} cx={fx} cy={fy} r="1.8" fill={c} />; })}
        </g>
      );
    }
    case 'bench': {
      // Seat along x or y, the backrest on the side it faces away from.
      const seat = along ? { x: x - 0.3, y: y - 0.08, w: 0.6, d: 0.18 } : { x: x - 0.08, y: y - 0.3, w: 0.18, d: 0.6 };
      const backs = [{ x: x - 0.3, y: y - 0.12, w: 0.6, d: 0.05 }, { x: x - 0.12, y: y - 0.3, w: 0.05, d: 0.6 }, { x: x - 0.3, y: y + 0.07, w: 0.6, d: 0.05 }, { x: x + 0.07, y: y - 0.3, w: 0.05, d: 0.6 }];
      const back = <Box {...backs[turn]} h={6.5} color="#6f4730" />;
      const seatEl = <Box {...seat} h={3} color="#8a5a3c" />;
      // The one nearer the camera is drawn last.
      return <g pointerEvents="none">{turn < 2 ? <>{back}{seatEl}</> : <>{seatEl}{back}</>}</g>;
    }
    case 'lamp':
      return (
        <g pointerEvents="none">
          <circle cx={sx} cy={sy - 19} r="7" fill="rgba(253,230,138,0.18)" />
          <line x1={sx} y1={sy} x2={sx} y2={sy - 17} stroke="#475569" strokeWidth="1.6" />
          <circle cx={sx} cy={sy - 19} r="2.6" fill="#fde68a" />
        </g>
      );
    case 'flag':
      return (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={sx} y2={sy - 30} stroke="#cbd5e1" strokeWidth="1.4" />
          <path d={`M ${sx} ${sy - 30} q 7 -2 14 1 v 9 q -7 -3 -14 -1 z`} fill={accent} stroke={shade(accent, -0.3)} strokeWidth="0.6" />
        </g>
      );
    case 'fountain': {
      const [jx, jy] = P(x, y, 4);
      return (
        <g pointerEvents="none">
          <Box x={x - 0.38} y={y - 0.38} w={0.76} d={0.76} h={3} color="#94a3b8" />
          <Flat x={x - 0.3} y={y - 0.3} w={0.6} d={0.6} z={3} fill="#60a5fa" />
          <line x1={jx} y1={jy} x2={jx} y2={jy - 9} stroke="#bfdbfe" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx={jx} cy={jy - 9} rx="4" ry="2" fill="rgba(191,219,254,0.7)" />
        </g>
      );
    }
    default: return null;
  }
}

function Construction({ x, y, w, d, h, hNext, progress, reduce }) {
  const frame = [P(x, y + d, h), P(x + w, y + d, h), P(x + w, y + d, hNext), P(x, y + d, hNext)];
  const frameR = [P(x + w, y, h), P(x + w, y + d, h), P(x + w, y + d, hNext), P(x + w, y, hNext)];
  const [mx, my] = P(x + w * 0.2, y + d * 0.2, hNext);
  const mastTop = my - 40;
  const [jx] = P(x + w * 0.95, y + d * 0.2, hNext);
  return (
    <g pointerEvents="none">
      <polygon points={pts(frame)} fill="rgba(251,191,36,0.10)" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="4 3" />
      <polygon points={pts(frameR)} fill="rgba(251,191,36,0.06)" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="4 3" />
      <line x1={mx} y1={my} x2={mx} y2={mastTop} stroke="#fbbf24" strokeWidth="2.2" />
      <line x1={mx - 14} y1={mastTop} x2={jx + 20} y2={mastTop} stroke="#fbbf24" strokeWidth="2.2" />
      <motion.line
        x1={jx + 8} x2={jx + 8} y1={mastTop}
        initial={false}
        animate={reduce ? { y2: mastTop + 22 } : { y2: [mastTop + 14, mastTop + 30, mastTop + 14] }}
        transition={reduce ? undefined : { duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        stroke="#fde68a" strokeWidth="1"
      />
      <rect x={mx - 22} y={mastTop - 22} width="44" height="16" rx="8" fill="#1f1a0d" stroke="#fbbf24" strokeWidth="1" />
      <text x={mx} y={mastTop - 11} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fde68a">{Math.round(progress * 100)}%</text>
    </g>
  );
}

// A custom building from build mode (campus.js PROPS), on its footprint `r`
// (already turned). `hex` is its colour; turning swaps the footprint and
// which face carries its sign.
export function Prop({ k, r, rot = 0, hex, accent, hi = false }) {
  const { x, y, w, d } = r;
  const c = hex ?? '#64748b';
  const sideY = rot % 2 === 0; // the sign on the face toward +y, else +x
  const sign = (z, text, fill = accent) => {
    const [cx, cy] = sideY ? P(x + w / 2, y + d, z) : P(x + w, y + d / 2, z);
    const tw = Math.max(18, text.length * 4.6 + 6);
    return (
      <g key={`s${text}`}>
        <rect x={cx - tw / 2} y={cy - 5} width={tw} height="8" rx="1.5" fill={fill} stroke="rgba(0,0,0,0.35)" strokeWidth="0.5" />
        <text x={cx} y={cy + 1.4} textAnchor="middle" fontSize="5.5" fontWeight="800" fill="#fff">{text}</text>
      </g>
    );
  };
  const parts = [];
  switch (k) {
    case 'store':
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={20} color={c} hi={hi} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={11} z0={0} style="mullion" c="rgba(186,230,253,0.65)" />);
      parts.push(<Band key="a" x={x} y={y} w={w} d={d} z1={11} z2={13.5} c={accent} />);
      parts.push(sign(17, 'TEAM STORE'));
      break;
    case 'bar':
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={15} color={c} hi={hi} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={15} style="grid" c="rgba(253,230,138,0.6)" />);
      parts.push(sign(12, 'SPORTS BAR', '#be185d'));
      for (let i = 0; i < 3; i++) {
        const [ux, uy] = sideY ? P(x + (w * (i + 0.5)) / 3, y + d + 0.35, 0) : P(x + w + 0.35, y + (d * (i + 0.5)) / 3, 0);
        parts.push(<g key={`u${i}`}><line x1={ux} y1={uy} x2={ux} y2={uy - 7} stroke="#cbd5e1" strokeWidth="0.8" /><path d={`M ${ux - 5} ${uy - 6} Q ${ux} ${uy - 11} ${ux + 5} ${uy - 6} Z`} fill={i % 2 ? accent : '#f8fafc'} /></g>);
      }
      break;
    case 'cafe':
      parts.push(<Box key="b" x={x + 0.1} y={y + 0.1} w={w - 0.2} d={d - 0.2} h={11} color={c} hi={hi} />);
      parts.push(<Windows key="w" x={x + 0.1} y={y + 0.1} w={w - 0.2} d={d - 0.2} h={7} style="mullion" c="rgba(253,230,138,0.6)" />);
      [0, 1, 2, 3].forEach((i) => parts.push(<Band key={`a${i}`} x={x + 0.1} y={y + 0.1} w={w - 0.2} d={d - 0.2} z1={7 + i * 0.6} z2={7.6 + i * 0.6} c={i % 2 ? '#f8fafc' : '#dc2626'} />));
      break;
    case 'hotel':
      parts.push(<Box key="b" x={x + 0.05} y={y + 0.05} w={w - 0.1} d={d - 0.1} h={62} color={c} hi={hi} />);
      parts.push(<Windows key="w" x={x + 0.05} y={y + 0.05} w={w - 0.1} d={d - 0.1} h={62} style="grid" every={7} c="rgba(253,230,138,0.5)" />);
      parts.push(<Box key="r" x={x + w * 0.3} y={y + d * 0.3} w={w * 0.4} d={d * 0.4} z0={62} h={6} color={shade(c, -0.2)} />);
      parts.push(sign(56, 'HOTEL', '#0f172a'));
      break;
    case 'apartments':
      parts.push(<Box key="b" x={x + 0.05} y={y + 0.05} w={w - 0.1} d={d - 0.1} h={40} color={c} hi={hi} />);
      parts.push(<Windows key="w" x={x + 0.05} y={y + 0.05} w={w - 0.1} d={d - 0.1} h={40} style="strip" every={8} c="rgba(186,230,253,0.55)" />);
      for (let z = 9; z < 38; z += 8) parts.push(<Band key={`bal${z}`} x={x + 0.05} y={y + 0.05} w={w - 0.1} d={d - 0.1} z1={z - 1.2} z2={z} c="#cbd5e1" />);
      parts.push(<Flat key="g" x={x + 0.25} y={y + 0.25} w={w - 0.5} d={d - 0.5} z={40} fill="#2f6b3f" />);
      break;
    case 'trucks': {
      const n = Math.max(w, d);
      for (let i = 0; i < n; i++) {
        const bx = sideY ? x + i + 0.12 : x + 0.2, by = sideY ? y + 0.2 : y + i + 0.12;
        const bw = sideY ? 0.76 : 0.6, bd = sideY ? 0.6 : 0.76;
        parts.push(<Box key={`t${i}`} x={bx} y={by} w={bw} d={bd} h={9} color={i % 2 ? c : '#e5e7eb'} />);
        parts.push(<Band key={`tw${i}`} x={bx} y={by} w={bw} d={bd} z1={4} z2={7} c="#0f172a" />);
      }
      break;
    }
    case 'transit':
      parts.push(<Box key="p" x={x} y={y} w={w} d={d} h={2} color="#94a3b8" />);
      for (const [px, py] of [[x + 0.15, y + 0.15], [x + w - 0.15, y + 0.15], [x + 0.15, y + d - 0.15], [x + w - 0.15, y + d - 0.15]]) {
        const [a, b] = [P(px, py, 2), P(px, py, 16)];
        parts.push(<line key={`c${px},${py}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#cbd5e1" strokeWidth="1.2" />);
      }
      parts.push(<Box key="r" x={x - 0.05} y={y - 0.05} w={w + 0.1} d={d + 0.1} z0={16} h={2} color={c} />);
      parts.push(sign(12, 'TRANSIT', '#0369a1'));
      break;
    case 'scoreboard': {
      const turn = rot % 4;
      const [lx, ly] = P(x + 0.5, y + 0.5, 0);
      parts.push(<line key="l" x1={lx} y1={ly} x2={lx} y2={ly - 14} stroke="#475569" strokeWidth="2.4" />);
      parts.push(<Panel3 key="s" x={x + 0.5} y={y + 0.5} len={0.95} z0={14} z1={34} turn={turn} front="#0f172a" stroke={c} />);
      if (turn < 2) {
        const along = turn % 2 === 0;
        const q = along ? [P(x + 0.1, y + 0.5, 16), P(x + 0.9, y + 0.5, 16), P(x + 0.9, y + 0.5, 32), P(x + 0.1, y + 0.5, 32)] : [P(x + 0.5, y + 0.1, 16), P(x + 0.5, y + 0.9, 16), P(x + 0.5, y + 0.9, 32), P(x + 0.5, y + 0.1, 32)];
        parts.push(<polygon key="g" points={pts(q)} fill={accent} opacity="0.75" />);
      }
      break;
    }
    default:
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={12} color={c} hi={hi} />);
  }
  return <g>{parts}</g>;
}

// Painted ground that isn't road (campus.js GROUND): plaza, sidewalk, parking,
// lawn, water. Road and crosswalk are drawn with the road pieces.
function GroundTile({ g, x, y }) {
  switch (g) {
    case 'plaza': return <Flat x={x} y={y} w={1} d={1} fill="#3d4452" stroke="rgba(255,255,255,0.07)" />;
    case 'sidewalk': return <g><Flat x={x} y={y} w={1} d={1} fill="#565e6b" /><Flat x={x + 0.08} y={y + 0.08} w={0.84} d={0.84} fill="#5f6876" stroke="rgba(15,23,42,0.35)" /></g>;
    case 'lawn': return <g><Flat x={x} y={y} w={1} d={1} fill="#25603a" /><Flat x={x} y={y + 0.5} w={1} d={0.5} fill="#2b6e42" /></g>;
    case 'water': {
      const [a, b] = [P(x + 0.2, y + 0.45, 0.2), P(x + 0.7, y + 0.45, 0.2)];
      return <g><Flat x={x} y={y} w={1} d={1} fill="#1b4a6b" /><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="rgba(186,230,253,0.35)" strokeWidth="1" /></g>;
    }
    case 'parking': {
      const lines = [0.08, 0.5, 0.92].map((t) => { const [p, q] = [P(x + t, y + 0.12, 0.2), P(x + t, y + 0.62, 0.2)]; return <line key={t} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="rgba(248,250,252,0.6)" strokeWidth="0.9" />; });
      return <g><Flat x={x} y={y} w={1} d={1} fill="#252a32" />{lines}</g>;
    }
    default: return null;
  }
}

// Zebra stripes on a crosswalk tile, across whichever way the road runs.
function Crosswalk({ x, y, ground }) {
  const isRoad = (gx, gy) => !!C.GROUND[ground[`${gx},${gy}`]]?.road;
  const alongY = (isRoad(x, y - 1) || isRoad(x, y + 1)) && !(isRoad(x - 1, y) || isRoad(x + 1, y));
  const bars = [0, 1, 2, 3].map((i) => {
    const r = alongY ? { x: x + 0.28 + i * 0.13, y: y + 0.3, w: 0.07, d: 0.4 } : { x: x + 0.3, y: y + 0.28 + i * 0.13, w: 0.4, d: 0.07 };
    return <Flat key={i} {...r} z={0.3} fill="rgba(248,250,252,0.85)" />;
  });
  return <g pointerEvents="none">{bars}</g>;
}

// An empty plot: bare dirt with a sign, or fenced off with a padlock when the
// club hasn't unlocked it yet.
function Plot({ x, y, w, d, locked, hi }) {
  const [sx, sy] = P(x + w * 0.5, y + d * 0.5, 0);
  const fence = [];
  if (locked) {
    // Posts along the two front edges; the shared corner post only once.
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      for (const [j, [px, py]] of [[x + w * t, y + d], [x + w, y + d * t]].entries()) {
        if (j === 1 && i === 6) continue;
        const [fx, fy] = P(px, py, 0);
        fence.push(<line key={`${j}-${i}`} x1={fx} y1={fy} x2={fx} y2={fy - 8} stroke="#6b7280" strokeWidth="1.2" />);
      }
    }
  }
  return (
    <g>
      <Flat x={x} y={y} w={w} d={d} fill={locked ? (hi ? '#1d2a22' : '#17231c') : hi ? '#4a3a2a' : '#3b2f23'} stroke={locked ? 'rgba(255,255,255,0.12)' : 'rgba(251,191,36,0.45)'} dash="5 4" />
      {fence}
      {locked ? (
        <g pointerEvents="none">
          <rect x={sx - 7} y={sy - 14} width="14" height="11" rx="2" fill="#9ca3af" />
          <path d={`M ${sx - 4.5} ${sy - 14} v -4 a 4.5 4.5 0 0 1 9 0 v 4`} fill="none" stroke="#9ca3af" strokeWidth="2" />
        </g>
      ) : (
        <g pointerEvents="none">
          <line x1={sx} y1={sy} x2={sx} y2={sy - 20} stroke="#a16207" strokeWidth="2" />
          <rect x={sx - 16} y={sy - 30} width="32" height="12" rx="2" fill="#fbbf24" />
          <text x={sx} y={sy - 21.5} textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#1f1a0d">BUILD</text>
        </g>
      )}
    </g>
  );
}

// Expansion land the club doesn't own yet: rough ground behind a dashed line,
// with a sign in the middle.
function LandLot({ r, hi }) {
  return <Flat x={r.x} y={r.y} w={r.w} d={r.d} fill={hi ? '#1e2d23' : '#111a14'} stroke={hi ? 'rgba(251,191,36,0.85)' : 'rgba(251,191,36,0.4)'} dash="9 6" />;
}
function LandSign({ r, available }) {
  const [sx, sy] = P(r.x + r.w / 2, r.y + r.d / 2, 0);
  return (
    <g pointerEvents="none">
      <line x1={sx - 12} y1={sy} x2={sx - 12} y2={sy - 22} stroke="#a16207" strokeWidth="2" />
      <line x1={sx + 12} y1={sy} x2={sx + 12} y2={sy - 22} stroke="#a16207" strokeWidth="2" />
      <rect x={sx - 24} y={sy - 36} width="48" height="16" rx="2" fill={available ? '#fbbf24' : '#9ca3af'} />
      <text x={sx} y={sy - 25} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#1f1a0d">FOR SALE</text>
    </g>
  );
}

// The arena, in the club's chosen design (facilities.js ARENA_STYLES). Each
// style draws its own walls and roof around the same footprint; `style` and
// `trim` override the club's choice, for previews.
export function Arena({ ab, lg, plan, lv, hi, style: styleIn, trim: trimIn }) {
  const L = plan.arena;
  const h = heightOf('arena', lv);
  const design = F.arenaDesign(lg, ab);
  const style = styleIn ?? design.style;
  const trimKey = trimIn ?? design.trim;
  const accent = F.ARENA_TRIMS[trimKey]?.[1] ?? lg.teams[ab]?.accent ?? '#3b82f6';
  // Points around the footprint: an ellipse, or a squircle for the box.
  const ring = (z, k = 1, from = 0, to = Math.PI * 2, n = 40, sq = false) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = from + ((to - from) * i) / n;
      const c = Math.cos(t), s = Math.sin(t);
      const cx = sq ? Math.sign(c) * Math.abs(c) ** 0.5 : c, cy = sq ? Math.sign(s) * Math.abs(s) ** 0.5 : s;
      out.push(P(L.cx + L.a * k * cx, L.cy + L.b * k * cy, typeof z === 'function' ? z(t) : z));
    }
    return out;
  };
  const vis = [-Math.PI / 4, (3 * Math.PI) / 4];
  const wall = (z0, z1, k = 1, sq = false) => [...ring(z0, k, vis[0], vis[1], 40, sq), ...ring(z1, k, vis[0], vis[1], 40, sq).reverse()];
  const logo = (z, size = 1) => {
    const [lx, ly] = P(L.cx, L.cy, z);
    return <image href={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} x={lx - 26 * size} y={ly - 20 * size} width={52 * size} height={40 * size} preserveAspectRatio="xMidYMid meet" opacity="0.95" />;
  };
  const lift = hi ? 0.08 : 0;

  if (style === 'barn') {
    const w = L.a * 1.6, d = L.b * 1.6, x = L.cx - w / 2, y = L.cy - d / 2, wh = h * 0.7;
    return (
      <g>
        <Box x={x} y={y} w={w} d={d} h={wh} color={shade('#7c2d24', lift)} />
        <Windows x={x} y={y} w={w} d={d} h={wh} style="grid" c="rgba(253,230,138,0.75)" every={9} />
        <Box x={x - 0.05} y={y - 0.05} w={w + 0.1} d={d + 0.1} h={4} z0={wh - 6} color={accent} />
        <BarrelRoof x={x} y={y} w={w} d={d} h={wh} rise={h * 0.5} color={shade('#8b98a9', lift)} wall={shade('#5b2019', lift)} ribs={6} />
        {logo(wh + h * 0.5)}
      </g>
    );
  }

  if (style === 'saddle') {
    // The roof edge rises at the ends (along x) and dips at the sides.
    const hw = h * 0.78, rise = h * 0.22;
    const edge = (k = 1) => (t) => hw + rise * Math.cos(2 * t) * k;
    const side = [...ring(0, 1, vis[0], vis[1]), ...ring(edge(), 1, vis[0], vis[1]).reverse()];
    const band = [...ring((t) => edge()(t) - 9, 1, vis[0], vis[1]), ...ring((t) => edge()(t) - 4, 1, vis[0], vis[1]).reverse()];
    return (
      <g>
        <polygon points={pts(side)} fill={shade('#26303f', lift)} />
        {[10, 20].map((z) => <polyline key={z} points={pts(ring(z, 1, vis[0], vis[1]))} fill="none" stroke="rgba(147,197,253,0.4)" strokeWidth="1.5" strokeDasharray="5 4" />)}
        <polygon points={pts(band)} fill={accent} opacity="0.9" />
        <polygon points={pts(ring(edge()))} fill={shade('#5a6780', lift)} />
        {[0.75, 0.5, 0.25].map((k) => <polyline key={k} points={pts(ring(edge(k), k))} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.2" />)}
        {logo(hw)}
      </g>
    );
  }

  if (style === 'box') {
    const hb = h * 1.05;
    const ribbon = wall(hb * 0.5, hb * 0.58, 1, true);
    const mullions = ring(0, 1, vis[0], vis[1], 24, true).map((b, i) => {
      const t = ring(hb, 1, vis[0], vis[1], 24, true)[i];
      return <line key={i} x1={b[0]} y1={b[1]} x2={t[0]} y2={t[1]} stroke="rgba(186,230,253,0.35)" strokeWidth="1" />;
    });
    return (
      <g>
        <polygon points={pts(wall(0, hb, 1, true))} fill={shade('#173049', lift)} />
        {mullions}
        <polygon points={pts(ribbon)} fill={accent} opacity="0.95" />
        <polygon points={pts(ring(hb, 1, 0, Math.PI * 2, 40, true))} fill={shade('#334155', lift)} />
        <polygon points={pts(ring(hb + 3, 0.7, 0, Math.PI * 2, 40, true))} fill={shade('#3f4b5f', lift)} />
        {logo(hb + 3)}
      </g>
    );
  }

  if (style === 'dome') {
    const hw = h * 0.45, dh = h * 0.75;
    const levels = [1, 0.92, 0.8, 0.65, 0.48, 0.3];
    return (
      <g>
        <polygon points={pts(wall(0, hw))} fill={shade('#252e3d', lift)} />
        <polygon points={pts(wall(hw - 9, hw - 4))} fill={accent} opacity="0.9" />
        {levels.map((k) => (
          <polygon key={k} points={pts(ring(hw + dh * Math.sqrt(1 - k * k), k))} fill={hi ? 'rgba(125,211,252,0.3)' : 'rgba(96,165,250,0.22)'} stroke="rgba(186,230,253,0.45)" strokeWidth="1" />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const t = (i / 6) * Math.PI;
          const arc = levels.map((k) => P(L.cx + L.a * k * Math.cos(t), L.cy + L.b * k * Math.sin(t), hw + dh * Math.sqrt(1 - k * k)));
          const arc2 = levels.map((k) => P(L.cx - L.a * k * Math.cos(t), L.cy - L.b * k * Math.sin(t), hw + dh * Math.sqrt(1 - k * k)));
          return <polyline key={i} points={pts([...arc, ...arc2.reverse()])} fill="none" stroke="rgba(186,230,253,0.3)" strokeWidth="0.9" />;
        })}
        {logo(hw + dh * 0.95, 0.9)}
      </g>
    );
  }

  if (style === 'showcase') {
    // A bronze oval with a giant curved video screen across the front, a
    // canopy that glows underneath in the trim colour, a glass concourse at
    // street level, and layered bronze shells at either end of the screen.
    // The screen faces the camera (centred on t = pi/4, where the oval's
    // tangent projects flat), so its text sits upright.
    const H = h * 1.06;
    const hg = H * 0.3, hc = H * 0.35, hs0 = H * 0.46, hs1 = H * 0.9;
    const bronze = shade('#8b7355', lift);
    const t0 = Math.PI / 4 - 0.72, t1 = Math.PI / 4 + 0.72;
    const screen = [...ring(hs0, 1.005, t0, t1, 30), ...ring(hs1, 1.005, t0, t1, 30).reverse()];
    const [sx0] = P(L.cx + L.a * Math.cos(t0), L.cy + L.b * Math.sin(t0), 0);
    const [sx1] = P(L.cx + L.a * Math.cos(t1), L.cy + L.b * Math.sin(t1), 0);
    const [scx, scy] = P(L.cx + L.a * Math.cos(Math.PI / 4), L.cy + L.b * Math.sin(Math.PI / 4), (hs0 + hs1) / 2);
    const sw = Math.abs(sx1 - sx0) * 0.86, sh = hs1 - hs0;
    const name = (lg.teams[ab]?.name ?? ab).toUpperCase();
    const fs = Math.min(sh * 0.28, (sw * 0.8) / (name.length * 0.62));
    // Dark text on a light screen (gold, white, ice), white on the rest.
    const lum = (() => { const n = parseInt(String(accent).replace('#', ''), 16); return Number.isNaN(n) ? 0 : (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; })();
    const ink = lum > 0.62 ? '#111827' : '#ffffff';
    const fins = [0.55, 0.64, 0.73, 0.82].map((k) => (
      <polyline key={k} points={pts(ring(H * k, 1, vis[0], vis[1]))} fill="none" stroke="rgba(231,208,170,0.4)" strokeWidth="1.3" />
    ));
    // The end shells: two layers of bronze wrapping round each end of the
    // screen, the outer one standing a little proud and rising past the rim.
    const shell = (from, to, k, z0, z1, c) => <polygon points={pts([...ring(z0, k, from, to, 14), ...ring(z1, k, from, to, 14).reverse()])} fill={c} />;
    const posts = ring(0, 1, vis[0], vis[1], 22).map((b2, i) => {
      const tp = ring(hg, 1, vis[0], vis[1], 22)[i];
      return <line key={i} x1={b2[0]} y1={b2[1]} x2={tp[0]} y2={tp[1]} stroke="rgba(203,213,225,0.35)" strokeWidth="1" />;
    });
    return (
      <g>
        {/* Street level: a glass concourse lit from inside. */}
        <polygon points={pts(wall(0, hg, 0.97))} fill={hi ? '#3a3046' : '#2c2536'} />
        <polygon points={pts(wall(2, hg - 3, 0.975))} fill={accent} opacity="0.2" />
        {posts}
        {/* The canopy, glowing underneath. */}
        <polygon points={pts(wall(hg - 5, hg, 1.06))} fill={accent} opacity="0.6" />
        <polygon points={pts(wall(hg, hc, 1.05))} fill={shade('#cbd5e1', lift - 0.1)} />
        <polygon points={pts(ring(hc, 1.05))} fill={shade('#a8b3c1', lift)} />
        {/* The bronze shell and its fins. */}
        <polygon points={pts(wall(hc, H, 1))} fill={bronze} />
        {fins}
        <polygon points={pts(wall(H - 3, H, 1.01))} fill={shade('#cbb48f', lift)} />
        {/* The roof: stepped, with a rim of lights. */}
        <polygon points={pts(ring(H))} fill={shade('#4b5563', lift)} />
        <polygon points={pts(ring(H + 4, 0.8))} fill={shade('#566070', lift)} />
        <polygon points={pts(ring(H + 7, 0.55))} fill={shade('#616b7b', lift)} />
        {ring(H, 1, vis[0], vis[1], 26).map(([x, y], i) => <circle key={i} cx={x} cy={y - 1.5} r="1.1" fill="#fef3c7" opacity="0.9" />)}
        {/* End shells either side of the screen. */}
        {shell(vis[0], t0 + 0.05, 1.025, hc, H + 5, shade('#9c8261', lift))}
        {shell(vis[0] + 0.05, t0 - 0.06, 1.05, hc + 6, H + 9, shade('#b39673', lift))}
        {shell(t1 - 0.05, vis[1], 1.025, hc, H + 5, shade('#7d6649', lift))}
        {shell(t1 + 0.06, vis[1] - 0.05, 1.05, hc + 6, H + 9, shade('#957a58', lift))}
        {/* The screen: dark frame, lit panel, the club's name. */}
        <polygon points={pts([...ring(hs0 - 2, 1.01, t0 - 0.03, t1 + 0.03, 30), ...ring(hs1 + 2, 1.01, t0 - 0.03, t1 + 0.03, 30).reverse()])} fill="#0b0f17" />
        <polygon points={pts(screen)} fill={accent} />
        <polygon points={pts(screen)} fill="url(#showcase-sheen)" />
        <defs>
          <linearGradient id="showcase-sheen" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.04" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <g pointerEvents="none" fontFamily="Arial, Helvetica, sans-serif" fill={ink} textAnchor="middle">
          <text x={scx} y={scy - fs * 0.62} fontSize={Math.max(3, fs * 0.42)} fontWeight="800" letterSpacing="0.5" opacity="0.9">WELCOME TO</text>
          <text x={scx} y={scy + fs * 0.52} fontSize={fs} fontWeight="800">{name}</text>
        </g>
        {logo(H + 7, 0.85)}
      </g>
    );
  }

  if (style === 'waterfront') {
    // A banded stone block with a lighter upper tier, a curved glass atrium
    // pushed out at the front-left under a sweeping white roof, a corner
    // stair tower, and palms along the front. Signage in the trim colour.
    const w = L.a * 1.75, d = L.b * 1.55, x0 = L.cx - w * 0.5, y0 = L.cy - d * 0.58;
    const yf = y0 + d;
    const hm = h * 0.72, ht = h * 0.17, top = hm + ht;
    const stone = shade('#d6c3a2', lift);
    // The atrium: half an ellipse in plan, standing out from the front face.
    const gx = x0 + w * 0.34, ra = w * 0.24, rb = d * 0.3, ha = hm * 1.06;
    const arc = (z, k = 1, from = 0, to = (3 * Math.PI) / 4, n = 24) => {
      const out = [];
      for (let i = 0; i <= n; i++) {
        const t = from + ((to - from) * i) / n;
        out.push(P(gx + ra * k * Math.cos(t), yf + rb * k * Math.sin(t), typeof z === 'function' ? z(t) : z));
      }
      return out;
    };
    const glass = [...arc(0), ...arc(ha).reverse()];
    const mullions = arc(0, 1, 0, (3 * Math.PI) / 4, 12).map((b, i) => {
      const t2 = arc(ha, 1, 0, (3 * Math.PI) / 4, 12)[i];
      return <line key={i} x1={b[0]} y1={b[1]} x2={t2[0]} y2={t2[1]} stroke="rgba(186,230,253,0.32)" strokeWidth="0.9" />;
    });
    const glassRows = [];
    for (let z = 7; z < ha - 4; z += 6) glassRows.push(z);
    // The white roof: an arch along the front, over the atrium and on
    // across the upper tier, with a little depth behind its leading edge.
    const ax0 = x0 + 0.1, ax1 = x0 + w * 0.6, rise = h * 0.13;
    const archAt = (t, yy, lip = 0) => P(ax0 + (ax1 - ax0) * t, yy, top - 2 + rise * Math.sin(Math.PI * t) + lip);
    const archFront = [], archBack = [];
    for (let i = 0; i <= 20; i++) { archFront.push(archAt(i / 20, yf - 0.05)); archBack.push(archAt(i / 20, yf - d * 0.3)); }
    const fascia = [];
    for (let i = 0; i <= 20; i++) fascia.push(archAt(i / 20, yf - 0.05, -6));
    // Palms: a leaning trunk and a crown of drooping fronds.
    const palm = (px, py, s, key) => {
      const [bx, by] = P(px, py, 0);
      const tx = bx + 3 * s, ty = by - 30 * s;
      const fronds = [-2.6, -1.7, -0.8, 0.1, 1.0, 1.9, 2.8].map((ang, i) => {
        const ex = tx + Math.cos(ang - Math.PI / 2) * 13 * s, ey = ty + Math.sin(ang - Math.PI / 2) * 6 * s + 7 * s;
        return <path key={i} d={`M ${tx} ${ty} Q ${(tx + ex) / 2} ${ty - 6 * s} ${ex} ${ey}`} fill="none" stroke={i % 2 ? '#3f8a4a' : '#2d6b3a'} strokeWidth={2.4 * s} strokeLinecap="round" />;
      });
      return (
        <g key={key} pointerEvents="none">
          <path d={`M ${bx} ${by} Q ${bx + 1 * s} ${by - 16 * s} ${tx} ${ty}`} fill="none" stroke="#8a7152" strokeWidth={2 * s} />
          {fronds}
        </g>
      );
    };
    const tower = { x: x0 + w * 0.8, y: yf - 0.55, w: w * 0.12, d: 0.75, h: hm * 1.14 };
    return (
      <g>
        {/* The main block and its banding. */}
        <Box x={x0} y={y0} w={w} d={d} h={hm} color={stone} />
        <Windows x={x0} y={y0} w={w} d={d} h={hm} style="strip" c="rgba(120,104,80,0.5)" every={7} />
        {[0.32, 0.62].map((k) => <Box key={k} x={x0 - 0.02} y={y0 - 0.02} w={w + 0.04} d={d + 0.04} h={2.5} z0={hm * k} color={shade('#b29d7c', lift)} />)}
        {/* The set-back upper tier. */}
        <Box x={x0 + 0.25} y={y0 + 0.2} w={w - 0.45} d={d - 0.4} h={ht} z0={hm} color={shade('#8f99a4', lift)} />
        <Windows x={x0 + 0.25} y={y0 + 0.2} w={w - 0.45} d={d - 0.4} h={ht} z0={hm} style="mullion" c="rgba(226,232,240,0.35)" />
        {/* Roof deck and a couple of plant rooms. */}
        <Flat x={x0 + 0.6} y={y0 + 0.5} w={w - 1.1} d={d - 1.0} z={top} fill={shade('#6f7883', lift)} />
        <Box x={x0 + w * 0.7} y={y0 + 0.7} w={0.7} d={0.5} h={5} z0={top} color={shade('#7b848e', lift)} />
        <Box x={x0 + w * 0.52} y={y0 + 0.75} w={0.5} d={0.4} h={4} z0={top} color={shade('#7b848e', lift)} />
        {logo(top + 2, 0.85)}
        {/* The white roof sweep. */}
        <polygon points={pts([...archBack, ...archFront.slice().reverse()])} fill={shade('#e7ebef', lift)} />
        <polygon points={pts([...archFront, ...fascia.slice().reverse()])} fill={shade('#f6f8fa', lift)} stroke="rgba(100,116,139,0.35)" strokeWidth="0.8" />
        {/* The glass atrium, its sign, and the roof lip over it. */}
        <polygon points={pts(glass)} fill={hi ? '#2a5562' : '#1f4652'} />
        {glassRows.map((z) => <polyline key={z} points={pts(arc(z))} fill="none" stroke="rgba(186,230,253,0.28)" strokeWidth="0.8" />)}
        {mullions}
        <polygon points={pts([...arc(ha - 10, 1.002, 0.55, 1.9, 12), ...arc(ha - 5, 1.002, 0.55, 1.9, 12).reverse()])} fill={accent} opacity="0.95" />
        <polygon points={pts(arc(ha, 1, 0, Math.PI, 24))} fill={shade('#cfd6dd', lift)} />
        <polyline points={pts(arc(ha + 2, 1.06, -0.1, Math.PI, 24))} fill="none" stroke="#f1f5f9" strokeWidth="2.5" />
        {/* The corner stair tower with its own sign. */}
        <Box x={tower.x} y={tower.y} w={tower.w} d={tower.d} h={tower.h} color={shade('#c3cbd3', lift)} />
        <polygon
          points={pts([P(tower.x + 0.08, tower.y + tower.d, tower.h - 15), P(tower.x + tower.w - 0.08, tower.y + tower.d, tower.h - 15), P(tower.x + tower.w - 0.08, tower.y + tower.d, tower.h - 6), P(tower.x + 0.08, tower.y + tower.d, tower.h - 6)])}
          fill={accent}
        />
        {/* Palms along the two visible sides. */}
        {[0.05, 0.62, 0.78, 0.95].map((k, i) => palm(x0 + w * k, yf + 0.38, 0.9, `f${i}`))}
        {[0.25, 0.55, 0.85].map((k, i) => palm(x0 + w + 0.32, y0 + d * k, 0.85, `r${i}`))}
      </g>
    );
  }

  // Bowl and Crown share the oval body.
  const rows = [];
  for (let z = 8; z < h - 12; z += 9) rows.push(z);
  return (
    <g>
      <polygon points={pts(wall(0, h))} fill={hi ? '#2f3a4c' : '#252e3d'} />
      {rows.map((z) => <polyline key={z} points={pts(ring(z, 1, vis[0], vis[1]))} fill="none" stroke="rgba(147,197,253,0.45)" strokeWidth="1.6" strokeDasharray="5 4" />)}
      <polygon points={pts(wall(h - 9, h - 4))} fill={accent} opacity="0.85" />
      <polygon points={pts(ring(h))} fill={hi ? '#56647d' : '#465368'} />
      <polygon points={pts(ring(h + 3, 0.72))} fill={hi ? '#64748b' : '#526077'} />
      {style === 'crown' && ring(h, 1, 0, Math.PI * 2, 28).slice(0, 28).map(([x, y], i) => (
        <g key={i}>
          <line x1={x} y1={y} x2={x} y2={y - 22} stroke={shade('#94a3b8', lift)} strokeWidth="3" />
          <line x1={x} y1={y - 12} x2={x} y2={y - 22} stroke={accent} strokeWidth="3" />
        </g>
      ))}
      {logo(h)}
    </g>
  );
}

// Each building has its own shape and materials, so the campus reads at a
// glance. Height still grows with level; higher levels add features.
// `topOf` is the highest point, for placing the label.
const ROOF = { practice: 12, lounge: 11 };
function topOf(k, lv, style = null) {
  const h = heightOf(k, lv);
  const crest = lv >= 3 ? 22 : 0;
  if (style === 'heritage') return h + 13 + (lv >= 4 ? 16 : 0) + crest;
  if (style === 'tower') return towerTop(h) + (lv >= 5 ? 26 : 0) + crest;
  if (style === 'box') return h + 6;
  if (style === 'bubble') return 3 + h + 8;
  if (style === 'market') return h + 14;
  if (style === 'garden') return 26;
  if (k === 'hq') return h + (lv >= 4 ? 12 : 4) + (lv >= 5 ? 26 : lv >= 3 ? 22 : 0);
  if (k === 'analytics') return h + (lv >= 4 ? 10 : 0) + (lv >= 3 ? 16 : lv >= 2 ? 12 : 0);
  if (k === 'scouting') return h + (lv >= 4 ? 9 : 0) + (lv >= 5 ? 6 : lv >= 3 ? 20 : lv >= 2 ? 12 : 0);
  if (k === 'office') return h + (lv >= 5 ? 8 : 0);
  if (k === 'medical' || k === 'training') return h + 6;
  if (k === 'fanzone') return h + 30;
  if (k === 'hall') return h + 6;
  if (k === 'broadcast') return h + 34;
  if (k === 'stadium') return h + 26;
  if (k === 'goalie') return h + 4;
  return h + (ROOF[k] ?? 0);
}

// Headquarters wings: a colour each (roof trim on the map, a dot in the
// panel) so it's clear which wing is which.
const WING_TONE = { analytics: '#22d3ee', scouting: '#34d399', office: '#fbbf24' };

// The front edges of a roof, traced in a wing's colour.
function Trim({ x, y, w, d, z, c }) {
  return <polyline points={pts([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y, z)])} fill="none" stroke={c} strokeWidth="1.8" pointerEvents="none" />;
}

// A wing's footprint at a level. Its plot is the most it can grow to; the
// wing stays joined to the HQ along the shared edge and grows out from it
// (deeper and wider with each level). `out` points away from the HQ.
function wingRect(plan, k, lv) {
  const r = plan[k], c = plan.hq;
  const near = (a, b) => Math.abs(a - b) < 0.01;
  const out = near(r.y + r.d, c.y) ? { dx: 0, dy: -1 } : near(r.y, c.y + c.d) ? { dx: 0, dy: 1 } : near(r.x + r.w, c.x) ? { dx: -1, dy: 0 } : { dx: 1, dy: 0 };
  if (!lv) return { ...r, out };
  const g = Math.min(1, 0.6 + lv * 0.08), s = Math.min(1, 0.72 + lv * 0.056);
  if (out.dy) {
    const w = r.w * s, d = r.d * g;
    return { x: r.x + (r.w - w) / 2, y: out.dy < 0 ? r.y + r.d - d : r.y, w, d, out };
  }
  const w = r.w * g, d = r.d * s;
  return { x: out.dx < 0 ? r.x + r.w - w : r.x, y: r.y + (r.d - d) / 2, w, d, out };
}

// Tall sash windows on the two visible faces, a row per floor.
function SashWindows({ x, y, w, d, z0, h, c, floor = 11 }) {
  const out = [];
  for (let z = z0 + 3; z + 7 <= z0 + h - 2; z += floor) {
    for (let i = 0.22; i < w - 0.2; i += 0.42) out.push(<polygon key={`f${z}-${i}`} points={pts([P(x + i, y + d, z), P(x + i + 0.17, y + d, z), P(x + i + 0.17, y + d, z + 7), P(x + i, y + d, z + 7)])} fill={c} />);
    for (let i = 0.22; i < d - 0.2; i += 0.42) out.push(<polygon key={`s${z}-${i}`} points={pts([P(x + w, y + i, z), P(x + w, y + i + 0.17, z), P(x + w, y + i + 0.17, z + 7), P(x + w, y + i, z + 7)])} fill={c} opacity="0.8" />);
  }
  return <g pointerEvents="none">{out}</g>;
}

// A band on the two visible faces of a box, from z1 to z2.
function Band({ x, y, w, d, z1, z2, c }) {
  return (
    <g pointerEvents="none">
      <polygon points={pts([P(x, y + d, z1), P(x + w, y + d, z1), P(x + w, y + d, z2), P(x, y + d, z2)])} fill={shade(c, -0.1)} />
      <polygon points={pts([P(x + w, y, z1), P(x + w, y + d, z1), P(x + w, y + d, z2), P(x + w, y, z2)])} fill={shade(c, -0.35)} />
    </g>
  );
}

const towerTop = (h) => 12 + Math.round(h * 1.35);
const crestAt = (ab, x, y, z, key = 'crest') => {
  const [lx, ly] = P(x, y, z);
  return <image key={key} href={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} x={lx - 15} y={ly - 22} width="30" height="22" preserveAspectRatio="xMidYMid meet" />;
};

// Alternative designs, keyed building:style. Each returns its parts.
const STYLE_DRAW = {
  // Red brick, white trim, tall windows and a copper mansard roof. A clock
  // cupola from level 4.
  'hq:heritage': ({ x, y, w, d, h, lv, lift, accent, ab }) => {
    const out = [];
    out.push(<Box key="plinth" x={x} y={y} w={w} d={d} h={4} color={shade('#a8a29e', lift)} />);
    const bx = x + 0.1, by = y + 0.1, bw = w - 0.2, bd = d - 0.2, top = h - 4;
    out.push(<Box key="b" x={bx} y={by} w={bw} d={bd} h={top - 4} z0={4} color={shade('#8b3a2b', lift)} />);
    out.push(<SashWindows key="w" x={bx} y={by} w={bw} d={bd} z0={4} h={top - 4} c="rgba(254,240,138,0.6)" />);
    out.push(<Band key="course" x={bx} y={by} w={bw} d={bd} z1={top * 0.5} z2={top * 0.5 + 1.4} c="#f1f5f9" />);
    out.push(<Box key="cornice" x={bx - 0.06} y={by - 0.06} w={bw + 0.12} d={bd + 0.12} h={3} z0={top} color="#e7e5e4" />);
    out.push(<Box key="mansard" x={bx + 0.12} y={by + 0.12} w={bw - 0.24} d={bd - 0.24} h={5} z0={top + 3} color={shade('#4d7c6f', lift)} />);
    out.push(<GableRoof key="roof" x={bx + 0.3} y={by + 0.3} w={bw - 0.6} d={bd - 0.6} h={top + 8} rise={8} color={shade('#5f9483', lift)} wall={shade('#3f6a5e', lift)} />);
    // The entrance, under an awning in club colours.
    const ex = bx + bw * 0.4;
    out.push(<polygon key="awn" points={pts([P(ex, by + bd, 13), P(ex + bw * 0.22, by + bd, 13), P(ex + bw * 0.22, by + bd + 0.3, 10), P(ex, by + bd + 0.3, 10)])} fill={accent} />);
    let peak = top + 16;
    if (lv >= 4) {
      const cx0 = bx + bw / 2 - 0.3, cy0 = by + bd / 2 - 0.3;
      out.push(<Box key="cup" x={cx0} y={cy0} w={0.6} d={0.6} h={10} z0={top + 12} color="#f5f5f4" />);
      out.push(<GableRoof key="cupr" x={cx0 - 0.05} y={cy0 - 0.05} w={0.7} d={0.7} h={top + 22} rise={6} color="#5f9483" wall="#3f6a5e" />);
      const [kx, ky] = P(cx0 + 0.3, cy0 + 0.6, top + 17);
      out.push(<circle key="clock" cx={kx} cy={ky} r="2.6" fill="#fefce8" stroke="#44403c" strokeWidth="0.6" />);
      peak = top + 28;
    }
    // A flag in club colours on the roof.
    const [fx, fy] = P(bx + bw * 0.85, by + bd * 0.2, top + 8);
    out.push(<g key="flag"><line x1={fx} y1={fy} x2={fx} y2={fy - 20} stroke="#d6d3d1" strokeWidth="1.1" /><rect x={fx} y={fy - 20} width="10" height="6" fill={accent} /></g>);
    if (lv >= 3 && ab) out.push(crestAt(ab, bx + bw * 0.62, by + bd * 0.62, peak));
    return out;
  },
  // A glass tower stepping up from a stone podium, a club-colour crown.
  'hq:tower': ({ x, y, w, d, h, lv, lift, accent, ab }) => {
    const out = [];
    out.push(<Box key="pod" x={x} y={y} w={w} d={d} h={12} color={shade('#44403c', lift)} />);
    out.push(<Windows key="pw" x={x} y={y} w={w} d={d} h={12} style="strip" c="rgba(254,240,138,0.55)" />);
    const top = towerTop(h), mid = 12 + Math.round((top - 12) * 0.68);
    const tx = x + 0.3, ty = y + 0.3, tw = w - 0.6, td = d - 0.6;
    out.push(<Box key="t1" x={tx} y={ty} w={tw} d={td} h={mid - 12} z0={12} color={shade('#1e3a5f', lift)} />);
    out.push(<Windows key="t1w" x={tx} y={ty} w={tw} d={td} h={mid - 12} z0={12} style="mullion" c="rgba(147,197,253,0.55)" />);
    const ux = tx + 0.25, uy = ty + 0.25, uw = tw - 0.5, ud = td - 0.5;
    out.push(<Box key="t2" x={ux} y={uy} w={uw} d={ud} h={top - mid} z0={mid} color={shade('#24476f', lift)} />);
    out.push(<Windows key="t2w" x={ux} y={uy} w={uw} d={ud} h={top - mid} z0={mid} style="mullion" c="rgba(186,230,253,0.7)" />);
    out.push(<Band key="crown" x={ux} y={uy} w={uw} d={ud} z1={top - 5} z2={top - 1} c={accent} />);
    out.push(<Trim key="trim" x={tx} y={ty} w={tw} d={td} z={mid} c={shade(accent, 0.2)} />);
    if (lv >= 5) {
      const [sx, sy] = P(ux + uw / 2, uy + ud / 2, top);
      out.push(<g key="spire"><line x1={sx} y1={sy} x2={sx} y2={sy - 26} stroke="#cbd5e1" strokeWidth="1.6" /><circle cx={sx} cy={sy - 27} r="2.4" fill="#f43f5e" /></g>);
    }
    if (lv >= 3 && ab) out.push(crestAt(ab, ux + uw * 0.62, uy + ud * 0.62, top));
    return out;
  },
  // Dark panels, a glass clerestory all round and a flat roof.
  'practice:box': ({ x, y, w, d, h, lv, lift, accent }) => {
    const out = [];
    out.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#2b3240', lift)} />);
    out.push(<Band key="stripe" x={x} y={y} w={w} d={d} z1={3} z2={6} c={accent} />);
    out.push(<Band key="clere" x={x} y={y} w={w} d={d} z1={h - 9} z2={h - 3} c="#7dd3fc" />);
    out.push(<Windows key="cw" x={x} y={y} w={w} d={d} h={7} z0={h - 9.5} style="mullion" c="rgba(15,23,42,0.5)" />);
    out.push(<Box key="parapet" x={x} y={y} w={w} d={d} h={2} z0={h} color={shade('#475569', lift)} />);
    out.push(<Flat key="roof" x={x + 0.12} y={y + 0.12} w={w - 0.24} d={d - 0.24} z={h + 2} fill="#1f2937" />);
    if (lv >= 3) for (let i = 0; i < 2; i++) out.push(<Box key={`hv${i}`} x={x + w * (0.15 + i * 0.25)} y={y + d * 0.3} w={0.45} d={0.5} h={4} z0={h + 2} color="#64748b" />);
    if (lv >= 4) for (let i = 0; i < 3; i++) out.push(<Flat key={`sk${i}`} x={x + w * (0.62 + i * 0.1)} y={y + 0.3} w={0.18} d={d - 0.6} z={h + 2.1} fill="rgba(125,211,252,0.6)" />);
    return out;
  },
  // An air-supported dome, ribbed with cables, on a low wall.
  'practice:bubble': ({ x, y, w, d, h, lv, lift, accent }) => {
    const out = [];
    out.push(<Box key="wall" x={x} y={y} w={w} d={d} h={3} color={shade('#94a3b8', lift)} />);
    out.push(<BarrelRoof key="dome" x={x} y={y} w={w} d={d} h={3} rise={h + 8} color={shade('#e5e7eb', lift - 0.05)} wall={shade('#cbd5e1', lift)} ribs={Math.min(lv + 3, 8)} />);
    // The entrance vestibule and its revolving door.
    const vx = x + w * 0.42;
    out.push(<Box key="vest" x={vx} y={y + d} w={0.7} d={0.4} h={8} color={shade('#475569', lift)} />);
    const [dx, dy] = P(vx + 0.35, y + d + 0.4, 0);
    out.push(<rect key="door" x={dx - 4} y={dy - 9} width="8" height="7" fill={accent} opacity="0.85" />);
    return out;
  },
  // A promenade lined with striped stalls, bunting overhead.
  'fanzone:market': ({ x, y, w, d, h, lv, lift, accent }) => {
    const out = [];
    out.push(<Flat key="prom" x={x} y={y} w={w} d={d} fill={shade('#57534e', lift)} />);
    const n = Math.max(3, Math.round(w / 0.8));
    const sw = w / n;
    const walls = ['#7c2d12', '#1e3a8a', '#14532d', '#713f12', '#4c1d95'];
    for (let i = 0; i < n; i++) {
      const sx = x + i * sw + 0.06, sd = d * 0.55;
      out.push(<Box key={`st${i}`} x={sx} y={y + 0.1} w={sw - 0.12} d={sd} h={h - 2} color={shade(walls[i % walls.length], lift)} />);
      // A striped awning over the counter.
      for (let j = 0; j < 3; j++) {
        const a0 = sx + ((sw - 0.12) * j) / 3, a1 = sx + ((sw - 0.12) * (j + 1)) / 3;
        out.push(<polygon key={`aw${i}-${j}`} points={pts([P(a0, y + 0.1 + sd, h - 2), P(a1, y + 0.1 + sd, h - 2), P(a1, y + 0.4 + sd, h - 6), P(a0, y + 0.4 + sd, h - 6)])} fill={j % 2 ? '#f8fafc' : i % 2 ? '#f59e0b' : accent} />);
      }
    }
    // Bunting on two poles along the front.
    const a = P(x + 0.1, y + d - 0.1, 0), b = P(x + w - 0.1, y + d - 0.1, 0);
    const ph = h + 8;
    out.push(<line key="p1" x1={a[0]} y1={a[1]} x2={a[0]} y2={a[1] - ph} stroke="#a8a29e" strokeWidth="1.1" />, <line key="p2" x1={b[0]} y1={b[1]} x2={b[0]} y2={b[1] - ph} stroke="#a8a29e" strokeWidth="1.1" />);
    const flags = Math.round(w * 3) + lv;
    for (let i = 0; i < flags; i++) {
      const t = (i + 0.5) / flags;
      const fx = a[0] + (b[0] - a[0]) * t, fy = a[1] + (b[1] - a[1]) * t - ph + Math.sin(Math.PI * t) * 5;
      out.push(<polygon key={`bn${i}`} points={`${fx - 2},${fy} ${fx + 2},${fy} ${fx},${fy + 4}`} fill={i % 3 === 0 ? accent : i % 3 === 1 ? '#f8fafc' : '#f59e0b'} />);
    }
    out.push(<polyline key="bline" points={Array.from({ length: 11 }, (_, i) => { const t = i / 10; return `${(a[0] + (b[0] - a[0]) * t).toFixed(1)},${(a[1] + (b[1] - a[1]) * t - ph + Math.sin(Math.PI * t) * 5).toFixed(1)}`; }).join(' ')} fill="none" stroke="#d6d3d1" strokeWidth="0.6" />);
    return out;
  },
  // A lawn with long tables, trees, a bar kiosk and strings of lights.
  'fanzone:garden': ({ x, y, w, d, lv, lift, accent }) => {
    const out = [];
    out.push(<Flat key="lawn" x={x} y={y} w={w} d={d} fill={shade('#2d4a2b', lift)} />);
    out.push(<Flat key="deck" x={x + 0.15} y={y + 0.15} w={w * 0.62} d={d - 0.3} fill={shade('#6b4f36', lift)} />);
    const kx = x + w * 0.74, kw = w * 0.22;
    out.push(<Box key="bar" x={kx} y={y + 0.2} w={kw} d={d * 0.5} h={9} color={shade('#7c4a2d', lift)} />);
    out.push(<polygon key="baraw" points={pts([P(kx, y + 0.2 + d * 0.5, 9), P(kx + kw, y + 0.2 + d * 0.5, 9), P(kx + kw, y + 0.5 + d * 0.5, 6), P(kx, y + 0.5 + d * 0.5, 6)])} fill={accent} />);
    const rows = lv >= 3 ? 3 : 2;
    for (let i = 0; i < rows; i++) {
      const ty = y + 0.35 + ((d - 0.7) * (i + 0.5)) / rows - 0.1;
      out.push(<Box key={`tb${i}`} x={x + 0.3} y={ty} w={w * 0.52} d={0.2} h={2.4} color="#a16207" />);
    }
    out.push(<Tree key="t1" x={x + w * 0.68} y={y + d - 0.2} />, <Tree key="t2" x={x + w - 0.15} y={y + d - 0.15} />);
    if (lv >= 4) out.push(<Tree key="t3" x={x + 0.1} y={y + d - 0.1} />);
    // Strings of lights between poles along the long sides.
    const pole = (px, py) => P(px, py, 0);
    const posts = [[x + 0.15, y + 0.15], [x + w * 0.62, y + 0.15], [x + 0.15, y + d - 0.15], [x + w * 0.62, y + d - 0.15]].map(([px, py]) => pole(px, py));
    const ph = 20;
    for (const [i, p] of posts.entries()) out.push(<line key={`lp${i}`} x1={p[0]} y1={p[1]} x2={p[0]} y2={p[1] - ph} stroke="#57534e" strokeWidth="1" />);
    const strings = [[0, 1], [2, 3], [0, 3], [1, 2]].slice(0, lv >= 2 ? 4 : 2);
    for (const [si, [a, b]] of strings.entries()) {
      const A = posts[a], B = posts[b];
      const at = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - ph + Math.sin(Math.PI * t) * 6];
      out.push(<polyline key={`sl${si}`} points={Array.from({ length: 11 }, (_, i) => at(i / 10).map((v) => v.toFixed(1)).join(',')).join(' ')} fill="none" stroke="rgba(214,211,209,0.5)" strokeWidth="0.5" />);
      for (let i = 1; i < 12; i++) { const [bx, by] = at(i / 12); out.push(<circle key={`bu${si}-${i}`} cx={bx} cy={by + 0.8} r="1.1" fill="#fde68a" />); }
    }
    return out;
  },
};

function Building({ k, r, lv, hi, accent, ab, style = null }) {
  const h = heightOf(k, lv);
  const lift = hi ? 0.08 : 0;
  const { x, y, w, d } = r;
  const parts = [];
  // The alternative designs (facilities.js BUILDING_STYLES); the originals
  // are the cases below.
  const alt = style && STYLE_DRAW[`${k}:${style}`];
  if (alt) return <g>{alt({ x, y, w, d, h, lv, lift, accent, ab })}</g>;
  switch (k) {
    case 'practice': {
      // A rink barn: metal walls, a curved roof, a band of rink-level windows.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#5b6b7f', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={12} z0={2} style="strip" c="rgba(125,211,252,0.55)" />);
      parts.push(<BarrelRoof key="r" x={x} y={y} w={w} d={d} h={h} rise={ROOF.practice} color={shade('#94a3b8', lift)} wall={shade('#4b5a6d', lift)} ribs={Math.min(lv + 1, 5)} />);
      break;
    }
    case 'training': {
      // A glass box with visible framing and a running track on the roof.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#1e4a73', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="mullion" c="rgba(186,230,253,0.5)" />);
      parts.push(<Flat key="deck" x={x + 0.15} y={y + 0.15} w={w - 0.3} d={d - 0.3} z={h} fill={shade('#334155', lift)} />);
      const [cx, cy] = P(x + w / 2, y + d / 2, h);
      parts.push(<ellipse key="track" cx={cx} cy={cy} rx={w * 11} ry={d * 6.2} fill="none" stroke="#dc2626" strokeWidth="3" />);
      if (lv >= 3) parts.push(<ellipse key="track2" cx={cx} cy={cy} rx={w * 11 - 4} ry={d * 6.2 - 2.4} fill="none" stroke="#f87171" strokeWidth="0.8" />);
      break;
    }
    case 'medical': {
      // A white clinic with a red cross; a helipad from level 3.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#cbd5e1', lift - 0.05)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="grid" c="rgba(56,189,248,0.7)" every={7} />);
      parts.push(<Box key="parapet" x={x} y={y} w={w} d={d} h={2} z0={h} color="#94a3b8" />);
      const [cx, cy] = P(x + w / 2, y + d / 2, h + 2);
      if (lv >= 3) {
        parts.push(<ellipse key="pad" cx={cx} cy={cy} rx="16" ry="9" fill="#475569" stroke="#fbbf24" strokeWidth="1" />);
        parts.push(<text key="H" x={cx} y={cy + 3.5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#fde68a">H</text>);
        const [fx, fy] = P(x + w - 0.1, y + d - 0.1, h * 0.7);
        parts.push(<g key="cross"><rect x={fx - 14} y={fy - 3} width="12" height="5" fill="#ef4444" /><rect x={fx - 10.5} y={fy - 6.5} width="5" height="12" fill="#ef4444" /></g>);
      } else {
        parts.push(<g key="cross"><rect x={cx - 8} y={cy - 3} width="16" height="6" fill="#ef4444" /><rect x={cx - 3} y={cy - 8} width="6" height="16" fill="#ef4444" /></g>);
      }
      break;
    }
    case 'hq': {
      // The club's head office: a stone plinth under a slate-and-glass block
      // with a band in club colours. Level 3 puts the club crest on the roof,
      // level 4 adds a glass crown, level 5 a spire.
      parts.push(<Box key="plinth" x={x} y={y} w={w} d={d} h={5} color={shade('#57534e', lift)} />);
      const bx = x + 0.12, by = y + 0.12, bw = w - 0.24, bd = d - 0.24;
      parts.push(<Box key="b" x={bx} y={by} w={bw} d={bd} h={h - 5} z0={5} color={shade(lv >= 3 ? '#334155' : '#3f4856', lift)} />);
      parts.push(<Windows key="w" x={bx} y={by} w={bw} d={bd} h={h - 10} z0={5} style={lv >= 3 ? 'mullion' : 'strip'} c="rgba(186,230,253,0.45)" />);
      // The club-colour band, on the two faces that show.
      const z1 = h - 7, z2 = h - 4;
      parts.push(<polygon key="bandL" points={pts([P(bx, by + bd, z1), P(bx + bw, by + bd, z1), P(bx + bw, by + bd, z2), P(bx, by + bd, z2)])} fill={shade(accent, -0.1)} />);
      parts.push(<polygon key="bandR" points={pts([P(bx + bw, by, z1), P(bx + bw, by + bd, z1), P(bx + bw, by + bd, z2), P(bx + bw, by, z2)])} fill={shade(accent, -0.35)} />);
      let top = h;
      if (lv >= 4) {
        const cx0 = bx + 0.4, cy0 = by + 0.4, cw = bw - 0.8, cd = bd - 0.8;
        parts.push(<Box key="crown" x={cx0} y={cy0} w={cw} d={cd} h={12} z0={h} color={shade('#1e3a5f', lift)} />);
        parts.push(<Windows key="cw" x={cx0} y={cy0} w={cw} d={cd} h={12} z0={h} style="mullion" c="rgba(147,197,253,0.7)" />);
        top = h + 12;
      } else {
        parts.push(<Box key="unit" x={bx + bw * 0.12} y={by + bd * 0.12} w={bw * 0.28} d={bd * 0.28} h={4} z0={h} color="#475569" />);
      }
      if (lv >= 5) {
        const [sx, sy] = P(bx + bw * 0.5, by + bd * 0.5, top);
        parts.push(<g key="spire"><line x1={sx} y1={sy} x2={sx} y2={sy - 26} stroke="#cbd5e1" strokeWidth="1.6" /><circle cx={sx} cy={sy - 27} r="2.4" fill="#f43f5e" /></g>);
      }
      if (lv >= 3 && ab) {
        const [lx, ly] = P(bx + bw * 0.62, by + bd * 0.62, top);
        parts.push(<image key="crest" href={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} x={lx - 15} y={ly - 22} width="30" height="22" preserveAspectRatio="xMidYMid meet" />);
      }
      break;
    }
    case 'analytics': {
      // Analytics wing: dark glass with glowing data windows. A dish at 2,
      // rooftop servers and a beacon at 3, a glass upper floor at 4, and a lit
      // crown with a second dish at 5.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#111827', lift + 0.04)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="grid" c={lv >= 3 ? 'rgba(34,211,238,0.9)' : 'rgba(34,211,238,0.55)'} every={6} />);
      parts.push(<Trim key="trim" x={x} y={y} w={w} d={d} z={h} c={WING_TONE.analytics} />);
      let top = h;
      if (lv >= 4) {
        const ux = x + w * 0.08, uy = y + d * 0.08, uw = w * 0.5, ud = d * 0.55;
        parts.push(<Box key="up" x={ux} y={uy} w={uw} d={ud} h={10} z0={h} color={shade('#0f172a', lift)} />);
        parts.push(<Windows key="uw" x={ux} y={uy} w={uw} d={ud} h={10} z0={h} style="mullion" c="rgba(34,211,238,0.8)" />);
        if (lv >= 5) parts.push(<Flat key="glow" x={ux + 0.05} y={uy + 0.05} w={uw - 0.1} d={ud - 0.1} z={h + 10} fill="rgba(34,211,238,0.35)" />, <Trim key="trim2" x={ux} y={uy} w={uw} d={ud} z={h + 10} c={WING_TONE.analytics} />);
        top = h + 10;
      }
      if (lv >= 2) parts.push(<Dish key="dish" x={x + w * 0.78} y={y + d * 0.28} z={h} />);
      if (lv >= 3) {
        for (let i = 0; i < 2; i++) parts.push(<Box key={`srv${i}`} x={x + w * (0.62 + i * 0.18)} y={y + d * 0.66} w={w * 0.13} d={d * 0.2} h={4} z0={h} color="#374151" />);
        const [ax, ay] = P(x + w * 0.3, y + d * 0.3, top);
        parts.push(<line key="ant" x1={ax} y1={ay} x2={ax} y2={ay - 14} stroke="#93c5fd" strokeWidth="1.3" />, <circle key="bea" cx={ax} cy={ay - 15} r="2.2" fill="#f43f5e" />);
      }
      if (lv >= 5) parts.push(<Dish key="dish2" x={x + w * 0.2} y={y + d * 0.5} z={top} />);
      break;
    }
    case 'office': {
      // Front Office wing: warm stone and lit windows at the front of the
      // building. An entrance canopy at 2, flags at 3, a roof garden at 4 and
      // a glass atrium at 5.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#8a7f72', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="grid" c="rgba(253,230,138,0.85)" every={7} />);
      parts.push(<Trim key="trim" x={x} y={y} w={w} d={d} z={h} c={WING_TONE.office} />);
      // The canopy and flags face away from the HQ (`r.out`).
      const out = r.out ?? { dx: 1, dy: 0 };
      if (lv >= 2) {
        const c = out.dx ? { x: out.dx > 0 ? x + w : x - 0.35, y: y + d * 0.2, w: 0.35, d: d * 0.6 } : { x: x + w * 0.2, y: out.dy > 0 ? y + d : y - 0.35, w: w * 0.6, d: 0.35 };
        parts.push(<Box key="canopy" {...c} h={1.5} z0={9} color={accent} />);
      }
      if (lv >= 4) {
        parts.push(<Flat key="garden" x={x + 0.08} y={y + 0.08} w={w - 0.16} d={d - 0.16} z={h} fill="#2f6b45" />);
        for (let i = 0; i < 2; i++) { const [tx, ty] = P(x + w * 0.3, y + d * (0.25 + i * 0.5), h); parts.push(<circle key={`shrub${i}`} cx={tx} cy={ty - 3} r="3.5" fill="#3f8a57" />); }
      }
      if (lv >= 5) parts.push(<Box key="atrium" x={x + w * 0.5} y={y + d * 0.2} w={w * 0.4} d={d * 0.6} h={8} z0={h} color="#7dd3fc" />);
      if (lv >= 3) {
        for (let i = 0; i < 3; i++) {
          const t = 0.2 + i * 0.3;
          const [fx, fy] = out.dx ? P(out.dx > 0 ? x + w + 0.12 : x - 0.12, y + d * t, 0) : P(x + w * t, out.dy > 0 ? y + d + 0.12 : y - 0.12, 0);
          parts.push(<g key={`flag${i}`}><line x1={fx} y1={fy} x2={fx} y2={fy - 22} stroke="#cbd5e1" strokeWidth="1.1" /><rect x={fx} y={fy - 22} width="8" height="5" fill={i === 1 ? '#f8fafc' : accent} /></g>);
        }
      }
      break;
    }
    case 'lounge': {
      // A warm brick clubhouse under a peaked roof; a rooftop terrace later.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#8b4a3a', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="grid" c="rgba(251,191,36,0.8)" every={7} />);
      if (lv >= 3) {
        parts.push(<Flat key="terrace" x={x + 0.1} y={y + 0.1} w={w - 0.2} d={d - 0.2} z={h} fill="#7c5a3a" />);
        parts.push(<GableRoof key="roof" x={x} y={y} w={w * 0.55} d={d} h={h} rise={ROOF.lounge} color={shade('#4a2f26', lift)} wall={shade('#8b4a3a', lift - 0.1)} />);
        for (let i = 0; i < 2; i++) {
          const [ux, uy] = P(x + w * 0.68 + i * w * 0.16, y + d * 0.55, h);
          parts.push(<g key={`umb${i}`}><line x1={ux} y1={uy} x2={ux} y2={uy - 9} stroke="#e5e7eb" strokeWidth="1" /><path d={`M ${ux - 7} ${uy - 9} Q ${ux} ${uy - 16} ${ux + 7} ${uy - 9} Z`} fill={i ? '#fbbf24' : accent} /></g>);
        }
      } else {
        parts.push(<GableRoof key="roof" x={x} y={y} w={w} d={d} h={h} rise={ROOF.lounge} color={shade('#4a2f26', lift)} wall={shade('#8b4a3a', lift - 0.1)} />);
      }
      break;
    }
    case 'scouting': {
      // Scouting wing: blue-grey offices with tall windows. A dish at 2, a
      // flag at 3, a stepped upper floor at 4, and a glass lookout at 5.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#3f5a6e', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style={lv >= 3 ? 'mullion' : 'strip'} c="rgba(167,243,208,0.5)" />);
      parts.push(<Trim key="trim" x={x} y={y} w={w} d={d} z={h} c={WING_TONE.scouting} />);
      let top = h;
      if (lv >= 4) {
        const ux = x + w * 0.1, uy = y + d * 0.1, uw = w * 0.55, ud = d * 0.6;
        parts.push(<Box key="up" x={ux} y={uy} w={uw} d={ud} h={9} z0={h} color={shade('#55738a', lift)} />);
        parts.push(<Windows key="uw" x={ux} y={uy} w={uw} d={ud} h={9} z0={h} style="mullion" c="rgba(167,243,208,0.55)" />);
        parts.push(<Trim key="trim2" x={ux} y={uy} w={uw} d={ud} z={h + 9} c={WING_TONE.scouting} />);
        top = h + 9;
        if (lv >= 5) parts.push(<Box key="look" x={ux + uw * 0.2} y={uy + ud * 0.2} w={uw * 0.5} d={ud * 0.5} h={6} z0={top} color="#99f6e4" />);
      }
      if (lv >= 2) parts.push(<Dish key="dish" x={x + w * 0.8} y={y + d * 0.75} z={h} />);
      if (lv >= 3) {
        const [fx, fy] = P(x + w * 0.35, y + d * 0.35, top);
        parts.push(<g key="flag"><line x1={fx} y1={fy} x2={fx} y2={fy - 20} stroke="#cbd5e1" strokeWidth="1.2" /><rect x={fx} y={fy - 20} width="11" height="7" fill={accent} /></g>);
      }
      break;
    }
    case 'academy': {
      // A red-brick schoolhouse with white trim and a banner.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#7f3b2d', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="grid" c="rgba(254,243,199,0.8)" every={7} />);
      parts.push(<Box key="trim" x={x - 0.08} y={y - 0.08} w={w + 0.16} d={d + 0.16} h={3} z0={h} color="#e5e7eb" />);
      const [bx, by] = P(x + w / 2, y + d, h - 4);
      parts.push(<rect key="banner" x={bx - 14} y={by - 3} width="28" height="8" fill={accent} />);
      if (lv >= 4) parts.push(<Box key="wing" x={x + w * 0.6} y={y + d * 0.15} w={w * 0.35} d={d * 0.55} h={8} z0={h + 3} color={shade('#7f3b2d', lift + 0.05)} />);
      break;
    }
    case 'fanzone': {
      // A pavilion with striped awnings and a big video screen.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#334155', lift)} />);
      const n = Math.max(3, Math.round(w / 0.5));
      for (let i = 0; i < n; i++) {
        const a0 = x + (w * i) / n, a1 = x + (w * (i + 1)) / n;
        parts.push(<polygon key={`aw${i}`} points={pts([P(a0, y + d, h), P(a1, y + d, h), P(a1, y + d + 0.35, h - 5), P(a0, y + d + 0.35, h - 5)])} fill={i % 2 ? '#f8fafc' : accent} />);
      }
      const [sx, sy] = P(x + w * 0.85, y + d * 0.3, h);
      parts.push(<g key="screen"><line x1={sx} y1={sy} x2={sx} y2={sy - 12} stroke="#94a3b8" strokeWidth="2" /><rect x={sx - 16} y={sy - 30} width="32" height="18" rx="2" fill="#0f172a" stroke="#475569" /><rect x={sx - 13} y={sy - 27} width="26" height="12" fill="#38bdf8" opacity="0.75" /></g>);
      for (let i = 0; i < Math.min(lv + 1, 5); i++) {
        const [fx, fy] = P(x + 0.4 + i * 0.85, y + d + 0.7, 0);
        parts.push(<g key={`flag${i}`}><line x1={fx} y1={fy} x2={fx} y2={fy - 24} stroke="#94a3b8" strokeWidth="1.2" /><rect x={fx} y={fy - 24} width="9" height="6" fill={i % 2 ? '#3b82f6' : '#f8fafc'} /></g>);
      }
      break;
    }
    case 'hall': {
      // Columns across the front and a gold roof band.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#44403c', lift)} />);
      for (let i = 0; i < 6; i++) parts.push(<Box key={`col${i}`} x={x + 0.15 + (i * (w - 0.4)) / 5} y={y + d} w={0.14} d={0.14} h={h - 2} color="#e7e5e4" />);
      parts.push(<Box key="roof" x={x - 0.1} y={y - 0.1} w={w + 0.2} d={d + 0.3} h={4} z0={h} color="#b8860b" />);
      break;
    }
    case 'community': {
      // An open-air rink with boards and a warming hut.
      parts.push(<Box key="boards" x={x} y={y} w={w} d={d} h={3} color="#e2e8f0" />);
      parts.push(<Ice key="ice" x={x + 0.1} y={y + 0.1} w={w - 0.2} d={d - 0.2} z={3} />);
      const hw = Math.min(0.9, w * 0.3);
      parts.push(<Box key="hut" x={x + w - hw - 0.05} y={y - 0.05} w={hw} d={0.8} h={h} color={shade('#7c5a3a', lift)} />);
      parts.push(<GableRoof key="hutroof" x={x + w - hw - 0.05} y={y - 0.05} w={hw} d={0.8} h={h} rise={6} color="#3f2a22" wall="#6b4a30" />);
      break;
    }
    case 'parking': {
      // An open concrete deck: a dark band per floor, cars on the roof, a P sign.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#6b7280', lift)} />);
      const floors = Math.max(2, Math.round(h / 8));
      for (let i = 0; i < floors; i++) {
        const z = (h * (i + 0.45)) / floors;
        parts.push(<polygon key={`f${i}`} points={pts([P(x + 0.1, y + d, z + 2.5), P(x + w - 0.1, y + d, z + 2.5), P(x + w - 0.1, y + d, z - 1.5), P(x + 0.1, y + d, z - 1.5)])} fill="rgba(15,23,42,0.8)" />);
        parts.push(<polygon key={`g${i}`} points={pts([P(x + w, y + 0.1, z + 2.5), P(x + w, y + d - 0.1, z + 2.5), P(x + w, y + d - 0.1, z - 1.5), P(x + w, y + 0.1, z - 1.5)])} fill="rgba(15,23,42,0.7)" />);
      }
      const cars = ['#ef4444', '#e5e7eb', '#3b82f6', '#fbbf24', '#22c55e', '#e5e7eb', accent, '#94a3b8'];
      for (let i = 0; i < Math.min(2 + lv * 2, 8); i++) {
        const cx = x + 0.45 + (i % 4) * ((w - 0.9) / 3), cy = y + 0.6 + Math.floor(i / 4) * (d - 1.2);
        parts.push(<Box key={`car${i}`} x={cx - 0.18} y={cy - 0.3} w={0.36} d={0.6} h={3} z0={h} color={cars[i % cars.length]} />);
      }
      const [px, py] = P(x + w, y + d * 0.5, h - 2);
      parts.push(<g key="sign"><rect x={px - 1} y={py - 12} width="12" height="12" rx="2" fill="#2563eb" /><text x={px + 5} y={py - 2.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#fff">P</text></g>);
      break;
    }
    case 'residences': {
      // Twin apartment towers on a shared podium, a roof garden on the lower one.
      parts.push(<Box key="pod" x={x} y={y} w={w} d={d} h={7} color={shade('#57534e', lift)} />);
      const A = { x: x + 0.15, y: y + 0.15, w: w * 0.42, d: d * 0.44 };
      const B = { x: x + w * 0.5, y: y + d * 0.5, w: w * 0.44, d: d * 0.44 };
      parts.push(<Box key="ta" x={A.x} y={A.y} w={A.w} d={A.d} h={h} z0={7} color={shade('#a8a29e', lift - 0.1)} />);
      parts.push(<Windows key="wa" x={A.x} y={A.y} w={A.w} d={A.d} h={h} z0={7} style="grid" c="rgba(253,230,138,0.85)" every={6} />);
      parts.push(<Box key="tb" x={B.x} y={B.y} w={B.w} d={B.d} h={h * 0.75} z0={7} color={shade('#d6d3d1', lift - 0.15)} />);
      parts.push(<Windows key="wb" x={B.x} y={B.y} w={B.w} d={B.d} h={h * 0.75} z0={7} style="grid" c="rgba(253,230,138,0.85)" every={6} />);
      parts.push(<Flat key="garden" x={B.x + 0.1} y={B.y + 0.1} w={B.w - 0.2} d={B.d - 0.2} z={h * 0.75 + 7} fill="#2f6b45" />);
      if (lv >= 3) parts.push(<Box key="pool" x={x + w * 0.62} y={y + 0.2} w={w * 0.3} d={d * 0.28} h={0.5} z0={7} color="#38bdf8" />);
      break;
    }
    case 'goalie': {
      // A low teal hall with a practice crease and net on the roof.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#115e59', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="strip" c="rgba(153,246,228,0.55)" />);
      parts.push(<Ice key="ice" x={x + 0.15} y={y + 0.15} w={w - 0.3} d={d - 0.3} z={h} />);
      const [gx, gy] = P(x + w * 0.5, y + 0.45, h);
      parts.push(<path key="crease" d={`M ${gx - 16} ${gy + 5} Q ${gx} ${gy + 18} ${gx + 16} ${gy + 5} Z`} fill="rgba(96,165,250,0.55)" />);
      parts.push(<Box key="net" x={x + w * 0.5 - 0.3} y={y + 0.2} w={0.6} d={0.3} h={5} z0={h} color="#dc2626" />);
      const pucks = Math.min(lv * 2, 8);
      for (let i = 0; i < pucks; i++) { const [px, py] = P(x + 0.5 + (i % 4) * ((w - 1) / 3), y + d * 0.6 + Math.floor(i / 4) * 0.4, h); parts.push(<ellipse key={`pk${i}`} cx={px} cy={py} rx="1.6" ry="0.9" fill="#111827" />); }
      break;
    }
    case 'broadcast': {
      // A dark studio with an ON AIR light, dishes, and a lattice mast.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#1e1b4b', lift)} />);
      parts.push(<Windows key="w" x={x} y={y} w={w} d={d} h={h} style="strip" c="rgba(196,181,253,0.5)" />);
      const [ox, oy] = P(x + w * 0.5, y + d, h - 4);
      parts.push(<g key="onair"><rect x={ox - 16} y={oy - 7} width="32" height="9" rx="2" fill="#7f1d1d" /><text x={ox} y={oy} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#fecaca">ON AIR</text></g>);
      parts.push(<Dish key="d1" x={x + w * 0.25} y={y + d * 0.35} z={h} />);
      if (lv >= 2) parts.push(<Dish key="d2" x={x + w * 0.45} y={y + d * 0.7} z={h} />);
      const [mx, my] = P(x + w * 0.8, y + d * 0.3, h);
      const top = my - 30 - lv * 2;
      parts.push(<g key="mast"><line x1={mx - 4} y1={my} x2={mx} y2={top} stroke="#cbd5e1" strokeWidth="1.2" /><line x1={mx + 4} y1={my} x2={mx} y2={top} stroke="#cbd5e1" strokeWidth="1.2" />{[0.25, 0.5, 0.75].map((t) => <line key={t} x1={mx - 4 * (1 - t)} y1={my + (top - my) * t} x2={mx + 4 * (1 - t)} y2={my + (top - my) * t} stroke="#cbd5e1" strokeWidth="0.8" />)}<circle cx={mx} cy={top - 1.5} r="2.2" fill="#f43f5e" /></g>);
      break;
    }
    case 'stadium': {
      // An open-air bowl: tiers of seats stepping down to a rink, light towers
      // at the corners.
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} color={shade('#475569', lift)} />);
      parts.push(<Flat key="t1" x={x + 0.15} y={y + 0.15} w={w - 0.3} d={d - 0.3} z={h} fill={shade(accent, -0.25)} />);
      parts.push(<Flat key="t2" x={x + 0.45} y={y + 0.4} w={w - 0.9} d={d - 0.8} z={h} fill="#64748b" />);
      parts.push(<Flat key="t3" x={x + 0.7} y={y + 0.6} w={w - 1.4} d={d - 1.2} z={h} fill={shade(accent, -0.1)} />);
      parts.push(<Ice key="ice" x={x + 0.95} y={y + 0.85} w={w - 1.9} d={d - 1.7} z={h} />);
      for (const [i, [cx, cy]] of [[x, y], [x + w, y], [x, y + d], [x + w, y + d]].entries()) {
        const [lx, ly] = P(cx, cy, h);
        parts.push(<g key={`lt${i}`}><line x1={lx} y1={ly} x2={lx} y2={ly - 24} stroke="#94a3b8" strokeWidth="1.6" /><rect x={lx - 5} y={ly - 29} width="10" height="5" rx="1" fill="#fef9c3" /></g>);
      }
      break;
    }
    default:
      parts.push(<Box key="b" x={x} y={y} w={w} d={d} h={h} hi={hi} windows />);
  }
  return <g>{parts}</g>;
}

// The boulevard's planted median down the middle of a piece of it, with a
// street tree every tile or so, and lane lines either side.
function Median({ r: [x1, y1, x2, y2] }) {
  const horiz = x2 - x1 >= y2 - y1;
  const len = horiz ? x2 - x1 : y2 - y1;
  if (len < 0.6) return null;
  const mid = horiz ? (y1 + y2) / 2 : (x1 + x2) / 2;
  const strip = horiz ? { x: x1 + 0.15, y: mid - 0.11, w: len - 0.3, d: 0.22 } : { x: mid - 0.11, y: y1 + 0.15, w: 0.22, d: len - 0.3 };
  const at = (t, off = 0) => (horiz ? [x1 + t, mid + off] : [mid + off, y1 + t]);
  const lane = (off) => line(P(...at(0.1, off)), P(...at(len - 0.1, off)));
  const plants = [];
  for (let t = 0.7; t < len - 0.4; t += 1.3) {
    const [px, py] = P(...at(t));
    plants.push(
      <g key={t}>
        <line x1={px} y1={py} x2={px} y2={py - 5} stroke="#3f2e22" strokeWidth="1.4" />
        <circle cx={px} cy={py - 8} r="4.2" fill="#22583a" />
        <circle cx={px - 1.3} cy={py - 9.4} r="1.9" fill="#2f7a50" />
      </g>,
    );
  }
  return (
    <g pointerEvents="none">
      <path d={`${lane(-0.36)} ${lane(0.36)}`} stroke="rgba(253,230,138,0.35)" strokeWidth="1" strokeDasharray="6 7" fill="none" />
      <Flat {...strip} z={0.6} fill="#1f3a2a" stroke="rgba(203,213,225,0.35)" />
      {plants}
    </g>
  );
}

// Big letters painted flat on the ground, along the plan's x axis: the
// names of the two areas. The SVG matrix maps plan units to the screen the
// same way P does, so the text lies in the ground plane.
function GroundText({ x, y, text, size = 0.8, fill = 'rgba(255,255,255,0.13)' }) {
  return (
    <text transform={`matrix(${TW} ${TH} ${-TW} ${TH} 0 0)`} x={x} y={y} fontSize={size} fontWeight="800" letterSpacing="0.12" textAnchor="middle" dominantBaseline="middle" fill={fill} pointerEvents="none" aria-hidden="true">{text}</text>
  );
}

// `k` counter-scales the label against the camera zoom, so labels stay about
// the same size on screen however far in you are.
function Label({ x, y, text, tag, active, tone, k = 1 }) {
  const w = Math.max(70, text.length * 6.6 + tag.length * 5.5 + 30);
  return (
    <g pointerEvents="none" transform={k === 1 ? undefined : `translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})`}>
      <rect x={x - w / 2} y={y - 11} width={w} height="20" rx="10" fill={active ? '#2563eb' : 'rgba(11,15,22,0.88)'} stroke={active ? '#93c5fd' : 'rgba(255,255,255,0.18)'} />
      <text x={x - w / 2 + 10} y={y + 3} fontSize="10.5" fontWeight="600" fill="#fff">{text}</text>
      <text x={x + w / 2 - 10} y={y + 3} fontSize="10" fontWeight="700" textAnchor="end" fill={active ? '#dbeafe' : tone}>{tag}</text>
    </g>
  );
}

// ---------------------------------------------------------------------------
// Campus life: people and vehicles moving around the map, as SVG animation
// (no React re-renders). Fans walk the roads, a team bus drives the loop,
// skaters circle the outdoor rinks, players run the roof track, fans mill at
// the plaza, and on a home game night crowds stream into the lit-up arena.
// Nothing moves for users who prefer reduced motion.
// ---------------------------------------------------------------------------

const line = ([ax, ay], [bx, by]) => `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)}`;
const loop = (list) => `M ${list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`;
export const SKIN = ['#f1c9a5', '#d8a47f', '#a8744f', '#6b4a33'];

export function Person({ path, dur, begin, color, skin = SKIN[0], scale = 1 }) {
  return (
    <g>
      <g transform={`scale(${scale})`}>
        <rect x="-1.4" y="-4.4" width="2.8" height="4.4" rx="1.2" fill={color} />
        <circle cy="-5.8" r="1.5" fill={skin} />
      </g>
      <animateMotion dur={`${dur}s`} begin={`-${begin}s`} repeatCount="indefinite" path={path} />
    </g>
  );
}

// Walkers, the bus and game-night crowds: drawn before the buildings, so a
// building in front of a road covers the people behind it. `roadList` is
// { id, r: [x1, y1, x2, y2] }: the original roads still standing (campus.js)
// and straight runs of painted road (no id).
function GroundLife({ lg, ab, plan, gameNight, roadList }) {
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  const f = lg.teams[ab].fac;
  const colors = [accent, '#e5e7eb', accent, '#94a3b8', '#fbbf24', accent];
  const roads = roadList.filter(({ r: [x1, y1, x2, y2] }) => Math.max(x2 - x1, y2 - y1) > 1).map(({ id, r: [x1, y1, x2, y2] }) => {
    const horiz = x2 - x1 > y2 - y1;
    const a = horiz ? P(x1 + 0.2, (y1 + y2) / 2) : P((x1 + x2) / 2, y1 + 0.2);
    const b = horiz ? P(x2 - 0.2, (y1 + y2) / 2) : P((x1 + x2) / 2, y2 - 0.2);
    return { a, b, mid: [(x1 + x2) / 2, (y1 + y2) / 2], boulevard: C.isBoulevard(id) };
  });
  // Every road can be bulldozed in build mode.
  if (!roads.length) return null;
  // More fans with a bigger fan plaza, and a crowd on game night.
  const walkers = 8 + f.lv.fanzone * 2 + (gameNight ? 8 : 0);
  const people = [];
  for (let i = 0; i < walkers; i++) {
    const r = roads[i % roads.length];
    const fwd = i % 2 === 0;
    people.push(<Person key={`w${i}`} path={fwd ? line(r.a, r.b) : line(r.b, r.a)} dur={34 + ((i * 7) % 20)} begin={(i * 5.3) % 30} color={colors[i % colors.length]} skin={SKIN[i % SKIN.length]} />);
  }
  const A = plan.arena;
  const door = P(A.cx, A.cy);
  if (gameNight) {
    // Fans come in along the streets nearest the arena, not from across town.
    const near = roads.slice().sort((p, q) => Math.hypot(p.mid[0] - A.cx, p.mid[1] - A.cy) - Math.hypot(q.mid[0] - A.cx, q.mid[1] - A.cy));
    near.slice(0, 6).forEach((r, i) => {
      for (let k = 0; k < 4; k++) {
        const from = k % 2 ? r.a : r.b;
        people.push(<Person key={`g${i}-${k}`} path={line(from, door)} dur={16 + k * 3} begin={k * 4 + i} color={k % 2 ? accent : '#f8fafc'} skin={SKIN[(i + k) % SKIN.length]} />);
      }
    });
  }
  // The team bus runs the boulevard between the two areas while there's any
  // of it left.
  const avenue = roads.filter((r) => r.boulevard);
  const bus = avenue.reduce((m, r) => (!m || Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) > Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) ? r : m), null) ?? roads[0];
  // Traffic on the boulevard, heavier with a parking garage in the district.
  const cars = [];
  if (avenue.length) {
    const carColors = ['#ef4444', '#e5e7eb', '#3b82f6', '#fbbf24', accent];
    for (let i = 0; i < 3 + (f.land?.east ? f.lv.parking : 0); i++) {
      const r = avenue[i % avenue.length];
      cars.push(
        <g key={`car${i}`}>
          <rect x="-4" y="-3.5" width="8" height="4.5" rx="1.2" fill={carColors[i % carColors.length]} stroke="#0f172a" strokeWidth="0.5" />
          <animateMotion dur={`${14 + i * 3}s`} begin={`-${i * 4}s`} repeatCount="indefinite" path={i % 2 ? line(r.b, r.a) : line(r.a, r.b)} />
        </g>
      );
    }
  }
  return (
    <g pointerEvents="none" aria-hidden="true">
      {people}
      {cars}
      <g>
        <rect x="-8" y="-6" width="16" height="7" rx="1.5" fill={accent} stroke="#0f172a" strokeWidth="0.6" />
        <rect x="-6" y="-4.8" width="12" height="2.2" fill="rgba(186,230,253,0.85)" />
        <animateMotion dur="22s" repeatCount="indefinite" path={`${line(bus.a, bus.b)} L ${bus.a[0].toFixed(1)} ${bus.a[1].toFixed(1)}`} />
      </g>
    </g>
  );
}

// Activity on and around the buildings: drawn after them.
function BuildingLife({ lg, ab, plan, gameNight, rink }) {
  const f = lg.teams[ab].fac;
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  const out = [];
  // Skaters on the academy's outdoor rink.
  if (f.lv.academy > 0 && rink) {
    const { x, y, w, d } = rink;
    const path = loop([P(x + 0.3, y + 0.25, 1), P(x + w - 0.3, y + 0.25, 1), P(x + w - 0.3, y + d - 0.25, 1), P(x + 0.3, y + d - 0.25, 1)]);
    for (let i = 0; i < Math.min(2 + f.lv.academy, 6); i++) out.push(<Person key={`ak${i}`} path={path} dur={9 + i * 1.7} begin={i * 2.1} color={i % 2 ? accent : '#f8fafc'} scale={0.9} />);
  }
  // Skaters on the Community Rink's ice.
  if (f.lv.community > 0) {
    const r = plan.community;
    const z = heightOf('community', f.lv.community) + 0.5;
    const path = loop([P(r.x + 0.4, r.y + 0.35, z), P(r.x + r.w - 0.5, r.y + 0.35, z), P(r.x + r.w - 0.5, r.y + r.d - 0.4, z), P(r.x + 0.4, r.y + r.d - 0.4, z)]);
    for (let i = 0; i < Math.min(2 + f.lv.community * 2, 8); i++) out.push(<Person key={`ck${i}`} path={path} dur={11 + i * 1.3} begin={i * 1.9} color={['#ef4444', '#3b82f6', '#22c55e', '#f59e0b'][i % 4]} skin={SKIN[i % SKIN.length]} scale={0.85} />);
  }
  // A public skate at the outdoor stadium.
  if (f.lv.stadium > 0 && f.land?.corner) {
    const r = plan.stadium;
    const z = heightOf('stadium', f.lv.stadium) + 0.5;
    const path = loop([P(r.x + 1.2, r.y + 1.1, z), P(r.x + r.w - 1.2, r.y + 1.1, z), P(r.x + r.w - 1.2, r.y + r.d - 1.1, z), P(r.x + 1.2, r.y + r.d - 1.1, z)]);
    for (let i = 0; i < Math.min(3 + f.lv.stadium * 2, 10); i++) out.push(<Person key={`sk${i}`} path={path} dur={13 + i * 1.1} begin={i * 1.6} color={['#ef4444', accent, '#22c55e', '#f8fafc'][i % 4]} skin={SKIN[i % SKIN.length]} scale={0.85} />);
  }
  // A goalie working in the crease on the Goalie Center roof.
  if (f.lv.goalie > 0 && f.land?.south) {
    const r = plan.goalie;
    const h = heightOf('goalie', f.lv.goalie);
    out.push(<Person key="gk" path={line(P(r.x + r.w * 0.4, r.y + 0.8, h), P(r.x + r.w * 0.6, r.y + 0.8, h))} dur={2.4} begin={0} color="#f8fafc" scale={1.1} />);
  }
  // Players running the Performance Center's roof track.
  if (f.lv.training > 0) {
    const r = plan.training;
    const [cx, cy] = P(r.x + r.w / 2, r.y + r.d / 2, heightOf('training', f.lv.training));
    const rx = r.w * 11, ry = r.d * 6.2;
    const path = `M ${(cx - rx).toFixed(1)} ${cy.toFixed(1)} a ${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 0 ${(2 * rx).toFixed(1)} 0 a ${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 0 ${(-2 * rx).toFixed(1)} 0`;
    for (let i = 0; i < 1 + Math.ceil(f.lv.training / 2); i++) out.push(<Person key={`tr${i}`} path={path} dur={7 + i * 1.4} begin={i * 2.4} color={accent} skin={SKIN[(i + 1) % SKIN.length]} scale={0.8} />);
  }
  // Fans milling in front of the Fan Plaza.
  if (f.lv.fanzone > 0) {
    const r = plan.fanzone;
    for (let i = 0; i < f.lv.fanzone * 2 + (gameNight ? 4 : 0); i++) {
      const t = (i + 0.5) / (f.lv.fanzone * 2 + (gameNight ? 4 : 0));
      const a = P(r.x + r.w * t, r.y + r.d + 0.75), b = P(r.x + r.w * t + 0.35, r.y + r.d + 1.1);
      out.push(<Person key={`fz${i}`} path={`${line(a, b)} L ${a[0].toFixed(1)} ${a[1].toFixed(1)}`} dur={5 + (i % 4)} begin={i * 1.1} color={i % 3 ? accent : '#f8fafc'} skin={SKIN[i % SKIN.length]} />);
    }
  }
  // Game night: searchlights sweeping from the arena roof.
  if (gameNight) {
    const A = plan.arena;
    const [sx, sy] = P(A.cx, A.cy, heightOf('arena', f.lv.arena) + 4);
    for (const [i, dir] of [[0, -1], [1, 1]]) {
      out.push(
        <g key={`beam${i}`} opacity="0.55">
          <polygon points={`${sx},${sy} ${sx - 14},${sy - 190} ${sx + 14},${sy - 190}`} fill="url(#beam)" />
          <animateTransform attributeName="transform" type="rotate" values={`${dir * -28} ${sx} ${sy}; ${dir * 28} ${sx} ${sy}; ${dir * -28} ${sx} ${sy}`} dur={`${7 + i * 2}s`} repeatCount="indefinite" />
        </g>
      );
    }
  }
  return <g pointerEvents="none" aria-hidden="true">{out}</g>;
}

// ---------------------------------------------------------------------------
// The campus map, with a camera: clicking a building flies to it; drag to pan,
// Ctrl/Cmd + scroll to zoom, or use the buttons.
// ---------------------------------------------------------------------------

// Wide enough for both areas and the parkland around them (campus.js BELT)
// in every layout.
const BASE = { x: -820, y: -280, w: 2420, h: 1560 };
// The width a building's close-up is measured against (the whole campus
// before expansion land), so close-ups stay the same size.
const REF_W = 935;
const MIN_W = REF_W / 3.5;
const vbAttr = (b) => `${b.x.toFixed(1)} ${b.y.toFixed(1)} ${b.w.toFixed(1)} ${b.h.toFixed(1)}`;
const clampBox = (b) => {
  const w = Math.min(BASE.w, Math.max(MIN_W, b.w));
  const h = (w / BASE.w) * BASE.h;
  return {
    w, h,
    x: Math.min(BASE.x + BASE.w - w * 0.5, Math.max(BASE.x - w * 0.5, b.x)),
    y: Math.min(BASE.y + BASE.h - h * 0.5, Math.max(BASE.y - h * 0.5, b.y)),
  };
};
// The camera framing a rectangle of the plan: a parcel of land, or one of
// the two areas.
function regionBox(r, pad = 1.3) {
  const aspect = BASE.h / BASE.w;
  const c = [P(r.x, r.y), P(r.x + r.w, r.y), P(r.x, r.y + r.d), P(r.x + r.w, r.y + r.d)];
  const xs = c.map((q) => q[0]), ys = c.map((q) => q[1]);
  const w = Math.max((Math.max(...xs) - Math.min(...xs)) * pad, REF_W / 2);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2 - 20;
  return clampBox({ x: cx - w / 2, y: cy - (w * aspect) / 2, w, h: w * aspect });
}
function focusBox(plan, k, lv) {
  const r = plan[k];
  const aspect = BASE.h / BASE.w;
  if (k.startsWith('land:')) return regionBox(r);
  const [cx, cy] = k === 'arena' ? P(r.cx, r.cy, 30) : P(r.x + r.w / 2, r.y + r.d / 2, Math.min(40, (lv ? heightOf(k, lv) : 0) / 2 + 10));
  // Big buildings get a wider shot; Headquarters is framed with its wings.
  const w = k === 'arena' ? REF_W / 1.8 : k === 'hq' ? REF_W / 2.1 : Math.max(REF_W / 2.5, (r.w + r.d) * 60), h = w * aspect;
  return clampBox({ x: cx - w / 2, y: cy - h / 2, w, h });
}

// The campus palette (facilities.js PALETTES) as a colour function for
// TintContext, or null for the classic look.
function useCampusTint(lg, ab, key = F.paletteOf(lg, ab)) {
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  return useMemo(() => {
    const pal = F.PALETTES[key];
    if (!pal?.to) return null;
    const to = pal.to === 'club' ? accent : pal.to;
    const cache = new Map();
    return (c) => {
      if (!cache.has(c)) cache.set(c, mix(c, to, pal.k));
      return cache.get(c);
    };
  }, [key, accent]);
}

// Back-to-front order for what stands on the campus (buildings, trees,
// decorations), each with its footprint `r`. One is drawn before another
// when it lies wholly behind it on either axis (the camera looks from +x,
// +y); the rest go by depth. Footprints don't overlap, so this holds.
function drawOrder(items) {
  const n = items.length;
  const depth = items.map(({ r }) => r.x + r.w / 2 + r.y + r.d / 2);
  const behind = (a, b) => a.x + a.w <= b.x + 1e-3 || a.y + a.d <= b.y + 1e-3;
  const after = Array.from({ length: n }, () => []);
  const need = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const ij = behind(items[i].r, items[j].r), ji = behind(items[j].r, items[i].r);
      if (ij && !ji) { after[i].push(j); need[j]++; } else if (ji && !ij) { after[j].push(i); need[i]++; }
    }
  }
  const out = [], done = new Array(n).fill(false);
  for (let step = 0; step < n; step++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && need[i] === 0 && (pick < 0 || depth[i] < depth[pick])) pick = i;
    // Only if footprints overlapped: fall back to depth.
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || depth[i] < depth[pick])) pick = i;
    done[pick] = true;
    out.push(items[pick]);
    for (const j of after[pick]) need[j]--;
  }
  return out;
}

// Build mode's cursor: the tile under the pointer, or the tiles of a stroke
// being painted, green where the piece can go and red where it can't, with
// the piece drawn faintly on top; a box being dragged out also shows its
// size. It keeps its own state (set through `bind`), so moving the pointer
// doesn't redraw the campus.
function BuildGhost({ bind, f, c, tool, accent, turn = 0, color = null }) {
  const [g, setG] = useState(null);
  useEffect(() => { bind.current = setG; return () => { bind.current = null; }; }, [bind]);
  if (!g || !tool || tool === 'move') return null;
  // A custom building: its whole footprint from the tile under the pointer.
  if (C.PROPS[tool]) {
    if (!g.hover) return null;
    const p = { k: tool, x: g.hover[0], y: g.hover[1], rot: turn };
    const r = C.propRect(p);
    const bad = !!C.propProblem(f, c, p);
    return (
      <g pointerEvents="none" aria-hidden="true">
        <Flat {...r} z={0.5} fill={bad ? 'rgba(248,113,113,0.28)' : 'rgba(74,222,128,0.22)'} stroke={bad ? '#f87171' : '#4ade80'} />
        {!bad && <g opacity="0.6"><Prop k={tool} r={r} rot={turn} hex={C.colorHex(color ?? C.PROPS[tool].color, accent)} accent={accent} /></g>}
      </g>
    );
  }
  if (!C.GROUND[tool] && !C.DECOR[tool] && tool !== 'bulldoze') return null;
  const tiles = g.stroke?.length ? g.stroke : g.hover ? [g.hover] : [];
  const size = g.box && (() => {
    const [bx, by] = P(g.box.x + g.box.w, g.box.y + g.box.d, 0);
    const text = `${g.box.w} × ${g.box.d}`;
    return (
      <g>
        <rect x={bx - 4} y={by + 4} width={text.length * 6.4 + 14} height="18" rx="9" fill="rgba(11,15,22,0.9)" stroke="rgba(255,255,255,0.25)" />
        <text x={bx + 3} y={by + 16.5} fontSize="10.5" fontWeight="700" fill="#fff">{text}</text>
      </g>
    );
  })();
  return (
    <g pointerEvents="none" aria-hidden="true">
      {tiles.map(([x, y]) => {
        const clear = tool === 'bulldoze';
        const bad = !clear && !!C.tileProblem(f, c, x, y, tool);
        return (
          <g key={`${x},${y}`}>
            <Flat x={x} y={y} w={1} d={1} z={0.5} fill={clear || bad ? 'rgba(248,113,113,0.28)' : 'rgba(74,222,128,0.22)'} stroke={clear || bad ? '#f87171' : '#4ade80'} />
            {C.DECOR[tool] && !bad && <g opacity="0.65"><Decor kind={tool} x={x + 0.5} y={y + 0.5} accent={accent} turn={turn % (C.DECOR[tool].turns ?? 1)} /></g>}
          </g>
        );
      })}
      {size}
    </g>
  );
}

// `tool` is null outside build mode, else 'move', 'turn', 'recolour',
// 'bulldoze', a piece to paint (campus.js GROUND and DECOR) or a custom
// building to place (PROPS). `box` fills a rectangle with each drag instead
// of painting along it (Shift does the same for one drag). `turn` is the way
// the next decoration or custom building faces, `color` the colour in hand
// (null: each custom building's own). `onEdit` runs a campus.js change.
function Campus({ lg, ab, selected, onSelect, reduce, tool = null, box = false, turn = 0, color = null, onBuild, onEdit }) {
  const f = lg.teams[ab].fac;
  const editing = tool !== null;
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  // A building or custom building being dragged in build mode, shown before
  // it's saved: { unit, dx, dy } (its offset in whole tiles) or { prop, x, y }.
  const [moving, setMoving] = useState(null);
  const landKey = F.LAND_ORDER.map((lk) => (f.land?.[lk] ? 1 : 0)).join('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const c = useMemo(() => C.campusOf(f, moving), [f, f.camp, f.layout, landKey, moving]);
  const plan = c.plan;
  const movingProp = moving?.prop ? c.props.find((p) => p.id === moving.prop) : null;
  const moveWhy = moving?.unit ? C.moveProblem(f, c, moving.unit) : movingProp ? C.propProblem(f, c, movingProp, movingProp.id) : null;
  const tint = useCampusTint(lg, ab);
  // Each building's colour (campus.js COLORS) over the campus palette.
  const unitTint = (unit) => {
    const hex = C.colorHex(c.edits.colors[unit], accent);
    if (!hex) return tint;
    const cache = new Map();
    return (col) => {
      if (!cache.has(col)) cache.set(col, mix(tint ? tint(col) : col, hex, 0.5));
      return cache.get(col);
    };
  };
  const styleOf = (k) => (F.BUILDING_STYLES[k] ? F.buildingStyle(lg, ab, k) : null);
  const [hover, setHover] = useState(null);
  const svgRef = useRef(null);
  const [vb, setVb] = useState(BASE);
  const vbRef = useRef(BASE);
  const raf = useRef(0);
  const settle = useRef(0);
  const drag = useRef(null);
  const moved = useRef(false);
  const prevSel = useRef(selected);
  const ghost = useRef(null);

  // The camera writes the viewBox straight to the SVG while it moves (a drag,
  // a wheel zoom, a flight) and only commits to React state when it stops,
  // so the map isn't re-rendered on every frame. `commit` updates the state
  // that labels and the zoom controls read.
  const setView = (b, commit = true) => {
    vbRef.current = b;
    svgRef.current?.setAttribute('viewBox', vbAttr(b));
    if (commit) setVb(b);
  };
  const wheelCommit = useRef(0);
  const flyTo = (target) => {
    stopFlight();
    const to = clampBox(target);
    if (reduce) { setView(to); return; }
    const from = vbRef.current;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 650);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      setView({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e }, t >= 1);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    // If frames stall (a background tab, a busy main thread), land anyway.
    clearTimeout(settle.current);
    settle.current = setTimeout(() => { cancelAnimationFrame(raf.current); setView(to); }, 800);
  };
  const stopFlight = () => { cancelAnimationFrame(raf.current); clearTimeout(settle.current); };
  const zoomBy = (factor, at) => {
    const v = vbRef.current;
    const w = Math.min(BASE.w, Math.max(MIN_W, v.w * factor));
    const k = w / v.w;
    const px = at?.x ?? v.x + v.w / 2, py = at?.y ?? v.y + v.h / 2;
    return clampBox({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, w, h: v.h * k });
  };

  // Selecting a building (on the map or in the list below) flies the camera
  // to it; the page opens on the whole campus. Compared with the previous
  // selection rather than a first-render flag, which dev-mode double effects
  // would trip.
  useEffect(() => {
    if (prevSel.current === selected) return;
    prevSel.current = selected;
    flyTo(focusBox(plan, selected, f.lv[selected]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  useEffect(() => () => { cancelAnimationFrame(raf.current); clearTimeout(settle.current); clearTimeout(wheelCommit.current); }, []);
  // Changing tools (or leaving build mode) drops anything half done.
  useEffect(() => { drag.current = null; setMoving(null); ghost.current?.(null); }, [tool]);

  // Ctrl/Cmd + wheel zooms toward the cursor. Plain scrolling keeps
  // scrolling the page. Needs a non-passive listener to prevent the default.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      stopFlight();
      setView(zoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12, p), false);
      clearTimeout(wheelCommit.current);
      wheelCommit.current = setTimeout(() => setVb(vbRef.current), 160);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The point on the plan (grid units) under the pointer.
  const toPlan = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: (p.x / TW + p.y / TH) / 2, y: (p.y / TH - p.x / TW) / 2 };
  };
  const tileAt = (p) => [Math.floor(p.x), Math.floor(p.y)];
  // Painting tools work along a drag; click tools (placing a custom building,
  // turning, recolouring) act on a click, and a drag with them looks around.
  const painting = editing && (!!C.GROUND[tool] || !!C.DECOR[tool] || tool === 'bulldoze');
  const clicking = editing && (!!C.PROPS[tool] || tool === 'turn' || tool === 'recolour');
  const click = (e, p) => {
    if (C.PROPS[tool]) { const [x, y] = tileAt(p); onEdit((l) => C.placeProp(l, ab, tool, x, y, turn, color)); return; }
    if (tool === 'turn') { onEdit((l) => C.turnAt(l, ab, p.x, p.y)); return; }
    const propEl = e.target.closest?.('[data-prop]'), unitEl = e.target.closest?.('[data-unit]');
    const target = propEl ? `prop:${propEl.getAttribute('data-prop')}` : unitEl?.getAttribute('data-unit');
    onEdit((l) => (target ? C.setColor(l, ab, target, color ?? 'club') : 'Click a building to paint it.'));
  };
  // Add the pointer's path to a stroke, in small steps, so a fast drag
  // doesn't skip tiles.
  const strokeTo = (p) => {
    const d = drag.current;
    const last = d.points[d.points.length - 1] ?? p;
    const steps = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / 0.25));
    let grew = false;
    for (let i = 1; i <= steps; i++) {
      const q = { x: last.x + ((p.x - last.x) * i) / steps, y: last.y + ((p.y - last.y) * i) / steps };
      d.points.push(q);
      const [x, y] = tileAt(q);
      if (!d.tiles.has(`${x},${y}`)) { d.tiles.set(`${x},${y}`, [x, y]); grew = true; }
    }
    if (grew) ghost.current?.({ stroke: [...d.tiles.values()] });
  };
  // A box drag: every tile between the corner it started on and the one
  // under the pointer, kept on the plan.
  const boxTo = (t) => {
    const d = drag.current;
    if (d.end[0] === t[0] && d.end[1] === t[1] && d.tiles.size) return;
    d.end = t;
    const gr = C.grounds(f.layout);
    const cl = (v, lo, n) => Math.max(lo, Math.min(lo + n - 1, v));
    const x0 = cl(Math.min(d.start[0], t[0]), gr.x, gr.w), x1 = cl(Math.max(d.start[0], t[0]), gr.x, gr.w);
    const y0 = cl(Math.min(d.start[1], t[1]), gr.y, gr.d), y1 = cl(Math.max(d.start[1], t[1]), gr.y, gr.d);
    d.tiles = new Map();
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) d.tiles.set(`${x},${y}`, [x, y]);
    ghost.current?.({ stroke: [...d.tiles.values()], box: { x: x0, y: y0, w: x1 - x0 + 1, d: y1 - y0 + 1 } });
  };

  // Pointer: outside build mode (and with the Move tool, off a building) a
  // drag pans the camera. In build mode the Move tool drags a building a
  // tile at a time; every other tool paints (or clears) along the drag, and
  // the stroke is saved as one change when the button comes up.
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    moved.current = false;
    if (painting) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const p = toPlan(e);
      const t = tileAt(p);
      if (box || e.shiftKey) {
        drag.current = { kind: 'paint', box: true, start: t, end: t, points: [], tiles: new Map() };
        boxTo(t);
        return;
      }
      drag.current = { kind: 'paint', points: [p], tiles: new Map([[t.join(','), t]]) };
      ghost.current?.({ stroke: [t] });
      return;
    }
    const propEl = tool === 'move' ? e.target.closest?.('[data-prop]') : null;
    if (propEl) {
      const id = propEl.getAttribute('data-prop');
      const p = c.edits.props[id];
      drag.current = { kind: 'moveProp', id, p0: toPlan(e), from: [p.x, p.y], x: e.clientX, y: e.clientY };
      return;
    }
    const unitEl = tool === 'move' ? e.target.closest?.('[data-unit]') : null;
    if (unitEl) {
      const unit = unitEl.getAttribute('data-unit');
      drag.current = { kind: 'move', unit, p0: toPlan(e), from: c.edits.move[unit] ?? [0, 0], x: e.clientX, y: e.clientY };
      return;
    }
    // With a click tool, a press that doesn't drag is a click (on pointer up).
    drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, vb: vbRef.current, click: clicking ? { target: e.target, p: toPlan(e) } : null };
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) {
      if (painting || C.PROPS[tool]) {
        const [x, y] = tileAt(toPlan(e));
        ghost.current?.((g) => (g?.hover?.[0] === x && g?.hover?.[1] === y ? g : { hover: [x, y] }));
      }
      return;
    }
    if (d.kind === 'paint') {
      moved.current = true;
      if (d.box) boxTo(tileAt(toPlan(e)));
      else strokeTo(toPlan(e));
      return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!moved.current && Math.hypot(dx, dy) < 5) return;
    if (!moved.current) { moved.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); stopFlight(); }
    if (d.kind === 'move') {
      const p = toPlan(e);
      const ox = d.from[0] + Math.round(p.x - d.p0.x), oy = d.from[1] + Math.round(p.y - d.p0.y);
      setMoving((m) => (m && m.dx === ox && m.dy === oy ? m : { unit: d.unit, dx: ox, dy: oy }));
      return;
    }
    if (d.kind === 'moveProp') {
      const p = toPlan(e);
      const nx = d.from[0] + Math.round(p.x - d.p0.x), ny = d.from[1] + Math.round(p.y - d.p0.y);
      setMoving((m) => (m && m.x === nx && m.y === ny ? m : { prop: d.id, x: nx, y: ny }));
      return;
    }
    const scale = d.vb.w / e.currentTarget.getBoundingClientRect().width;
    setView(clampBox({ ...d.vb, x: d.vb.x - dx * scale, y: d.vb.y - dy * scale }), false);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'pan') {
      if (moved.current) setVb(vbRef.current);
      else if (d.click) click({ target: d.click.target }, d.click.p);
      return;
    }
    if (d.kind === 'move') {
      if (!moving) return;
      setMoving(null);
      if (moving.dx !== d.from[0] || moving.dy !== d.from[1]) onEdit((l) => C.moveUnit(l, ab, moving.unit, moving.dx, moving.dy));
      return;
    }
    if (d.kind === 'moveProp') {
      if (!moving) return;
      setMoving(null);
      if (moving.x !== d.from[0] || moving.y !== d.from[1]) onEdit((l) => C.moveProp(l, ab, d.id, moving.x, moving.y));
      return;
    }
    ghost.current?.(null);
    // A box bulldozes each tile at its middle and four quarter points, so a
    // tree or street off the middle of a tile goes too.
    const points = d.box ? [...d.tiles.values()].flatMap(([x, y]) => [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([u, v]) => ({ x: x + u, y: y + v }))) : d.points;
    if (tool === 'bulldoze') onEdit((l) => C.bulldoze(l, ab, points, !!d.box));
    else onEdit((l) => C.paint(l, ab, [...d.tiles.values()], tool, turn));
  };
  // Leaving the map ends a pan and drops the cursor; a stroke or a building
  // being dragged has the pointer captured, so it carries on.
  const onPointerLeave = () => {
    ghost.current?.((g) => (g?.stroke ? g : null));
    if (drag.current?.kind === 'pan') onPointerUp();
    else if ((drag.current?.kind === 'move' || drag.current?.kind === 'moveProp') && !moved.current) drag.current = null;
  };
  const onPointerCancel = () => { drag.current = null; setMoving(null); ghost.current?.(null); };
  const zoomed = vb.w < BASE.w - 1;

  const ground = [P(0, 0), P(F.PLAN_W, 0), P(F.PLAN_W, F.PLAN_H), P(0, F.PLAN_H)];
  // The two areas, for the camera's quick-travel buttons; the arena's
  // forecourt (on its boulevard side, so it follows the arena if it's moved);
  // where the campus's name is painted (its front row, mirrored).
  const areas = F.areasOf(f.layout);
  const fy = f.layout === 2 || f.layout === 3;
  const fx = f.layout === 1 || f.layout === 3;
  const forecourt = c.foot.arena ? { x: plan.arena.cx - 4.4, y: fy ? plan.arena.cy - plan.arena.b - 1.9 : plan.arena.cy + plan.arena.b, w: 8.8, d: 1.9 } : null;
  const campusName = [fx ? F.PLAN_W - 9.0 : 9.0, fy ? F.PLAN_H - 13.6 : 13.6];
  // The parkland around it (campus.js grounds), and the grid: over the
  // parkland too while building.
  const gr = C.grounds(f.layout);
  const park = [P(gr.x, gr.y), P(gr.x + gr.w, gr.y), P(gr.x + gr.w, gr.y + gr.d), P(gr.x, gr.y + gr.d)];
  const grid = editing ? gr : { x: 0, y: 0, w: F.PLAN_W, d: F.PLAN_H };
  const owns = (lk) => !!f.land?.[lk];
  // Buildings on land the club hasn't bought aren't on the map yet. Trees
  // and decorations are sorted in with the buildings, so each is drawn in
  // front of what's behind it.
  const lvKey = F.BUILDING_ORDER.map((k) => f.lv[k]).join('');
  const items = useMemo(() => {
    const list = F.BUILDING_ORDER.filter((k) => !F.LAND_OF[k] || owns(F.LAND_OF[k])).map((k) => ({
      kind: 'building', k, r: k === 'arena' ? c.foot.arena : F.BUILDINGS[k].wing ? wingRect(plan, k, f.lv[k]) : plan[k],
    }));
    for (const t of c.trees) list.push({ kind: 'tree', id: t.id, pt: t.pt, r: { x: t.pt[0] - 0.15, y: t.pt[1] - 0.15, w: 0.3, d: 0.3 } });
    for (const [key, v] of Object.entries(c.edits.objects)) {
      const [x, y] = C.parseTile(key);
      const { k: decor, turn: dturn } = C.decorOf(v);
      list.push({ kind: 'decor', id: key, decor, turn: dturn, x, y, r: C.objectRect(x, y) });
    }
    for (const p of c.props) list.push({ kind: 'prop', id: p.id, p, r: p.r });
    return drawOrder(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, lvKey]);
  const lots = F.LAND_ORDER.filter((lk) => !owns(lk));
  const labelK = Math.max(0.55, vb.w / REF_W);
  // Headquarters wings are labelled once you're looking at the building
  // (zoomed in, or it or a wing picked or hovered); their labels go on top
  // of everything, since the HQ tower would hide some of them.
  const hqFamily = (k) => k === 'hq' || F.BUILDINGS[k]?.wing === 'hq';
  const showWings = vb.w < REF_W * 0.95 || hqFamily(selected) || (hover && hqFamily(hover));
  const wingLabels = [];
  const rink = c.rink;
  // A home game today makes it game night on campus (not shown while
  // building, nor are the people and traffic).
  const today = lg.phase === 'regular' ? E.userGameOn(lg, lg.day) : null;
  const gameNight = !editing && !!today && today.h === ab && !today.p;
  const life = !reduce && !editing;
  const ctrl = 'grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-[#0f141c]/90 text-white/75 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60';
  const ctrlOn = 'grid h-8 w-8 place-items-center rounded-lg border border-blue-400/60 bg-blue-600 text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-300/70';
  const gridLine = editing ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.03)';
  // Arrow keys move a building a tile in build mode: left and right along
  // one side of the grid, up and down along the other.
  const STEP = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

  const drawBuilding = (k) => {
    const lv = f.lv[k];
    const active = selected === k || hover === k;
    const building = f.build && !f.build.room && f.build.key === k ? f.build : null;
    const roomWork = f.build?.room && f.build.key === k;
    // A wing is drawn at its current size, not its whole plot.
    const wing = F.BUILDINGS[k].wing;
    const r = wing ? wingRect(plan, k, lv) : plan[k];
    const locked = lv === 0 && !F.unlocked(lg, ab, k);
    const unit = C.unitOf(k);
    // A drag that started on a building isn't a click on it.
    const select = () => { if (moved.current) return; onSelect(k); };
    const onKeyDown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(k); return; }
      if (tool === 'move' && STEP[e.key]) {
        e.preventDefault();
        const [ox, oy] = c.edits.move[unit] ?? [0, 0];
        onEdit((l) => C.moveUnit(l, ab, unit, ox + STEP[e.key][0], oy + STEP[e.key][1]));
      }
    };
    const cx = k === 'arena' ? P(r.cx, r.cy)[0] : P(r.x + r.w / 2, r.y + r.d / 2)[0];
    const cy = k === 'arena' ? P(r.cx, r.cy)[1] : P(r.x + r.w / 2, r.y + r.d / 2)[1];
    const top = lv ? topOf(k, lv, styleOf(k)) : 0;
    const [lx, ly] = k === 'arena' ? [cx, P(r.cx, r.cy, heightOf('arena', lv))[1] - 34] : [cx, cy - top - 22];
    const tag = building ? `${Math.round((1 - building.left / building.total) * 100)}%` : roomWork ? 'Work inside' : lv ? `Lv ${lv}` : locked ? 'Locked' : 'Empty';
    const tone = building || roomWork ? '#fde68a' : wing ? WING_TONE[k] : lv ? '#93c5fd' : locked ? '#9ca3af' : '#fbbf24';
    const label = <Label key={`label-${k}`} x={lx} y={ly} text={F.BUILDINGS[k].short} tag={tag} active={active} tone={tone} k={labelK} />;
    if (wing && (showWings || building)) wingLabels.push(label);
    const next = wing && building ? wingRect(plan, k, lv + 1) : r;
    return (
      <g
        key={k}
        role="button"
        tabIndex={0}
        data-unit={unit}
        aria-label={`${F.BUILDINGS[k].label}, ${lv ? `level ${lv}` : locked ? 'locked plot' : 'empty plot'}${building ? ', under construction' : ''}`}
        aria-description={tool === 'move' ? `Arrow keys move ${unit === 'hq' ? 'the Headquarters and its wings' : 'it'} a tile.` : undefined}
        aria-pressed={selected === k}
        onClick={select}
        onKeyDown={onKeyDown}
        onMouseEnter={() => setHover(k)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(k)}
        onBlur={() => setHover(null)}
        className={`${tool === 'move' ? 'cursor-move' : painting ? '' : 'cursor-pointer'} outline-none`}
      >
        {selected === k && <ellipse cx={cx} cy={cy} rx={k === 'arena' ? 150 : wing ? 48 : 72} ry={k === 'arena' ? 86 : wing ? 27 : 40} fill="rgba(59,130,246,0.14)" stroke="rgba(96,165,250,0.6)" strokeDasharray="5 5" />}
        {k === 'arena' ? <Arena ab={ab} lg={lg} plan={plan} lv={lv} hi={active} />
          : lv ? <TintContext.Provider value={unitTint(unit)}><Building k={k} r={r} lv={lv} hi={active} accent={accent} ab={ab} style={styleOf(k)} /></TintContext.Provider>
            : <Plot x={r.x} y={r.y} w={r.w} d={r.d} locked={locked} hi={active} />}
        {building && (k === 'arena'
          ? <Construction x={r.cx - 1} y={r.cy - 1} w={2} d={2} h={heightOf(k, lv)} hNext={heightOf(k, lv + 1)} progress={1 - building.left / building.total} reduce={reduce} />
          : <Construction x={next.x} y={next.y} w={next.w} d={next.d} h={lv ? heightOf(k, lv) : 0} hNext={heightOf(k, lv + 1)} progress={1 - building.left / building.total} reduce={reduce} />)}
        {!wing && label}
      </g>
    );
  };

  // A custom building: draggable with the Move tool, paintable with Recolour.
  const drawProp = (p) => {
    const hi = hover === `prop:${p.id}`;
    return (
      <g key={`p${p.id}`} data-prop={p.id} className={tool === 'move' ? 'cursor-move' : ''} onMouseEnter={() => setHover(`prop:${p.id}`)} onMouseLeave={() => setHover(null)} opacity={moving?.prop === p.id ? 0.85 : 1}>
        <Prop k={p.k} r={p.r} rot={p.rot} hex={C.colorHex(p.color, accent)} accent={accent} hi={hi} />
      </g>
    );
  };

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={vbAttr(vbRef.current)}
        className={`h-auto w-full touch-none select-none ${painting || clicking ? 'cursor-crosshair' : drag.current && moved.current ? 'cursor-grabbing' : 'cursor-grab'}`}
        role="group"
        aria-label={editing ? 'Club campus map, in build mode' : 'Club campus map'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerCancel}
      >
        <defs>
          <radialGradient id="campus-glow" cx="50%" cy="45%" r="60%">
            <stop offset="0%" stopColor={gameNight ? '#23304a' : '#1d2a3f'} />
            <stop offset="100%" stopColor="#0b0f16" />
          </radialGradient>
          <radialGradient id="arena-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(253,224,71,0.45)" />
            <stop offset="100%" stopColor="rgba(253,224,71,0)" />
          </radialGradient>
          <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="rgba(254,249,195,0.7)" />
            <stop offset="100%" stopColor="rgba(254,249,195,0)" />
          </linearGradient>
        </defs>
        <rect x={BASE.x - 600} y={BASE.y - 600} width={BASE.w + 1200} height={BASE.h + 1200} fill="url(#campus-glow)" />
        <SceneryBack layout={f.layout} setting={F.settingOf(lg, ab)} reduce={reduce} />
        <polygon points={pts(park)} fill="#14231a" stroke="rgba(74,222,128,0.14)" strokeWidth="1.5" strokeDasharray="8 6" />
        <polygon points={pts(ground)} fill="#16261d" stroke="#223a2b" strokeWidth="2" />
        {Array.from({ length: grid.w + 1 }, (_, i) => <line key={`gx${i}`} x1={P(grid.x + i, grid.y)[0]} y1={P(grid.x + i, grid.y)[1]} x2={P(grid.x + i, grid.y + grid.d)[0]} y2={P(grid.x + i, grid.y + grid.d)[1]} stroke={gridLine} />)}
        {Array.from({ length: grid.d + 1 }, (_, i) => <line key={`gy${i}`} x1={P(grid.x, grid.y + i)[0]} y1={P(grid.x, grid.y + i)[1]} x2={P(grid.x + grid.w, grid.y + i)[0]} y2={P(grid.x + grid.w, grid.y + i)[1]} stroke={gridLine} />)}
        {lots.map((lk) => {
          const key = `land:${lk}`;
          return (
            <g key={key} className={painting ? '' : 'cursor-pointer'} onClick={() => { if (!moved.current) onSelect(key); }} onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)}>
              <LandLot r={plan[key]} hi={selected === key || hover === key} />
            </g>
          );
        })}
        {Object.entries(c.edits.ground).filter(([, g]) => !C.GROUND[g]?.road).map(([key, g]) => {
          const [x, y] = C.parseTile(key);
          return <GroundTile key={`gt${key}`} g={g} x={x} y={y} />;
        })}
        {/* The arena's forecourt, between it and the boulevard, and the
            names of the two areas painted on the ground. */}
        {forecourt && <Flat {...forecourt} fill="#343b48" stroke="rgba(255,255,255,0.08)" />}
        {forecourt && <GroundText x={forecourt.x + forecourt.w / 2} y={forecourt.y + forecourt.d / 2} text="ARENA DISTRICT" size={0.62} />}
        <GroundText x={campusName[0]} y={campusName[1]} text="TEAM CAMPUS" size={0.7} />
        {c.roads.map(({ id, r: [x1, y1, x2, y2] }) => <Flat key={id} x={x1} y={y1} w={x2 - x1} d={y2 - y1} fill={C.isBoulevard(id) ? '#2f3540' : '#2b313b'} />)}
        {c.roadPieces.map((r, i) => <Flat key={`rp${i}`} x={r.x} y={r.y} w={r.w} d={r.d} fill="#2b313b" />)}
        {c.roads.filter(({ id }) => C.isBoulevard(id)).map(({ id, r }) => <Median key={`m${id}`} r={r} />)}
        {Object.entries(c.edits.ground).filter(([, g]) => g === 'crosswalk').map(([key]) => { const [x, y] = C.parseTile(key); return <Crosswalk key={`cw${key}`} x={x} y={y} ground={c.edits.ground} />; })}
        <SceneryFront layout={f.layout} setting={F.settingOf(lg, ab)} reduce={reduce} />
        {f.lv.academy > 0 && <Ice {...rink} />}
        {gameNight && (() => { const [gx, gy] = P(plan.arena.cx, plan.arena.cy); return <ellipse cx={gx} cy={gy} rx="190" ry="110" fill="url(#arena-glow)" />; })()}
        {life && <GroundLife lg={lg} ab={ab} plan={plan} gameNight={gameNight} roadList={[...c.roads, ...c.runs.map((r) => ({ id: null, r }))]} />}

        <TintContext.Provider value={tint}>
          {items.map((it) => (it.kind === 'tree' ? <Tree key={it.id} x={it.pt[0]} y={it.pt[1]} />
            : it.kind === 'decor' ? <TintContext.Provider key={`d${it.id}`} value={null}><Decor kind={it.decor} x={it.x + 0.5} y={it.y + 0.5} accent={accent} turn={it.turn} /></TintContext.Provider>
              : it.kind === 'prop' ? drawProp(it.p)
                : drawBuilding(it.k)))}
        </TintContext.Provider>
        {wingLabels}
        {life && <BuildingLife lg={lg} ab={ab} plan={plan} gameNight={gameNight} rink={rink} />}
        {/* A building being dragged: its footprint, green if it fits. */}
        {moving && (() => { const r = moving.unit ? c.foot[moving.unit] : movingProp?.r; return r && <Flat x={r.x} y={r.y} w={r.w} d={r.d} z={0.5} fill={moveWhy ? 'rgba(248,113,113,0.22)' : 'rgba(74,222,128,0.18)'} stroke={moveWhy ? '#f87171' : '#4ade80'} dash="6 4" />; })()}
        {(painting || C.PROPS[tool]) && <BuildGhost bind={ghost} f={f} c={c} tool={tool} accent={accent} turn={turn} color={color} />}
        {/* Land for sale: a sign and a label, reachable by keyboard too. */}
        {lots.map((lk) => {
          const key = `land:${lk}`;
          const r = plan[key];
          const L = F.LAND[lk];
          const available = F.landRequirements(lg, ab, lk).every((q) => q.met);
          const active = selected === key || hover === key;
          const [sx, sy] = P(r.x + r.w / 2, r.y + r.d / 2, 0);
          return (
            <g
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`${L.label}, expansion land for sale, $${L.cost} million${available ? '' : ', not available yet'}`}
              aria-pressed={selected === key}
              onClick={() => { if (!moved.current) onSelect(key); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(key); } }}
              onMouseEnter={() => setHover(key)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(key)}
              onBlur={() => setHover(null)}
              className={`${painting ? '' : 'cursor-pointer'} outline-none`}
            >
              <LandSign r={r} available={available} />
              <Label x={sx} y={sy - 52} text={L.label} tag={available ? `$${L.cost}M` : 'Locked'} active={active} tone={available ? '#fbbf24' : '#9ca3af'} k={labelK} />
            </g>
          );
        })}
      </svg>

      {/* Camera controls and status, over the map. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1.5">
          {gameNight && (
            <span className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-[#1b1706]/90 px-3 py-1 text-[12px] font-semibold text-amber-100">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300 motion-reduce:animate-none" /> Game night vs {G.clubPlace(lg, today.a)}
            </span>
          )}
          {editing && (
            <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-blue-400/40 bg-[#0d1830]/90 px-3 py-1 text-[12px] font-semibold text-blue-100">
              <CubeIcon size={13} /> Build mode
            </span>
          )}
          {moving && (
            <span role="status" className={`max-w-xs rounded-lg px-2.5 py-1 text-[11.5px] ${moveWhy ? 'bg-rose-950/90 text-rose-100' : 'bg-emerald-950/90 text-emerald-100'}`}>
              {moveWhy ?? 'Fits here. Let go to move it.'}
            </span>
          )}
          {zoomed && !editing && (
            <span className="rounded-full bg-[#0f141c]/85 px-2.5 py-1 text-[11px] text-white/65">{selected.startsWith('land:') ? F.LAND[selected.slice(5)].label : F.BUILDINGS[selected]?.label ?? 'Campus'} · drag to look around</span>
          )}
          <div role="group" aria-label="Go to an area" className="pointer-events-auto inline-flex self-start overflow-hidden rounded-full border border-white/10 bg-[#0f141c]/90 text-[11.5px]">
            {F.AREA_ORDER.map((k) => (
              <button key={k} type="button" onClick={() => flyTo(regionBox(areas[k].region, 1.15))} className="px-3 py-1 font-medium text-white/75 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:bg-white/[0.1]">
                {areas[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="pointer-events-auto flex flex-col gap-1.5">
          {onBuild && (
            <button type="button" className={editing ? ctrlOn : ctrl} aria-pressed={editing} aria-label={editing ? 'Leave build mode' : 'Build mode: move buildings, lay roads and decorate'} title={editing ? 'Leave build mode' : 'Build mode'} onClick={onBuild}><CubeIcon size={16} /></button>
          )}
          <button type="button" className={ctrl} aria-label="Zoom in" title="Zoom in" onClick={() => flyTo(zoomBy(1 / 1.4))}><MagnifyingGlassPlusIcon size={16} /></button>
          <button type="button" className={ctrl} aria-label="Zoom out" title="Zoom out" onClick={() => flyTo(zoomBy(1.4))}><MagnifyingGlassMinusIcon size={16} /></button>
          <button type="button" className={ctrl} aria-label="Show the whole map" title="Whole map" disabled={!zoomed} onClick={() => flyTo(BASE)}><CornersOutIcon size={16} /></button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Details panel
// ---------------------------------------------------------------------------

function Pips({ lv }) {
  return (
    <span className="inline-flex gap-1" aria-label={`Level ${lv} of ${F.MAX_LEVEL}`}>
      {Array.from({ length: F.MAX_LEVEL }, (_, i) => <span key={i} className={`h-2 w-5 rounded-full ${i < lv ? 'bg-blue-500' : 'bg-white/[0.1]'}`} />)}
    </span>
  );
}

// One Headquarters wing in the HQ panel: its level, what it does now and
// next, and its own upgrade button. The name picks the wing on the map.
function WingRow({ lg, ab, k, act, setMsg, onSelect }) {
  const f = lg.teams[ab].fac;
  const b = F.BUILDINGS[k];
  const lv = f.lv[k];
  const cap = F.levelCap(lg, ab, k);
  const cost = F.upgradeCost(k, lv);
  const building = f.build && !f.build.room && f.build.key === k ? f.build : null;
  const reqs = F.requirements(lg, ab, k);
  const days = lv === 0 ? Math.round(b.days * 1.2) : b.days;
  const why = building ? `Under construction · ${Math.max(0, Math.ceil(building.left))} days left`
    : lv >= F.MAX_LEVEL ? 'Top level'
      : lv === 0 && !reqs.every((r) => r.met) ? `Locked: ${reqs.filter((r) => !r.met).map((r) => r.label).join('; ')}`
        : lv >= cap ? `Upgrade the Headquarters to go past level ${cap}`
          : f.build ? 'Another project is under construction'
            : f.funds < cost ? `$${cost}M · you need $${(cost - f.funds).toFixed(1)}M more` : null;
  return (
    <li className="rounded-xl bg-white/[0.04] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" disabled={!onSelect} onClick={() => onSelect?.(k)} className="flex items-center gap-2 rounded text-left text-[13px] font-medium text-white outline-none enabled:hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: WING_TONE[k] }} aria-hidden="true" /> {b.label}
        </button>
        {lv ? <Pips lv={lv} /> : <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">Empty plot</span>}
      </div>
      <div className="mt-1 text-[11.5px] text-white/70">{lv ? b.effect(lv) : `Once built: ${b.effect(1)}`}</div>
      {lv > 0 && lv < F.MAX_LEVEL && <div className="text-[11.5px] text-blue-200/80">At level {lv + 1}: {b.effect(lv + 1)}</div>}
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className={`text-[11.5px] ${building ? 'text-amber-200' : 'text-white/55'}`}>{why ?? `$${cost}M · ${days} days`}</span>
        {lv < F.MAX_LEVEL && !building && (
          <button
            type="button"
            disabled={!!why}
            onClick={() => runAction(act, setMsg, (l) => F.startUpgrade(l, ab, k), lv ? `Construction started on the ${b.label}.` : `Ground broken on your new ${b.label}.`)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1 text-[12px] font-medium text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <HammerIcon size={13} weight="fill" /> {lv ? `Level ${lv + 1}` : 'Build'}
          </button>
        )}
      </div>
    </li>
  );
}

// Arena design: pick a shape and a trim colour. Cosmetic; the grander shapes
// unlock with the Arena's level. Previews are the real drawing, small.
const PREVIEW_PLAN = { arena: { cx: 3, cy: 3, a: 2.2, b: 1.8 } };
function ArenaDesigner({ lg, ab, act, setMsg }) {
  const f = lg.teams[ab].fac;
  const { style, trim } = F.arenaDesign(lg, ab);
  const set = (st, tr) => {
    const err = act((l) => F.setArenaDesign(l, ab, st, tr));
    setMsg(err ? { kind: 'error', text: err } : null);
  };
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-white">Arena design</span>
        <span className="text-[11px] text-white/50">Shown on the campus and on Game Day</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {F.ARENA_STYLE_ORDER.map((st) => {
          const S = F.ARENA_STYLES[st];
          const locked = f.lv.arena < S.minLv;
          const on = style === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => set(st, trim)}
              disabled={locked}
              aria-pressed={on}
              title={locked ? `Needs Arena level ${S.minLv}` : S.blurb}
              className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed ${on ? 'border-blue-500 bg-blue-500/10' : 'border-white/[0.08] hover:border-white/25'}`}
            >
              <svg viewBox="-135 -10 270 175" className={`h-14 w-full ${locked ? 'opacity-30 grayscale' : ''}`} aria-hidden="true">
                <Arena ab={ab} lg={lg} plan={PREVIEW_PLAN} lv={Math.max(3, f.lv.arena)} style={st} trim={trim} />
              </svg>
              <span className={`text-[11px] ${on ? 'font-semibold text-white' : 'text-white/70'}`}>{S.label}</span>
              {locked && <span className="flex items-center gap-1 text-[10px] text-white/45"><LockSimpleIcon size={10} /> Level {S.minLv}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-[11.5px] leading-relaxed text-white/55">{F.ARENA_STYLES[style].blurb}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11.5px] text-white/55">Trim</span>
        {Object.entries(F.ARENA_TRIMS).map(([key, [label, hex]]) => (
          <button
            key={key}
            type="button"
            onClick={() => set(style, key)}
            aria-pressed={trim === key}
            aria-label={label}
            title={label}
            className={`h-6 w-6 rounded-full border-2 outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-blue-500/60 ${trim === key ? 'border-white' : 'border-white/15'}`}
            style={{ background: hex ?? lg.teams[ab].accent }}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Campus design: building designs, the palette and the layout. Previews are
// the real drawings, small.
// ---------------------------------------------------------------------------

const PREVIEW_SIZE = { hq: [2.3, 2.9], practice: [3.6, 2.3], fanzone: [4.2, 1.8] };
function BuildingPreview({ k, style, lv, accent, ab, tint, className = 'h-20 w-full' }) {
  const [w, d] = PREVIEW_SIZE[k];
  const top = topOf(k, lv, style) + 6;
  const x0 = -d * 30 - 8, x1 = w * 30 + 8, y0 = -top, y1 = (w + d) * 17 + 8;
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} className={className} aria-hidden="true">
      <TintContext.Provider value={tint}>
        <Building k={k} r={{ x: 0, y: 0, w, d }} lv={lv} accent={accent} ab={ab} style={style} />
      </TintContext.Provider>
    </svg>
  );
}

// The plan from above, small: the two areas and the boulevard between them,
// buildings, the arena, expansion land, and the river along the bottom (or
// top) edge.
function LayoutPreview({ v }) {
  const plan = F.campusPlan(v);
  const areas = F.areasOf(v);
  const S = 5;
  const fx = v === 1 || v === 3, fy = v === 2 || v === 3;
  const river = 1.6;
  // The boulevard, from the campus's edge to the far side of the district.
  const by = fy ? F.PLAN_H - 12 : 12, bx0 = fx ? 0 : 17.6, bx1 = fx ? F.PLAN_W - 17.6 : F.PLAN_W;
  return (
    <svg viewBox={`-2 -2 ${F.PLAN_W * S + 4} ${(F.PLAN_H + river) * S + 4}`} className="h-auto w-full" aria-hidden="true">
      <rect x="0" y={fy ? 0 : F.PLAN_H * S} width={F.PLAN_W * S} height={river * S} rx="2" fill="#1e4f7a" />
      <g transform={fy ? `translate(0 ${river * S})` : undefined}>
      <rect x="0" y="0" width={F.PLAN_W * S} height={F.PLAN_H * S} rx="3" fill="#16261d" />
      {F.AREA_ORDER.map((k) => { const r = areas[k].region; return <rect key={k} x={r.x * S} y={r.y * S} width={r.w * S} height={r.d * S} fill="rgba(255,255,255,0.04)" />; })}
      <rect x={bx0 * S} y={(by - 0.6) * S} width={(bx1 - bx0) * S} height={1.2 * S} fill="#475569" />
      {F.LAND_ORDER.map((lk) => { const r = plan[`land:${lk}`]; return <rect key={lk} x={r.x * S} y={r.y * S} width={r.w * S} height={r.d * S} fill="rgba(251,191,36,0.12)" stroke="rgba(251,191,36,0.45)" strokeDasharray="3 2" />; })}
      <ellipse cx={plan.arena.cx * S} cy={plan.arena.cy * S} rx={plan.arena.a * S} ry={plan.arena.b * S} fill="#3b82f6" opacity="0.8" />
      {F.BUILDING_ORDER.filter((k) => k !== 'arena' && !F.LAND_OF[k]).map((k) => { const r = plan[k]; return <rect key={k} x={r.x * S} y={r.y * S} width={r.w * S} height={r.d * S} rx="1" fill={k === 'hq' || F.BUILDINGS[k].wing ? '#94a3b8' : '#64748b'} />; })}
      </g>
    </svg>
  );
}

function CampusDesign({ lg, ab, act, setMsg }) {
  const f = lg.teams[ab].fac;
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  const palette = F.paletteOf(lg, ab);
  const tint = useCampusTint(lg, ab);
  const run = (fn) => { const err = act(fn); setMsg(err ? { kind: 'error', text: err } : null); };
  const option = (on) => `flex flex-col items-center gap-1 rounded-xl border p-2 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed ${on ? 'border-blue-500 bg-blue-500/10' : 'border-white/[0.08] hover:border-white/25'}`;
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-[12.5px] leading-relaxed text-white/60">Make the campus your own. Designs are free and cosmetic: they don&apos;t change what a building does. A few of the grander ones need the building at a higher level.</p>
      <div className="grid gap-4 xl:grid-cols-3">
        {F.STYLED.map((k) => {
          const lv = f.lv[k];
          const cur = F.buildingStyle(lg, ab, k);
          return (
            <Panel key={k} title={F.BUILDINGS[k].label} aside={lv ? `Level ${lv}` : 'Not built yet'}>
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(F.BUILDING_STYLES[k]).map(([st, S]) => {
                  const locked = lv < S.minLv;
                  return (
                    <button key={st} type="button" disabled={locked} aria-pressed={cur === st} title={locked ? (lv ? `Needs level ${S.minLv}` : 'Build it first') : S.blurb} onClick={() => run((l) => F.setBuildingStyle(l, ab, k, st))} className={option(cur === st)}>
                      <span className={locked ? 'w-full opacity-30 grayscale' : 'w-full'}>
                        <BuildingPreview k={k} style={st} lv={Math.max(3, lv)} accent={accent} ab={ab} tint={tint} />
                      </span>
                      <span className={`text-[11.5px] ${cur === st ? 'font-semibold text-white' : 'text-white/70'}`}>{S.label}</span>
                      {locked && <span className="flex items-center gap-1 text-[10px] text-white/45"><LockSimpleIcon size={10} /> {lv ? `Level ${S.minLv}` : 'Build first'}</span>}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-white/55">{F.BUILDING_STYLES[k][cur].blurb}</p>
            </Panel>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Campus palette" aside="Tints every building but the Arena">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {F.PALETTE_ORDER.map((key) => {
              const P0 = F.PALETTES[key];
              return <PaletteOption key={key} lg={lg} ab={ab} pkey={key} label={P0.label} blurb={P0.blurb} on={palette === key} className={option(palette === key)} onPick={() => run((l) => F.setPalette(l, ab, key))} />;
            })}
          </div>
          <p className="mt-3 text-[12px] text-white/55">{F.PALETTES[palette].blurb} The Arena keeps its own trim colour, set under Arena design on its page.</p>
        </Panel>
        <Panel title="Layout" aside="Expansion land moves with it">
          <div className="grid grid-cols-2 gap-2">
            {F.LAYOUTS.map((L, v) => (
              <button key={v} type="button" aria-pressed={f.layout === v} onClick={() => run((l) => F.setLayout(l, ab, v))} className={option(f.layout === v)}>
                <LayoutPreview v={v} />
                <span className={`text-[11.5px] ${f.layout === v ? 'font-semibold text-white' : 'text-white/70'}`}>{L.label}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-white/55">{F.LAYOUTS[f.layout ?? 0]?.blurb ?? 'The same campus, mirrored.'} Every building, plot and parcel of land you own comes with it. Changes made in build mode on the map are kept for each layout.</p>
        </Panel>
      </div>

      <Panel title="Campus setting" aside="What surrounds the campus on the map">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {F.SETTING_ORDER.map((key) => {
            const on = F.settingOf(lg, ab) === key;
            return (
              <button key={key} type="button" aria-pressed={on} title={F.SETTINGS[key].blurb} onClick={() => run((l) => F.setSetting(l, ab, key))} className={option(on)}>
                <SettingPreview k={key} />
                <span className={`text-[11.5px] ${on ? 'font-semibold text-white' : 'text-white/70'}`}>{F.SETTINGS[key].label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[12px] text-white/55">{F.SETTINGS[F.settingOf(lg, ab)].blurb}</p>
      </Panel>

      {f.lv.arena > 0 && (
        <div className="max-w-xl">
          <ArenaDesigner lg={lg} ab={ab} act={act} setMsg={setMsg} />
        </div>
      )}
    </div>
  );
}

// A small picture of each setting for its button: water, bridge, peaks.
function SettingPreview({ k }) {
  return (
    <svg viewBox="0 0 120 64" className="h-14 w-full rounded-lg" aria-hidden="true">
      <rect width="120" height="64" fill={k === 'mountains' ? '#1a2433' : '#111827'} />
      {k === 'mountains' && (
        <>
          <path d="M0 44 L22 18 L36 32 L58 8 L78 30 L96 14 L120 36 V64 H0 Z" fill="#2a3448" />
          <path d="M58 8 L52 16 L58 14 L64 16 Z M22 18 L18 23 L26 23 Z M96 14 L91 20 L101 20 Z" fill="#e2e8f0" />
          {[14, 30, 46, 70, 88, 104].map((x) => <path key={x} d={`M${x} 60 L${x - 5} 50 L${x + 5} 50 Z M${x} 54 L${x - 4} 46 L${x + 4} 46 Z`} fill="#1f5a3d" />)}
          <rect x="0" y="58" width="120" height="3" fill="#0d2638" />
        </>
      )}
      {k !== 'mountains' && (
        <>
          {[[6, 14, 10, 22], [20, 8, 9, 28], [33, 18, 8, 18], [86, 10, 10, 26], [99, 4, 9, 32], [110, 16, 8, 20]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill="#263040" />)}
          <rect x="0" y={k === 'lake' ? 34 : k === 'bridge' ? 38 : 44} width="120" height={k === 'lake' ? 30 : k === 'bridge' ? 18 : 8} fill={k === 'lake' ? '#0b2c44' : '#0d2638'} />
        </>
      )}
      {k === 'river' && <rect x="56" y="42" width="10" height="12" fill="#3a4250" />}
      {k === 'bridge' && (
        <g stroke="#ef4444" fill="none">
          <line x1="10" y1="40" x2="110" y2="40" strokeWidth="2" stroke="#94a3b8" />
          <line x1="34" y1="12" x2="34" y2="46" strokeWidth="3" stroke="#b91c1c" />
          <line x1="86" y1="12" x2="86" y2="46" strokeWidth="3" stroke="#b91c1c" />
          <path d="M10 38 L34 12 Q60 34 86 12 L110 38" strokeWidth="1.2" />
        </g>
      )}
      {k === 'lake' && (
        <>
          <rect x="0" y="32" width="120" height="3" fill="#6e5f40" />
          <rect x="62" y="35" width="4" height="16" fill="#6b4f35" />
          <rect x="61" y="40" width="6" height="16" fill="#e5e7eb" />
          <circle cx="64" cy="39" r="2.5" fill="#fde68a" />
          <path d="M28 52 L28 40 L36 50 Z M90 56 L90 46 L97 54 Z" fill="#f8fafc" />
        </>
      )}
    </svg>
  );
}

// A palette swatch: the club's HQ and Practice Facility in that palette.
function PaletteOption({ lg, ab, pkey, label, on, className, onPick, blurb }) {
  const tint = useCampusTint(lg, ab, pkey);
  const accent = lg.teams[ab]?.accent ?? '#3b82f6';
  const f = lg.teams[ab].fac;
  return (
    <button type="button" aria-pressed={on} title={blurb} onClick={onPick} className={className}>
      <span className="grid w-full grid-cols-2 items-end gap-1">
        <BuildingPreview k="hq" style={F.buildingStyle(lg, ab, 'hq')} lv={Math.max(2, f.lv.hq)} accent={accent} ab={null} tint={tint} className="h-14 w-full" />
        <BuildingPreview k="practice" style={F.buildingStyle(lg, ab, 'practice')} lv={Math.max(2, f.lv.practice)} accent={accent} ab={null} tint={tint} className="h-10 w-full" />
      </span>
      <span className={`text-[11.5px] ${on ? 'font-semibold text-white' : 'text-white/70'}`}>{label}</span>
    </button>
  );
}

function Details({ lg, ab, k, act, setMsg, onInside, onSelect, onDesign }) {
  const f = lg.teams[ab].fac;
  const b = F.BUILDINGS[k];
  const lv = f.lv[k];
  const cost = F.upgradeCost(k, lv);
  const building = f.build && !f.build.room && f.build.key === k ? f.build : null;
  const busy = f.build && !building;
  const reqs = F.requirements(lg, ab, k);
  const locked = lv === 0 && !reqs.every((r) => r.met);
  const short = cost != null && f.funds < cost;
  const days = lv === 0 ? Math.round(b.days * 1.2) : b.days;
  // A wing can't outgrow its Headquarters.
  const capped = !!b.wing && lv < F.MAX_LEVEL && lv >= F.levelCap(lg, ab, k);
  const state = b.core ? `wings up to level ${lv}` : lv ? (b.bonus ? 'built' : lv === 3 ? 'league average' : lv > 3 ? 'above average' : 'below average') : locked ? 'locked plot' : 'empty plot';
  return (
    <section className={`${surface} flex flex-col gap-4`}>
      <div>
        <div className={eyebrow}>{b.core ? 'Headquarters' : b.wing ? (lv ? 'Headquarters wing' : 'Headquarters wing · plot') : lv ? (b.major ? 'Major building' : 'Facility') : 'Plot'}</div>
        <h2 className="text-xl font-semibold text-white">{b.label}</h2>
        <div className="mt-2 flex items-center gap-3"><Pips lv={lv} /><span className="text-[12.5px] text-white/70">{lv ? `Level ${lv} of ${F.MAX_LEVEL}` : 'Not built'} · {state}</span></div>
      </div>
      <p className="text-[13px] leading-relaxed text-white/70">{b.blurb}</p>

      {b.major && lv > 0 && (
        <button type="button" className={btn.ghost} onClick={() => onInside(k)}>
          <DoorOpenIcon size={16} /> Go inside: {b.rooms.length} rooms
        </button>
      )}

      {k === 'arena' && lv > 0 && <ArenaDesigner lg={lg} ab={ab} act={act} setMsg={setMsg} />}

      {F.BUILDING_STYLES[k] && lv > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12.5px]">
          <span className="text-white/75">Design: <span className="font-medium text-white">{F.BUILDING_STYLES[k][F.buildingStyle(lg, ab, k)].label}</span></span>
          {onDesign && <button type="button" className={btn.small} onClick={onDesign}>Change</button>}
        </div>
      )}

      {b.wing && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12.5px]">
          <span className="flex items-center gap-2 text-white/75"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: WING_TONE[k] }} aria-hidden="true" /> Joined to the Headquarters (level {f.lv[b.wing]}). A wing can be built up to the HQ&apos;s level.</span>
          {onSelect && <button type="button" className={btn.small} onClick={() => onSelect(b.wing)}>HQ</button>}
        </div>
      )}

      {locked ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
          <div className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-white"><LockSimpleIcon size={15} /> To unlock this plot</div>
          <ul className="flex flex-col gap-1.5 text-[12.5px]">
            {reqs.map((r) => (
              <li key={r.label} className={`flex items-center gap-2 ${r.met ? 'text-emerald-200' : 'text-white/70'}`}>
                {r.met ? <CheckCircleIcon size={15} weight="fill" /> : <CircleIcon size={15} />} {r.label}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <dl className="grid gap-2 text-[12.5px]">
          {lv > 0 && <div className="rounded-xl bg-white/[0.04] px-3 py-2.5"><dt className="text-[10.5px] uppercase tracking-[0.08em] text-white/55">Now</dt><dd className="mt-0.5 text-white">{b.effect(lv)}</dd></div>}
          {lv < F.MAX_LEVEL && <div className="rounded-xl border border-blue-400/25 bg-blue-500/[0.07] px-3 py-2.5"><dt className="text-[10.5px] uppercase tracking-[0.08em] text-blue-200/80">{lv ? `At level ${lv + 1}` : 'Once built (level 1)'}</dt><dd className="mt-0.5 text-white">{b.effect(lv + 1)}</dd></div>}
        </dl>
      )}

      {building ? (
        <div>
          <div className="flex justify-between text-[12.5px]"><span className="text-amber-200">{lv ? 'Under construction' : 'Breaking ground'}</span><span className="text-white/70">{Math.max(0, Math.ceil(building.left))} days left</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-amber-400" style={{ width: `${(1 - building.left / building.total) * 100}%` }} /></div>
          <p className="mt-2 text-[11.5px] text-white/55">Construction moves with the calendar: sim games to finish it. The offseason counts as 30 days.</p>
        </div>
      ) : lv >= F.MAX_LEVEL ? (
        <p className="text-[13px] text-emerald-200">Top of the league. Nothing left to build here.</p>
      ) : !locked && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-[12.5px] text-white/70">
            <span>Cost <span className="font-mono text-white">${cost}M</span></span>
            <span>Build time <span className="text-white">{days} days</span></span>
          </div>
          <button type="button" className={btn.primary} disabled={busy || short || capped} onClick={() => runAction(act, setMsg, (l) => F.startUpgrade(l, ab, k), lv ? `Construction started on the ${b.label}.` : `Ground broken on your new ${b.label}.`)}>
            <HammerIcon size={15} weight="fill" /> {lv ? `Upgrade to level ${lv + 1}` : `Build the ${b.label}`}
          </button>
          {capped && <p className="text-[12px] text-white/60">This wing is as big as the Headquarters allows. Upgrade the Headquarters to level {lv + 1} first.</p>}
          {!capped && busy && <p className="text-[12px] text-white/60">Another project is under construction. One at a time.</p>}
          {!capped && !busy && short && <p className="text-[12px] text-white/60">You need ${(cost - f.funds).toFixed(1)}M more. Revenue is banked at the end of each season.</p>}
        </div>
      )}

      {b.core && (
        <div>
          <div className="mb-1.5 text-[10.5px] uppercase tracking-[0.08em] text-white/55">Wings</div>
          <p className="mb-2 text-[12px] text-white/60">Pick which side of the building to grow. Each wing is upgraded on its own and gets bigger on the map as it goes, up to the Headquarters&apos; level.</p>
          <ul className="flex flex-col gap-2">
            {b.wings.map((w) => <WingRow key={w} lg={lg} ab={ab} k={w} act={act} setMsg={setMsg} onSelect={onSelect} />)}
          </ul>
        </div>
      )}
    </section>
  );
}

// A parcel of expansion land: what it opens up, what it takes, and a Buy button.
function LandDetails({ lg, ab, lk, act, setMsg, onSelect }) {
  const f = lg.teams[ab].fac;
  const L = F.LAND[lk];
  const owned = !!f.land?.[lk];
  const reqs = F.landRequirements(lg, ab, lk);
  const ready = reqs.every((r) => r.met);
  const short = f.funds < L.cost;
  return (
    <section className={`${surface} flex flex-col gap-4`}>
      <div>
        <div className={eyebrow}>Expansion land</div>
        <h2 className="text-xl font-semibold text-white">{L.label}</h2>
        <div className={`mt-1 text-[12.5px] font-medium ${owned ? 'text-emerald-200' : 'text-amber-200'}`}>{owned ? 'Owned' : `For sale · $${L.cost}M`}</div>
      </div>
      <p className="text-[13px] leading-relaxed text-white/70">{L.blurb}</p>
      <div>
        <div className="mb-1.5 text-[10.5px] uppercase tracking-[0.08em] text-white/55">{owned ? 'Plots on this land' : 'Buying it opens plots for'}</div>
        <ul className="flex flex-col gap-1.5">
          {L.holds.map((k) => (
            <li key={k}>
              <button type="button" onClick={() => onSelect(k)} className="flex w-full flex-col rounded-xl bg-white/[0.04] px-3 py-2 text-left outline-none transition-colors hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                <span className="flex justify-between gap-2 text-[13px] font-medium text-white">{F.BUILDINGS[k].label}<span className="text-[11.5px] font-normal text-white/55">{f.lv[k] ? `Lv ${f.lv[k]}` : `$${F.upgradeCost(k, 0)}M to build`}</span></span>
                <span className="text-[11.5px] text-white/60">{F.BUILDINGS[k].effect(Math.max(1, f.lv[k]))}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {!owned && (
        <>
          {!ready && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
              <div className="mb-2 flex items-center gap-2 text-[12.5px] font-semibold text-white"><LockSimpleIcon size={15} /> Before you can buy it</div>
              <ul className="flex flex-col gap-1.5 text-[12.5px]">
                {reqs.map((r) => (
                  <li key={r.label} className={`flex items-center gap-2 ${r.met ? 'text-emerald-200' : 'text-white/70'}`}>
                    {r.met ? <CheckCircleIcon size={15} weight="fill" /> : <CircleIcon size={15} />} {r.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <button type="button" className={btn.primary} disabled={!ready || short} onClick={() => runAction(act, setMsg, (l) => G.purchaseLand(l, ab, lk), `The ${L.label} is yours. Its plots are ready to build on.`)}>
              <MapTrifoldIcon size={15} weight="fill" /> Buy the {L.label} for ${L.cost}M
            </button>
            {ready && short && <p className="text-[12px] text-white/60">You need ${(L.cost - f.funds).toFixed(1)}M more. Revenue is banked at the end of each season.</p>}
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

// The page inside Facilities mode (FacilitiesMode.js owns the top bar, the
// current view and which building the user is inside). The map view fills
// the screen on large displays with the details panel beside it; the lists
// are their own views. The map stays mounted (hidden) under the other views,
// so picking something from a list flies the camera to it.
// ---------------------------------------------------------------------------
// Build mode's tools, under the map: move buildings, paint road or plaza,
// place decorations, bulldoze; undo, redo and putting the layout back.
// ---------------------------------------------------------------------------

const TOOL_HINT = {
  move: 'Drag a building or a custom building to move it a tile at a time: green means it fits. Roads, paving and decorations under a building\'s new spot are cleared. Drag empty ground to look around.',
  turn: 'Click a custom building or a decoration that faces a way (a bench, a billboard, a car...) to turn it a quarter turn.',
  recolour: 'Pick a colour, then click a building or a custom building to paint it. Original puts a building back in its own materials; the Arena keeps its trim (Arena design).',
  bulldoze: 'Click or drag to clear custom buildings, decorations, paving and road you laid, or the original trees and streets, a layer at a time. A box clears everything in it.',
};
// The build bar's tabs, and which one a tool lives on.
const BAR_TABS = [['tools', 'Tools'], ['ground', 'Ground'], ['decor', 'Decorations'], ['props', 'Buildings']];
const tabOf = (tool) => (C.GROUND[tool] ? 'ground' : C.DECOR[tool] ? 'decor' : C.PROPS[tool] ? 'props' : 'tools');
// How many ways the piece in hand can face (1: it can't be turned).
export const turnsOf = (tool) => (C.PROPS[tool] ? 4 : C.DECOR[tool]?.turns ?? 1);

function DecorSwatch({ kind, accent }) {
  return (
    <svg viewBox="-25 -33 50 42" className="h-7 w-7" aria-hidden="true">
      <TintContext.Provider value={null}><Decor kind={kind} x={0} y={0} accent={accent} /></TintContext.Provider>
    </svg>
  );
}
// A painted tile, small.
function GroundSwatch({ g }) {
  return (
    <svg viewBox="-32 -2 64 38" className="h-7 w-7" aria-hidden="true">
      {C.GROUND[g].road ? <Flat x={0} y={0} w={1} d={1} fill="#2b313b" /> : <GroundTile g={g} x={0} y={0} />}
      {g === 'crosswalk' && <Crosswalk x={0} y={0} ground={{ '0,0': 'crosswalk' }} />}
    </svg>
  );
}
// A custom building, small, framed to its footprint and height.
function PropSwatch({ k, accent, className = 'h-7 w-7' }) {
  const { w, d } = C.PROPS[k];
  const top = { hotel: 72, apartments: 44, transit: 20, scoreboard: 36 }[k] ?? 22;
  const x0 = -d * TW - 4, x1 = w * TW + 4, y0 = -top, y1 = (w + d) * TH + 4;
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} className={className} aria-hidden="true">
      <Prop k={k} r={{ x: 0, y: 0, w, d }} hex={C.colorHex(C.PROPS[k].color, accent)} accent={accent} />
    </svg>
  );
}

function BuildBar({ tool, setTool, box, setBox, turn, setTurn, color, setColor, accent, canUndo, canRedo, canReset, onUndo, onRedo, onReset }) {
  const [tab, setTab] = useState(() => tabOf(tool));
  useEffect(() => { setTab(tabOf(tool)); }, [tool]);
  const option = (on) => `flex shrink-0 flex-col items-center gap-0.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[10.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'bg-blue-500/20 text-white ring-1 ring-inset ring-blue-400/60' : 'text-white/65 hover:bg-white/[0.06] hover:text-white'}`;
  const icon = 'grid h-8 w-8 place-items-center rounded-lg text-white/70 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-30';
  const tools = {
    tools: [
      ['move', 'Move', <ArrowsOutCardinalIcon key="i" size={20} />],
      ['turn', 'Turn', <ArrowClockwiseIcon key="i" size={20} />],
      ['recolour', 'Recolour', <PaintBrushIcon key="i" size={20} />],
      ['bulldoze', 'Bulldoze', <BulldozerIcon key="i" size={20} />],
    ],
    ground: C.GROUND_ORDER.map((k) => [k, C.GROUND[k].label, <GroundSwatch key="i" g={k} />]),
    decor: C.DECOR_ORDER.map((k) => [k, C.DECOR[k].label, <DecorSwatch key="i" kind={k} accent={accent} />]),
    props: C.PROP_ORDER.map((k) => [k, C.PROPS[k].label, <PropSwatch key="i" k={k} accent={accent} />]),
  }[tab];
  const turns = turnsOf(tool);
  const colours = tool === 'recolour' || !!C.PROPS[tool];
  const hint = TOOL_HINT[tool]
    ?? (C.GROUND[tool] ? `Click or drag to lay ${C.GROUND[tool].label.toLowerCase()}. ${C.GROUND[tool].blurb}`
      : C.PROPS[tool] ? `Click to place: ${C.PROPS[tool].label.toLowerCase()} (${C.PROPS[tool].blurb.toLowerCase()}). Free and cosmetic. Its back corner goes on the tile you click.`
        : `Click or drag to place: ${C.DECOR[tool].label.toLowerCase()}. One to a tile, not on a road, water or a building.`);
  const swatch = (k) => {
    const hex = C.colorHex(k, accent);
    return (
      <button key={k} type="button" aria-pressed={color === k} title={C.COLORS[k].label} aria-label={C.COLORS[k].label} onClick={() => setColor(k)}
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full outline-none ring-offset-2 ring-offset-[#0d121a] focus-visible:ring-2 focus-visible:ring-blue-500/60 ${color === k ? 'ring-2 ring-white' : ''}`}
        style={{ background: hex ?? 'repeating-linear-gradient(45deg,#475569 0 3px,#94a3b8 3px 6px)', border: '1px solid rgba(255,255,255,0.25)' }} />
    );
  };
  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#0d121a] px-3 py-2">
      <div className="mb-1.5 flex items-center gap-1" role="tablist" aria-label="Build categories">
        {BAR_TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full px-3 py-1 text-[11.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${tab === k ? 'bg-white/[0.1] text-white' : 'text-white/55 hover:text-white'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <div role="toolbar" aria-label="Build tools" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:thin]">
          {tools.map(([k, label, glyph]) => (
            <button key={k} type="button" aria-pressed={tool === k} onClick={() => setTool(k)} className={option(tool === k)}>
              <span className="grid h-7 w-7 place-items-center">{glyph}</span>{label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 border-l border-white/[0.08] pl-2">
          {turns > 1 && (
            <button type="button" onClick={() => setTurn((turn + 1) % 4)} title="Turn the piece in hand (R)" className={option(false)}>
              <span className="grid h-7 w-7 place-items-center"><ArrowClockwiseIcon size={20} style={{ transform: `rotate(${(turn % turns) * 90}deg)` }} /></span>Turn · R
            </button>
          )}
          <button type="button" aria-pressed={box} disabled={!C.GROUND[tool] && !C.DECOR[tool] && tool !== 'bulldoze'} onClick={() => setBox(!box)} title="Box fill: each drag fills a rectangle (or hold Shift)" className={`${option(box && (!!C.GROUND[tool] || !!C.DECOR[tool] || tool === 'bulldoze'))} disabled:cursor-not-allowed disabled:opacity-30`}>
            <span className="grid h-7 w-7 place-items-center"><SelectionIcon size={20} /></span>Box
          </button>
          <button type="button" className={icon} disabled={!canUndo} onClick={onUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><ArrowUUpLeftIcon size={17} /></button>
          <button type="button" className={icon} disabled={!canRedo} onClick={onRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><ArrowUUpRightIcon size={17} /></button>
          <button type="button" className={icon} disabled={!canReset} onClick={onReset} aria-label="Put this layout back as designed" title="Start over: this layout as designed"><ArrowCounterClockwiseIcon size={17} /></button>
          <button type="button" className="ml-1 rounded-full bg-blue-600 px-3 py-1.5 text-[12.5px] font-medium text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/60" onClick={() => setTool(null)}>Done</button>
        </div>
      </div>
      {colours && (
        <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto" role="group" aria-label="Colour">
          <span className="mr-1 shrink-0 text-[11px] text-white/55">Colour</span>
          {C.PROPS[tool] && (
            <button type="button" aria-pressed={color === null} onClick={() => setColor(null)} className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${color === null ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white'}`}>Its own</button>
          )}
          {C.COLOR_ORDER.filter((k) => k !== 'original' || tool === 'recolour').map(swatch)}
        </div>
      )}
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">{hint}{(C.GROUND[tool] || C.DECOR[tool] || tool === 'bulldoze') && (box ? ' Box is on: drag out a rectangle to fill it.' : ' Hold Shift (or turn on Box) and drag to fill a rectangle.')}{turns > 1 && ' Press R to turn it before placing.'} <span className="text-white/40">Anything can go anywhere on the grounds or the parkland around them, except expansion land you haven't bought. Looks only, and free: nothing here changes how the club plays. Each layout keeps its own changes.</span></p>
    </div>
  );
}

export default function FacilitiesView({ lg, act, view = 'map', onView, inside = null, onInside, onOutside }) {
  const ab = lg.user;
  const f = lg.teams[ab].fac;
  const reduce = useReducedMotion();
  const [selected, setSelected] = useState('arena');
  const [msg, setMsg] = useState(null);
  // Build mode: the tool in hand, or null. Undo and redo are lists of the
  // layout's earlier edits objects (campus.js), started afresh when the
  // layout changes.
  const [tool, setTool] = useState(null);
  const [box, setBox] = useState(false);
  // The way the next piece faces, and the colour in hand (null: a custom
  // building's own; Recolour falls back to the club colour).
  const [turn, setTurn] = useState(0);
  const [color, setColor] = useState(null);
  const hist = useRef({ layout: f.layout, undo: [], redo: [] });
  const [, setHistV] = useState(0);
  if (hist.current.layout !== f.layout) hist.current = { layout: f.layout, undo: [], redo: [] };
  const restore = (from, to) => {
    const prev = hist.current[from].pop();
    if (!prev) return;
    hist.current[to].push(C.editsOf(lg.teams[ab].fac));
    act((l) => C.setEdits(l, ab, prev));
    setMsg(null);
    setHistV((v) => v + 1);
  };
  const edit = (fn) => {
    const before = C.editsOf(f);
    const err = act(fn);
    if (err) { setMsg({ kind: 'error', text: err }); return; }
    if (C.editsOf(lg.teams[ab].fac) !== before) {
      hist.current.undo.push(before);
      hist.current.redo = [];
      setHistV((v) => v + 1);
    }
    setMsg(null);
  };
  const undo = () => restore('undo', 'redo');
  const redo = () => restore('redo', 'undo');
  const reset = () => { edit((l) => C.setEdits(l, ab, null)); setMsg({ kind: 'ok', text: 'This layout is back as designed. Undo brings your changes back.' }); };
  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y) while building; Escape puts
  // the tools away.
  const keys = useRef(null);
  keys.current = { undo, redo, off: () => setTool(null), turn: () => { if (turnsOf(tool) > 1) setTurn((t) => (t + 1) % 4); } };
  useEffect(() => {
    if (tool === null) return undefined;
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) keys.current.redo(); else keys.current.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); keys.current.redo(); }
      else if (e.key === 'Escape') keys.current.off();
      else if (!mod && e.key.toLowerCase() === 'r') keys.current.turn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (k) => { setSelected(k); onView('map'); };
  const card = (on) => `flex w-full flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'bg-blue-500/15 ring-1 ring-inset ring-blue-500/50' : 'bg-white/[0.03] hover:bg-white/[0.06]'}`;

  return (
    <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {inside && (
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          <BuildingInterior lg={lg} ab={ab} bkey={inside} onBack={onOutside} act={act} setMsg={setMsg} />
        </div>
      )}

      <div className={!inside && view === 'map' ? 'grid gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_380px]' : 'hidden'}>
        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f16] lg:min-h-0">
          {/* On large screens the map fills its cell; the SVG letterboxes into the surrounding ground. */}
          <div className="lg:min-h-0 lg:flex-1 lg:[&>div]:h-full lg:[&>div>svg]:h-full">
            <Campus lg={lg} ab={ab} selected={selected} onSelect={setSelected} reduce={reduce} tool={tool} box={box} turn={turn} color={color} onBuild={() => setTool((t) => (t === null ? 'move' : null))} onEdit={edit} />
          </div>
          {tool !== null ? (
            <BuildBar
              tool={tool} setTool={setTool} box={box} setBox={setBox} turn={turn} setTurn={setTurn} color={color} setColor={setColor} accent={lg.teams[ab]?.accent ?? '#3b82f6'}
              canUndo={hist.current.undo.length > 0} canRedo={hist.current.redo.length > 0} canReset={C.hasEdits(f)}
              onUndo={undo} onRedo={redo} onReset={reset}
            />
          ) : (
            <p className="shrink-0 border-t border-white/[0.06] px-4 py-2.5 text-[12px] text-white/55">Click a building to fly to it. Drag to look around, Ctrl or Cmd + scroll to zoom, or jump between the Team Campus and the Arena District down the boulevard. The Arena and Practice Facility open into rooms. Land marked for sale can be bought for new plots. Build mode (the cube) lets you move buildings, lay roads and decorate.</p>
          )}
        </section>
        <div className="min-w-0 lg:min-h-0 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          {selected.startsWith('land:')
            ? <LandDetails key={selected} lg={lg} ab={ab} lk={selected.slice(5)} act={act} setMsg={setMsg} onSelect={setSelected} />
            : <Details key={selected} lg={lg} ab={ab} k={selected} act={act} setMsg={setMsg} onInside={onInside} onSelect={setSelected} onDesign={() => onView('design')} />}
        </div>
      </div>

      {!inside && view === 'land' && (
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          <Panel title="Expansion land">
            <p className="mb-3 text-[12.5px] text-white/60">{F.LAND_ORDER.filter((lk) => f.land?.[lk]).length} of {F.LAND_ORDER.length} parcels owned. Each one bought opens plots for new buildings. Pick one to see it on the map.</p>
            <ul className="grid gap-2 sm:grid-cols-3">
              {F.LAND_ORDER.map((lk) => {
                const key = `land:${lk}`;
                const L = F.LAND[lk];
                const owned = !!f.land?.[lk];
                const reqs = F.landRequirements(lg, ab, lk);
                const ready = reqs.every((q) => q.met);
                return (
                  <li key={lk}>
                    <button type="button" onClick={() => pick(key)} aria-pressed={selected === key} className={card(selected === key)}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-medium text-white">{L.label}</span>
                        <span className={`text-[11px] font-semibold uppercase tracking-wide ${owned ? 'text-emerald-300' : ready ? 'text-amber-300' : 'text-white/50'}`}>{owned ? 'Owned' : ready ? `$${L.cost}M` : 'Locked'}</span>
                      </span>
                      <span className="text-[11.5px] text-white/60">{owned || ready ? L.holds.map((k) => F.BUILDINGS[k].label).join(' · ') : reqs.filter((q) => !q.met).map((q) => q.label).join(' · ')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}

      {!inside && view === 'design' && (
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          <CampusDesign lg={lg} ab={ab} act={act} setMsg={setMsg} />
        </div>
      )}

      {!inside && view === 'buildings' && (
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          <Panel title="All facilities">
            <p className="mb-3 text-[12.5px] text-white/60">Every club&apos;s campus is different. Empty plots can be built on; some have to be earned. Pick one to see it on the map.</p>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {F.BUILDING_ORDER.map((k) => {
                const lv = f.lv[k];
                const locked = lv === 0 && !F.unlocked(lg, ab, k);
                return (
                  <li key={k}>
                    <button type="button" onClick={() => pick(k)} aria-pressed={selected === k} className={card(selected === k)}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-medium text-white">{F.BUILDINGS[k].label}</span>
                        {lv ? <Pips lv={lv} /> : <span className={`text-[11px] font-semibold uppercase tracking-wide ${locked ? 'text-white/50' : 'text-amber-300'}`}>{locked ? 'Locked' : 'Empty plot'}</span>}
                      </span>
                      <span className="text-[11.5px] text-white/60">{lv ? F.BUILDINGS[k].effect(lv) : locked ? F.requirements(lg, ab, k).filter((x) => !x.met).map((x) => x.label).join(' · ') : `Build for $${F.upgradeCost(k, 0)}M`}</span>
                      {f.build?.key === k && <span className="text-[11px] text-amber-200">{f.build.room ? `${F.ROOMS[f.build.room].label} under construction` : 'Under construction'} · {Math.ceil(f.build.left)} days left</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
