// Harvest league-wide season data for the evolution study.
//
// Three datasets, each the full population rather than a leaderboard slice:
//
//   team/summary      1980-81 .. 2025-26   one request per season (32 rows)
//   skater/summary    1995-96 .. 2025-26   every skater with 20+ GP
//   skater/realtime   2005-06 .. 2025-26   hits/blocks/takeaways/giveaways,
//                                          which do not exist before 2005-06
//
// WHY NOT THE DATABASE: player_stats looks like a longitudinal dataset (42
// seasons, 6,977 rows) but it is survivorship-biased by construction. The
// ingest walks the CURRENT season's roster, so a 2014-15 row only exists if
// that player was still active in 2025-26 — 180 players, all of them good
// enough to last another decade. Season-over-season aggregates computed from
// it would measure who survived, not what the league did. The API returns the
// real population for each season, so trends come from here instead.
//
// Throttling per research/README.md: concurrency 2, ~400ms stagger,
// Retry-After honoured, and a disk cache so re-runs never re-request.
//
// Usage: node research/league-evolution/scripts/1-fetch-seasons.js

import fs from 'node:fs/promises';
import path from 'node:path';

const REST = 'https://api.nhle.com/stats/rest/en';
const PAGE = 100;
const STAGGER_MS = 400;
const CONCURRENCY = 2;
const MIN_GP = 20;

const ROOT = path.join(process.cwd(), 'research', 'league-evolution');
const DATA = path.join(ROOT, 'data');
const CACHE = path.join(DATA, 'cache');

// 2004-05 was cancelled: the season list omits it and querying it errors.
const LOCKOUT = 20042005;

const seasonsBetween = (from, to) => {
  const out = [];
  for (let y = from; y <= to; y++) {
    const id = Number(`${y}${y + 1}`);
    if (id !== LOCKOUT) out.push(id);
  }
  return out;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(key, fn) {
  const file = path.join(CACHE, `${key}.json`);
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    const value = await fn();
    await fs.mkdir(CACHE, { recursive: true });
    await fs.writeFile(file, JSON.stringify(value));
    return value;
  }
}

async function fetchJson(url, attempt = 1) {
  const res = await fetch(url);
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') ?? 45) * 1000;
    if (attempt > 4) throw new Error(`still rate-limited after ${attempt}: ${url}`);
    console.warn(`\n  429 — waiting ${wait / 1000}s`);
    await sleep(wait);
    return fetchJson(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`${res.status}: ${url}`);
  return res.json();
}

// One page of a report. Cached individually so an interrupted run resumes.
function page(kind, report, season, start, extraFact) {
  const params = new URLSearchParams({
    isAggregate: 'false',
    isGame: 'false',
    start: String(start),
    limit: String(PAGE),
    cayenneExp: `gameTypeId=2 and seasonId=${season}`,
  });
  if (extraFact) params.set('factCayenneExp', extraFact);
  return cached(`${kind}-${report}-${season}-${start}`, () =>
    fetchJson(`${REST}/${kind}/${report}?${params}`)
  );
}

// Walk every page of one report for one season, asserting the row count.
async function fetchAll(kind, report, season, extraFact) {
  const rows = [];
  let total = Infinity;
  for (let start = 0; start < total; start += PAGE) {
    const json = await page(kind, report, season, start, extraFact);
    total = json.total;
    rows.push(...(json.data ?? []));
    await sleep(STAGGER_MS);
  }
  // A throttled-out harvest fails into a SHORT list, not an error.
  if (rows.length !== total) {
    throw new Error(`${kind}/${report} ${season}: got ${rows.length} of ${total}`);
  }
  return rows;
}

// Two workers sharing a cursor, matching the documented concurrency of 2.
async function mapLimit(items, fn) {
  let cursor = 0;
  let done = 0;
  const out = new Array(items.length);
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i]);
      done++;
      process.stdout.write(`\r    ${done}/${items.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write('\n');
  return out;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function main() {
  await fs.mkdir(DATA, { recursive: true });

  // --- teams: the long view of the goal environment -----------------------
  const teamSeasons = seasonsBetween(1980, 2025);
  console.log(`team/summary — ${teamSeasons.length} seasons`);
  const teamRows = await mapLimit(teamSeasons, (s) => fetchAll('team', 'summary', s));
  const teams = teamRows.flat().map((r) => ({
    season: r.seasonId,
    team: r.teamFullName,
    gp: r.gamesPlayed,
    gf: r.goalsFor,
    ga: r.goalsAgainst,
    gfPerGame: num(r.goalsForPerGame),
    gaPerGame: num(r.goalsAgainstPerGame),
    shotsFor: num(r.shotsForPerGame),
    shotsAgainst: num(r.shotsAgainstPerGame),
    pp: num(r.powerPlayPct),
    pk: num(r.penaltyKillPct),
    points: r.points,
    wins: r.wins,
    faceoffWinPct: num(r.faceoffWinPct),
  }));
  await fs.writeFile(path.join(DATA, 'teams.json'), JSON.stringify(teams));
  console.log(`  ${teams.length} team-seasons\n`);

  // --- skaters: distributions, not just leaders ----------------------------
  const skaterSeasons = seasonsBetween(1995, 2025);
  console.log(`skater/summary — ${skaterSeasons.length} seasons (${MIN_GP}+ GP)`);
  const sumRows = await mapLimit(skaterSeasons, (s) =>
    fetchAll('skater', 'summary', s, `gamesPlayed>=${MIN_GP}`)
  );
  const skaters = sumRows.flat().map((r) => ({
    season: r.seasonId,
    id: r.playerId,
    name: r.skaterFullName,
    pos: r.positionCode,
    team: r.teamAbbrevs,
    gp: r.gamesPlayed,
    g: r.goals,
    a: r.assists,
    p: r.points,
    ppg: num(r.pointsPerGame),
    shots: r.shots,
    shPct: num(r.shootingPct),
    toi: num(r.timeOnIcePerGame),
    ppPoints: r.ppPoints,
    evPoints: r.evPoints,
    evGoals: r.evGoals,
    ppGoals: r.ppGoals,
    plusMinus: r.plusMinus,
    pim: r.penaltyMinutes,
    gwg: r.gameWinningGoals,
    shoots: r.shootsCatches,
  }));
  await fs.writeFile(path.join(DATA, 'skaters.json'), JSON.stringify(skaters));
  console.log(`  ${skaters.length} player-seasons\n`);

  // --- realtime: the physical/defensive side, 2005-06 onward ---------------
  const rtSeasons = seasonsBetween(2005, 2025);
  console.log(`skater/realtime — ${rtSeasons.length} seasons (${MIN_GP}+ GP)`);
  const rtRows = await mapLimit(rtSeasons, (s) =>
    fetchAll('skater', 'realtime', s, `gamesPlayed>=${MIN_GP}`)
  );
  const realtime = rtRows.flat().map((r) => ({
    season: r.seasonId,
    id: r.playerId,
    pos: r.positionCode,
    gp: r.gamesPlayed,
    hits: r.hits,
    blocks: r.blockedShots,
    takeaways: r.takeaways,
    giveaways: r.giveaways,
    hitsPer60: num(r.hitsPer60),
    blocksPer60: num(r.blockedShotsPer60),
    takeawaysPer60: num(r.takeawaysPer60),
    giveawaysPer60: num(r.giveawaysPer60),
    toi: num(r.timeOnIcePerGame),
    attempts: r.totalShotAttempts,
    attemptsBlocked: r.shotAttemptsBlocked,
    missed: r.missedShots,
    firstGoals: r.firstGoals,
  }));
  await fs.writeFile(path.join(DATA, 'realtime.json'), JSON.stringify(realtime));
  console.log(`  ${realtime.length} player-seasons\n`);

  console.log('Done.');
}

main().catch((err) => {
  console.error(`\nHarvest failed: ${err.message}`);
  process.exit(1);
});
