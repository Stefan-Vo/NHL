// Step 0: build the skater pool and draw the sample.
//
// Systematic sampling (every Nth player from a points-sorted pool) is
// deliberate — taking the top N instead would restrict the range of shot
// volume and deflate every correlation in the study.
//
// Writes ../data/skater-pool.json and ../data/sample-ids.json.
// NOTE: .cjs extension is required — package.json sets "type": "module",
// so a plain .js file here would be parsed as an ES module and `require`
// would be undefined.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const MIN_GP = 40;
const TARGET = 150;

(async () => {
  const standings = await (await fetch('https://api-web.nhle.com/v1/standings/now')).json();
  const seasonId = standings.standings[0].seasonId;

  const sort = encodeURIComponent(JSON.stringify([{ property: 'points', direction: 'DESC' }]));
  let pool = [];
  for (const start of [0, 100, 200, 300, 400]) {
    const url =
      `https://api.nhle.com/stats/rest/en/skater/summary?isAggregate=false&isGame=false&sort=${sort}` +
      `&start=${start}&limit=100` +
      `&cayenneExp=${encodeURIComponent(`gameTypeId=2 and seasonId=${seasonId}`)}` +
      `&factCayenneExp=${encodeURIComponent(`gamesPlayed>=${MIN_GP}`)}`;
    const page = (await (await fetch(url)).json()).data ?? [];
    pool = pool.concat(page);
    if (page.length < 100) break;
  }

  const step = Math.max(1, Math.floor(pool.length / TARGET));
  const sample = pool.filter((_, i) => i % step === 0).slice(0, TARGET);

  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'skater-pool.json'), JSON.stringify(pool));
  fs.writeFileSync(path.join(DATA, 'sample-ids.json'), JSON.stringify(sample.map((p) => p.playerId)));

  console.log(`season ${seasonId}`);
  console.log(`pool ${pool.length} skaters (GP>=${MIN_GP}) -> every ${step}th -> sample ${sample.length}`);
  console.log(`sample shots range: ${Math.min(...sample.map((p) => p.shots))}-${Math.max(...sample.map((p) => p.shots))}`);
})();
