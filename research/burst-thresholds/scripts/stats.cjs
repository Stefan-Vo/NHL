// Shared statistics helpers: correlation, significance, OLS multiple regression.
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
};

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
  for (let i = 0; i <= 400; i++) {
    const m = Math.floor(i / 2);
    let num;
    if (i === 0) num = 1;
    else if (i % 2 === 0) num = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else num = -(((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)));
    d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d;
    c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    const cd = c * d; f *= cd;
    if (Math.abs(1 - cd) < 1e-11) break;
  }
  return front * (f - 1);
}
// two-tailed p for a t statistic with df degrees of freedom
const tp = (t, df) => betainc(df / (df + t * t), df / 2, 0.5);
const pValue = (r, n) => tp(Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r)), n - 2);

function ci95(r, n) {
  const z = 0.5 * Math.log((1 + r) / (1 - r));
  const se = 1 / Math.sqrt(n - 3);
  return [Math.tanh(z - 1.96 * se), Math.tanh(z + 1.96 * se)];
}

function partial(xs, ys, zs) {
  const rxy = pearson(xs, ys), rxz = pearson(xs, zs), ryz = pearson(ys, zs);
  return (rxy - rxz * ryz) / Math.sqrt((1 - rxz * rxz) * (1 - ryz * ryz));
}

// OLS via normal equations. Predictors are standardized so the returned
// coefficients are directly comparable to one another (standardized betas).
function ols(y, predictors) {
  const n = y.length;
  const k = predictors.length;
  const means = predictors.map((p) => mean(p));
  const sds = predictors.map((p) => sd(p));
  const X = [];
  for (let i = 0; i < n; i++) {
    const row = [1];
    for (let j = 0; j < k; j++) row.push((predictors[j][i] - means[j]) / sds[j]);
    X.push(row);
  }
  const my = mean(y), sy = sd(y);
  const Y = y.map((v) => (v - my) / sy);

  const p = k + 1;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const XtY = new Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < p; a++) {
      XtY[a] += X[i][a] * Y[i];
      for (let b = 0; b < p; b++) XtX[a][b] += X[i][a] * X[i][b];
    }
  }
  // Gaussian elimination with partial pivoting
  const M = XtX.map((row, i) => [...row, XtY[i]]);
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const d = M[col][col];
    if (Math.abs(d) < 1e-12) continue;
    for (let c = col; c <= p; c++) M[col][c] /= d;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c <= p; c++) M[r][c] -= f * M[col][c];
    }
  }
  const beta = M.map((row) => row[p]);

  let ssr = 0, sst = 0;
  const fitted = [];
  for (let i = 0; i < n; i++) {
    let yh = 0;
    for (let a = 0; a < p; a++) yh += beta[a] * X[i][a];
    fitted.push(yh);
    ssr += (Y[i] - yh) ** 2;
    sst += Y[i] ** 2;
  }
  const r2 = 1 - ssr / sst;
  const df = n - p;
  const sigma2 = ssr / df;

  // standard errors need (X'X)^-1 diagonal — recompute by inverting XtX
  const A = XtX.map((row) => [...row]);
  const I = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => (i === j ? 1 : 0)));
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    [A[col], A[piv]] = [A[piv], A[col]];
    [I[col], I[piv]] = [I[piv], I[col]];
    const d = A[col][col];
    if (Math.abs(d) < 1e-12) continue;
    for (let c = 0; c < p; c++) { A[col][c] /= d; I[col][c] /= d; }
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const f = A[r][col];
      for (let c = 0; c < p; c++) { A[r][c] -= f * A[col][c]; I[r][c] -= f * I[col][c]; }
    }
  }
  const se = beta.map((_, i) => Math.sqrt(Math.max(0, sigma2 * I[i][i])));
  const tstat = beta.map((b, i) => (se[i] > 0 ? b / se[i] : 0));
  const pvals = tstat.map((t) => tp(Math.abs(t), df));

  return {
    beta, se, tstat, pvals, r2,
    adjR2: 1 - (1 - r2) * ((n - 1) / df),
    n, df, residuals: Y.map((v, i) => v - fitted[i]),
  };
}

module.exports = { mean, sd, pearson, spearman, pValue, ci95, partial, ols, rankify };
