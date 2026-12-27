// Player-level league trends, 1995-96 to 2025-26. Every skater with 20+ GP.
//
// The team-level view (script 2) found that modern scoring is entirely an
// efficiency story: shots per game are at a 25-year low while goals sit at a
// 30-year high. This asks what that looks like at the player level, and whether
// the things that separate players have changed.
//
// Everything is rate-adjusted per 60 minutes where possible. Raw season totals
// are not comparable across a 48-game lockout year, a 56-game COVID year and a
// full 82, and time on ice differences swamp everything else in a raw count.
//
// Usage: node research/league-evolution/scripts/3-player-trends.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const DATA = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const skaters = JSON.parse(fs.readFileSync(path.join(DATA, 'skaters.json'), 'utf8'));

const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;
const isD = (p) => p === 'D';

// toi comes back as seconds per game.
const per60 = (total, r) => (r.toi && r.gp ? (total * 3600) / (r.toi * r.gp) : null);

const bySeason = new Map();
for (const r of skaters) {
  if (!bySeason.has(r.season)) bySeason.set(r.season, []);
  bySeason.get(r.season).push(r);
}
const seasons = [...bySeason.keys()].sort();

console.log(`${skaters.length} player-seasons, ${seasons.length} seasons, ${label(seasons[0])} to ${label(seasons.at(-1))}\n`);

// ---------------------------------------------------------------------------
// 1. Is the shot decline a player-level behaviour change, or a roster effect?
// ---------------------------------------------------------------------------
// If individual shot RATES held steady while team shots fell, the cause is
// distribution of ice time. If rates fell too, players really are shooting less.
console.log('=== Shooting behaviour per player ===\n');
console.log('season     n     Sh/60   Sh%      P/60    TOI/gp   attempts blocked-out');

const trend = [];
for (const s of seasons) {
  const rows = bySeason.get(s).filter((r) => r.toi && r.shots != null);
  if (rows.length < 50) continue;
  const shots60 = rows.map((r) => per60(r.shots, r)).filter(Number.isFinite);
  const pts60 = rows.map((r) => per60(r.p, r)).filter(Number.isFinite);
  const shPct = rows.filter((r) => r.shots >= 50 && r.shPct != null).map((r) => r.shPct);
  const toi = rows.map((r) => r.toi / 60);
  const row = {
    season: s,
    n: rows.length,
    shots60: S.mean(shots60),
    shPct: S.mean(shPct),
    pts60: S.mean(pts60),
    toi: S.mean(toi),
  };
  trend.push(row);
  const yr = Number(String(s).slice(0, 4));
  if (yr % 5 === 0 || yr >= 2015) {
    console.log(
      `${label(s)}  ${S.padL(row.n, 4)}   ${row.shots60.toFixed(2)}   ${(row.shPct * 100).toFixed(2)}%   ` +
        `${row.pts60.toFixed(2)}    ${row.toi.toFixed(1)}`
    );
  }
}

const first = trend[0];
const last = trend.at(-1);
const peakShots = [...trend].sort((a, b) => b.shots60 - a.shots60)[0];
console.log(
  `\nShots/60 peaked ${label(peakShots.season)} at ${peakShots.shots60.toFixed(2)}, ` +
    `now ${last.shots60.toFixed(2)} (${(((last.shots60 - peakShots.shots60) / peakShots.shots60) * 100).toFixed(1)}%)`
);
console.log(
  `Shooting% ${(first.shPct * 100).toFixed(2)}% -> ${(last.shPct * 100).toFixed(2)}%, ` +
    `points/60 ${first.pts60.toFixed(2)} -> ${last.pts60.toFixed(2)}`
);

// ---------------------------------------------------------------------------
// 2. Is scoring concentrating in fewer players?
// ---------------------------------------------------------------------------
// Gini on points/60 among qualified skaters. A rising Gini means the gap
// between stars and everyone else is widening.
function gini(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  const total = s.reduce((a, b) => a + b, 0);
  if (!total) return 0;
  let cum = 0;
  for (let i = 0; i < n; i++) cum += (i + 1) * s[i];
  return (2 * cum) / (n * total) - (n + 1) / n;
}

console.log('\n=== Concentration of scoring ===\n');
console.log('season     Gini(P/60)   top10% share   top-50 P/60   median P/60   ratio');
const conc = [];
for (const s of seasons) {
  const rows = bySeason.get(s).filter((r) => r.toi);
  const p60 = rows.map((r) => per60(r.p, r)).filter(Number.isFinite).sort((a, b) => b - a);
  if (p60.length < 100) continue;
  const top10 = p60.slice(0, Math.round(p60.length * 0.1));
  const share = top10.reduce((a, b) => a + b, 0) / p60.reduce((a, b) => a + b, 0);
  const row = {
    season: s,
    gini: gini(p60),
    share,
    top50: S.mean(p60.slice(0, 50)),
    med: S.median(p60),
  };
  conc.push(row);
  const yr = Number(String(s).slice(0, 4));
  if (yr % 5 === 0 || yr >= 2020) {
    console.log(
      `${label(s)}     ${row.gini.toFixed(3)}        ${(row.share * 100).toFixed(1)}%          ` +
        `${row.top50.toFixed(2)}          ${row.med.toFixed(2)}        ${(row.top50 / row.med).toFixed(2)}x`
    );
  }
}
const gTrend = S.linreg(conc.map((r, i) => [i, r.gini]));
const gCorr = S.pearson(conc.map((r) => [r.season, r.gini]));
console.log(
  `\nGini trend over ${conc.length} seasons: slope ${gTrend.slope.toFixed(5)}/season, ` +
    `r=${gCorr.r.toFixed(3)}, p${S.fmtP(gCorr.p)}`
);

// ---------------------------------------------------------------------------
// 3. Are defencemen taking a larger share of offence?
// ---------------------------------------------------------------------------
console.log('\n=== Defence share of offence ===\n');
console.log('season     D share of points   D P/60    F P/60    gap');
const dShare = [];
for (const s of seasons) {
  const rows = bySeason.get(s).filter((r) => r.toi);
  const d = rows.filter((r) => isD(r.pos));
  const f = rows.filter((r) => !isD(r.pos));
  if (d.length < 30 || f.length < 60) continue;
  const dPts = d.reduce((a, r) => a + r.p, 0);
  const fPts = f.reduce((a, r) => a + r.p, 0);
  const d60 = S.mean(d.map((r) => per60(r.p, r)).filter(Number.isFinite));
  const f60 = S.mean(f.map((r) => per60(r.p, r)).filter(Number.isFinite));
  const row = { season: s, share: dPts / (dPts + fPts), d60, f60 };
  dShare.push(row);
  const yr = Number(String(s).slice(0, 4));
  if (yr % 5 === 0 || yr >= 2020) {
    console.log(
      `${label(s)}        ${(row.share * 100).toFixed(1)}%           ${row.d60.toFixed(2)}      ` +
        `${row.f60.toFixed(2)}     ${(row.f60 - row.d60).toFixed(2)}`
    );
  }
}
const dCorr = S.pearson(dShare.map((r) => [r.season, r.share]));
console.log(`\nD share trend: r=${dCorr.r.toFixed(3)}, p${S.fmtP(dCorr.p)}, n=${dCorr.n}`);

// ---------------------------------------------------------------------------
// 4. Has what separates scorers changed?
// ---------------------------------------------------------------------------
// Within each season, regress points/60 on shot volume and finishing. If the
// standardised weight on shooting% is rising relative to shot rate, the league
// is rewarding finishing more than volume — the player-level echo of the team
// finding.
console.log('\n=== What explains scoring, by era (standardised betas) ===\n');
console.log('era          n      shots/60   shooting%   TOI/gp    R^2');

const eras = [
  ['1995-2000', 19951996, 19992000],
  ['2000-2005', 20002001, 20032004],
  ['2005-2010', 20052006, 20092010],
  ['2010-2015', 20102011, 20142015],
  ['2015-2020', 20152016, 20192020],
  ['2020-2026', 20202021, 20252026],
];

// Standardise so coefficients are comparable across eras and units.
function z(rows, f) {
  const vals = rows.map(f);
  const m = S.mean(vals);
  const s = S.sd(vals);
  return (r) => (s ? (f(r) - m) / s : 0);
}

for (const [name, lo, hi] of eras) {
  const rows = skaters
    .filter((r) => r.season >= lo && r.season <= hi && r.toi && r.shots >= 30 && !isD(r.pos))
    .map((r) => ({ ...r, s60: per60(r.shots, r), p60: per60(r.p, r), toiMin: r.toi / 60 }))
    .filter((r) => Number.isFinite(r.s60) && Number.isFinite(r.p60) && r.shPct != null);
  if (rows.length < 200) continue;
  const zs = z(rows, (r) => r.s60);
  const zp = z(rows, (r) => r.shPct);
  const zt = z(rows, (r) => r.toiMin);
  const zy = z(rows, (r) => r.p60);
  const m = S.multireg(rows, [zs, zp, zt], zy);
  console.log(
    `${S.pad(name, 10)}  ${S.padL(m.n, 5)}    ${S.padL(m.beta[1].toFixed(3), 6)}     ` +
      `${S.padL(m.beta[2].toFixed(3), 6)}     ${S.padL(m.beta[3].toFixed(3), 6)}   ${m.r2.toFixed(3)}`
  );
}
console.log('\n(forwards only, 30+ shots; betas are standard deviations of points/60 per SD of input)');

fs.writeFileSync(
  path.join(DATA, 'player-trends.json'),
  JSON.stringify({ trend, concentration: conc, defenceShare: dShare }, null, 1)
);
console.log('\nWrote data/player-trends.json');
