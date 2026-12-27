// How the goal environment changed, 1980-81 to 2025-26, and WHY.
//
// The headline question: modern scoring is up from the dead-puck trough, but is
// that because teams shoot more, or because shots go in more often? Goals per
// game is the product of shot volume and shooting percentage, so the two can be
// separated exactly rather than argued about:
//
//   G/GP = shots/GP x shooting%
//
// Taking logs makes the decomposition additive, so the share of a change
// attributable to each factor is well defined.
//
// Usage: node research/league-evolution/scripts/2-goal-environment.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const DATA = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const teams = JSON.parse(fs.readFileSync(path.join(DATA, 'teams.json'), 'utf8'));

const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;

// League season = the mean across teams, weighted by games so short seasons and
// uneven schedules don't distort. Goals for and against are the same pool of
// goals counted twice, so GF/GP alone is the league scoring rate per team-game.
const bySeason = new Map();
for (const t of teams) {
  if (!bySeason.has(t.season)) bySeason.set(t.season, []);
  bySeason.get(t.season).push(t);
}

const seasons = [...bySeason.keys()].sort();
const league = seasons.map((s) => {
  const rows = bySeason.get(s);
  const gp = rows.reduce((a, r) => a + r.gp, 0);
  const gf = rows.reduce((a, r) => a + r.gf, 0);
  const shots = rows.reduce((a, r) => a + (r.shotsFor ?? 0) * r.gp, 0);
  const pp = rows.filter((r) => r.pp != null);
  return {
    season: s,
    teams: rows.length,
    gpg: gf / gp, // goals per team-game
    shotsPg: shots / gp,
    shPct: shots ? gf / shots : null,
    // powerPlayPct comes back as a fraction (0.178), not a percentage.
    pp: pp.length ? S.mean(pp.map((r) => r.pp)) * 100 : null,
  };
});

console.log('=== League scoring environment, per team-game ===\n');
console.log('season    teams   G/GP   Shots/GP   Sh%     PP%');
for (const r of league) {
  const yr = Number(String(r.season).slice(0, 4));
  if (yr % 5 !== 0 && yr < 2015) continue; // 5-year stride early, every season from 2015
  console.log(
    `${label(r.season)}    ${S.padL(r.teams, 2)}    ${r.gpg.toFixed(2)}   ${S.padL(r.shotsPg.toFixed(1), 5)}     ` +
      `${(r.shPct * 100).toFixed(1)}%   ${r.pp ? r.pp.toFixed(1) + '%' : '  -'}`
  );
}

// --- the peak, the trough and today ----------------------------------------
const byGpg = [...league].sort((a, b) => b.gpg - a.gpg);
const peak = byGpg[0];
const trough = byGpg[byGpg.length - 1];
const now = league[league.length - 1];

console.log('\n=== Peak, trough, now ===\n');
for (const [name, r] of [['Highest scoring', peak], ['Lowest scoring', trough], ['Current', now]]) {
  console.log(
    `${S.pad(name, 16)} ${label(r.season)}  ${r.gpg.toFixed(2)} G/GP  ` +
      `${r.shotsPg.toFixed(1)} shots  ${(r.shPct * 100).toFixed(1)}% Sh`
  );
}

// --- decomposition: volume vs efficiency ------------------------------------
// ln(G/GP) = ln(shots/GP) + ln(Sh%), so each factor's share of a change is its
// log-change over the total log-change. Shares can exceed 100% when the two
// factors move in opposite directions, which is itself the interesting case.
function decompose(from, to) {
  const dTotal = Math.log(to.gpg) - Math.log(from.gpg);
  const dShots = Math.log(to.shotsPg) - Math.log(from.shotsPg);
  const dPct = Math.log(to.shPct) - Math.log(from.shPct);
  return {
    from: label(from.season),
    to: label(to.season),
    pctChange: (Math.exp(dTotal) - 1) * 100,
    shotShare: (dShots / dTotal) * 100,
    pctShare: (dPct / dTotal) * 100,
    shotsFrom: from.shotsPg,
    shotsTo: to.shotsPg,
    shFrom: from.shPct * 100,
    shTo: to.shPct * 100,
  };
}

console.log('\n=== What drove each era change? (share of the log change) ===\n');
const eras = [
  [peak, trough],
  [trough, now],
  [league.find((r) => r.season === 20052006), now],
];
for (const [a, b] of eras) {
  if (!a || !b) continue;
  const d = decompose(a, b);
  console.log(`${d.from} -> ${d.to}:  goals ${d.pctChange >= 0 ? '+' : ''}${d.pctChange.toFixed(1)}%`);
  console.log(
    `   shot volume  ${S.padL(d.shotShare.toFixed(0) + '%', 5)} of the change   (${d.shotsFrom.toFixed(1)} -> ${d.shotsTo.toFixed(1)} per game)`
  );
  console.log(
    `   shooting %   ${S.padL(d.pctShare.toFixed(0) + '%', 5)} of the change   (${d.shFrom.toFixed(1)}% -> ${d.shTo.toFixed(1)}%)\n`
  );
}

// --- is shot volume still what separates teams? -----------------------------
// Within a season, does out-shooting your opponent still predict winning? If
// the correlation is falling, shot QUANTITY is losing explanatory power to
// quality — a claim that can be tested rather than asserted.
console.log('=== Within-season: do shots still explain team success? ===\n');
console.log('era          n     r(shot diff, points)   r(Sh%, points)');

const eraBuckets = [
  ['1980s', 19801981, 19891990],
  ['1990s', 19901991, 19992000],
  ['2000s', 20002001, 20092010],
  ['2010s', 20102011, 20192020],
  ['2020s', 20202021, 20252026],
];

for (const [name, lo, hi] of eraBuckets) {
  const rows = teams.filter(
    (t) => t.season >= lo && t.season <= hi && t.shotsFor != null && t.shotsAgainst != null && t.gp > 0
  );
  if (rows.length < 20) continue;
  // Points percentage, because schedule length changed (80 -> 82, plus 2012-13
  // and 2019-21). Raw points would make short seasons look like bad teams.
  const withRates = rows.map((t) => ({
    ...t,
    ptPct: t.points / (2 * t.gp),
    shotDiff: t.shotsFor - t.shotsAgainst,
    shPct: t.gf / (t.shotsFor * t.gp),
  }));
  const rShots = S.pearson(S.pairs(withRates, (t) => t.shotDiff, (t) => t.ptPct));
  const rPct = S.pearson(S.pairs(withRates, (t) => t.shPct, (t) => t.ptPct));
  console.log(
    `${S.pad(name, 8)}  ${S.padL(rShots.n, 4)}        ${S.padL(rShots.r.toFixed(3), 6)}  p${S.fmtP(rShots.p)}` +
      `       ${S.padL(rPct.r.toFixed(3), 6)}  p${S.fmtP(rPct.p)}`
  );
}

fs.writeFileSync(path.join(DATA, 'league-seasons.json'), JSON.stringify(league, null, 1));
console.log('\nWrote data/league-seasons.json');
