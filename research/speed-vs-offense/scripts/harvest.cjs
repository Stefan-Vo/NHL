// Multi-season harvest: skating metrics (Edge) + offensive production (stats REST).
// Census of every skater meeting the GP threshold, not a sample.
// Throttled per the documented 429 behaviour (Retry-After ~42s).
const fs = require('fs');
const path = require('path');

const MIN_GP = 40;
const CONCURRENCY = 2;
const STAGGER_MS = 400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function restReport(report, seasonId) {
  const sort = encodeURIComponent(JSON.stringify([{ property: 'points', direction: 'DESC' }]));
  const cay = encodeURIComponent(`gameTypeId=2 and seasonId=${seasonId}`);
  const fact = encodeURIComponent(`gamesPlayed>=${MIN_GP}`);
  let all = [];
  for (let start = 0; start < 1200; start += 100) {
    const url =
      `https://api.nhle.com/stats/rest/en/skater/${report}?isAggregate=false&isGame=false` +
      `&sort=${sort}&start=${start}&limit=100&cayenneExp=${cay}&factCayenneExp=${fact}`;
    const r = await fetch(url);
    if (!r.ok) break;
    const page = (await r.json()).data ?? [];
    all = all.concat(page);
    if (page.length < 100) break;
    await sleep(150);
  }
  return all;
}

async function fetchEdge(id, seasonId) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    let res;
    try {
      res = await fetch(`https://api-web.nhle.com/v1/edge/skater-detail/${id}/${seasonId}/2`);
    } catch {
      await sleep(2000 * attempt);
      continue;
    }
    if (res.status === 429) {
      const wait = (Number(res.headers.get('retry-after')) || 45) + 2;
      process.stderr.write(`  429 — cooling ${wait}s\n`);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status === 404) return { missing: true };
    if (!res.ok) {
      await sleep(1500 * attempt);
      continue;
    }
    const e = await res.json();
    const all = e?.sogSummary?.find((s) => s.locationCode === 'all');
    const high = e?.sogSummary?.find((s) => s.locationCode === 'high');
    const mid = e?.sogSummary?.find((s) => s.locationCode === 'mid');
    const long = e?.sogSummary?.find((s) => s.locationCode === 'long');
    return {
      birthDate: e?.player?.birthDate ?? null,
      speedMax: e?.skatingSpeed?.speedMax?.imperial ?? null,
      speedPct: e?.skatingSpeed?.speedMax?.percentile ?? null,
      bursts20: e?.skatingSpeed?.burstsOver20?.value ?? null,
      bursts22: e?.skatingSpeed?.burstsOver22?.value ?? null,
      distance: e?.totalDistanceSkated?.imperial ?? null,
      shotSpeed: e?.topShotSpeed?.imperial ?? null,
      ozone: e?.zoneTimeDetails?.offensiveZonePctg ?? null,
      dzone: e?.zoneTimeDetails?.defensiveZonePctg ?? null,
      // danger buckets: shots + goals + the league conversion rate for that zone
      hdShots: high?.shots ?? null, hdGoals: high?.goals ?? null, hdLgPct: high?.shootingPctgLeagueAvg ?? null,
      midShots: mid?.shots ?? null, midGoals: mid?.goals ?? null, midLgPct: mid?.shootingPctgLeagueAvg ?? null,
      longShots: long?.shots ?? null, longGoals: long?.goals ?? null, longLgPct: long?.shootingPctgLeagueAvg ?? null,
      edgeShots: all?.shots ?? null, edgeGoals: all?.goals ?? null,
    };
  }
  return null;
}

(async () => {
  const seasonId = process.argv[2];
  const cacheFile = path.join(__dirname, `edge-${seasonId}.json`);
  const poolFile = path.join(__dirname, `pool-${seasonId}.json`);

  process.stderr.write(`\n=== season ${seasonId} ===\n`);
  const [summary, realtime] = await Promise.all([restReport('summary', seasonId), restReport('realtime', seasonId)]);
  const rt = new Map(realtime.map((r) => [r.playerId, r]));
  const pool = summary.map((s) => ({ ...s, totalShotAttempts: rt.get(s.playerId)?.totalShotAttempts ?? null }));
  fs.writeFileSync(poolFile, JSON.stringify(pool));
  process.stderr.write(`pool: ${pool.length} skaters (GP>=${MIN_GP})\n`);

  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
  const todo = pool.map((p) => p.playerId).filter((id) => cache[String(id)] === undefined);
  process.stderr.write(`cached ${Object.keys(cache).length}, fetching ${todo.length}\n`);

  let i = 0, done = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async (_, w) => {
      await sleep(w * STAGGER_MS);
      while (i < todo.length) {
        const id = todo[i++];
        cache[String(id)] = await fetchEdge(id, seasonId);
        done++;
        if (done % 50 === 0) {
          fs.writeFileSync(cacheFile, JSON.stringify(cache));
          process.stderr.write(`  ${done}/${todo.length}\n`);
        }
        await sleep(STAGGER_MS * CONCURRENCY);
      }
    })
  );
  fs.writeFileSync(cacheFile, JSON.stringify(cache));
  const withSpeed = Object.values(cache).filter((v) => v && v.speedMax != null).length;
  process.stderr.write(`done: ${Object.keys(cache).length} entries, ${withSpeed} with speed\n`);
})();
