// Aging and finishing, from the three frozen Edge seasons (2023-24 .. 2025-26).
//
// Two questions the leaderboards can't answer:
//
//   1. AGING. Skating is measured directly now, so physical decline and
//      production decline can be separated. Do they fall together, or does a
//      player's output survive his legs?
//
//   2. FINISHING. xG-lite (shot-location expected goals, see
//      research/best-offensive-indicator) gives each player a baseline. Beating
//      it is "finishing". The question is whether beating it one year predicts
//      beating it the next — i.e. whether finishing is a skill or noise.
//
// Both use WITHIN-PLAYER change wherever possible. A cross-sectional age curve
// is contaminated by survivorship: 38-year-olds still in the league are the
// ones who aged well, which flattens the apparent decline. Year-over-year
// change for the same player is immune to that.
//
// Usage: node research/league-evolution/scripts/4-aging-and-finishing.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const SRC = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');
const OUT = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const SEASONS = [20232024, 20242025, 20252026];

const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;

// season-*.json is the joined stats+Edge row; edge-*.json is keyed by player id.
const rows = [];
for (const s of SEASONS) {
  const season = JSON.parse(fs.readFileSync(path.join(SRC, `season-${s}.json`), 'utf8'));
  const arr = Array.isArray(season) ? season : Object.values(season);
  for (const r of arr) rows.push({ ...r, season: r.season ?? s });
}

const per60 = (total, r) => (r.toiMin ? (total * 60) / r.toiMin : null);
const isD = (r) => r.pos === 'D';

console.log(`${rows.length} player-seasons across ${SEASONS.length} seasons\n`);

// ---------------------------------------------------------------------------
// 1. Cross-sectional age profile
// ---------------------------------------------------------------------------
console.log('=== Age profile (cross-sectional — read with care) ===\n');
console.log(' age    n    P/60   Sh/60   bursts20/60   dist/gp   topSpeed');

const ageBuckets = [
  [18, 21],
  [22, 23],
  [24, 25],
  [26, 27],
  [28, 29],
  [30, 31],
  [32, 33],
  [34, 40],
];
const ageProfile = [];
for (const [lo, hi] of ageBuckets) {
  const b = rows.filter((r) => r.age >= lo && r.age <= hi && r.toiMin);
  if (b.length < 20) continue;
  const g = (f) => S.mean(b.map(f).filter(Number.isFinite));
  const row = {
    age: `${lo}-${hi}`,
    n: b.length,
    p60: g((r) => per60(r.points, r)),
    s60: g((r) => per60(r.shots, r)),
    bursts60: g((r) => per60(r.bursts20, r)),
    distGp: g((r) => (r.gp ? r.distance / r.gp : null)),
    speed: g((r) => r.speedMax),
  };
  ageProfile.push(row);
  console.log(
    `${S.padL(row.age, 5)} ${S.padL(row.n, 4)}   ${row.p60.toFixed(2)}   ${row.s60.toFixed(2)}     ` +
      `${S.padL(row.bursts60.toFixed(2), 6)}       ${row.distGp.toFixed(2)}     ${row.speed.toFixed(2)}`
  );
}

// ---------------------------------------------------------------------------
// 2. Within-player year-over-year change, by age
// ---------------------------------------------------------------------------
// This is the honest aging curve. Each pair is the same player one year older.
const byId = new Map();
for (const r of rows) {
  if (!byId.has(r.id)) byId.set(r.id, []);
  byId.get(r.id).push(r);
}

const deltas = [];
for (const [, list] of byId) {
  list.sort((a, b) => a.season - b.season);
  for (let i = 0; i + 1 < list.length; i++) {
    const a = list[i];
    const b = list[i + 1];
    // Consecutive season ids differ by 10001 (20232024 -> 20242025), not 1.
    if (b.season - a.season !== 10001) continue;
    if (!a.toiMin || !b.toiMin || a.gp < 40 || b.gp < 40) continue;
    const d = (f) => {
      const va = f(a);
      const vb = f(b);
      return Number.isFinite(va) && Number.isFinite(vb) && va !== 0 ? (vb - va) / va : null;
    };
    deltas.push({
      id: a.id,
      name: a.name,
      pos: a.pos,
      age: a.age,
      from: a.season,
      dP60: d((r) => per60(r.points, r)),
      dS60: d((r) => per60(r.shots, r)),
      dBursts60: d((r) => per60(r.bursts20, r)),
      dDist: d((r) => (r.gp ? r.distance / r.gp : null)),
      dSpeed: d((r) => r.speedMax),
      dToi: d((r) => r.toiMin / r.gp),
    });
  }
}

// ERA ADJUSTMENT. Raw within-player change still contains the league-wide
// trend: shots per 60 fell league-wide across exactly these three seasons, so
// an unadjusted curve would read that as "players shoot less as they age" at
// every age, including 24. Subtracting the league's mean change for the same
// season-pair leaves change relative to the player's peers — which is what
// aging actually means.
const leagueShift = new Map();
for (const key of ['dP60', 'dS60', 'dBursts60', 'dDist', 'dSpeed']) {
  for (const pair of [...new Set(deltas.map((d) => d.from))]) {
    const vals = deltas.filter((d) => d.from === pair).map((d) => d[key]).filter(Number.isFinite);
    if (vals.length) leagueShift.set(`${key}:${pair}`, S.mean(vals));
  }
}
for (const d of deltas) {
  for (const key of ['dP60', 'dS60', 'dBursts60', 'dDist', 'dSpeed']) {
    const shift = leagueShift.get(`${key}:${d.from}`);
    d[key + 'Adj'] = Number.isFinite(d[key]) && Number.isFinite(shift) ? d[key] - shift : null;
  }
}

console.log('\n=== League-wide change per season-pair (what gets subtracted) ===\n');
for (const pair of [...new Set(deltas.map((d) => d.from))].sort()) {
  const g = (k) => {
    const v = leagueShift.get(`${k}:${pair}`);
    return Number.isFinite(v) ? S.padL((v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%', 7) : '     -';
  };
  console.log(
    `  ${label(pair)} -> next:  P/60 ${g('dP60')}   shots/60 ${g('dS60')}   bursts/60 ${g('dBursts60')}   dist ${g('dDist')}`
  );
}

console.log(`\n=== Within-player change, ERA-ADJUSTED, ${deltas.length} pairs ===\n`);
console.log(' age     n    dP/60     dShots/60   dBursts/60   dDist/gp   dTopSpeed');
const changeByAge = [];
for (const [lo, hi] of ageBuckets) {
  const b = deltas.filter((r) => r.age >= lo && r.age <= hi);
  if (b.length < 15) continue;
  const g = (f) => S.mean(b.map(f).filter(Number.isFinite)) * 100;
  const row = {
    age: `${lo}-${hi}`,
    n: b.length,
    dP60: g((r) => r.dP60Adj),
    dS60: g((r) => r.dS60Adj),
    dBursts: g((r) => r.dBursts60Adj),
    dDist: g((r) => r.dDistAdj),
    dSpeed: g((r) => r.dSpeedAdj),
  };
  changeByAge.push(row);
  const f = (v) => S.padL((v >= 0 ? '+' : '') + v.toFixed(1) + '%', 7);
  console.log(
    `${S.padL(row.age, 5)} ${S.padL(row.n, 4)}  ${f(row.dP60)}    ${f(row.dS60)}     ${f(row.dBursts)}    ` +
      `${f(row.dDist)}   ${f(row.dSpeed)}`
  );
}

// Age vs decline rate, as a correlation over the pairs themselves.
for (const [name, f] of [
  ['points/60', (r) => r.dP60Adj],
  ['bursts/60', (r) => r.dBursts60Adj],
  ['top speed', (r) => r.dSpeedAdj],
  ['distance/gp', (r) => r.dDistAdj],
]) {
  const xy = S.pairs(deltas, (r) => r.age, f);
  const c = S.pearson(xy);
  console.log(
    `  age vs change in ${S.pad(name, 12)} r=${S.padL(c.r.toFixed(3), 6)} p${S.fmtP(c.p)}  n=${c.n}`
  );
}

// ---------------------------------------------------------------------------
// 3. Is finishing a skill?
// ---------------------------------------------------------------------------
// Finishing edge = goals - xGlite, per 60. If it is a skill, a player's edge
// this season correlates with his edge next season. If it is luck, r ~ 0.
console.log('\n=== Finishing: goals above xG-lite ===\n');

const withX = rows.filter((r) => Number.isFinite(r.xgLite) && r.toiMin && r.gp >= 40);
for (const r of withX) r.edge60 = per60(r.goals - r.xgLite, r);

const edgePairs = [];
for (const [, list] of byId) {
  const l = list.filter((r) => Number.isFinite(r.edge60)).sort((a, b) => a.season - b.season);
  for (let i = 0; i + 1 < l.length; i++) edgePairs.push([l[i].edge60, l[i + 1].edge60]);
}
const edgeRep = S.pearson(edgePairs);
console.log(
  `Year-over-year repeatability of finishing edge: r=${edgeRep.r.toFixed(3)} ` +
    `p${S.fmtP(edgeRep.p)}  n=${edgeRep.n}`
);

// Benchmarks, so "is 0.3 high?" has an answer in the same sample.
const rep = (f, minGp = 40) => {
  const out = [];
  for (const [, list] of byId) {
    const l = list.filter((r) => r.toiMin && r.gp >= minGp).sort((a, b) => a.season - b.season);
    for (let i = 0; i + 1 < l.length; i++) {
      const a = f(l[i]);
      const b = f(l[i + 1]);
      if (Number.isFinite(a) && Number.isFinite(b)) out.push([a, b]);
    }
  }
  return S.pearson(out);
};

console.log('\nRepeatability of each metric in the same sample (higher = more skill, less noise):\n');
const repRows = [
  ['points/60', (r) => per60(r.points, r)],
  ['shots/60', (r) => per60(r.shots, r)],
  ['xG-lite/60', (r) => per60(r.xgLite, r)],
  ['shooting %', (r) => r.shootingPct],
  ['finishing edge/60', (r) => r.edge60],
  ['bursts20/60', (r) => per60(r.bursts20, r)],
  ['top speed', (r) => r.speedMax],
  ['distance/gp', (r) => (r.gp ? r.distance / r.gp : null)],
  ['O-zone time %', (r) => r.ozone],
];
const repOut = [];
for (const [name, f] of repRows) {
  const c = rep(f);
  repOut.push({ metric: name, r: c.r, n: c.n, p: c.p });
  console.log(`  ${S.pad(name, 20)} r=${S.padL(c.r.toFixed(3), 6)}  p${S.fmtP(c.p)}  n=${c.n}`);
}

// Does last year's finishing edge predict next year's GOALS, once you know
// their xG? If finishing were a real skill it should add on top of xG.
const addOn = [];
for (const [, list] of byId) {
  const l = list.filter((r) => Number.isFinite(r.edge60)).sort((a, b) => a.season - b.season);
  for (let i = 0; i + 1 < l.length; i++) {
    addOn.push({
      priorEdge: l[i].edge60,
      priorXg: per60(l[i].xgLite, l[i]),
      nextG: per60(l[i + 1].goals, l[i + 1]),
    });
  }
}
const base = S.multireg(addOn, [(r) => r.priorXg], (r) => r.nextG);
const plus = S.multireg(addOn, [(r) => r.priorXg, (r) => r.priorEdge], (r) => r.nextG);
console.log(
  `\nPredicting next season's goals/60 (n=${plus.n}):\n` +
    `  from prior xG-lite/60 alone      R^2 = ${base.r2.toFixed(3)}\n` +
    `  adding prior finishing edge      R^2 = ${plus.r2.toFixed(3)}  (gain ${(plus.r2 - base.r2).toFixed(3)})`
);

fs.writeFileSync(
  path.join(OUT, 'aging-finishing.json'),
  JSON.stringify({ ageProfile, changeByAge, repeatability: repOut, edgeRepeatability: edgeRep }, null, 1)
);
console.log('\nWrote data/aging-finishing.json');
