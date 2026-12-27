// Populate the Postgres mirror for every player who has appeared this season.
//
// Why this exists: /api/player/[id]/stats now reads from player_profiles and
// only calls the NHL API on a miss. That works, but a cold database means the
// FIRST visitor to every player page still pays an upstream request, and a busy
// afternoon of cold pages is exactly the request pattern that trips the NHL's
// 429 limiter (see CLAUDE.md). Running this once warms the mirror so the API is
// a genuine fallback rather than the common path.
//
// Two phases:
//   1. Ask api.nhle.com/stats/rest for the roster of everyone with a game
//      played this season — ~11 requests, since that host caps at 100 rows.
//   2. Fetch each player's landing page once and upsert it. The landing payload
//      carries every season the player has played, so one request per player
//      mirrors their whole history. Do NOT loop per-season; that is the mistake
//      that caused a real rate-limiting failure before.
//
// Throttling follows research/defensive-metrics/scripts/1-fetch-defence.js:
// concurrency 2, a stagger between requests, and Retry-After honoured (via
// getPlayerLanding's retryOn429 option).
//
// Safe to re-run. Players synced within the mirror's TTL are skipped, so a run
// interrupted halfway resumes where it stopped instead of re-fetching.
//
// Usage:
//   node scripts/ingest-players.js               # everyone, skipping fresh rows
//   node scripts/ingest-players.js --limit 25    # smoke test
//   node scripts/ingest-players.js --force       # re-fetch even fresh rows
//   node scripts/ingest-players.js --season 20242025

import pool from './_db.js';
import { syncPlayer, TTL_MS } from '../src/lib/playerMirror.js';

const STATS_REST = 'https://api.nhle.com/stats/rest/en';
const PAGE = 100;
const STAGGER_MS = 400;
const CONCURRENCY = 2;
const RETRIES = 4;

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1];
};
const has = (name) => args.includes(`--${name}`);

const LIMIT = Number(flag('limit')) || Infinity;
const FORCE = has('force');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getCurrentSeasonId() {
  const res = await fetch('https://api-web.nhle.com/v1/standings/now');
  if (!res.ok) throw new Error(`standings request failed (${res.status})`);
  const data = await res.json();
  const seasonId = data?.standings?.[0]?.seasonId;
  if (!seasonId) throw new Error('Could not determine current season id');
  return String(seasonId);
}

// One page of a summary report. 429 here is handled the same way the harvest
// scripts do it: honour the server's own Retry-After rather than guessing.
async function fetchPage(group, season, start, attempt = 1) {
  const params = new URLSearchParams({
    isAggregate: 'false',
    isGame: 'false',
    start: String(start),
    limit: String(PAGE),
    // Without an explicit sort the API's default order shifts between page
    // requests, so paging returns some players twice and others never. The row
    // count still matched `total`, so the guard below passed while 6 players
    // (Landeskog among them) were silently never mirrored. Sort on the key.
    sort: JSON.stringify([{ property: 'playerId', direction: 'ASC' }]),
    cayenneExp: `gameTypeId=2 and seasonId=${season}`,
  });
  const res = await fetch(`${STATS_REST}/${group}/summary?${params}`);

  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') ?? 45) * 1000;
    if (attempt > RETRIES) throw new Error(`${group} still rate-limited after ${attempt} attempts`);
    console.warn(`  429 on ${group} @${start} — waiting ${wait / 1000}s`);
    await sleep(wait);
    return fetchPage(group, season, start, attempt + 1);
  }
  if (!res.ok) throw new Error(`${group} @${start} failed: ${res.status}`);
  return res.json();
}

async function fetchRoster(group, season) {
  const ids = [];
  let total = Infinity;

  for (let start = 0; start < total; start += PAGE) {
    const json = await fetchPage(group, season, start);
    total = json.total;
    for (const row of json.data) {
      if (row.playerId) ids.push(row.playerId);
    }
    process.stdout.write(`\r  ${group}s: ${ids.length}/${total}`);
    await sleep(STAGGER_MS);
  }
  process.stdout.write('\n');

  // A throttled-out harvest fails into a quietly SHORT list, not an error, and
  // a short list here just means players silently never get mirrored.
  // Unique ids, not rows: duplicated rows from unstable paging used to make a
  // short list look complete.
  const unique = new Set(ids).size;
  if (ids.length !== total || unique !== total) {
    throw new Error(`${group}: collected ${unique} unique of ${total} rows — aborting on a partial roster`);
  }
  return ids;
}

// Which of these players already have a row young enough to skip.
async function findFresh(ids) {
  if (!ids.length) return new Set();
  const { rows } = await pool.query(
    `SELECT player_id FROM player_profiles
      WHERE player_id = ANY($1::int[])
        AND synced_at > now() - ($2::bigint || ' milliseconds')::interval`,
    [ids, TTL_MS]
  );
  return new Set(rows.map((r) => r.player_id));
}

async function main() {
  const season = flag('season') ?? (await getCurrentSeasonId());
  console.log(`Ingesting players for ${season}\n`);

  console.log('Phase 1 — roster');
  const skaters = await fetchRoster('skater', season);
  const goalies = await fetchRoster('goalie', season);

  // A player traded mid-season appears once per team in the summary reports.
  const all = [...new Set([...skaters, ...goalies])];
  console.log(`  ${all.length} unique players\n`);

  let queue = all;
  if (!FORCE) {
    const fresh = await findFresh(all);
    queue = all.filter((id) => !fresh.has(id));
    if (fresh.size) console.log(`Skipping ${fresh.size} already synced within the TTL.`);
  }
  if (queue.length > LIMIT) queue = queue.slice(0, LIMIT);

  if (!queue.length) {
    console.log('Nothing to do — the mirror is warm.');
    return { attempted: 0, ok: 0, failed: [] };
  }

  console.log(`Phase 2 — mirroring ${queue.length} players\n`);

  let cursor = 0;
  let ok = 0;
  const failed = [];
  const started = Date.now();

  // Two workers sharing one cursor, each pausing between its own requests.
  // Sequential would take roughly twice as long; more than two is what tripped
  // the limiter last time.
  async function worker() {
    while (cursor < queue.length) {
      const id = queue[cursor++];
      try {
        const landing = await syncPlayer(id, { retryOn429: RETRIES });
        if (landing) ok += 1;
        else failed.push({ id, reason: 'empty landing payload' });
      } catch (err) {
        failed.push({ id, reason: err.message });
      }
      const done = ok + failed.length;
      const rate = done / ((Date.now() - started) / 1000);
      const eta = Math.round((queue.length - done) / (rate || 1));
      process.stdout.write(`\r  ${done}/${queue.length}  (${failed.length} failed, ~${eta}s left)   `);
      await sleep(STAGGER_MS);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write('\n');

  return { attempted: queue.length, ok, failed };
}

main()
  .then(async ({ attempted, ok, failed }) => {
    if (failed.length) {
      console.log(`\n${failed.length} failed:`);
      for (const f of failed.slice(0, 20)) console.log(`  ${f.id}: ${f.reason}`);
      if (failed.length > 20) console.log(`  ...and ${failed.length - 20} more`);
    }

    const { rows } = await pool.query(
      `SELECT (SELECT count(*) FROM player_profiles) AS profiles,
              (SELECT count(*) FROM player_stats)    AS seasons,
              pg_size_pretty(pg_total_relation_size('player_profiles')
                           + pg_total_relation_size('player_stats')) AS size`
    );
    const { profiles, seasons, size } = rows[0];

    console.log(`\nDone. ${ok}/${attempted} mirrored.`);
    console.log(`Mirror now holds ${profiles} players, ${seasons} season rows, ${size} on disk.`);
    await pool.end();
    process.exit(failed.length ? 1 : 0);
  })
  .catch(async (err) => {
    console.error(`\nIngest failed: ${err.message}`);
    await pool.end();
    process.exit(1);
  });
