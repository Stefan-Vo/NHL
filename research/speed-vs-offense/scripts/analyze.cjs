// Reproduces every number in the study README, offline, from data/season-*.json.
//   node analyze.cjs
// (harvest.cjs / merge-realtime.cjs are only needed to re-pull from the NHL API.)
const fs = require('fs');
const path = require('path');
const { mean, pearson, spearman, pValue, ci95, partial, ols } = require('./stats.cjs');

const DATA = path.join(__dirname, '..', 'data');
const SEASONS = ['20252026', '20242025', '20232024'];
const PRIMARY = SEASONS[0];

function load(season) {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA, `season-${season}.json`), 'utf8'));
  return raw.map((r) => {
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

const col = (d, k) => d.map((x) => x[k]);
const ok = (d, ...ks) => d.filter((r) => ks.every((k) => r[k] != null && !Number.isNaN(r[k])));
function line(label, xs, ys) {
  const n = xs.length, r = pearson(xs, ys), [lo, hi] = ci95(r, n), p = pValue(r, n);
  console.log(
    `  ${label.padEnd(30)} n=${String(n).padStart(4)}  r=${(r >= 0 ? ' ' : '') + r.toFixed(3)}  R²=${(r * r).toFixed(3)}  CI[${lo.toFixed(2)},${hi.toFixed(2)}]  rho=${spearman(xs, ys).toFixed(2)}  p=${p < 0.001 ? '<0.001' : p.toFixed(3)}`
  );
}

const data = load(PRIMARY);
console.log(`\n===== PRIMARY SEASON ${PRIMARY}: n=${data.length} (F ${data.filter((r) => r.isF).length} / D ${data.filter((r) => !r.isF).length}) =====`);

console.log('\n--- 1. Raw season totals (the uncontrolled approach) ---');
{
  const d = ok(data, 'bursts20', 'shots', 'goals', 'toiMin');
  line('bursts20 vs shots', col(d, 'bursts20'), col(d, 'shots'));
  line('bursts20 vs goals', col(d, 'bursts20'), col(d, 'goals'));
  line('shots vs total ice time', col(d, 'shots'), col(d, 'toiMin'));
  console.log(`  partial r (bursts~shots | ice time) = ${partial(col(d, 'bursts20'), col(d, 'shots'), col(d, 'toiMin')).toFixed(3)}`);
}

console.log('\n--- 2. Rate-adjusted (per 60) correlations ---');
const OFF = [['goals60', 'Goals/60'], ['assists60', 'Assists/60'], ['points60', 'Points/60'],
  ['shots60', 'Shots/60'], ['attempts60', 'Attempts/60'], ['hdShots60', 'HD shots/60'],
  ['hdGoals60', 'HD goals/60'], ['xg60', 'xG-lite/60']];
for (const [sk, lbl] of [['speedMax', 'Top speed'], ['bursts20_60', '20+ bursts/60'], ['distance60', 'Distance/60']]) {
  console.log(`  -- ${lbl} --`);
  for (const [of_, ol] of OFF) {
    const d = ok(data, sk, of_);
    if (d.length > 30) line(ol, col(d, sk), col(d, of_));
  }
}

console.log('\n--- 3. Simpson check: pooled vs within position (vs points/60) ---');
for (const [sk, lbl] of [['speedMax', 'Top speed'], ['bursts20_60', '20+ bursts/60'], ['distance60', 'Distance/60']]) {
  const a = ok(data, sk, 'points60'), f = a.filter((r) => r.isF), dd = a.filter((r) => !r.isF);
  console.log(
    `  ${lbl.padEnd(15)} pooled ${pearson(col(a, sk), col(a, 'points60')).toFixed(3)}   forwards ${pearson(col(f, sk), col(f, 'points60')).toFixed(3)}   defence ${pearson(col(dd, sk), col(dd, 'points60')).toFixed(3)}`
  );
}

console.log('\n--- 4. Linearity: deciles ---');
for (const [k, lbl] of [['speedMax', 'top speed'], ['bursts20_60', '20+ bursts/60']]) {
  const d = ok(data, k, 'points60');
  const s = [...d].sort((a, b) => a[k] - b[k]);
  const size = Math.ceil(s.length / 10);
  console.log(`  ${lbl}:`);
  for (let i = 0; i < 10; i++) {
    const c = s.slice(i * size, (i + 1) * size);
    if (!c.length) continue;
    console.log(`    D${String(i + 1).padStart(2)} ${c[0][k].toFixed(1)}-${c[c.length - 1][k].toFixed(1)}  n=${String(c.length).padStart(3)}  points/60=${mean(col(c, 'points60')).toFixed(2)}`);
  }
}
{
  const d = ok(data, 'speedMax', 'points60');
  const sp = col(d, 'speedMax'), m = mean(sp);
  const lin = ols(col(d, 'points60'), [sp]);
  const quad = ols(col(d, 'points60'), [sp, sp.map((v) => (v - m) ** 2)]);
  console.log(`  quadratic test: linear R²=${lin.r2.toFixed(4)} vs +quad R²=${quad.r2.toFixed(4)} (quad p=${quad.pvals[2].toFixed(3)})`);
}

console.log('\n--- 5. Multiple regression: points/60 ~ skating + controls ---');
for (const [lbl, filt] of [['POOLED', () => true], ['FORWARDS', (r) => r.isF], ['DEFENCE', (r) => !r.isF]]) {
  const d = ok(data.filter(filt), 'points60', 'speedMax', 'bursts20_60', 'distance60', 'toiPerGame', 'age', 'shootingPct', 'ppShare');
  const preds = [col(d, 'speedMax'), col(d, 'bursts20_60'), col(d, 'distance60'),
    col(d, 'toiPerGame'), col(d, 'age'), col(d, 'shootingPct'), col(d, 'ppShare')];
  const names = ['top speed', '20+ bursts/60', 'distance/60', 'TOI/game', 'age', 'shooting%', 'PP share'];
  if (lbl === 'POOLED') { preds.push(d.map((r) => (r.isF ? 1 : 0))); names.push('is forward'); }
  const fit = ols(col(d, 'points60'), preds);
  const ctrlPreds = preds.slice(3);
  const ctrl = ols(col(d, 'points60'), ctrlPreds);
  console.log(`  ${lbl} n=${fit.n} R²=${fit.r2.toFixed(3)} adjR²=${fit.adjR2.toFixed(3)} | controls-only R²=${ctrl.r2.toFixed(3)} → skating adds ${(fit.r2 - ctrl.r2).toFixed(3)}`);
  fit.beta.forEach((b, i) => {
    if (i === 0) return;
    const p = fit.pvals[i];
    console.log(`     ${names[i - 1].padEnd(14)} beta=${(b >= 0 ? ' ' : '') + b.toFixed(3)}  p=${p < 0.001 ? '<0.001' : p.toFixed(3)}${p < 0.05 ? ' *' : ''}`);
  });
}

console.log('\n--- 6. Multi-season replication (r with points/60) ---');
console.log('  season     grp    n    topSpeed  bursts/60  distance/60');
let totalRows = 0;
for (const s of SEASONS) {
  let d;
  try { d = load(s); } catch { continue; }
  totalRows += d.length;
  for (const [lbl, f] of [['FWD', (r) => r.isF], ['DEF', (r) => !r.isF]]) {
    const g = ok(d.filter(f), 'speedMax', 'bursts20_60', 'distance60', 'points60');
    const fmt = (k) => {
      const r = pearson(col(g, k), col(g, 'points60'));
      return ((r >= 0 ? ' ' : '') + r.toFixed(3)) + (pValue(r, g.length) < 0.05 ? '*' : ' ');
    };
    console.log(`  ${s}  ${lbl}  ${String(g.length).padStart(4)}    ${fmt('speedMax')}    ${fmt('bursts20_60')}     ${fmt('distance60')}`);
  }
}
console.log(`  total player-seasons: ${totalRows}`);

console.log('\n--- 7. Exemplars & exceptions ---');
{
  const d = ok(data, 'speedMax', 'points60').filter((r) => r.toiMin > 500);
  const fit = ols(col(d, 'points60'), [col(d, 'speedMax')]);
  const w = d.map((r, i) => ({ ...r, res: fit.residuals[i] }));
  const show = (t, arr) => { console.log(`  ${t}`); arr.forEach((r) => console.log(`    ${r.name.padEnd(22)} ${r.pos}  ${r.speedMax.toFixed(1)} mph  points/60=${r.points60.toFixed(2)}`)); };
  show('fast AND productive:', [...w].filter((r) => r.speedMax > 23).sort((a, b) => b.points60 - a.points60).slice(0, 5));
  show('slow BUT productive (exceptions):', [...w].filter((r) => r.speedMax < 22.5).sort((a, b) => b.res - a.res).slice(0, 6));
  show('fast BUT unproductive (exceptions):', [...w].filter((r) => r.speedMax > 22.8).sort((a, b) => a.res - b.res).slice(0, 5));
}
