'use client';

// A half rink in light ice, the net at the top and the blue line along the
// bottom: the tactics board (TacticsBoard.js) and the power-play and
// penalty-kill editor (SpecialTeamsRink.js) both draw on it. Drawn into a
// `width` x `height` box (any height; everything scales with it).

export function HalfRink({ width = 200, height = 140, label }) {
  const w = width, h = height, k = w / 200;
  const top = h * 0.086, side = h * 0.314, goal = h * 0.157;
  const circles = [[w * 0.26, h * 0.414], [w * 0.74, h * 0.414]];
  return (
    <g pointerEvents="none">
      <rect x="0" y="0" width={w} height={h} fill="#e8f0f8" />
      <path d={`M${16 * k} ${h} V${side} Q${16 * k} ${top} ${48 * k} ${top} H${w - 48 * k} Q${w - 16 * k} ${top} ${w - 16 * k} ${side} V${h}`} fill="#eef4fa" stroke="#9fb3c8" strokeWidth={2 * k} />
      <line x1={16 * k} y1={goal} x2={w - 16 * k} y2={goal} stroke="#ef4444" strokeWidth={1.2 * k} opacity="0.7" />
      <rect x={w / 2 - 10 * k} y={h * 0.071} width={20 * k} height={h * 0.057} rx={2 * k} fill="none" stroke="#ef4444" strokeWidth={1.6 * k} />
      <path d={`M${w / 2 - 14 * k} ${goal} Q${w / 2} ${h * 0.257} ${w / 2 + 14 * k} ${goal}`} fill="rgba(59,130,246,0.22)" stroke="#3b82f6" strokeWidth={k} />
      {circles.map(([cx, cy]) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r={h * 0.157} fill="none" stroke="#ef4444" strokeWidth={k} opacity="0.6" />
          <circle cx={cx} cy={cy} r={2 * k} fill="#ef4444" />
        </g>
      ))}
      <rect x={16 * k} y={h - 6 * k} width={w - 32 * k} height={5 * k} fill="#3b82f6" opacity="0.85" />
      {label && <text x={w / 2} y={h * 0.05} textAnchor="middle" fontSize={6 * k} fontWeight="800" fill="#64748b">{label}</text>}
    </g>
  );
}
