// Build the NHL Edge snapshot the season simulator rates skating from.
//
// Why a snapshot and not a live fetch: Edge publishes skating data one player
// at a time (edge/skater-detail/{id}/now). Rating every rostered skater live
// would cost ~950 requests per league build against ~55 today, which is the
// exact burst that trips the NHL's 429 limiter (see CLAUDE.md). And Edge only
// serves the current season, so a frozen copy is also the only way to keep one.
//
// Source: the latest season harvested by research/speed-vs-offense (which
// already joins Edge to ice time). To refresh for a new season, re-run that
// study's harvest first, then this script.
//
// Usage: node scripts/build-sim-edge-snapshot.js [seasonId]

import fs from 'node:fs';
import path from 'node:path';

const DATA = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');
const OUT = path.join(process.cwd(), 'src', 'lib', 'sim', 'data', 'edge-snapshot.json');

const available = fs
  .readdirSync(DATA)
  .map((f) => /^season-(\d{8})\.json$/.exec(f)?.[1])
  .filter(Boolean)
  .sort();
const seasonId = process.argv[2] ?? available.at(-1);
if (!seasonId) throw new Error(`No season-*.json harvest found in ${DATA}`);

const raw = JSON.parse(fs.readFileSync(path.join(DATA, `season-${seasonId}.json`), 'utf8'));
const rows = Array.isArray(raw) ? raw : Object.values(raw);

const players = {};
for (const r of rows) {
  // Only what the rating needs, and only rows with ice time to rate against.
  if (!r.toiMin || r.speedMax == null || r.bursts20 == null || r.distance == null) continue;
  players[r.id] = {
    gp: r.gp,
    toiMin: Math.round(r.toiMin * 10) / 10,
    speedMax: r.speedMax,
    bursts20: r.bursts20,
    distance: Math.round(r.distance * 100) / 100,
  };
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ seasonId: Number(seasonId), builtAt: new Date().toISOString(), players }));
console.log(`Wrote ${Object.keys(players).length} skaters from ${seasonId} to ${path.relative(process.cwd(), OUT)}`);
