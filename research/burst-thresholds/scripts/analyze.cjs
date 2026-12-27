// Burst thresholds vs offensive production: is frequency/intensity of
// high-speed skating a better indicator than peak speed?
//
// DATA REALITY (verified against the API, not assumed):
//   - burstsOver20 is published for every player  -> frequency is testable
//   - bursts18To20 / bursts20To22 / burstsOver22 exist ONLY in the
//     skater-speed-top-10 report, hard-capped at 10 rows and selected on max
//     speed -> unusable for correlation (n=10, severe range restriction)
//   - 23+/24+ thresholds, shifts-containing-a-burst, and distance-at-speed
//     are not exposed at any level
// So thresholds above 20 are tested via season max speed (a "did they ever
// reach it" indicator), and frequency via bursts per game / per 60.
const fs = require('fs');
const path = require('path');
const { mean, sd, pearson, spearman, pValue, ols } = require('./stats.cjs');

const SEASONS = ['20252026', '20242025', '20232024'];

function load(season) {
  const SEASON_DIR = path.join(__dirname, '..', '..', 'speed-vs-offense', 'data');
  return JSON.parse(fs.readFileSync(path.join(SEASON_DIR, `season-${season}.json`), 'utf8')).map((r) => {
    const per60 = (v) => (v == null ? null : (v / r.toiMin) * 60);
    return {
      ...r,
      isF: r.pos !== 'D',
      points60: per60(r.points), goals60: per60(r.goals), assists60: per60(r.assists),
      shots60: per60(r.shots), hdShots60: per60(r.hdShots), xg60: per60(r.xgLite),
      pointsPerGame: r.points / r.gp,
      burstsPerGame: r.bursts20 / r.gp,
      bursts60: per60(r.bursts20),
      distance60: per60(r.distance),
      ppShare: r.points > 0 ? (r.ppPoints ?? 0) / r.points : 0,
    };
  });
}

const all = SEASONS.flatMap(load);
console.log(`=== ${all.length} player-seasons (${all.filter((r) => r.isF).length} F / ${all.filter((r) => !r.isF).length} D) ===\n`);

const col = (d, k) => d.map((r) => r[k]);
const ok = (d, ...ks) => d.filter((r) => ks.every((k) => r[k] != null && !Number.isNaN(r[k])));

function line(label, d, xk, yk) {
  const rows = ok(d, xk, yk);
  const r = pearson(col(rows, xk), col(rows, yk));
  const p = pValue(r, rows.length);
  console.log(
    `  ${label.padEnd(30)} r=${((r >= 0 ? ' ' : '') + r.toFixed(3))}  R²=${(r * r).toFixed(3)}  rho=${spearman(col(rows, xk), col(rows, yk)).toFixed(2)}  n=${rows.length}  p=${p < 0.001 ? '<0.001' : p.toFixed(3)}`
  );
  return r;
}

// ---------------------------------------------------------------------------
console.log('1. THRESHOLD ANALYSIS — "did the player ever reach X mph?" (from season max speed)');
const THRESHOLDS = [21, 22, 23, 24];
console.log('  threshold   reached / total   pts/60 reached   pts/60 not    diff     Cohen d');
for (const t of THRESHOLDS) {
  const d = ok(all, 'speedMax', 'points60');
  const yes = d.filter((r) => r.speedMax >= t);
  const no = d.filter((r) => r.speedMax < t);
  if (yes.length < 15 || no.length < 15) {
    console.log(`  ${t}+ mph      ${yes.length}/${d.length}   — too few on one side to test`);
    continue;
  }
  const my = mean(col(yes, 'points60')), mn = mean(col(no, 'points60'));
  const pooled = Math.sqrt(((yes.length - 1) * sd(col(yes, 'points60')) ** 2 + (no.length - 1) * sd(col(no, 'points60')) ** 2) / (yes.length + no.length - 2));
  console.log(
    `  ${t}+ mph      ${String(yes.length).padStart(4)}/${d.length}        ${my.toFixed(2).padStart(6)}        ${mn.toFixed(2).padStart(6)}    ${(my - mn >= 0 ? '+' : '') + (my - mn).toFixed(2)}     ${((my - mn) / pooled).toFixed(2)}`
  );
}

console.log('\n   same, within forwards only (removes the position confound):');
for (const t of THRESHOLDS) {
  const d = ok(all.filter((r) => r.isF), 'speedMax', 'points60');
  const yes = d.filter((r) => r.speedMax >= t), no = d.filter((r) => r.speedMax < t);
  if (yes.length < 15 || no.length < 15) { console.log(`  ${t}+ mph      too few`); continue; }
  const my = mean(col(yes, 'points60')), mn = mean(col(no, 'points60'));
  console.log(`  ${t}+ mph      ${String(yes.length).padStart(4)}/${d.length}        ${my.toFixed(2)}        ${mn.toFixed(2)}    ${(my - mn >= 0 ? '+' : '') + (my - mn).toFixed(2)}`);
}

// ---------------------------------------------------------------------------
console.log('\n2. FREQUENCY vs PEAK — head to head against offensive production (pooled)');
const TARGETS = [['points60', 'Points/60'], ['goals60', 'Goals/60'], ['xg60', 'xG-lite/60'], ['hdShots60', 'HD shots/60'], ['pointsPerGame', 'Points per game']];
for (const [tk, tl] of TARGETS) {
  console.log(`  -- vs ${tl} --`);
  line('peak speed (max mph)', all, 'speedMax', tk);
  line('bursts — season total', all, 'bursts20', tk);
  line('bursts per game', all, 'burstsPerGame', tk);
  line('bursts per 60', all, 'bursts60', tk);
}

console.log('\n3. SAME, WITHIN POSITION (pooled results are confounded by position)');
for (const [label, filt] of [['FORWARDS', (r) => r.isF], ['DEFENCE', (r) => !r.isF]]) {
  const sub = all.filter(filt);
  console.log(`  -- ${label} (n=${sub.length}) vs points/60 --`);
  line('peak speed', sub, 'speedMax', 'points60');
  line('bursts per game', sub, 'burstsPerGame', 'points60');
  line('bursts per 60', sub, 'bursts60', 'points60');
  console.log(`  -- ${label} vs xG-lite/60 --`);
  line('peak speed', sub, 'speedMax', 'xg60');
  line('bursts per 60', sub, 'bursts60', 'xg60');
}

// ---------------------------------------------------------------------------
console.log('\n4. DOES FREQUENCY ADD ANYTHING OVER PEAK SPEED? (and vice versa)');
for (const [label, filt] of [['Pooled', () => true], ['Forwards', (r) => r.isF], ['Defence', (r) => !r.isF]]) {
  const d = ok(all.filter(filt), 'points60', 'speedMax', 'bursts60', 'toiPerGame', 'ppShare');
  const peak = ols(col(d, 'points60'), [col(d, 'speedMax')]);
  const freq = ols(col(d, 'points60'), [col(d, 'bursts60')]);
  const both = ols(col(d, 'points60'), [col(d, 'speedMax'), col(d, 'bursts60')]);
  const withCtrl = ols(col(d, 'points60'), [col(d, 'speedMax'), col(d, 'bursts60'), col(d, 'toiPerGame'), col(d, 'ppShare')]);
  const ctrlOnly = ols(col(d, 'points60'), [col(d, 'toiPerGame'), col(d, 'ppShare')]);
  console.log(
    `  ${label.padEnd(9)} peak-only R²=${peak.r2.toFixed(3)} | freq-only R²=${freq.r2.toFixed(3)} | both R²=${both.r2.toFixed(3)} ` +
    `(peak beta=${both.beta[1].toFixed(3)} p=${both.pvals[1].toFixed(3)}, freq beta=${both.beta[2].toFixed(3)} p=${both.pvals[2].toFixed(3)})`
  );
  console.log(`            with TOI+PP controls: R²=${withCtrl.r2.toFixed(3)} vs controls-only ${ctrlOnly.r2.toFixed(3)} → skating adds ${(withCtrl.r2 - ctrlOnly.r2).toFixed(3)}`);
}

// ---------------------------------------------------------------------------
console.log('\n5. PREDICTIVE (season N -> season N+1 points/60)');
const pairs = [];
for (const [from, to] of [['20232024', '20242025'], ['20242025', '20252026']]) {
  const a = new Map(load(from).map((r) => [r.id, r]));
  for (const nxt of load(to)) if (a.has(nxt.id)) pairs.push({ prev: a.get(nxt.id), next: nxt });
}
function pred(label, key) {
  const d = pairs.filter((p) => p.prev[key] != null && p.next.points60 != null);
  const r = pearson(d.map((p) => p.prev[key]), d.map((p) => p.next.points60));
  const stab = pearson(d.map((p) => p.prev[key]), d.map((p) => p.next[key]));
  console.log(`  ${label.padEnd(24)} predicts next pts/60 r=${((r >= 0 ? ' ' : '') + r.toFixed(3))}   repeats r=${stab.toFixed(3)}   n=${d.length}`);
}
pred('peak speed', 'speedMax');
pred('bursts per game', 'burstsPerGame');
pred('bursts per 60', 'bursts60');
pred('distance per 60', 'distance60');

// ---------------------------------------------------------------------------
console.log('\n6. BURST-RATE DECILES (is more always better?)');
{
  const d = ok(all, 'bursts60', 'points60');
  const s = [...d].sort((a, b) => a.bursts60 - b.bursts60);
  const size = Math.ceil(s.length / 10);
  for (let i = 0; i < 10; i++) {
    const c = s.slice(i * size, (i + 1) * size);
    if (!c.length) continue;
    console.log(
      `  D${String(i + 1).padStart(2)}  ${c[0].bursts60.toFixed(1)}-${c[c.length - 1].bursts60.toFixed(1)} /60   n=${String(c.length).padStart(3)}   pts/60=${mean(col(c, 'points60')).toFixed(2)}   %F=${Math.round((c.filter((x) => x.isF).length / c.length) * 100)}%`
    );
  }
}

fs.writeFileSync(path.join(__dirname,'..','data','burst-rows.json'), JSON.stringify(
  all.map((r) => ({
    id: r.id, name: r.name, pos: r.pos, team: r.team, season: r.season, isF: r.isF, gp: r.gp,
    speedMax: +r.speedMax.toFixed(2), bursts20: r.bursts20,
    burstsPerGame: +r.burstsPerGame.toFixed(2), bursts60: +r.bursts60.toFixed(2),
    points60: +r.points60.toFixed(2), goals60: +r.goals60.toFixed(2), xg60: r.xg60 != null ? +r.xg60.toFixed(2) : null,
    hdShots60: r.hdShots60 != null ? +r.hdShots60.toFixed(2) : null, toiPerGame: r.toiPerGame,
  }))
));
console.log(`\nwrote burst-rows.json (${all.length} rows)`);
