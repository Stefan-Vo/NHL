'use client';

import { createContext, useContext } from 'react';

// Isometric drawing helpers shared by the campus map and building interiors
// (FacilitiesView.js, BuildingInterior.js). Grid units project to screen
// pixels; z is height in pixels.

export const TW = 30, TH = 17;
export const P = (x, y, z = 0) => [(x - y) * TW, (x + y) * TH - z];
export const pts = (list) => list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');

export const COLORS = {
  top: '#3a4557', left: '#283140', right: '#1c2330',
  topHi: '#4a5870', leftHi: '#334055', rightHi: '#252f40',
  window: 'rgba(147,197,253,0.45)',
};

// Darken or lighten a hex colour by `k` (-1..1).
export function shade(hex, k) {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c) => Math.round(Math.max(0, Math.min(255, k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

// Mix a hex colour toward `to` by `k` (0..1). Non-hex colours pass through.
export function mix(hex, to, k) {
  if (!k || typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
  const ch = (s) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * k));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

// The campus palette (facilities.js PALETTES): a function that recolours a
// hex colour, provided around the campus buildings. Boxes and roofs use it.
export const TintContext = createContext(null);
const useTint = () => useContext(TintContext) ?? ((c) => c);

// A solid box. `color` tints all three faces; otherwise the building palette.
export function Box({ x, y, w, d, h, z0 = 0, hi = false, windows = false, color = null, stroke = null }) {
  const tint = useTint();
  const c = color
    ? { top: tint(shade(color, 0.12)), left: tint(shade(color, -0.2)), right: tint(shade(color, -0.42)) }
    : hi ? { top: tint(COLORS.topHi), left: tint(COLORS.leftHi), right: tint(COLORS.rightHi) } : { top: tint(COLORS.top), left: tint(COLORS.left), right: tint(COLORS.right) };
  const top = [P(x, y, z0 + h), P(x + w, y, z0 + h), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)];
  const left = [P(x, y + d, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)];
  const right = [P(x + w, y, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x + w, y, z0 + h)];
  const rows = [];
  if (windows) for (let z = z0 + 7; z < z0 + h - 4; z += 8) rows.push(z);
  return (
    <g stroke={stroke ?? undefined} strokeWidth={stroke ? 0.6 : undefined}>
      <polygon points={pts(left)} fill={c.left} />
      <polygon points={pts(right)} fill={c.right} />
      <polygon points={pts(top)} fill={c.top} />
      {rows.map((z) => (
        <g key={z} stroke={COLORS.window} strokeWidth="1.6" strokeDasharray="4 3">
          <line x1={P(x + 0.2, y + d, z)[0]} y1={P(x + 0.2, y + d, z)[1]} x2={P(x + w - 0.2, y + d, z)[0]} y2={P(x + w - 0.2, y + d, z)[1]} />
          <line x1={P(x + w, y + 0.2, z)[0]} y1={P(x + w, y + 0.2, z)[1]} x2={P(x + w, y + d - 0.2, z)[0]} y2={P(x + w, y + d - 0.2, z)[1]} />
        </g>
      ))}
    </g>
  );
}

// A flat rectangle on the ground (or at height z).
export function Flat({ x, y, w, d, z = 0, fill, stroke, dash }) {
  return <polygon points={pts([P(x, y, z), P(x + w, y, z), P(x + w, y + d, z), P(x, y + d, z)])} fill={fill} stroke={stroke} strokeDasharray={dash} strokeWidth={stroke ? 1.2 : undefined} />;
}

// A sheet of ice with boards and a red line.
export function Ice({ x, y, w, d, z = 1 }) {
  const [ax, ay] = P(x + w / 2, y, z), [bx, by] = P(x + w / 2, y + d, z);
  return (
    <g>
      <Flat x={x} y={y} w={w} d={d} z={z} fill="#cbd5e1" />
      <Flat x={x + 0.12} y={y + 0.12} w={w - 0.24} d={d - 0.24} z={z} fill="#e8f1fb" />
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#ef4444" strokeWidth="1.4" opacity="0.7" />
    </g>
  );
}

// A wall standing on the edge y = y0 (runs along x) or x = x0 (runs along y).
export function WallX({ x, y, w, h, fill = '#2a3342' }) {
  return <polygon points={pts([P(x, y, 0), P(x + w, y, 0), P(x + w, y, h), P(x, y, h)])} fill={fill} />;
}
export function WallY({ x, y, d, h, fill = '#222a37' }) {
  return <polygon points={pts([P(x, y, 0), P(x, y + d, 0), P(x, y + d, h), P(x, y, h)])} fill={fill} />;
}

// A gable roof on a box footprint, ridge running along x. `color` is the
// roof, `wall` fills the visible gable end.
export function GableRoof({ x, y, w, d, h, rise, color: c0, wall: w0 }) {
  const tint = useTint();
  const color = tint(c0), wall = tint(w0);
  const ridge = y + d / 2;
  return (
    <g>
      <polygon points={pts([P(x, y, h), P(x + w, y, h), P(x + w, ridge, h + rise), P(x, ridge, h + rise)])} fill={shade(color, -0.35)} />
      <polygon points={pts([P(x + w, y, h), P(x + w, y + d, h), P(x + w, ridge, h + rise)])} fill={wall} />
      <polygon points={pts([P(x, ridge, h + rise), P(x + w, ridge, h + rise), P(x + w, y + d, h), P(x, y + d, h)])} fill={color} />
    </g>
  );
}

// A curved (barrel) roof over a box footprint, arching across y, running
// along x: the look of a rink barn.
export function BarrelRoof({ x, y, w, d, h, rise, color: c0, wall: w0, ribs = 0 }) {
  const tint = useTint();
  const color = tint(c0), wall = tint(w0);
  const n = 10;
  const at = (t, xx) => P(xx, y + d * t, h + rise * Math.sin(Math.PI * t));
  const strips = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const lit = 0.18 - Math.abs(t0 + 0.05 - 0.35) * 0.5;
    strips.push(<polygon key={i} points={pts([at(t0, x), at(t1, x), at(t1, x + w), at(t0, x + w)])} fill={shade(color, lit)} />);
  }
  const cap = [];
  for (let i = 0; i <= n; i++) cap.push(at(i / n, x + w));
  const lines = [];
  for (let k = 1; k <= ribs; k++) {
    const xx = x + (w * k) / (ribs + 1);
    const arc = [];
    for (let i = 0; i <= n; i++) arc.push(at(i / n, xx));
    lines.push(<polyline key={k} points={pts(arc)} fill="none" stroke="rgba(15,23,42,0.35)" strokeWidth="1" />);
  }
  return (
    <g>
      {strips}
      {lines}
      <polygon points={pts([P(x + w, y, h), ...cap, P(x + w, y + d, h)])} fill={wall} />
    </g>
  );
}

// Window marks on the two visible faces of a box: 'strip' dashed bands,
// 'grid' dots, 'mullion' vertical glazing bars. `c` is the window colour.
export function Windows({ x, y, w, d, h, z0 = 0, style = 'strip', c = 'rgba(147,197,253,0.45)', every = 8 }) {
  const out = [];
  if (style === 'mullion') {
    for (let i = 1; i < Math.round(w / 0.35); i++) {
      const xx = x + (w * i) / Math.round(w / 0.35);
      out.push(<line key={`a${i}`} x1={P(xx, y + d, z0 + 2)[0]} y1={P(xx, y + d, z0 + 2)[1]} x2={P(xx, y + d, z0 + h - 2)[0]} y2={P(xx, y + d, z0 + h - 2)[1]} stroke={c} strokeWidth="0.9" />);
    }
    for (let i = 1; i < Math.round(d / 0.35); i++) {
      const yy = y + (d * i) / Math.round(d / 0.35);
      out.push(<line key={`b${i}`} x1={P(x + w, yy, z0 + 2)[0]} y1={P(x + w, yy, z0 + 2)[1]} x2={P(x + w, yy, z0 + h - 2)[0]} y2={P(x + w, yy, z0 + h - 2)[1]} stroke={c} strokeWidth="0.9" />);
    }
    return <g pointerEvents="none">{out}</g>;
  }
  for (let z = z0 + 6; z < z0 + h - 3; z += every) {
    if (style === 'grid') {
      for (let i = 0.3; i < w - 0.15; i += 0.4) { const [px, py] = P(x + i, y + d, z); out.push(<rect key={`g${z}-${i}`} x={px - 1.4} y={py - 2} width="2.8" height="3.2" fill={c} />); }
      for (let i = 0.3; i < d - 0.15; i += 0.4) { const [px, py] = P(x + w, y + i, z); out.push(<rect key={`h${z}-${i}`} x={px - 1.4} y={py - 2} width="2.8" height="3.2" fill={c} />); }
    } else {
      out.push(<line key={`l${z}`} x1={P(x + 0.2, y + d, z)[0]} y1={P(x + 0.2, y + d, z)[1]} x2={P(x + w - 0.2, y + d, z)[0]} y2={P(x + w - 0.2, y + d, z)[1]} stroke={c} strokeWidth="1.6" strokeDasharray="4 3" />);
      out.push(<line key={`r${z}`} x1={P(x + w, y + 0.2, z)[0]} y1={P(x + w, y + 0.2, z)[1]} x2={P(x + w, y + d - 0.2, z)[0]} y2={P(x + w, y + d - 0.2, z)[1]} stroke={c} strokeWidth="1.6" strokeDasharray="4 3" />);
    }
  }
  return <g pointerEvents="none">{out}</g>;
}

// A small satellite dish on a roof point.
export function Dish({ x, y, z }) {
  const [cx, cy] = P(x, y, z);
  return (
    <g>
      <line x1={cx} y1={cy} x2={cx} y2={cy - 8} stroke="#94a3b8" strokeWidth="1.5" />
      <ellipse cx={cx - 2} cy={cy - 11} rx="7" ry="4.5" transform={`rotate(-25 ${cx - 2} ${cy - 11})`} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.8" />
    </g>
  );
}
