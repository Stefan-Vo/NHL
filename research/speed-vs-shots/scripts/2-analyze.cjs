const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'data');
const pool = JSON.parse(fs.readFileSync(path.join(DATA, 'skater-pool.json'), 'utf8'));
const cache = JSON.parse(fs.readFileSync(path.join(DATA, 'edge-raw.json'), 'utf8'));

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => Math.sqrt(mean(a.map((v) => (v - mean(a)) ** 2)));

function pearson(xs, ys) {
  const mx = mean(xs), my = mean(ys);
  let n = 0, dx = 0, dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i] - mx, b = ys[i] - my;
    n += a * b; dx += a * a; dy += b * b;
  }
  return n / Math.sqrt(dx * dy);
}
function rankify(a) {
  const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
  const r = new Array(a.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}
const spearman = (x, y) => pearson(rankify(x), rankify(y));
function gammaln(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += g[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function betainc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = gammaln(a) + gammaln(b) - gammaln(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;
  let f = 1, c = 1, d = 0;
  for (let i = 0; i <= 300; i++) {
    const m = Math.floor(i / 2);
    let num;
    if (i === 0) num = 1;
    else if (i % 2 === 0) num = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else num = -(((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)));
    d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d;
    c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    const cd = c * d; f *= cd;
    if (Math.abs(1 - cd) < 1e-10) break;
  }
  return front * (f - 1);
}
function pValue(r, n) {
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  return betainc((n - 2) / (n - 2 + t * t), (n - 2) / 2, 0.5);
}
function ci95(r, n) {
  const z = 0.5 * Math.log((1 + r) / (1 - r));
  const se = 1 / Math.sqrt(n - 3);
  const lo = z - 1.96 * se, hi = z + 1.96 * se;
  return [Math.tanh(lo), Math.tanh(hi)];
}
function report(label, xs, ys) {
  const n = xs.length;
  const r = pearson(xs, ys);
  const [lo, hi] = ci95(r, n);
  const p = pValue(r, n);
  console.log(
    `${label.padEnd(42)} n=${String(n).padStart(3)}  r=${r >= 0 ? ' ' : ''}${r.toFixed(3)}  95%CI[${lo.toFixed(2)},${hi.toFixed(2)}]  r²=${(r * r).toFixed(3)}  rho=${spearman(xs, ys).toFixed(3)}  p=${p < 0.001 ? '<0.001' : p.toFixed(3)}`
  );
  return r;
}
function partial(xs, ys, zs) {
  const rxy = pearson(xs, ys), rxz = pearson(xs, zs), ryz = pearson(ys, zs);
  return (rxy - rxz * ryz) / Math.sqrt((1 - rxz * rxz) * (1 - ryz * ryz));
}

const byId = new Map(pool.map((p) => [p.playerId, p]));
const data = [];
for (const [id, e] of Object.entries(cache)) {
  const p = byId.get(Number(id));
  if (!p || !e || e.speed == null || p.shots == null || !p.gamesPlayed) continue;
  data.push({
    name: p.skaterFullName, pos: p.positionCode, gp: p.gamesPlayed,
    shots: p.shots, goals: p.goals, points: p.points, toi: p.timeOnIcePerGame ?? null,
    speed: e.speed, bursts: e.bursts, bursts22: e.bursts22, dist: e.dist,
    shotSpeed: e.shotSpeed, ozone: e.ozone,
    shotsPerGP: p.shots / p.gamesPlayed,
  });
}

console.log(`SAMPLE: n=${data.length} skaters (GP>=40, systematic sample across the points distribution)\n`);

const speed = data.map((d) => d.speed);
const shots = data.map((d) => d.shots);
const spg = data.map((d) => d.shotsPerGP);
const gp = data.map((d) => d.gp);

console.log('=== PRIMARY: skating speed vs shots ===');
report('top speed  vs  shots (raw)', speed, shots);
report('top speed  vs  shots per game', speed, spg);

console.log('\n=== CONFOUNDS ===');
report('games played vs shots', gp, shots);
report('top speed vs games played', speed, gp);
console.log(`partial r (speed vs shots | GP) = ${partial(speed, shots, gp).toFixed(3)}`);
if (data.every((d) => d.toi != null)) {
  const toi = data.map((d) => d.toi);
  report('ice time/game vs shots per game', toi, spg);
  report('top speed vs ice time/game', toi, speed);
  console.log(`partial r (speed vs shots/GP | TOI) = ${partial(speed, spg, toi).toFixed(3)}`);
}

console.log('\n=== OTHER EDGE SPEED/EFFORT MEASURES vs shots per game ===');
const withB = data.filter((d) => d.bursts != null);
report('20+ mph bursts vs shots per game', withB.map((d) => d.bursts), withB.map((d) => d.shotsPerGP));
const withD = data.filter((d) => d.dist != null);
report('distance skated vs shots per game', withD.map((d) => d.dist), withD.map((d) => d.shotsPerGP));
const withS = data.filter((d) => d.shotSpeed != null);
report('top SHOT speed vs shots per game', withS.map((d) => d.shotSpeed), withS.map((d) => d.shotsPerGP));
const withO = data.filter((d) => d.ozone != null);
report('offensive zone % vs shots per game', withO.map((d) => d.ozone), withO.map((d) => d.shotsPerGP));

console.log('\n=== BY POSITION (Simpson check) ===');
const groups = { Forwards: ['C', 'L', 'R'], Defence: ['D'] };
for (const [name, codes] of Object.entries(groups)) {
  const sub = data.filter((d) => codes.includes(d.pos));
  if (sub.length < 10) continue;
  report(`${name}: speed vs shots per game`, sub.map((d) => d.speed), sub.map((d) => d.shotsPerGP));
  console.log(
    `   ${name}: n=${sub.length}  mean speed=${mean(sub.map((d) => d.speed)).toFixed(2)} mph  mean shots/gp=${mean(sub.map((d) => d.shotsPerGP)).toFixed(2)}`
  );
}

console.log('\n=== SPEED QUINTILES (is there a non-linear pattern?) ===');
const sorted = [...data].sort((a, b) => a.speed - b.speed);
const q = Math.ceil(sorted.length / 5);
for (let i = 0; i < 5; i++) {
  const chunk = sorted.slice(i * q, (i + 1) * q);
  if (!chunk.length) continue;
  console.log(
    `  Q${i + 1} speed ${chunk[0].speed.toFixed(1)}-${chunk[chunk.length - 1].speed.toFixed(1)} mph  n=${String(chunk.length).padStart(2)}  mean shots/gp=${mean(chunk.map((c) => c.shotsPerGP)).toFixed(2)}  mean shots=${mean(chunk.map((c) => c.shots)).toFixed(0)}`
  );
}

console.log('\n=== DISTRIBUTIONS ===');
console.log(`  speed      mean=${mean(speed).toFixed(2)} sd=${sd(speed).toFixed(2)} range ${Math.min(...speed).toFixed(2)}-${Math.max(...speed).toFixed(2)} mph`);
console.log(`  shots      mean=${mean(shots).toFixed(0)} sd=${sd(shots).toFixed(0)} range ${Math.min(...shots)}-${Math.max(...shots)}`);
console.log(`  shots/game mean=${mean(spg).toFixed(2)} sd=${sd(spg).toFixed(2)} range ${Math.min(...spg).toFixed(2)}-${Math.max(...spg).toFixed(2)}`);
