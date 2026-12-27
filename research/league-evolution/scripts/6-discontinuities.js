// Scorekeeping-change detector.
//
// Player behaviour moves slowly. League-wide rates drift a few percent a year.
// So when a league-wide rate jumps 50% between two consecutive seasons, the
// most likely explanation is not that 700 players changed how they play — it is
// that somebody changed what gets written down.
//
// This matters for the app, not just for the research: /leaderboards now has a
// season picker, so a user can rank giveaways in 2023-24 and again in 2024-25
// and read the difference as a fact about hockey. If the definition changed
// underneath, that comparison is meaningless and nothing in the UI says so.
//
// Method: for every metric, take the league mean per 60 in each season, then
// look at consecutive-season log changes. Flag any jump more than 3 robust
// standard deviations (median absolute deviation) from that metric's own
// typical year-to-year movement. Using the metric's own history as the
// yardstick avoids assuming what "big" means for hits versus takeaways.
//
// Usage: node research/league-evolution/scripts/6-discontinuities.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const DATA = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const realtime = JSON.parse(fs.readFileSync(path.join(DATA, 'realtime.json'), 'utf8'));
const skaters = JSON.parse(fs.readFileSync(path.join(DATA, 'skaters.json'), 'utf8'));

const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;
const per60 = (total, r) =>
  Number.isFinite(total) && r.toi && r.gp ? (total * 3600) / (r.toi * r.gp) : null;

// Metrics to scan, each as league mean per 60 among qualified skaters.
const METRICS = [
  ['hits/60', realtime, (r) => per60(r.hits, r)],
  ['blocks/60', realtime, (r) => per60(r.blocks, r)],
  ['takeaways/60', realtime, (r) => per60(r.takeaways, r)],
  ['giveaways/60', realtime, (r) => per60(r.giveaways, r)],
  ['missed shots/60', realtime, (r) => per60(r.missed, r)],
  ['shots/60', skaters, (r) => (r.toi && r.gp ? (r.shots * 3600) / (r.toi * r.gp) : null)],
  ['points/60', skaters, (r) => (r.toi && r.gp ? (r.p * 3600) / (r.toi * r.gp) : null)],
  ['PIM/60', skaters, (r) => (r.toi && r.gp ? (r.pim * 3600) / (r.toi * r.gp) : null)],
];

function seriesFor(rows, f) {
  const by = new Map();
  for (const r of rows) {
    if (!r.toi || r.gp < 20) continue;
    const v = f(r);
    if (!Number.isFinite(v)) continue;
    if (!by.has(r.season)) by.set(r.season, []);
    by.get(r.season).push(v);
  }
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, vals]) => ({ season, value: S.mean(vals), n: vals.length }));
}

// Median absolute deviation, scaled to be comparable to a standard deviation
// for normal data. Robust because the outlier we're hunting would otherwise
// inflate the very threshold meant to catch it.
function madSigma(xs) {
  const med = S.median(xs);
  const dev = xs.map((x) => Math.abs(x - med));
  return 1.4826 * S.median(dev);
}

console.log('=== Scanning for scorekeeping discontinuities ===\n');
const flags = [];

for (const [name, rows, f] of METRICS) {
  const series = seriesFor(rows, f);
  if (series.length < 6) continue;

  const changes = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1];
    const cur = series[i];
    changes.push({
      from: prev.season,
      to: cur.season,
      pct: (cur.value / prev.value - 1) * 100,
      logChange: Math.log(cur.value / prev.value),
      before: prev.value,
      after: cur.value,
    });
  }

  const logs = changes.map((c) => c.logChange);
  const sigma = madSigma(logs);
  const med = S.median(logs);
  const typical = (Math.exp(sigma) - 1) * 100;

  console.log(
    `${S.pad(name, 17)} typical year-over-year move: +/-${typical.toFixed(1)}%  (${series.length} seasons)`
  );

  for (const c of changes) {
    const z = sigma ? (c.logChange - med) / sigma : 0;
    if (Math.abs(z) >= 3) {
      flags.push({ metric: name, ...c, z });
      console.log(
        `   FLAG  ${label(c.from)} -> ${label(c.to)}  ` +
          `${c.pct >= 0 ? '+' : ''}${c.pct.toFixed(1)}%  (${c.before.toFixed(2)} -> ${c.after.toFixed(2)})  ` +
          `${Math.abs(z).toFixed(1)} sigma`
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Corroboration: a real behaviour change moves everyone a bit. A definition
// change moves a GROUP, and usually reshuffles who leads the category. Check
// the position split and the leader profile either side of each flag.
// ---------------------------------------------------------------------------
console.log('\n=== Corroborating the flags ===');

for (const flag of flags) {
  const src = flag.metric.includes('shots/60') || flag.metric.includes('points') || flag.metric.includes('PIM')
    ? skaters
    : realtime;
  const f = METRICS.find((m) => m[0] === flag.metric)[2];

  console.log(`\n${flag.metric}: ${label(flag.from)} -> ${label(flag.to)}`);
  console.log('  position     before    after    change');
  for (const pos of ['C', 'L', 'R', 'D']) {
    const g = (season) => {
      const v = src
        .filter((r) => r.season === season && r.pos === pos && r.toi && r.gp >= 20)
        .map(f)
        .filter(Number.isFinite);
      return v.length ? S.mean(v) : null;
    };
    const a = g(flag.from);
    const b = g(flag.to);
    if (a == null || b == null) continue;
    console.log(
      `  ${S.pad(pos, 10)}  ${S.padL(a.toFixed(2), 6)}   ${S.padL(b.toFixed(2), 6)}   ` +
        `${S.padL(((b / a - 1) * 100).toFixed(0) + '%', 6)}`
    );
  }

  // Did the same players stay on top? A definition change tends to hand the
  // category to a different position group entirely.
  const leaders = (season) => {
    const rows = src
      .filter((r) => r.season === season && r.toi && r.gp >= 40)
      .map((r) => ({ pos: r.pos, v: f(r) }))
      .filter((r) => Number.isFinite(r.v))
      .sort((a, b) => b.v - a.v)
      .slice(0, 30);
    const d = rows.filter((r) => r.pos === 'D').length;
    return `${d}/30 defencemen`;
  };
  console.log(`  top 30 before: ${leaders(flag.from)}   after: ${leaders(flag.to)}`);
}

fs.writeFileSync(path.join(DATA, 'discontinuities.json'), JSON.stringify(flags, null, 1));
console.log(`\n${flags.length} flagged. Wrote data/discontinuities.json`);
