'use client';

// The city around the campus, for the Facilities map: land, the river with a
// bridge and boats, streets carrying the campus roads out into town with a
// little traffic, parks, and city blocks. Blocks behind the campus (toward
// the top of the screen) grow into a skyline that fades with distance; those
// in front stay low so nothing hides the campus. It's generated once per
// layout from a fixed seed, on the base plan, and mirrored with it like the
// campus roads. Two layers: SceneryBack under the campus, SceneryFront over
// the ground in front of it.
//
// The setting (facilities.js SETTINGS) changes the surroundings, not the
// campus: 'river' (the original), 'bridge' (a wide harbour and a suspension
// bridge), 'lake' (a lake to the edge of the map, a beach, sailboats and a
// pier with a lighthouse), 'mountains' (a creek, a low town in the pines and
// a mountain range behind).

import { memo, useMemo } from 'react';
import { P, pts, Box, Flat, shade } from './iso';

const W = 46, H = 20; // the campus plan (facilities.js PLAN_W / PLAN_H)
const WORLD = [-22, -22, 68, 42];
const E = 70; // where the water and the long roads run out, past the edge of the view
// Base-plan river (south of the grounds) and streets leading out of them.
const RIVER = [-24, 20.5, E, 23.1];
const STREETS = [
  [17.15, 20, 17.6, 40], // the campus ring road, over the river
  [-22, 3.9, 0, 4.4], [-22, 11.7, 0, 12.1],
  [4.6, -22, 5.1, 0], [12.9, -22, 13.4, 0], [24.0, -22, 24.45, 0], [38.9, -22, 39.35, 0],
  [46, 11.4, 68, 12.6], [46, 5.3, 68, 5.7], // the boulevard on out of town, and the East Lot's road
  [-24, 23.6, E, 24.05], // the riverside road
  [-22, -4.2, 68, -3.75], [-4.2, -22, -3.75, 20.4], [49.75, -22, 50.2, 20.4], // a city ring
];
// The screen area FacilitiesView's whole-map camera (BASE) can show, with
// room for towers rising into it from below.
const VIEW = { x0: -960, x1: 1740, y0: -410, y1: 1290 };
const BRIDGE = [17.0, RIVER[1] - 0.2, 17.75, RIVER[3] + 0.2];
// Per setting: the water, the crossing (a bridge, or the lake's pier), and a
// waterside road in place of the original riverside one.
const WATER = {
  river: { water: RIVER, cross: BRIDGE },
  bridge: { water: [-24, 20.5, E, 27.2], cross: [17.0, 20.3, 17.75, 27.4], shore: [-24, 27.5, E, 27.95] },
  lake: { water: [-24, 20.5, E, 46], cross: [17.05, 20.3, 17.7, 25.6] },
  mountains: { water: [-24, 20.5, E, 21.5], cross: [17.0, 20.3, 17.75, 21.7], shore: [-24, 22.0, E, 22.45] },
};

function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hits = (a, b, pad = 0) => a[0] < b[2] + pad && a[2] > b[0] - pad && a[1] < b[3] + pad && a[3] > b[1] - pad;

function mirrorOf(layout) {
  const fx = layout === 1 || layout === 3, fy = layout === 2 || layout === 3;
  return ([x1, y1, x2, y2]) => [fx ? W - x2 : x1, fy ? H - y2 : y1, fx ? W - x1 : x2, fy ? H - y1 : y2];
}

// The city, in final (mirrored) coordinates.
function buildCity(layout, setting = 'river') {
  const mir = mirrorOf(layout);
  const r = rng(90210 + layout);
  const campus = [-0.6, -0.6, W + 0.6, H + 0.6];
  const S = WATER[setting] ?? WATER.river;
  const river = mir(S.water);
  // Streets under water are dropped (the ring road keeps its crossing except
  // on the lake, where the pier replaces it); a waterside road is added.
  const streets = [...STREETS.map(mir), ...(S.shore ? [mir(S.shore)] : [])]
    .filter((st, i) => (i === 0 ? setting !== 'lake' : !(hits(st, river) && st[2] - st[0] > st[3] - st[1])));
  const mountains = setting === 'mountains';
  const blocks = [];
  const parks = [];
  for (let cx = WORLD[0]; cx < WORLD[2]; cx += 3.3) {
    for (let cy = WORLD[1]; cy < WORLD[3]; cy += 3.3) {
      const cell = mir([cx + 0.35, cy + 0.35, cx + 3.0, cy + 3.0]);
      if (hits(cell, campus) || hits(cell, river, 0.25) || streets.some((s) => hits(cell, s, 0.15))) continue;
      // Behind the campus on screen: north or west of it, in final coordinates.
      const behind = cell[3] < 0 || cell[2] < 0;
      const far = Math.max(0, -Math.min(cell[1], cell[0])) + Math.max(0, Math.max(cell[2] - W, cell[3] - H) * 0.6);
      // A mountain town ends a few blocks behind the campus; past that the
      // land is left open and the range rises over it.
      if (mountains && behind && far > 4) continue;
      if (r() < (mountains ? (behind ? 0.4 : 0.45) : behind ? 0.1 : 0.2)) {
        const [sx, sy] = P((cell[0] + cell[2]) / 2, (cell[1] + cell[3]) / 2);
        if (sx > VIEW.x0 && sx < VIEW.x1 && sy > VIEW.y0 && sy < VIEW.y1) parks.push({ cell, trees: (mountains ? 6 : 3) + Math.floor(r() * 4), seed: Math.floor(r() * 1e6), pine: mountains });
        continue;
      }
      // One to four buildings per block.
      const split = r() < 0.5 ? 1 : r() < 0.6 ? 2 : 4;
      const [x1, y1, x2, y2] = cell;
      const w = x2 - x1, d = y2 - y1;
      const parts = split === 1 ? [[x1, y1, w, d]]
        : split === 2 ? (r() < 0.5 ? [[x1, y1, w / 2 - 0.1, d], [x1 + w / 2 + 0.1, y1, w / 2 - 0.1, d]] : [[x1, y1, w, d / 2 - 0.1], [x1, y1 + d / 2 + 0.1, w, d / 2 - 0.1]])
          : [[x1, y1, w / 2 - 0.1, d / 2 - 0.1], [x1 + w / 2 + 0.1, y1, w / 2 - 0.1, d / 2 - 0.1], [x1, y1 + d / 2 + 0.1, w / 2 - 0.1, d / 2 - 0.1], [x1 + w / 2 + 0.1, y1 + d / 2 + 0.1, w / 2 - 0.1, d / 2 - 0.1]];
      for (const [bx, by, bw, bd] of parts) {
        const inset = 0.15 + r() * 0.25;
        // Downtown rises with distance behind the campus; in front stays low.
        // A mountain town stays low everywhere.
        const h = mountains ? (behind ? 10 + r() * 16 : 6 + r() * 9) : behind ? 22 + r() * 40 + Math.min(far, 18) * (4 + r() * 5) : 7 + r() * 16;
        blocks.push({
          x: bx + inset, y: by + inset, w: Math.max(0.5, bw - inset * 2), d: Math.max(0.5, bd - inset * 2), h,
          fade: Math.max(0.35, 1 - far / 26),
          tint: ['#1c2433', '#222a3a', '#1a2230', '#262c38', '#1f2a2f'][Math.floor(r() * 5)],
          lit: r() < 0.85 ? (r() < 0.7 ? 'rgba(253,230,138,0.55)' : 'rgba(186,230,253,0.5)') : null,
        });
      }
    }
  }
  // Only what the camera can ever show (FacilitiesView's BASE view, with room
  // for tall towers rising into it from below its top edge).
  const visible = blocks.filter((b) => {
    const [sx, sy] = P(b.x + b.w / 2, b.y + b.d / 2);
    return sx > VIEW.x0 && sx < VIEW.x1 && sy > VIEW.y0 && sy - b.h < VIEW.y1;
  });
  blocks.length = 0;
  blocks.push(...visible);
  blocks.sort((a, b) => a.x + a.y + (a.w + a.d) / 2 - (b.x + b.y + (b.w + b.d) / 2));
  const tallest = blocks.reduce((m, b) => (b.h > (m?.h ?? 0) ? b : m), null);
  const isBehind = (b) => b.y + b.d < 0 || b.x + b.w < 0;
  return { river, streets, bridge: mir(S.cross), back: blocks.filter(isBehind), front: blocks.filter((b) => !isBehind(b)), parks, tallest, mir, setting };
}

const flat = ([x1, y1, x2, y2], props, key) => <Flat key={key} x={x1} y={y1} w={x2 - x1} d={y2 - y1} {...props} />;

function CityBlock({ b }) {
  // Lit windows as dashed floor lines on the two visible faces.
  // One path for all its floors, rather than a line per floor per face.
  let floors = '';
  if (b.lit) {
    const q = (v) => v.toFixed(0);
    for (let z = 5; z < b.h - 3; z += 6) {
      const a = P(b.x + 0.1, b.y + b.d, z), c = P(b.x + b.w - 0.1, b.y + b.d, z);
      const e = P(b.x + b.w, b.y + 0.1, z), f = P(b.x + b.w, b.y + b.d - 0.1, z);
      floors += `M${q(a[0])} ${q(a[1])}L${q(c[0])} ${q(c[1])}M${q(e[0])} ${q(e[1])}L${q(f[0])} ${q(f[1])}`;
    }
  }
  return (
    <g opacity={b.fade}>
      <Box x={b.x} y={b.y} w={b.w} d={b.d} h={b.h} color={b.tint} />
      {floors && <path d={floors} stroke={b.lit} strokeWidth="1.3" strokeDasharray="2 3" fill="none" />}
    </g>
  );
}

function Park({ p }) {
  const r = rng(p.seed);
  const [x1, y1, x2, y2] = p.cell;
  const trees = Array.from({ length: p.trees }, () => [x1 + 0.4 + r() * (x2 - x1 - 0.8), y1 + 0.4 + r() * (y2 - y1 - 0.8)]).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  return (
    <g>
      {flat(p.cell, { fill: '#142419' })}
      {trees.map(([x, y], i) => {
        const [sx, sy] = P(x, y);
        if (p.pine) {
          return (
            <g key={i}>
              <line x1={sx} y1={sy} x2={sx} y2={sy - 4} stroke="#3f2e22" strokeWidth="1.6" />
              <path d={`M ${sx} ${sy - 20} L ${sx - 6} ${sy - 4} L ${sx + 6} ${sy - 4} Z`} fill={i % 2 ? '#1a4a33' : '#163f2c'} />
              <path d={`M ${sx} ${sy - 24} L ${sx - 4} ${sy - 13} L ${sx + 4} ${sy - 13} Z`} fill="#1f5a3d" />
            </g>
          );
        }
        return (
          <g key={i}>
            <line x1={sx} y1={sy} x2={sx} y2={sy - 7} stroke="#3f2e22" strokeWidth="1.6" />
            <circle cx={sx} cy={sy - 10} r="5" fill="#1d4a31" />
          </g>
        );
      })}
    </g>
  );
}

// The crossing over the water: the small road bridge (river, mountain creek),
// a red suspension bridge across the harbour, or the lake's pier out to a
// lighthouse. `horiz`: the water runs along x, so the crossing runs along y.
function Crossing({ city, horiz, reduce }) {
  const { bridge, setting, river } = city;
  const [bx1, by1, bx2, by2] = bridge;
  const along = (t, side, z) => (horiz ? P(side ? bx2 : bx1, by1 + (by2 - by1) * t, z) : P(bx1 + (bx2 - bx1) * t, side ? by2 : by1, z));
  const rail = (side, z) => { const a = along(0, side, z), b = along(1, side, z); return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#94a3b8" strokeWidth="1.2" />; };
  if (setting === 'lake') {
    // The far end of the pier is the one out in the lake.
    const wc = horiz ? (river[1] + river[3]) / 2 : (river[0] + river[2]) / 2;
    const near = horiz ? Math.abs(by1 - wc) > Math.abs(by2 - wc) : Math.abs(bx1 - wc) > Math.abs(bx2 - wc);
    const end = near ? 1 : 0;
    const [lx, ly] = horiz ? [(bx1 + bx2) / 2, end ? by2 - 0.3 : by1 + 0.3] : [end ? bx2 - 0.3 : bx1 + 0.3, (by1 + by2) / 2];
    const [tx, ty] = P(lx, ly, 52);
    return (
      <g>
        {flat(bridge, { fill: '#6b4f35', z: 2 })}
        {[0.2, 0.4, 0.6, 0.8].map((t) => { const a = along(t, 0, 2), b = along(t, 1, 2); return <line key={t} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#4a3624" strokeWidth="1" />; })}
        <Box x={lx - 0.22} y={ly - 0.22} w={0.44} d={0.44} h={44} z0={2} color="#e5e7eb" />
        {[14, 30].map((z) => <Box key={z} x={lx - 0.23} y={ly - 0.23} w={0.46} d={0.46} h={6} z0={z} color="#dc2626" />)}
        <Box x={lx - 0.16} y={ly - 0.16} w={0.32} d={0.32} h={6} z0={46} color="#1f2937" />
        <circle cx={tx} cy={ty} r="5" fill="#fde68a" opacity="0.9">
          {!reduce && <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2.4s" repeatCount="indefinite" />}
        </circle>
      </g>
    );
  }
  if (setting === 'bridge') {
    // Deck, two red towers, main cables sagging between them and down to the
    // ends, and the hangers from cable to deck.
    const deckZ = 8, top = 118, sag = 46;
    const tw = [0.24, 0.76];
    const cableZ = (t) => {
      if (t <= tw[0]) return deckZ + 4 + (top - deckZ - 4) * (t / tw[0]);
      if (t >= tw[1]) return deckZ + 4 + (top - deckZ - 4) * ((1 - t) / (1 - tw[1]));
      const u = (t - tw[0]) / (tw[1] - tw[0]);
      return top - (top - sag) * 4 * u * (1 - u);
    };
    const cable = (side) => Array.from({ length: 41 }, (_, i) => along(i / 40, side, cableZ(i / 40)));
    const tower = (t) => {
      const legs = [0, 1].map((side) => {
        const [x, y] = horiz ? [side ? bx2 - 0.12 : bx1 - 0.06, by1 + (by2 - by1) * t - 0.09] : [bx1 + (bx2 - bx1) * t - 0.09, side ? by2 - 0.12 : by1 - 0.06];
        return <Box key={side} x={x} y={y} w={0.18} d={0.18} h={top} color="#b91c1c" />;
      });
      const [x, y, w, d] = horiz ? [bx1 - 0.06, by1 + (by2 - by1) * t - 0.07, bx2 - bx1 + 0.06, 0.14] : [bx1 + (bx2 - bx1) * t - 0.07, by1 - 0.06, 0.14, by2 - by1 + 0.06];
      return <g key={t}>{legs}{[top - 18, top - 60].map((z) => <Box key={z} x={x} y={y} w={w} d={d} h={6} z0={z} color="#991b1b" />)}</g>;
    };
    return (
      <g>
        {flat(bridge, { fill: '#3a4250', z: deckZ })}
        {rail(0, deckZ + 3)}{rail(1, deckZ + 3)}
        {[0, 1].map((side) => Array.from({ length: 19 }, (_, i) => {
          const t = (i + 1) / 20;
          const a = along(t, side, deckZ), b = along(t, side, cableZ(t));
          return <line key={`${side}-${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="rgba(239,68,68,0.55)" strokeWidth="0.6" />;
        }))}
        {tower(tw[0])}
        {[0, 1].map((side) => <polyline key={side} points={pts(cable(side))} fill="none" stroke="#ef4444" strokeWidth="1.6" />)}
        {tower(tw[1])}
      </g>
    );
  }
  return (
    <g>
      {flat(bridge, { fill: '#3a4250', z: 3 })}
      {rail(0, 6)}{rail(1, 6)}
    </g>
  );
}

// A mountain range on the horizon behind the campus, in screen space: a far
// ridge, a nearer one, snow on the peaks.
function Mountains() {
  // Lowered so the range fills the top of the default camera view; the town
  // behind the campus is drawn over its foot.
  const DROP = 150;
  const ridge = (peaks, base) => `M ${VIEW.x0} ${base + DROP} ${peaks.map(([x, y]) => `L ${x} ${y + DROP}`).join(' ')} L ${VIEW.x1} ${base + DROP} Z`;
  // The original range, carried on across the wider map by repeating it.
  const far0 = [[-700, -120], [-560, -230], [-430, -150], [-300, -260], [-160, -170], [-40, -240], [90, -150], [230, -270], [360, -180], [500, -250], [640, -160], [780, -220]];
  const near0 = [[-680, -40], [-520, -150], [-380, -70], [-230, -180], [-90, -90], [60, -170], [200, -80], [330, -160], [470, -70], [620, -150], [800, -60]];
  const far = [...far0, ...far0.map(([x, y]) => [x + 1560, y - 20])].filter(([x]) => x < VIEW.x1 + 100);
  const near = [...near0, ...near0.map(([x, y]) => [x + 1560, y + 10])].filter(([x]) => x < VIEW.x1 + 100);
  const snow = (peaks) => peaks.filter((_, i) => i % 2).map(([x, y0], i) => { const y = y0 + DROP; return <path key={i} d={`M ${x} ${y} L ${x - 34} ${y + 38} L ${x - 12} ${y + 30} L ${x} ${y + 42} L ${x + 14} ${y + 30} L ${x + 34} ${y + 38} Z`} fill="#e2e8f0" opacity="0.85" />; });
  return (
    <g>
      {/* Sky behind the range, so no far streets show above the peaks. */}
      <defs>
        <linearGradient id="mtn-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#070b14" />
          <stop offset="1" stopColor="#141c2b" />
        </linearGradient>
      </defs>
      <rect x={VIEW.x0 - 400} y={VIEW.y0 - 900} width={VIEW.x1 - VIEW.x0 + 800} height={150 + DROP - (VIEW.y0 - 900)} fill="url(#mtn-sky)" />
      <path d={ridge(far, 140)} fill="#2a3448" />
      {snow(far)}
      <path d={ridge(near, 160)} fill="#1e2838" />
      {snow(near).map((el, i) => <g key={i} opacity="0.8">{el}</g>)}
    </g>
  );
}

// Under the campus: the land, the river, the streets, and everything behind.
// Memoised: the city never changes for a layout, so camera moves and
// hovers on the campus don't re-render it.
export const SceneryBack = memo(function SceneryBack({ layout, setting = 'river', reduce }) {
  const city = useMemo(() => buildCity(layout, setting), [layout, setting]);
  const { river, streets, back, parks, tallest } = city;
  const [rx1, ry1, rx2, ry2] = river;
  const horiz = rx2 - rx1 > ry2 - ry1;
  // Flow lines along the river, and the path the boats take.
  const flows = [0.25, 0.5, 0.75].map((f) => {
    const a = horiz ? P(rx1, ry1 + (ry2 - ry1) * f) : P(rx1 + (rx2 - rx1) * f, ry1);
    const b = horiz ? P(rx2, ry1 + (ry2 - ry1) * f) : P(rx1 + (rx2 - rx1) * f, ry2);
    return `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} L ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  });
  const [lx1, ly1, lx2, ly2] = [WORLD[0], WORLD[1], WORLD[2], WORLD[3]];
  return (
    <g aria-hidden="true" pointerEvents="none">
      <style>{'.sc-flow { animation: sc-flow 6s linear infinite; } @keyframes sc-flow { to { stroke-dashoffset: -40; } } @media (prefers-reduced-motion: reduce) { .sc-flow { animation: none; } }'}</style>
      <polygon points={pts([P(lx1, ly1), P(lx2, ly1), P(lx2, ly2), P(lx1, ly2)])} fill="#10161f" />
      {streets.map((s, i) => flat(s, { fill: '#1e2430' }, `s${i}`))}
      {parks.filter((p) => p.cell[3] < 0 || p.cell[2] < 0).map((p, i) => <Park key={`pb${i}`} p={p} />)}
      {/* The water, its banks (a beach on the lake) and its current. */}
      {flat([rx1 - (horiz ? 0 : 0.35), ry1 - (horiz ? 0.35 : 0), rx2 + (horiz ? 0 : 0.35), ry2 + (horiz ? 0.35 : 0)], { fill: setting === 'lake' ? '#6e5f40' : '#1b2a24' })}
      {flat(river, { fill: setting === 'lake' ? '#0b2c44' : setting === 'bridge' ? '#0b2539' : '#0d2638' })}
      {flows.map((d, i) => (
        <path key={i} d={d} className={reduce ? '' : 'sc-flow'} fill="none" stroke="rgba(125,211,252,0.18)" strokeWidth="1.2" strokeDasharray={`${14 + i * 4} ${22 + i * 6}`} />
      ))}
      {!reduce && setting !== 'mountains' && flows.slice(0, setting === 'lake' ? 3 : 2).map((d, i) => (
        <g key={`boat${i}`}>
          {setting === 'lake' ? (
            // A sailboat: hull and sail.
            <>
              <path d="M -6 0 L 6 0 L 4 2 L -4 2 Z" fill="#e2e8f0" />
              <path d="M 0 -1 L 0 -14 L 7 -2 Z" fill={['#f8fafc', '#fca5a5', '#93c5fd'][i % 3]} />
            </>
          ) : (
            <>
              <path d="M -7 0 L 5 0 L 8 -2 L -7 -2 Z" fill="#e2e8f0" />
              <rect x="-3" y="-5" width="5" height="3" fill="#94a3b8" />
              <circle cx="7" cy="-1" r="0.9" fill="#fde68a" />
            </>
          )}
          <animateMotion dur={`${(setting === 'lake' ? 120 : 70) + i * 25}s`} begin={`-${i * 30}s`} repeatCount="indefinite" path={d} rotate={setting === 'lake' ? undefined : 'auto'} />
        </g>
      ))}
      <Crossing city={city} horiz={horiz} reduce={reduce} />
      {setting === 'mountains' && <Mountains />}
      {back.map((b, i) => <CityBlock key={`b${i}`} b={b} />)}
      {/* An aircraft warning light on the tallest tower. */}
      {tallest && (() => {
        const [tx, ty] = P(tallest.x + tallest.w / 2, tallest.y + tallest.d / 2, tallest.h);
        return (
          <circle cx={tx} cy={ty - 2} r="2.2" fill="#f43f5e" opacity={tallest.fade}>
            {!reduce && <animate attributeName="opacity" values={`${tallest.fade};0.1;${tallest.fade}`} dur="1.6s" repeatCount="indefinite" />}
          </circle>
        );
      })()}
    </g>
  );
});

// Over the ground in front of the campus: low buildings, parks and traffic.
export const SceneryFront = memo(function SceneryFront({ layout, setting = 'river', reduce }) {
  const city = useMemo(() => buildCity(layout, setting), [layout, setting]);
  const { front, parks, streets } = city;
  // A few cars on the streets leading out of the grounds.
  const lanes = streets.slice(0, 9).map(([x1, y1, x2, y2]) => {
    const horiz = x2 - x1 > y2 - y1;
    const a = horiz ? P(x1, (y1 + y2) / 2) : P((x1 + x2) / 2, y1);
    const b = horiz ? P(x2, (y1 + y2) / 2) : P((x1 + x2) / 2, y2);
    return `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} L ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  });
  const colors = ['#ef4444', '#e5e7eb', '#3b82f6', '#fbbf24', '#94a3b8', '#22c55e', '#f97316'];
  return (
    <g aria-hidden="true" pointerEvents="none">
      {parks.filter((p) => !(p.cell[3] < 0 || p.cell[2] < 0)).map((p, i) => <Park key={`pf${i}`} p={p} />)}
      {!reduce && lanes.map((d, i) => (
        <g key={`car${i}`}>
          <rect x="-4" y="-3" width="8" height="4" rx="1.2" fill={colors[i % colors.length]} stroke="#0f172a" strokeWidth="0.5" />
          <animateMotion dur={`${18 + (i % 4) * 6}s`} begin={`-${i * 3}s`} repeatCount="indefinite" path={d} keyPoints={i % 2 ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" />
        </g>
      ))}
      {front.map((b, i) => <CityBlock key={`f${i}`} b={{ ...b, h: b.h, tint: shade(b.tint, 0.02) }} />)}
    </g>
  );
});
