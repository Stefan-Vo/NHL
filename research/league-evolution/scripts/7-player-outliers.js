// Players who beat, or fall short of, what their underlying numbers imply.
//
// Three questions:
//
//   1. REGRESSION. If a player's goals ran ahead of his shot quality, does he
//      give it back next season? This is the practical version of "is he due
//      to cool off", and it can be measured rather than asserted.
//
//   2. PERSISTENCE. Some players beat their expected goals every single year.
//      That is the opposite of regression, and it separates a real finishing
//      skill from a hot season.
//
//   3. BREAKOUTS. Does anything visible this season predict a player taking a
//      step next season, beyond simply being young?
//
// Sample: the three frozen Edge seasons (2023-24..2025-26), 40+ GP, which is
// the only window where shot-location expected goals exist per player.
//
// Usage: node research/league-evolution/scripts/7-player-outliers.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const SRC = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');
const OUT = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const SEASONS = [20232024, 20242025, 20252026];
const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;

const rows = [];
for (const s of SEASONS) {
  const raw = JSON.parse(fs.readFileSync(path.join(SRC, `season-${s}.json`), 'utf8'));
  for (const r of Array.isArray(raw) ? raw : Object.values(raw)) {
    if (r.gp >= 40 && r.toiMin && Number.isFinite(r.xgLite)) {
      rows.push({ ...r, season: r.season ?? s });
    }
  }
}
const per60 = (t, r) => (r.toiMin ? (t * 60) / r.toiMin : null);
for (const r of rows) {
  r.g60 = per60(r.goals, r);
  r.x60 = per60(r.xgLite, r);
  r.p60 = per60(r.points, r);
  r.s60 = per60(r.shots, r);
  r.edge60 = r.g60 - r.x60;
}

// Season-relative, because the league's goal environment moved across these
// three years. An edge of +0.2 means +0.2 relative to that season's baseline.
const bySeasonMean = new Map();
for (const s of SEASONS) {
  const b = rows.filter((r) => r.season === s);
  if (b.length) bySeasonMean.set(s, S.mean(b.map((r) => r.edge60)));
}
for (const r of rows) r.edgeAdj = r.edge60 - (bySeasonMean.get(r.season) ?? 0);

const byId = new Map();
for (const r of rows) {
  if (!byId.has(r.id)) byId.set(r.id, []);
  byId.get(r.id).push(r);
}
for (const [, l] of byId) l.sort((a, b) => a.season - b.season);

console.log(`${rows.length} player-seasons, ${byId.size} players\n`);

// ---------------------------------------------------------------------------
// 1. Does an over-performing season regress?
// ---------------------------------------------------------------------------
const pairsList = [];
for (const [, l] of byId) {
  for (let i = 0; i + 1 < l.length; i++) {
    if (l[i + 1].season - l[i].season !== 10001) continue;
    pairsList.push({
      name: l[i].name,
      pos: l[i].pos,
      age: l[i].age,
      edgeAdj: l[i].edgeAdj,
      g60: l[i].g60,
      x60: l[i].x60,
      s60: l[i].s60,
      p60: l[i].p60,
      nextG60: l[i + 1].g60,
      nextP60: l[i + 1].p60,
      dG60: l[i + 1].g60 - l[i].g60,
      dP60: l[i + 1].p60 - l[i].p60,
    });
  }
}

console.log('=== 1. Regression to the mean ===\n');
const regr = S.pearson(S.pairs(pairsList, (r) => r.edgeAdj, (r) => r.dG60));
console.log(
  `Finishing edge this season vs CHANGE in goals/60 next season:\n` +
    `  r = ${regr.r.toFixed(3)}  p${S.fmtP(regr.p)}  n=${regr.n}`
);
console.log('\n  edge quintile this season -> mean change in goals/60 next season:');
for (const b of S.bucketProfile(S.pairs(pairsList, (r) => r.edgeAdj, (r) => r.dG60), 5)) {
  console.log(
    `    edge ${S.padL(b.xMin.toFixed(2), 6)} to ${S.padL(b.xMax.toFixed(2), 6)}  n=${S.padL(b.n, 4)}  ` +
      `next-season goals/60 ${b.yMean >= 0 ? '+' : ''}${b.yMean.toFixed(3)}`
  );
}
console.log(
  '\n  Reading: a strongly negative slope means over-performance is mostly temporary.\n' +
    '  It does NOT mean the player got worse — it means the finishing spike was not repeatable.'
);

// How much of the edge is kept? Slope of next edge on current edge.
const keep = S.linreg(
  (() => {
    const out = [];
    for (const [, l] of byId) {
      for (let i = 0; i + 1 < l.length; i++) {
        if (l[i + 1].season - l[i].season !== 10001) continue;
        out.push([l[i].edgeAdj, l[i + 1].edgeAdj]);
      }
    }
    return out;
  })()
);
console.log(
  `\n  Of a season's finishing edge, about ${(keep.slope * 100).toFixed(0)}% carries into the next season ` +
    `(slope ${keep.slope.toFixed(3)}, n=${keep.n}).`
);

// ---------------------------------------------------------------------------
// 2. Persistent outliers
// ---------------------------------------------------------------------------
console.log('\n=== 2. Persistent over- and under-performers (all 3 seasons) ===\n');
const persistent = [];
for (const [, l] of byId) {
  if (l.length < 3) continue;
  const edges = l.map((r) => r.edgeAdj);
  const allPos = edges.every((e) => e > 0);
  const allNeg = edges.every((e) => e < 0);
  if (!allPos && !allNeg) continue;
  persistent.push({
    name: l[0].name,
    pos: l[0].pos,
    mean: S.mean(edges),
    perSeason: edges.map((e) => Number(e.toFixed(2))),
    goals: l.map((r) => r.goals),
    dir: allPos ? 'over' : 'under',
  });
}
const over = persistent.filter((p) => p.dir === 'over').sort((a, b) => b.mean - a.mean);
const under = persistent.filter((p) => p.dir === 'under').sort((a, b) => a.mean - b.mean);
const three = [...byId.values()].filter((l) => l.length === 3).length;
console.log(
  `${persistent.length} of ${three} players with all three seasons were on the same side every year ` +
    `(${over.length} over, ${under.length} under).`
);
console.log(`Chance alone would give about ${(three * 0.25).toFixed(0)}.\n`);

console.log('  Top 12 persistent finishers (goals above expected per 60, season-adjusted):');
for (const p of over.slice(0, 12)) {
  console.log(
    `    ${S.pad(p.name, 24)} ${p.pos}  mean +${p.mean.toFixed(2)}   by season ${p.perSeason.join(' / ')}   goals ${p.goals.join('/')}`
  );
}
console.log('\n  Top 12 persistent under-performers:');
for (const p of under.slice(0, 12)) {
  console.log(
    `    ${S.pad(p.name, 24)} ${p.pos}  mean ${p.mean.toFixed(2)}   by season ${p.perSeason.join(' / ')}   goals ${p.goals.join('/')}`
  );
}

// ---------------------------------------------------------------------------
// 3. What predicts a breakout?
// ---------------------------------------------------------------------------
// Breakout = next-season points/60 at least 25% above this season's, among
// players who were not already elite.
console.log('\n=== 3. Breakout predictors ===\n');
const candidates = pairsList.filter((r) => r.p60 > 0);
const medianP60 = S.median(candidates.map((r) => r.p60));
const pool = candidates.filter((r) => r.p60 < medianP60 * 1.5);
for (const r of pool) r.broke = r.nextP60 >= r.p60 * 1.25 ? 1 : 0;

const brokeN = pool.filter((r) => r.broke).length;
console.log(`${brokeN} of ${pool.length} (${((brokeN / pool.length) * 100).toFixed(0)}%) broke out (+25% points/60).\n`);
console.log('  predictor              breakout rate in bottom / top half     difference');
for (const [name, f] of [
  ['age (younger = top)', (r) => -r.age],
  ['shots/60', (r) => r.s60],
  ['xG-lite/60', (r) => r.x60],
  ['finishing edge', (r) => r.edgeAdj],
  ['points/60 already', (r) => r.p60],
]) {
  const sorted = [...pool].filter((r) => Number.isFinite(f(r))).sort((a, b) => f(a) - f(b));
  const half = Math.floor(sorted.length / 2);
  const lo = sorted.slice(0, half);
  const hi = sorted.slice(half);
  const rateLo = S.mean(lo.map((r) => r.broke));
  const rateHi = S.mean(hi.map((r) => r.broke));
  const w = S.welch(hi.map((r) => r.broke), lo.map((r) => r.broke));
  console.log(
    `  ${S.pad(name, 22)} ${(rateLo * 100).toFixed(0)}%  /  ${(rateHi * 100).toFixed(0)}%` +
      `                    ${((rateHi - rateLo) * 100).toFixed(0)} pts  p${S.fmtP(w.p)}`
  );
}
console.log(
  '\n  A player shooting a lot without the goals to match is the classic buy-low profile;\n' +
    '  this tests whether that actually shows up in the following season.'
);

fs.writeFileSync(
  path.join(OUT, 'player-outliers.json'),
  JSON.stringify({ persistentOver: over, persistentUnder: under, regression: { r: regr.r, n: regr.n, keepSlope: keep.slope } }, null, 1)
);
console.log('\nWrote data/player-outliers.json');
