// Politely harvests per-player Edge speed data into a disk cache.
// The NHL API rate-limits hard (429 + Retry-After ~42s), so: low concurrency,
// a stagger between requests, and real backoff that honours Retry-After.
// Cached to disk so re-runs never re-request a player already fetched.
const fs = require('fs');

const path = require('path');
const CACHE = path.join(__dirname, '..', 'data', 'edge-raw.json');
const CONCURRENCY = 2;
const STAGGER_MS = 400;
const MAX_ATTEMPTS = 6;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  } catch {
    return {};
  }
}

async function fetchEdge(id) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let res;
    try {
      res = await fetch(`https://api-web.nhle.com/v1/edge/skater-detail/${id}/now`);
    } catch {
      await sleep(2000 * attempt);
      continue;
    }
    if (res.status === 429) {
      const wait = (Number(res.headers.get('retry-after')) || 45) + 2;
      process.stderr.write(`  429 — cooling down ${wait}s\n`);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status === 404) return { missing: true };
    if (!res.ok) {
      await sleep(1500 * attempt);
      continue;
    }
    const e = await res.json();
    return {
      speed: e?.skatingSpeed?.speedMax?.imperial ?? null,
      bursts: e?.skatingSpeed?.burstsOver20?.value ?? null,
      bursts22: e?.skatingSpeed?.burstsOver22?.value ?? null,
      dist: e?.totalDistanceSkated?.imperial ?? null,
      shotSpeed: e?.topShotSpeed?.imperial ?? null,
      ozone: e?.zoneTimeDetails?.offensiveZonePctg ?? null,
    };
  }
  return null; // exhausted attempts
}

(async () => {
  const ids = JSON.parse(fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'data', 'sample-ids.json'), 'utf8'));
  const cache = loadCache();
  const todo = ids.filter((id) => cache[String(id)] === undefined);
  process.stderr.write(`cache has ${Object.keys(cache).length}, fetching ${todo.length} more\n`);

  let i = 0;
  let completed = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async (_, w) => {
      await sleep(w * STAGGER_MS);
      while (i < todo.length) {
        const id = todo[i++];
        const got = await fetchEdge(id);
        cache[String(id)] = got;
        completed++;
        if (completed % 20 === 0) {
          fs.writeFileSync(CACHE, JSON.stringify(cache));
          process.stderr.write(`  ${completed}/${todo.length} done\n`);
        }
        await sleep(STAGGER_MS * CONCURRENCY);
      }
    })
  );

  fs.writeFileSync(CACHE, JSON.stringify(cache));
  const ok = Object.values(cache).filter((v) => v && v.speed != null).length;
  process.stderr.write(`cache now ${Object.keys(cache).length} entries, ${ok} with speed\n`);
})();
