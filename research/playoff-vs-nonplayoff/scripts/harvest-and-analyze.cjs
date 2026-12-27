// What separates playoff teams from non-playoff teams, using NHL Edge team
// tracking data across three seasons (96 team-seasons).
// Playoff membership comes from the official playoff-bracket endpoint, not
// from re-deriving tiebreak rules.
const fs = require('fs');
const path = require('path');
const { mean, sd, pearson } = require('./stats.cjs');

const SEASONS = [
  { id: '20252026', bracketYear: 2026, label: '2025-26' },
  { id: '20242025', bracketYear: 2025, label: '2024-25' },
  { id: '20232024', bracketYear: 2024, label: '2023-24' },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CACHE = path.join(__dirname, 'team-edge-cache.json');

// numeric NHL team ids (same list committed to src/lib/teams.js)
const TEAM_IDS = {
  BOS: 6, BUF: 7, DET: 17, FLA: 13, MTL: 8, OTT: 9, TBL: 14, TOR: 10,
  CAR: 12, CBJ: 29, NJD: 1, NYI: 2, NYR: 3, PHI: 4, PIT: 5, WSH: 15,
  CHI: 16, COL: 21, DAL: 25, MIN: 30, NSH: 18, STL: 19, UTA: 68, WPG: 52,
  ANA: 24, CGY: 20, EDM: 22, LAK: 26, SJS: 28, SEA: 55, VAN: 23, VGK: 54,
};

async function playoffTeams(year) {
  const r = await fetch(`https://api-web.nhle.com/v1/playoff-bracket/${year}`);
  const j = await r.json();
  const set = new Set();
  for (const s of j.series ?? []) {
    if (s.topSeedTeam?.abbrev) set.add(s.topSeedTeam.abbrev);
    if (s.bottomSeedTeam?.abbrev) set.add(s.bottomSeedTeam.abbrev);
  }
  return set;
}

async function teamEdge(id, seasonId) {
  for (let a = 1; a <= 5; a++) {
    const res = await fetch(`https://api-web.nhle.com/v1/edge/team-detail/${id}/${seasonId}/2`);
    if (res.status === 429) {
      const w = (Number(res.headers.get('retry-after')) || 45) + 2;
      process.stderr.write(`  429 cooling ${w}s\n`);
      await sleep(w * 1000);
      continue;
    }
    if (!res.ok) return null;
    return res.json();
  }
  return null;
}

(async () => {
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch {}

  const rows = [];
  for (const season of SEASONS) {
    const playoff = await playoffTeams(season.bracketYear);
    process.stderr.write(`${season.label}: ${playoff.size} playoff teams\n`);

    for (const [abbrev, id] of Object.entries(TEAM_IDS)) {
      const key = `${season.id}:${id}`;
      if (cache[key] === undefined) {
        cache[key] = await teamEdge(id, season.id);
        fs.writeFileSync(CACHE, JSON.stringify(cache));
        await sleep(700);
      }
      const e = cache[key];
      if (!e || !e.team) continue;

      const sog = (code) => e.sogSummary?.find((s) => s.locationCode === code) ?? {};
      const all = sog('all'), high = sog('high'), mid = sog('mid'), long = sog('long');
      const gp = e.team.gamesPlayed || 82;
      const per82 = (v) => (v == null ? null : (v / gp) * 82);

      rows.push({
        season: season.label, abbrev: e.team.abbrev, playoff: playoff.has(e.team.abbrev),
        points: e.team.points, wins: e.team.wins, gp,
        // skating
        speedMax: e.skatingSpeed?.speedMax?.imperial ?? null,
        bursts20: per82(e.skatingSpeed?.burstsOver20?.value),
        bursts22: per82(e.skatingSpeed?.burstsOver22?.value),
        distance: per82(e.distanceSkated?.total?.imperial),
        // shooting
        topShotSpeed: e.shotSpeed?.topShotSpeed?.imperial ?? null,
        attempts90: per82(e.shotSpeed?.shotAttemptsOver90?.value),
        shots: per82(all.shots), goals: per82(all.goals), shootingPctg: all.shootingPctg ?? null,
        hdShots: per82(high.shots), hdGoals: per82(high.goals), hdShootingPctg: high.shootingPctg ?? null,
        midShots: per82(mid.shots), longShots: per82(long.shots),
        // zone time
        ozone: e.zoneTimeDetails?.offensiveZonePctg ?? null,
        ozoneEv: e.zoneTimeDetails?.offensiveZoneEvPctg ?? null,
        nzone: e.zoneTimeDetails?.neutralZonePctg ?? null,
        dzone: e.zoneTimeDetails?.defensiveZonePctg ?? null,
      });
    }
  }
  fs.writeFileSync(path.join(__dirname, 'team-seasons.json'), JSON.stringify(rows));

  const P = rows.filter((r) => r.playoff), N = rows.filter((r) => !r.playoff);
  console.log(`\n===== ${rows.length} team-seasons: ${P.length} playoff vs ${N.length} non-playoff =====`);
  console.log(`points: playoff ${mean(P.map((r) => r.points)).toFixed(1)} vs non-playoff ${mean(N.map((r) => r.points)).toFixed(1)}\n`);

  // Welch t-test + Cohen's d for every metric
  const METRICS = [
    ['ozone', 'Offensive zone time %', 'pct'],
    ['ozoneEv', 'O-zone time % (even strength)', 'pct'],
    ['dzone', 'Defensive zone time %', 'pct'],
    ['nzone', 'Neutral zone time %', 'pct'],
    ['hdShots', 'High-danger shots (/82)', 'num'],
    ['hdGoals', 'High-danger goals (/82)', 'num'],
    ['hdShootingPctg', 'High-danger shooting %', 'pct'],
    ['shots', 'Shots on goal (/82)', 'num'],
    ['goals', 'Goals (/82)', 'num'],
    ['shootingPctg', 'Shooting %', 'pct'],
    ['midShots', 'Mid-danger shots (/82)', 'num'],
    ['longShots', 'Long-range shots (/82)', 'num'],
    ['bursts20', '20+ mph bursts (/82)', 'num'],
    ['bursts22', '22+ mph bursts (/82)', 'num'],
    ['speedMax', 'Top skating speed (mph)', 'num'],
    ['topShotSpeed', 'Top shot speed (mph)', 'num'],
    ['attempts90', '90+ mph shot attempts (/82)', 'num'],
    ['distance', 'Distance skated (/82)', 'num'],
  ];

  function welch(a, b) {
    const ma = mean(a), mb = mean(b), va = sd(a) ** 2, vb = sd(b) ** 2;
    const t = (ma - mb) / Math.sqrt(va / a.length + vb / b.length);
    const df = (va / a.length + vb / b.length) ** 2 /
      ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
    const pooled = Math.sqrt(((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2));
    return { t, df, d: (ma - mb) / pooled, ma, mb };
  }
  // normal approx for the t p-value (df ~ 90 here, so this is close enough)
  const normP = (z) => 2 * (1 - 0.5 * (1 + erf(Math.abs(z) / Math.SQRT2)));
  function erf(x) {
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return y;
  }

  const results = [];
  for (const [key, label, fmt] of METRICS) {
    const a = P.map((r) => r[key]).filter((v) => v != null);
    const b = N.map((r) => r[key]).filter((v) => v != null);
    if (a.length < 10 || b.length < 10) continue;
    const w = welch(a, b);
    results.push({ key, label, fmt, ...w, p: normP(w.t), n: a.length + b.length });
  }
  results.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));

  const f = (v, fmt) => (fmt === 'pct' ? `${(v * 100).toFixed(2)}%` : v.toFixed(v > 100 ? 0 : 2));
  console.log('RANKED BY EFFECT SIZE (Cohen\'s d) — what separates playoff from non-playoff teams');
  console.log('  metric                              playoff      non-playoff   diff      d       p');
  for (const r of results) {
    const diff = r.ma - r.mb;
    console.log(
      `  ${r.label.padEnd(34)} ${f(r.ma, r.fmt).padStart(9)}  ${f(r.mb, r.fmt).padStart(11)}  ${(diff > 0 ? '+' : '') + f(Math.abs(diff) === diff ? diff : diff, r.fmt).replace('+', '')} `.slice(0, 80) +
      `  ${(r.d >= 0 ? ' ' : '') + r.d.toFixed(2)}  ${r.p < 0.001 ? '<0.001' : r.p.toFixed(3)}${r.p < 0.0028 ? ' **' : r.p < 0.05 ? ' *' : ''}`
    );
  }
  console.log('\n  ** survives Bonferroni correction for 18 tests (p < 0.0028); * nominally significant');

  // How well does each metric alone classify? (simple threshold accuracy)
  console.log('\nSINGLE-METRIC CLASSIFICATION ACCURACY (best split point, 96 team-seasons)');
  const acc = [];
  for (const r of results.slice(0, 8)) {
    const vals = rows.map((x) => ({ v: x[r.key], p: x.playoff })).filter((x) => x.v != null);
    let best = 0, bestT = null;
    const sorted = [...vals].sort((a, b) => a.v - b.v);
    for (let i = 0; i < sorted.length - 1; i++) {
      const t = (sorted[i].v + sorted[i + 1].v) / 2;
      const correct = vals.filter((x) => (r.d > 0 ? x.v >= t : x.v <= t) === x.p).length;
      if (correct > best) { best = correct; bestT = t; }
    }
    acc.push({ label: r.label, acc: best / vals.length, t: bestT, fmt: r.fmt });
  }
  acc.sort((a, b) => b.acc - a.acc);
  for (const a of acc) {
    console.log(`  ${a.label.padEnd(34)} ${(a.acc * 100).toFixed(1)}%  (threshold ${f(a.t, a.fmt)})`);
  }

  // correlation with actual standings points
  console.log('\nCORRELATION WITH STANDINGS POINTS (continuous, not binary)');
  const pts = rows.map((r) => r.points);
  const corr = results.map((r) => ({
    label: r.label,
    r: pearson(rows.map((x) => x[r.key] ?? 0), pts),
  })).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  for (const c of corr.slice(0, 10)) console.log(`  ${c.label.padEnd(34)} r=${(c.r >= 0 ? ' ' : '') + c.r.toFixed(3)}`);

  console.log(`\nwrote team-seasons.json (${rows.length} rows)`);
})();
