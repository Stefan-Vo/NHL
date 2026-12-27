// Do player profiles cluster, and do the clusters produce different outcomes?
//
// The app already has a nearest-neighbour "closest comparables" feature. This
// asks the population-level version of the same question: are there recurring
// TYPES of forward, and does knowing a player's type tell you anything about
// his production that his ice time doesn't already?
//
// k-means on standardised Edge + usage features. k-means is sensitive to its
// starting points, so it runs from many random restarts and keeps the best
// solution by within-cluster sum of squares.
//
// Forwards only. Mixing defencemen in produces one giant "defenceman" cluster
// and calls it an insight, which is just rediscovering the position field.
//
// Usage: node research/league-evolution/scripts/8-archetypes.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const SRC = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');
const OUT = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const SEASONS = [20232024, 20242025, 20252026];
const K = 5;
const RESTARTS = 60;

const rows = [];
for (const s of SEASONS) {
  const raw = JSON.parse(fs.readFileSync(path.join(SRC, `season-${s}.json`), 'utf8'));
  for (const r of Array.isArray(raw) ? raw : Object.values(raw)) {
    if (r.pos !== 'D' && r.gp >= 40 && r.toiMin && Number.isFinite(r.bursts20)) {
      rows.push({ ...r, season: r.season ?? s });
    }
  }
}
const per60 = (t, r) => (r.toiMin ? (t * 60) / r.toiMin : null);
for (const r of rows) {
  r.s60 = per60(r.shots, r);
  r.p60 = per60(r.points, r);
  r.g60 = per60(r.goals, r);
  r.bursts60 = per60(r.bursts20, r);
  r.distGp = r.gp ? r.distance / r.gp : null;
  r.toiGp = r.toiMin / r.gp;
  r.hdShare = r.shots ? r.hdShots / r.shots : null;
}

// Features describe HOW a player plays, deliberately excluding points and goals
// so the clusters can then be judged against production as an outcome rather
// than being defined by it.
const FEATURES = [
  ['shots/60', (r) => r.s60],
  ['bursts20/60', (r) => r.bursts60],
  ['distance/gp', (r) => r.distGp],
  ['top speed', (r) => r.speedMax],
  ['O-zone %', (r) => r.ozone],
  ['high-danger share', (r) => r.hdShare],
];

const usable = rows.filter((r) => FEATURES.every(([, f]) => Number.isFinite(f(r))));
console.log(`${usable.length} forward-seasons with a complete profile\n`);

// Standardise so no feature dominates on units alone.
const stats = FEATURES.map(([name, f]) => {
  const vals = usable.map(f);
  return { name, f, mu: S.mean(vals), sd: S.sd(vals) };
});
const X = usable.map((r) => stats.map((s) => (s.f(r) - s.mu) / s.sd));

function kmeans(X, k, seed) {
  let rnd = seed;
  const rand = () => {
    rnd = (rnd * 1103515245 + 12345) & 0x7fffffff;
    return rnd / 0x7fffffff;
  };
  // k-means++ style seeding: spread the initial centres out.
  const centres = [X[Math.floor(rand() * X.length)].slice()];
  while (centres.length < k) {
    const d2 = X.map((x) => Math.min(...centres.map((c) => c.reduce((a, v, i) => a + (v - x[i]) ** 2, 0))));
    const total = d2.reduce((a, b) => a + b, 0);
    let t = rand() * total;
    let idx = 0;
    while (t > 0 && idx < d2.length - 1) t -= d2[idx++];
    centres.push(X[idx].slice());
  }

  let assign = new Array(X.length).fill(0);
  for (let iter = 0; iter < 100; iter++) {
    let moved = false;
    for (let i = 0; i < X.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = centres[c].reduce((a, v, j) => a + (v - X[i][j]) ** 2, 0);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assign[i] !== best) {
        assign[i] = best;
        moved = true;
      }
    }
    for (let c = 0; c < k; c++) {
      const members = X.filter((_, i) => assign[i] === c);
      if (!members.length) continue;
      for (let j = 0; j < centres[c].length; j++) centres[c][j] = S.mean(members.map((m) => m[j]));
    }
    if (!moved) break;
  }
  const wcss = X.reduce((a, x, i) => a + centres[assign[i]].reduce((s, v, j) => s + (v - x[j]) ** 2, 0), 0);
  return { assign, centres, wcss };
}

let best = null;
for (let s = 1; s <= RESTARTS; s++) {
  const r = kmeans(X, K, s * 7919);
  if (!best || r.wcss < best.wcss) best = r;
}

console.log(`=== ${K} forward archetypes (k-means, best of ${RESTARTS} restarts) ===\n`);

const clusters = [];
for (let c = 0; c < K; c++) {
  const members = usable.filter((_, i) => best.assign[i] === c);
  if (!members.length) continue;
  const profile = stats.map((s, j) => ({ name: s.name, z: best.centres[c][j] }));
  clusters.push({
    id: c,
    n: members.length,
    profile,
    p60: S.mean(members.map((r) => r.p60)),
    g60: S.mean(members.map((r) => r.g60)),
    toi: S.mean(members.map((r) => r.toiGp)),
    age: S.mean(members.map((r) => r.age)),
    members,
  });
}
clusters.sort((a, b) => b.p60 - a.p60);

// Name each cluster by its most extreme features rather than inventing labels.
for (const c of clusters) {
  const top = [...c.profile].sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 3);
  const desc = top.map((t) => `${t.z > 0 ? 'high' : 'low'} ${t.name}`).join(', ');
  const names = c.members
    .slice()
    .sort((a, b) => b.p60 - a.p60)
    .slice(0, 4)
    .map((m) => m.name);
  console.log(
    `Cluster ${c.id}  n=${S.padL(c.n, 4)}  P/60 ${c.p60.toFixed(2)}  G/60 ${c.g60.toFixed(2)}  ` +
      `TOI ${c.toi.toFixed(1)}  age ${c.age.toFixed(1)}`
  );
  console.log(`   defined by: ${desc}`);
  console.log(`   profile: ${c.profile.map((p) => `${p.name} ${p.z >= 0 ? '+' : ''}${p.z.toFixed(2)}`).join('  ')}`);
  console.log(`   e.g. ${names.join(', ')}\n`);
}

// ---------------------------------------------------------------------------
// Does the archetype add anything beyond ice time?
// ---------------------------------------------------------------------------
// Ice time is the great confounder in all player analysis: good players get more
// of it, so almost any style metric correlates with production through usage.
// Compare a model with only TOI against one that also knows the cluster.
console.log('=== Does knowing the archetype help, once you know ice time? ===\n');
const modelRows = usable.map((r, i) => ({ ...r, cluster: best.assign[i] }));
const toiOnly = S.multireg(modelRows, [(r) => r.toiGp], (r) => r.p60);
const dummies = [];
for (let c = 1; c < K; c++) dummies.push((r) => (r.cluster === c ? 1 : 0));
const withCluster = S.multireg(modelRows, [(r) => r.toiGp, ...dummies], (r) => r.p60);
console.log(`  points/60 from ice time alone        R^2 = ${toiOnly.r2.toFixed(3)}`);
console.log(`  ice time + archetype                 R^2 = ${withCluster.r2.toFixed(3)}`);
console.log(`  gain from archetype                        ${(withCluster.r2 - toiOnly.r2).toFixed(3)}`);

// How stable is a player's archetype year to year? An archetype that reshuffles
// every season is describing a season, not a player.
const byId = new Map();
modelRows.forEach((r) => {
  if (!byId.has(r.id)) byId.set(r.id, []);
  byId.get(r.id).push(r);
});
let same = 0;
let tot = 0;
for (const [, l] of byId) {
  l.sort((a, b) => a.season - b.season);
  for (let i = 0; i + 1 < l.length; i++) {
    if (l[i + 1].season - l[i].season !== 10001) continue;
    tot++;
    if (l[i].cluster === l[i + 1].cluster) same++;
  }
}
console.log(
  `\n  Archetype stability: ${((same / tot) * 100).toFixed(0)}% of players keep the same archetype ` +
    `the next season (n=${tot}; ${(100 / K).toFixed(0)}% would be chance).`
);

fs.writeFileSync(
  path.join(OUT, 'archetypes.json'),
  JSON.stringify(
    clusters.map((c) => ({
      id: c.id,
      n: c.n,
      p60: c.p60,
      g60: c.g60,
      toi: c.toi,
      age: c.age,
      profile: c.profile,
      examples: c.members.sort((a, b) => b.p60 - a.p60).slice(0, 8).map((m) => m.name),
    })),
    null,
    1
  )
);
console.log('\nWrote data/archetypes.json');
