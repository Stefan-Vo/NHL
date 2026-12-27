// The harvest sorted the `realtime` report by "points", a field that report
// doesn't have — so it returned nothing and totalShotAttempts came back null.
// This re-pulls it with a valid sort and merges into the pool files.
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  for (const seasonId of process.argv.slice(2)) {
    const poolFile = path.join(__dirname, `pool-${seasonId}.json`);
    const pool = JSON.parse(fs.readFileSync(poolFile, 'utf8'));

    const sort = encodeURIComponent(JSON.stringify([{ property: 'playerId', direction: 'ASC' }]));
    const cay = encodeURIComponent(`gameTypeId=2 and seasonId=${seasonId}`);
    const fact = encodeURIComponent('gamesPlayed>=40');
    let all = [];
    for (let start = 0; start < 1200; start += 100) {
      const url =
        `https://api.nhle.com/stats/rest/en/skater/realtime?isAggregate=false&isGame=false` +
        `&sort=${sort}&start=${start}&limit=100&cayenneExp=${cay}&factCayenneExp=${fact}`;
      const r = await fetch(url);
      if (!r.ok) {
        console.error(`${seasonId} realtime HTTP ${r.status}`);
        break;
      }
      const page = (await r.json()).data ?? [];
      all = all.concat(page);
      if (page.length < 100) break;
      await sleep(200);
    }

    const rt = new Map(all.map((r) => [r.playerId, r]));
    let merged = 0;
    for (const p of pool) {
      const r = rt.get(p.playerId);
      if (!r) continue;
      p.totalShotAttempts = r.totalShotAttempts ?? null;
      p.missedShots = r.missedShots ?? null;
      p.takeaways = r.takeaways ?? null;
      merged++;
    }
    fs.writeFileSync(poolFile, JSON.stringify(pool));
    console.log(`${seasonId}: realtime rows ${all.length}, merged into ${merged}/${pool.length}`);
  }
})();
