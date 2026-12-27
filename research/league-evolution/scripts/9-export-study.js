// Freeze the study's numbers into src/lib/leagueEvolutionStudy.js for the
// in-app article to import.
//
// Static on purpose, matching the other studies: the article quotes these
// figures in prose, so recomputing live would let the text and its own charts
// drift apart silently.
//
// Usage: node research/league-evolution/scripts/9-export-study.js

import fs from 'node:fs';
import path from 'node:path';

const DATA = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

const league = read('league-seasons.json');
const player = read('player-trends.json');
const style = read('style-trends.json');
const aging = read('aging-finishing.json');
const outliers = read('player-outliers.json');
const archetypes = read('archetypes.json');

const round = (v, n = 2) => (v == null ? null : Number(Number(v).toFixed(n)));

const STUDY = {
  meta: {
    sampledOn: '2026-09-16',
    teamSeasons: 1226,
    skaterSeasons: 19958,
    realtimeSeasons: 14227,
    edgeSeasons: 1823,
    range: '1980-81 to 2025-26',
  },

  // Exhibit A — the long view of the goal environment.
  league: league.map((r) => ({
    s: r.season,
    g: round(r.gpg, 3),
    sh: round(r.shPct * 100, 2),
    sv: round(r.shotsPg, 2),
  })),

  eras: [
    { label: '1981-82 · peak', shots: 31.1, shPct: 12.9, goals: 4.01 },
    { label: '2003-04 · trough', shots: 28.1, shPct: 9.2, goals: 2.57 },
    { label: '2025-26 · now', shots: 27.8, shPct: 11.1, goals: 3.08, now: true },
  ],

  decomposition: {
    from: '2003-04',
    to: '2025-26',
    goalsChange: 20.0,
    shotShare: -4,
    pctShare: 104,
    note: 'Shares can exceed 100% when the two factors move in opposite directions.',
  },

  // Exhibit B — where the attempts go. Two intact windows; attempts are null
  // for 2005-09 and 2017-22 upstream, so there is deliberately no line between.
  fate: {
    windows: [
      { label: '2009-10 to 2016-17', att: 11.08, on: 6.02, miss: 2.32, blk: 2.74, share: 54.3 },
      { label: '2022-23 to 2025-26', att: 11.69, on: 5.84, miss: 2.75, blk: 3.11, share: 49.9 },
    ],
    change: { att: 5.5, on: -3.1, miss: 18.6, blk: 13.3 },
    missedTrend: { r: 0.595, p: 0.0044, n: 21 },
  },

  // Exhibit C — the scorekeeping break.
  style: style.style.map((r) => ({
    s: r.season,
    take: round(r.take),
    give: round(r.give),
    hits: round(r.hits),
    blocks: round(r.blocks),
  })),

  break2024: {
    sigma: 11.3,
    giveBefore: 18945,
    giveAfter: 37544,
    takeChange: -32.6,
    giveChange: 103.4,
    byPosition: [
      { pos: 'C', takeBefore: 1.64, takeAfter: 0.96, giveChange: 92 },
      { pos: 'L', takeBefore: 1.62, takeAfter: 0.86, giveChange: 103 },
      { pos: 'R', takeBefore: 1.73, takeAfter: 0.92, giveChange: 98 },
      { pos: 'D', takeBefore: 0.92, takeAfter: 0.98, giveChange: 114 },
    ],
    takeTop30DefenceBefore: 0,
    takeTop30DefenceAfter: 15,
    giveLeaderBefore: 'David Pastrnak · 98',
    giveLeaderAfter: 'MacKenzie Weegar · 159',
  },

  // Concentration and position share.
  concentration: player.concentration.map((r) => ({
    s: r.season,
    gini: round(r.gini, 4),
    share: round(r.share * 100, 2),
  })),
  giniTrend: { from: 0.321, to: 0.292, r: -0.83, p: 0.0001, n: 28 },
  defenceShare: player.defenceShare.map((r) => ({ s: r.season, share: round(r.share * 100, 2) })),
  defenceTrend: { from: 22.8, to: 25.0, r: 0.653, p: 0.0002, n: 28 },

  // What separates scorers, by era.
  betas: [
    { era: '1995-2000', n: 1080, shots: 0.423, shPct: 0.506, toi: 0.307, r2: 0.731 },
    { era: '2000-2005', n: 1597, shots: 0.38, shPct: 0.522, toi: 0.318, r2: 0.734 },
    { era: '2005-2010', n: 2012, shots: 0.383, shPct: 0.473, toi: 0.346, r2: 0.731 },
    { era: '2010-2015', n: 1957, shots: 0.357, shPct: 0.463, toi: 0.375, r2: 0.714 },
    { era: '2015-2020', n: 2080, shots: 0.34, shPct: 0.427, toi: 0.42, r2: 0.736 },
    { era: '2020-2026', n: 2594, shots: 0.405, shPct: 0.388, toi: 0.408, r2: 0.76, now: true },
  ],

  // Repeatability — which metrics describe a player.
  repeatability: aging.repeatability.map((r) => ({ metric: r.metric, r: round(r.r, 3), n: r.n })),

  // Aging, era-adjusted.
  aging: aging.changeByAge.map((r) => ({
    age: r.age,
    n: r.n,
    p60: round(r.dP60, 1),
    shots: round(r.dS60, 1),
    bursts: round(r.dBursts, 1),
    dist: round(r.dDist, 1),
    speed: round(r.dSpeed, 1),
  })),
  agingCorr: [
    { metric: 'distance/gp', r: -0.224, p: 0.0001, sig: true },
    { metric: 'points/60', r: -0.083, p: 0.0093, sig: true },
    { metric: 'top speed', r: -0.054, p: 0.0921, sig: false },
    { metric: 'bursts/60', r: -0.04, p: 0.2147, sig: false },
  ],

  // Finishing.
  finishing: {
    repeatability: 0.397,
    n: 1028,
    carryover: 39,
    regressionR: -0.48,
    persistent: 184,
    persistentOf: 417,
    byChance: 104,
    quintiles: [
      { label: 'lowest (−0.62 to −0.15)', change: 0.15 },
      { label: 'second', change: 0.052 },
      { label: 'middle', change: -0.006 },
      { label: 'fourth', change: -0.048 },
      { label: 'highest (+0.18 to +1.09)', change: -0.219 },
    ],
    topFinishers: outliers.persistentOver.slice(0, 8).map((p) => ({
      name: p.name,
      pos: p.pos,
      mean: round(p.mean),
      seasons: p.perSeason,
    })),
  },

  // Archetypes.
  archetypes: archetypes.map((c) => ({
    n: c.n,
    p60: round(c.p60),
    g60: round(c.g60),
    toi: round(c.toi, 1),
    age: round(c.age, 1),
    profile: c.profile.map((p) => ({ name: p.name, z: round(p.z) })),
    examples: [...new Set(c.examples)].slice(0, 4),
  })),
  archetypeStability: { same: 66, chance: 20, r2Gain: 0.057, n: 1209 },

  // Possession, not virtue.
  possession: {
    giveaways: { r: 0.364, p: 0.0001 },
    hits: { r: -0.469, p: 0.0001 },
    blocks: { r: -0.391, p: 0.0001 },
    buckets: [
      { range: '0.00 – 1.00', p60: 1.4 },
      { range: '1.00 – 1.30', p60: 1.59 },
      { range: '1.30 – 1.61', p60: 1.77 },
      { range: '1.61 – 2.00', p60: 1.89 },
      { range: '2.00 – 2.57', p60: 2.01 },
      { range: '2.57 – 5.81', p60: 2.23 },
    ],
  },
};

const header = `// Frozen results for the "how has the league changed?" study.
// Static on purpose — the article quotes these numbers in prose, so live
// recomputation would desync the text from its own charts.
// Source data + reproduction scripts: research/league-evolution/
// Regenerate with: node research/league-evolution/scripts/9-export-study.js
// Sampled ${STUDY.meta.sampledOn}. ${STUDY.meta.teamSeasons} team-seasons, ${STUDY.meta.skaterSeasons} skater-seasons.

export const LEAGUE_EVOLUTION_STUDY = `;

const out = path.join(process.cwd(), 'src', 'lib', 'leagueEvolutionStudy.js');
fs.writeFileSync(out, header + JSON.stringify(STUDY) + ';\n');
console.log(`wrote ${out} (${(fs.statSync(out).size / 1024).toFixed(1)} KB)`);
