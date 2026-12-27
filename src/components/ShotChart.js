'use client';

import { useState } from 'react';

// Approximate positions (% of image width/height) for each of NHL Edge's 17
// named shot-location zones, plotted onto public/rinkPNG.png — a half-rink
// view of the offensive zone (net at top, blue line at bottom). Edge doesn't
// expose exact shot x/y coordinates or zone polygon boundaries via the API,
// only a named-zone shot count, so these are a stylized best-effort layout
// rather than a precise geometric mapping. They were tuned by rendering the
// bubbles over the actual rink art and checking nothing lands outside the
// boards — re-check visually if the rink image is ever replaced.
export const SHOT_ZONE_POSITIONS = {
  'Behind the Net': { x: 50, y: 7 },
  Crease: { x: 50, y: 17 },
  'Low Slot': { x: 50, y: 30 },
  'High Slot': { x: 50, y: 45 },
  'L Circle': { x: 26, y: 41 },
  'R Circle': { x: 74, y: 41 },
  'L Net Side': { x: 36, y: 18 },
  'R Net Side': { x: 64, y: 18 },
  'L Corner': { x: 16, y: 16 },
  'R Corner': { x: 84, y: 16 },
  'Outside L': { x: 12, y: 40 },
  'Outside R': { x: 88, y: 40 },
  'L Point': { x: 14, y: 76 },
  'R Point': { x: 86, y: 76 },
  'Center Point': { x: 50, y: 79 },
  'Offensive Neutral Zone': { x: 38, y: 92 },
  'Beyond Red Line': { x: 62, y: 95 },
};

// `valueKey` lets this render either side of the puck: skaters report `shots`
// per zone, goalies report `saves` over the same 17 zones.
export default function ShotChart({ details, caption = true, valueKey = 'shots', valueLabel = 'shots' }) {
  const [hovered, setHovered] = useState(null);
  // Zones with no activity get no bubble at all — drawing one implies the
  // player shot (or saved) from there.
  const zones = (details ?? []).filter((d) => SHOT_ZONE_POSITIONS[d.area] && (d[valueKey] ?? 0) > 0);
  if (!zones.length) return null;

  const maxShots = Math.max(1, ...zones.map((d) => d[valueKey] ?? 0));

  return (
    <div>
      {/* The rink art is white line work on a transparent background, so it
          needs a dark "ice" surface behind it to read at all. */}
      <div className="relative mx-auto aspect-[1448/1086] w-full max-w-sm overflow-hidden rounded-xl bg-gradient-to-b from-[#121b2e] to-[#0b111c] ring-1 ring-inset ring-white/[0.06]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/rinkPNG.png"
          alt="Offensive zone rink diagram"
          className="absolute inset-0 h-full w-full object-contain"
        />

        {zones.map((d) => {
          const pos = SHOT_ZONE_POSITIONS[d.area];
          const intensity = maxShots ? (d[valueKey] ?? 0) / maxShots : 0;
          // Sized as a % of rink width (not fixed px) with aspect-square
          // keeping it circular, so bubbles stay proportional whether the
          // rink renders at 384px in the modal or 232px in a preview card.
          const widthPct = 3.6 + intensity * 7.3;
          return (
            <button
              key={d.area}
              type="button"
              onMouseEnter={() => setHovered(d)}
              onFocus={() => setHovered(d)}
              onMouseLeave={() => setHovered((h) => (h === d ? null : h))}
              onBlur={() => setHovered((h) => (h === d ? null : h))}
              className="absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-red-400/30 transition-transform hover:z-10 hover:scale-125"
              style={{
                left: `${pos.x}%`,
                top: `${pos.y}%`,
                width: `${widthPct}%`,
                backgroundColor: `rgba(239,68,68,${0.25 + intensity * 0.55})`,
              }}
              aria-label={`${d.area}: ${d[valueKey]} ${valueLabel}`}
            />
          );
        })}

        {hovered && SHOT_ZONE_POSITIONS[hovered.area] && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+10px)] whitespace-nowrap rounded-lg border border-white/10 bg-[#0f1117] px-2.5 py-1.5 text-[11px] shadow-xl"
            style={{
              left: `${SHOT_ZONE_POSITIONS[hovered.area].x}%`,
              top: `${SHOT_ZONE_POSITIONS[hovered.area].y}%`,
            }}
          >
            <p className="font-semibold text-white">{hovered.area}</p>
            <p className="text-white/50">
              {hovered[valueKey]} {valueLabel}
              {/* shots -> shotsPercentile, saves -> savesPercentile */}
              {typeof hovered[`${valueKey}Percentile`] === 'number'
                ? ` · top ${Math.max(1, Math.round((1 - hovered[`${valueKey}Percentile`]) * 100))}%`
                : ''}
            </p>
          </div>
        )}
      </div>

      {caption && (
        <p className="mt-3 text-center text-[11px] text-white/30">
          Bubble size = {valueLabel} from that spot this season. Hover a bubble for the exact count.
        </p>
      )}
    </div>
  );
}
