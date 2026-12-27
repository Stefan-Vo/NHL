// Harvest defensive / possession metrics for every qualified skater.
//
// Why a harvest instead of fetching live in the route: percentiles need the
// WHOLE population, and api.nhle.com/stats/rest caps every request at 100 rows
// (verified — limit=1000 still returns 100). 612 qualified skaters across three
// reports is 21 requests, which is far too slow to do per page view and is
// exactly the shape of request pattern that tripped the NHL's 429 limiter
// before (see CLAUDE.md). So it runs once, offline, into a JSON file the
// category route reads from disk.
//
// Throttling follows research/speed-vs-offense/scripts/1-fetch-edge.js:
// sequential requests, a stagger between them, and Retry-After honoured.
//
// Usage: node research/defensive-metrics/scripts/1-fetch-defence.js [seasonId]

import fs from 'node:fs/promises';
import path from 'node:path';

const SEASON = process.argv[2] ?? '20252026';
const MIN_GAMES = 40;
const PAGE = 100;
const STAGGER_MS = 400;
const OUT_DIR = path.join(process.cwd(), 'research', 'defensive-metrics', 'data');

const REPORTS = {
  puckPossessions: ['satPct', 'usatPct', 'defensiveZoneStartPct', 'offensiveZoneStartPct'],
  goalsForAgainst: [
    'evenStrengthGoalsAgainst',
    'evenStrengthGoalsFor',
    'evenStrengthGoalDifference',
    'evenStrengthTimeOnIcePerGame',
    'shortHandedGoalsAgainst',
    'shortHandedTimeOnIcePerGame',
  ],
  realtime: ['blockedShots', 'takeaways', 'giveaways', 'hits', 'timeOnIcePerGame'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(report, start, attempt = 1) {
  const params = new URLSearchParams({
    isAggregate: 'false',
    isGame: 'false',
    start: String(start),
    limit: String(PAGE),
    factCayenneExp: `gamesPlayed>=${MIN_GAMES}`,
    cayenneExp: `gameTypeId=2 and seasonId=${SEASON}`,
  });
  const url = `https://api.nhle.com/stats/rest/en/skater/${report}?${params}`;
  const res = await fetch(url);

  if (res.status === 429) {
    // The limiter hands back a concrete wait — respect it rather than guessing.
    const wait = Number(res.headers.get('retry-after') ?? 45) * 1000;
    if (attempt > 4) throw new Error(`${report}: still rate-limited after ${attempt} attempts`);
    console.warn(`  429 on ${report} @${start} — waiting ${wait / 1000}s`);
    await sleep(wait);
    return fetchPage(report, start, attempt + 1);
  }
  if (!res.ok) throw new Error(`${report} @${start} failed: ${res.status}`);
  return res.json();
}

async function fetchReport(report) {
  const rows = [];
  let total = Infinity;
  for (let start = 0; start < total; start += PAGE) {
    const json = await fetchPage(report, start);
    total = json.total;
    rows.push(...json.data);
    process.stdout.write(`\r  ${report}: ${rows.length}/${total}`);
    await sleep(STAGGER_MS);
  }
  process.stdout.write('\n');
  return { rows, total };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function main() {
  console.log(`Harvesting defensive metrics for ${SEASON} (${MIN_GAMES}+ GP)\n`);

  const byId = new Map();
  let expected = null;

  for (const [report, fields] of Object.entries(REPORTS)) {
    const { rows, total } = await fetchReport(report);

    // A throttled-out harvest fails into BAD STATISTICS, not an obvious error —
    // so assert the row count instead of trusting it.
    if (rows.length !== total) throw new Error(`${report}: got ${rows.length} of ${total} rows`);
    if (expected == null) expected = total;
    else if (total !== expected) throw new Error(`${report}: population ${total} != ${expected}`);

    for (const row of rows) {
      const entry = byId.get(row.playerId) ?? {
        id: row.playerId,
        name: row.skaterFullName,
        pos: row.positionCode,
        team: row.teamAbbrevs?.split(',')[0] ?? null,
        gp: row.gamesPlayed,
      };
      for (const f of fields) entry[f] = num(row[f]);
      byId.set(row.playerId, entry);
    }
  }

  const out = [...byId.values()].filter((r) => r.gp >= MIN_GAMES);
  if (out.length !== expected) throw new Error(`joined ${out.length} players, expected ${expected}`);

  await fs.mkdir(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `defence-${SEASON}.json`);
  await fs.writeFile(file, JSON.stringify(out, null, 0));

  console.log(`\nWrote ${out.length} players -> ${path.relative(process.cwd(), file)}`);
  const sample = out.find((r) => r.satPct != null && r.evenStrengthGoalsAgainst != null);
  console.log('sample:', JSON.stringify(sample));
}

main().catch((err) => {
  console.error('\nHarvest failed:', err.message);
  process.exit(1);
});
