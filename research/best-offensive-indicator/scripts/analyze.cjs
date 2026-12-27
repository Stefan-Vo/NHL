// What is the best indicator of offensive success?
//
// The useful version of that question is predictive, not descriptive: which
// metric measured this season best forecasts production NEXT season? A metric
// that correlates with same-season points may just be a restatement of them
// (shots -> goals -> points is nearly circular). So this uses year-over-year
// pairs: metrics in season N vs points/60 in season N+1.
const fs = require('fs');
const path = require('path');
const { mean, pearson, spearman, pValue, ols } = require('./stats.cjs');

const DATA = path.join(__dirname, '..', '..', 'speed-vs-offense', 'data');
const OUT = path.join(__dirname, '..', 'data');
const TRANSITIONS = [
  ['20232024', '20242025'],
  ['20242025', '20252026'],
];

function load(season) {
  return JSON.parse(fs.readFileSync(path.join(DATA, `season-${season}.json`), 'utf8')).map((r) => {
    const per60 = (v) => (v == null ? null : (v / r.toiMin) * 60);
    return {
      ...r,
      isF: r.pos !== 'D',
      goals60: per60(r.goals), assists60: per60(r.assists), points60: per60(r.points),
      shots60: per60(r.shots), attempts60: per60(r.attempts),
      hdShots60: per60(r.hdShots), hdGoals60: per60(r.hdGoals), xg60: per60(r.xgLite),
      bursts20_60: per60(r.bursts20), distance60: per60(r.distance),
      ppShare: r.points > 0 ? (r.ppPoints ?? 0) / r.points : 0,
    };
  });
}

// Build year-over-year pairs: same player, consecutive seasons, qualified in both.
const pairs = [];
for (const [from, to] of TRANSITIONS) {
  const a = new Map(load(from).map((r) => [r.id, r]));
  for (const nxt of load(to)) {
    const prev = a.get(nxt.id);
    if (prev) pairs.push({ prev, next: nxt, transition: `${from.slice(2, 4)}-${from.slice(6)} → ${to.slice(2, 4)}-${to.slice(6)}` });
  }
}

console.log(`=== ${pairs.length} year-over-year player pairs (qualified in both seasons) ===`);
console.log(`   forwards ${pairs.filter((p) => p.prev.isF).length} · defence ${pairs.filter((p) => !p.prev.isF).length}\n`);

const METRICS = [
  ['points60', 'Points/60'],
  ['goals60', 'Goals/60'],
  ['assists60', 'Assists/60'],
  ['xg60', 'xG-lite/60'],
  ['shots60', 'Shots/60'],
  ['attempts60', 'Shot attempts/60'],
  ['hdShots60', 'High-danger shots/60'],
  ['hdGoals60', 'High-danger goals/60'],
  ['shootingPct', 'Shooting %'],
  ['ozone', 'Offensive zone time %'],
  ['toiPerGame', 'Ice time per game'],
  ['ppShare', 'PP point share'],
  ['bursts20_60', '20+ mph bursts/60'],
  ['distance60', 'Distance/60'],
  ['speedMax', 'Top skating speed'],
];

const ok = (rows, ...ks) => rows.filter((p) => ks.every(([obj, k]) => p[obj][k] != null && !Number.isNaN(p[obj][k])));

function corr(rows, fromKey, toKey) {
  const d = rows.filter(
    (p) => p.prev[fromKey] != null && !Number.isNaN(p.prev[fromKey]) && p.next[toKey] != null && !Number.isNaN(p.next[toKey])
  );
  const x = d.map((p) => p.prev[fromKey]);
  const y = d.map((p) => p.next[toKey]);
  return { r: pearson(x, y), rho: spearman(x, y), n: d.length, p: pValue(pearson(x, y), d.length) };
}
function sameSeason(rows, key, target) {
  const d = rows.filter((p) => p.prev[key] != null && p.prev[target] != null);
  return pearson(d.map((p) => p.prev[key]), d.map((p) => p.prev[target]));
}

const results = METRICS.map(([key, label]) => {
  const stability = corr(pairs, key, key);          // does it repeat?
  const predPoints = corr(pairs, key, 'points60');  // does it predict next-year points?
  const predGoals = corr(pairs, key, 'goals60');
  const same = sameSeason(pairs, key, 'points60');  // descriptive, same season
  return { key, label, stability: stability.r, predPoints: predPoints.r, predGoals: predGoals.r, same, n: predPoints.n, p: predPoints.p };
});

console.log('RANKED BY PREDICTIVE POWER (season N metric -> season N+1 points/60)');
console.log('  metric                        same-season   stability   PREDICTS next pts/60   predicts next goals/60');
for (const r of [...results].sort((a, b) => Math.abs(b.predPoints) - Math.abs(a.predPoints))) {
  console.log(
    `  ${r.label.padEnd(26)} ${r.same.toFixed(3).padStart(9)}    ${r.stability.toFixed(3).padStart(7)}       ${((r.predPoints >= 0 ? ' ' : '') + r.predPoints.toFixed(3)).padStart(8)}${r.p < 0.001 ? ' ***' : r.p < 0.05 ? ' *  ' : '    '}          ${((r.predGoals >= 0 ? ' ' : '') + r.predGoals.toFixed(3)).padStart(7)}`
  );
}

console.log('\nSTABILITY RANKING (does the metric repeat year to year?)');
for (const r of [...results].sort((a, b) => b.stability - a.stability)) {
  const gap = r.same - r.predPoints;
  console.log(`  ${r.label.padEnd(26)} r=${r.stability.toFixed(3)}   (same-season minus predictive gap: ${gap >= 0 ? '+' : ''}${gap.toFixed(3)})`);
}

// The classic test: does xG beat actual goals at predicting future goals?
console.log('\nDOES xG BEAT GOALS AT PREDICTING FUTURE GOALS?');
{
  const g = corr(pairs, 'goals60', 'goals60');
  const x = corr(pairs, 'xg60', 'goals60');
  const s = corr(pairs, 'shots60', 'goals60');
  const hd = corr(pairs, 'hdShots60', 'goals60');
  console.log(`  goals/60      -> next goals/60   r=${g.r.toFixed(3)}  (n=${g.n})`);
  console.log(`  xG-lite/60    -> next goals/60   r=${x.r.toFixed(3)}`);
  console.log(`  shots/60      -> next goals/60   r=${s.r.toFixed(3)}`);
  console.log(`  HD shots/60   -> next goals/60   r=${hd.r.toFixed(3)}`);
  const sh = corr(pairs, 'shootingPct', 'goals60');
  const shStab = corr(pairs, 'shootingPct', 'shootingPct');
  console.log(`  shooting %    -> next goals/60   r=${sh.r.toFixed(3)}   (and shooting% repeats at only r=${shStab.r.toFixed(3)})`);
}

// Best combination
console.log('\nREGRESSION: predicting next-season points/60');
{
  const keys = ['points60', 'xg60', 'shots60', 'hdShots60', 'shootingPct', 'toiPerGame', 'ppShare', 'ozone'];
  const d = pairs.filter((p) => keys.every((k) => p.prev[k] != null) && p.next.points60 != null);
  const fit = ols(d.map((p) => p.next.points60), keys.map((k) => d.map((p) => p.prev[k])));
  console.log(`  n=${fit.n}  R²=${fit.r2.toFixed(3)}  adjR²=${fit.adjR2.toFixed(3)}`);
  fit.beta.forEach((b, i) => {
    if (i === 0) return;
    const p = fit.pvals[i];
    console.log(`    ${keys[i - 1].padEnd(14)} beta=${(b >= 0 ? ' ' : '') + b.toFixed(3)}  p=${p < 0.001 ? '<0.001' : p.toFixed(3)}${p < 0.05 ? ' *' : ''}`);
  });

  // how good is points/60 alone vs the best pair?
  const solo = ols(d.map((p) => p.next.points60), [d.map((p) => p.prev.points60)]);
  const pair2 = ols(d.map((p) => p.next.points60), [d.map((p) => p.prev.points60), d.map((p) => p.prev.xg60)]);
  const trio = ols(d.map((p) => p.next.points60), [d.map((p) => p.prev.points60), d.map((p) => p.prev.xg60), d.map((p) => p.prev.toiPerGame)]);
  console.log(`  points/60 alone                R²=${solo.r2.toFixed(3)}`);
  console.log(`  + xG-lite/60                   R²=${pair2.r2.toFixed(3)}`);
  console.log(`  + ice time/game                R²=${trio.r2.toFixed(3)}`);
}

// By position
console.log('\nBY POSITION (predicting next-season points/60)');
for (const [label, filt] of [['Forwards', (p) => p.prev.isF], ['Defence', (p) => !p.prev.isF]]) {
  const sub = pairs.filter(filt);
  const top = METRICS.map(([k, l]) => ({ l, r: corr(sub, k, 'points60').r }))
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
    .slice(0, 5);
  console.log(`  ${label} (n=${sub.length}): ` + top.map((t) => `${t.l} ${t.r.toFixed(2)}`).join(' | '));
}

fs.writeFileSync(path.join(OUT, 'indicator-pairs.json'), JSON.stringify(
  pairs.map((p) => ({
    id: p.prev.id, name: p.prev.name, pos: p.prev.pos, team: p.next.team, transition: p.transition,
    prev: Object.fromEntries(METRICS.map(([k]) => [k, p.prev[k]])),
    nextPoints60: p.next.points60, nextGoals60: p.next.goals60,
  }))
));
console.log(`\nwrote indicator-pairs.json (${pairs.length} pairs)`);
