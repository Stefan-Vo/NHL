// Shared statistics helpers for the league-evolution study.
//
// Everything here works on plain arrays of numbers and drops null/NaN pairs,
// because NHL rows carry nulls for stats a season never recorded.
//
// On significance: p-values below come from a t-approximation, which is fine at
// these sample sizes (n in the hundreds to thousands) but should not be trusted
// for n < 15. They answer "is this correlation distinguishable from zero", NOT
// "is this relationship causal" and NOT "is this effect large". With n = 10,000
// a correlation of 0.03 is significant and meaningless; read r and the effect
// size first, p second.

export const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function sd(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

// Keep only pairs where both values are usable numbers.
export function pairs(rows, xf, yf) {
  const out = [];
  for (const r of rows) {
    const x = xf(r);
    const y = yf(r);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
  }
  return out;
}

export function pearson(xy) {
  const n = xy.length;
  if (n < 3) return { r: null, n, p: null };
  const xs = xy.map((d) => d[0]);
  const ys = xy.map((d) => d[1]);
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const r = dx && dy ? num / Math.sqrt(dx * dy) : null;
  return { r, n, p: r == null ? null : pValue(r, n) };
}

// Two-sided p for a correlation, via the t distribution.
export function pValue(r, n) {
  if (n < 3 || Math.abs(r) >= 1) return 0;
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  return 2 * (1 - studentCdf(t, n - 2));
}

// Student's t CDF via the regularised incomplete beta function.
function studentCdf(t, df) {
  const x = df / (df + t * t);
  return 1 - 0.5 * incBeta(x, df / 2, 0.5);
}

function incBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = lgamma(a) + lgamma(b) - lgamma(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;
  // Lentz's algorithm for the continued fraction.
  let f = 1;
  let c = 1;
  let d = 0;
  for (let i = 0; i <= 300; i++) {
    const m = Math.floor(i / 2);
    let numerator;
    if (i === 0) numerator = 1;
    else if (i % 2 === 0) numerator = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else numerator = (-((a + m) * (a + b + m)) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + numerator * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    c = 1 + numerator / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    const cd = c * d;
    f *= cd;
    if (Math.abs(1 - cd) < 1e-10) break;
  }
  const res = front * (f - 1);
  return x < (a + 1) / (a + b + 2) ? res : 1 - incBeta(1 - x, b, a);
}

function lgamma(z) {
  const g = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < g.length; i++) x += g[i] / (z + i + 1);
  const t = z + g.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Spearman rank correlation — catches monotone relationships that aren't linear.
// Comparing it against Pearson is how curvature shows up: rho >> |r| means the
// relationship is real but bent.
export function spearman(xy) {
  const rank = (vals) => {
    const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const out = new Array(vals.length);
    let i = 0;
    while (i < idx.length) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) out[idx[k][1]] = avg;
      i = j + 1;
    }
    return out;
  };
  const rx = rank(xy.map((d) => d[0]));
  const ry = rank(xy.map((d) => d[1]));
  return pearson(rx.map((v, i) => [v, ry[i]]));
}

// Ordinary least squares on one predictor.
export function linreg(xy) {
  const n = xy.length;
  const xs = xy.map((d) => d[0]);
  const ys = xy.map((d) => d[1]);
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const pred = xs.map((x) => intercept + slope * x);
  const ssRes = ys.reduce((a, y, i) => a + (y - pred[i]) ** 2, 0);
  const ssTot = ys.reduce((a, y) => a + (y - my) ** 2, 0);
  return { slope, intercept, r2: ssTot ? 1 - ssRes / ssTot : 0, n };
}

// Multiple regression by normal equations with Gaussian elimination. Small k
// only; no regularisation, so collinear predictors will misbehave loudly.
export function multireg(rows, xfs, yf) {
  const X = [];
  const y = [];
  for (const r of rows) {
    const xv = xfs.map((f) => f(r));
    const yv = yf(r);
    if (xv.every(Number.isFinite) && Number.isFinite(yv)) {
      X.push([1, ...xv]);
      y.push(yv);
    }
  }
  const k = xfs.length + 1;
  const A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) A[a][b] += X[i][a] * X[i][b];
      A[a][k] += X[i][a] * y[i];
    }
  }
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    [A[col], A[piv]] = [A[piv], A[col]];
    if (Math.abs(A[col][col]) < 1e-12) continue;
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      for (let c = col; c <= k; c++) A[r][c] -= f * A[col][c];
    }
  }
  const beta = A.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[k] / row[i]));
  const my = mean(y);
  const pred = X.map((xi) => xi.reduce((a, v, i) => a + v * beta[i], 0));
  const ssRes = y.reduce((a, v, i) => a + (v - pred[i]) ** 2, 0);
  const ssTot = y.reduce((a, v) => a + (v - my) ** 2, 0);
  const r2 = ssTot ? 1 - ssRes / ssTot : 0;
  const n = y.length;
  const adjR2 = n - k - 1 > 0 ? 1 - ((1 - r2) * (n - 1)) / (n - k - 1) : r2;
  return { beta, r2, adjR2, n };
}

// Welch's t-test — unequal variances, which is the safe default when comparing
// two groups of players that differ in size.
export function welch(a, b) {
  const ma = mean(a);
  const mb = mean(b);
  const va = sd(a) ** 2;
  const vb = sd(b) ** 2;
  const se = Math.sqrt(va / a.length + vb / b.length);
  if (!se) return { diff: ma - mb, t: 0, p: 1, df: 0 };
  const t = (ma - mb) / se;
  const df =
    (va / a.length + vb / b.length) ** 2 /
    ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
  const p = 2 * (1 - studentCdf(Math.abs(t), df));
  return { meanA: ma, meanB: mb, diff: ma - mb, t, p, df, nA: a.length, nB: b.length };
}

// Cohen's d — how big the difference is, independent of sample size. Roughly:
// 0.2 small, 0.5 medium, 0.8 large.
export function cohensD(a, b) {
  const na = a.length;
  const nb = b.length;
  const pooled = Math.sqrt(((na - 1) * sd(a) ** 2 + (nb - 1) * sd(b) ** 2) / (na + nb - 2));
  return pooled ? (mean(a) - mean(b)) / pooled : 0;
}

// Bin x into quantile buckets and report mean y per bucket. This is how
// nonlinearity, thresholds and diminishing returns are checked here: a
// monotone-but-flattening bucket profile is diminishing returns, a flat run
// followed by a jump is a threshold.
export function bucketProfile(xy, nBuckets = 5) {
  const sorted = [...xy].sort((a, b) => a[0] - b[0]);
  const size = Math.floor(sorted.length / nBuckets);
  const out = [];
  for (let i = 0; i < nBuckets; i++) {
    const slice = i === nBuckets - 1 ? sorted.slice(i * size) : sorted.slice(i * size, (i + 1) * size);
    if (!slice.length) continue;
    out.push({
      bucket: i + 1,
      n: slice.length,
      xMin: slice[0][0],
      xMax: slice[slice.length - 1][0],
      xMean: mean(slice.map((d) => d[0])),
      yMean: mean(slice.map((d) => d[1])),
    });
  }
  return out;
}

// Does adding a squared term buy anything? Reported as the R² gain over the
// straight line, which is the honest way to state "is this curved".
export function quadraticGain(xy) {
  const lin = linreg(xy);
  const rows = xy.map(([x, y]) => ({ x, y }));
  const quad = multireg(rows, [(r) => r.x, (r) => r.x * r.x], (r) => r.y);
  return { linearR2: lin.r2, quadR2: quad.r2, gain: quad.r2 - lin.r2, n: xy.length };
}

export const fmtP = (p) =>
  p == null ? 'n/a' : p < 1e-4 ? '<0.0001' : p < 0.001 ? p.toExponential(1) : p.toFixed(4);

export const pad = (s, n) => String(s).padEnd(n);
export const padL = (s, n) => String(s).padStart(n);
