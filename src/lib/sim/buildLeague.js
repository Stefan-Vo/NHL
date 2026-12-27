// ---------------------------------------------------------------------------
// Building a league from live data: everything the season simulator needs to
// start one, all 32 current rosters (and their AHL affiliates), each player
// rated from real stats (src/lib/sim/ratings.js). Used by /api/sim/league
// (a live build, when there's no saved roster) and /api/sim/rosters (making
// a new saved roster). Server only.
//
// Where the data comes from:
//
//   rosters  NHL API, roster/{team}/current — 32 requests. The mirror only
//            knows players who've played an NHL game, so rookies, prospects
//            and summer signings would be missing; rosters stay upstream.
//            (In the offseason `current` already redirects to next season's
//            camp roster, which is what we want.)
//   drafts   NHL API, draft/picks/{year}/all for the last nine drafts — 9
//            requests, for young players' draft pedigree.
//   AHL      the AHL's own data feed (HockeyTech's "modulekit", the feed
//            theahl.com runs on: undocumented, with the public key from the
//            AHL's site, so it can change without notice): this season's 32
//            rosters and last season's skater and goalie stats, ~36 requests
//            to a different host than the NHL's. Rated by
//            src/lib/sim/assembleAhl.js. Optional: if the feed fails, the
//            league builds without it and the sim generates AHL depth
//            players instead (`ahlSource` says which).
//   stats    Postgres player mirror (player_stats) for the season in
//            standings/now and the one before, via src/lib/sim/dbStats.js.
//            Each season is checked against the stats REST report's own row
//            count — one 1-row request per report — and a season the mirror
//            can't fully cover is downloaded from the REST reports instead
//            (~10 pages per season). The response's `statsSource` says which.
//
// Warm mirror: ~37 small upstream requests on a cold load, down from ~55.
// That still brushes the rate limit (CLAUDE.md: 429 with Retry-After ~42s), so
// requests go two at a time with a stagger and a 429 is waited out, every
// upstream fetch sits in the Next data cache for 6 hours, and the finished
// league is memoised in-process.
//
// A partial harvest is an ERROR, never a smaller league: ratings are
// percentiles, so missing players silently re-scale everyone else. REST pages
// are checked against their `total`, every roster must load, and the mirror
// must match the REST row count (dbStats.js has the tolerance).
//
// The route memoises a live build in-process; saved rosters (rosterStore.js)
// make most loads a single database read instead.
// ---------------------------------------------------------------------------

import { NHL_TEAMS } from '@/lib/teams';
import { assembleLeague } from '@/lib/sim/assembleLeague';
import { assembleAhl } from '@/lib/sim/assembleAhl';

const WEB = 'https://api-web.nhle.com/v1';
const STATS_REST = 'https://api.nhle.com/stats/rest/en';
const REVALIDATE = 6 * 3600;
const CONCURRENCY = 2;
const STAGGER_MS = 350;
const MAX_429_WAITS = 3;


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { accept: 'application/json' }, next: { revalidate: REVALIDATE } });
    if (res.status === 429 && attempt < MAX_429_WAITS) {
      const wait = Number(res.headers.get('retry-after') ?? 45) * 1000;
      console.warn(`[sim/league] NHL 429, waiting ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`NHL request failed (${res.status}): ${url}`);
    return res.json();
  }
}

async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async (w) => {
    await sleep(w * STAGGER_MS);
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
      await sleep(STAGGER_MS);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, (_, w) => worker(w)));
  return out;
}

// The AHL feed. Same politeness as the NHL (two at a time, staggered, six
// hours in the data cache), but a failure here is never fatal.
const AHL_FEED = 'https://lscluster.hockeytech.com/feed/index.php';
const AHL_KEY = '50c2cd9b5e18e390';
const ahlUrl = (view, params = {}) => `${AHL_FEED}?${new URLSearchParams({ feed: 'modulekit', key: AHL_KEY, client_code: 'ahl', fmt: 'json', lang: 'en', view, ...params })}`;
async function ahlJson(view, params) {
  const res = await fetch(ahlUrl(view, params), { headers: { accept: 'application/json' }, next: { revalidate: REVALIDATE } });
  if (!res.ok) throw new Error(`AHL feed ${view} failed (${res.status})`);
  const j = await res.json();
  if (!j?.SiteKit) throw new Error(`AHL feed ${view}: unexpected response`);
  return j.SiteKit;
}
// This season's rosters and last season's stats, for the season starting in
// `year`. Every roster must load (a partial league would leave some
// affiliates real and others generated); a season it can't find is an error.
async function fetchAhl(year) {
  const seasons = (await ahlJson('seasons')).Seasons ?? [];
  const regular = (y) => seasons.find((s) => new RegExp(`^${y}-\\d{2} Regular Season$`).test(String(s.season_name).trim()));
  const cur = regular(year), prev = regular(year - 1);
  if (!cur) throw new Error(`no AHL ${year} regular season in the feed`);
  const teams = (await ahlJson('teamsbyseason', { season_id: cur.season_id })).Teamsbyseason ?? [];
  if (teams.length < 30) throw new Error(`AHL feed lists only ${teams.length} teams`);
  const rosters = await pool(teams, async (t) => {
    const r = (await ahlJson('roster', { season_id: cur.season_id, team_id: t.id })).Roster ?? [];
    const players = r.filter((x) => x.person_id || x.id);
    if (!players.length) throw new Error(`AHL roster for ${t.name} came back empty`);
    return { teamId: t.id, teamName: t.name, players };
  });
  const stats = (type, limit) => ahlJson('statviewtype', { type, season_id: prev.season_id, first: 0, limit, league_id: 4, team_id: 0, qualified: 'all' }).then((k) => k.Statviewtype ?? []);
  const skaters = prev ? await stats('topscorers', 3000) : [];
  const goalies = prev ? await stats('topgoalies', 600) : [];
  return { seasonId: Number(cur.season_id), seasonName: cur.season_name, rosters, skaters, goalies };
}

function reportUrl(type, seasonId, start, limit, report = 'summary') {
  const params = new URLSearchParams({
    isAggregate: 'false',
    isGame: 'false',
    start: String(start),
    limit: String(limit),
    sort: JSON.stringify([{ property: 'playerId', direction: 'ASC' }]),
    cayenneExp: `gameTypeId=2 and seasonId=${seasonId}`,
  });
  return `${STATS_REST}/${type}/${report}?${params}`;
}

// How many rows a season's report has — what a complete mirror must match.
async function reportCount(type, seasonId) {
  const page = await getJson(reportUrl(type, seasonId, 0, 1));
  if (!Number.isFinite(page.total)) throw new Error(`${type} report for ${seasonId} has no total`);
  return page.total;
}

// All rows of a summary report for one regular season. Sorted by playerId so
// pages are stable — the default order can shuffle between page requests.
async function fetchReport(type, seasonId, report = 'summary') {
  const first = await getJson(reportUrl(type, seasonId, 0, 100, report));
  const total = first.total ?? 0;
  const starts = [];
  for (let s = 100; s < total; s += 100) starts.push(s);
  const rest = await pool(starts, (s) => getJson(reportUrl(type, seasonId, s, 100, report)));
  const rows = [first, ...rest].flatMap((p) => p.data ?? []);
  if (rows.length !== total) {
    throw new Error(`${type}/${report} for ${seasonId} returned ${rows.length} of ${total} rows`);
  }
  return rows;
}

// One season's skater and goalie rows: the mirror if it's complete, else the
// REST reports. db.js throws at import when Postgres isn't configured, so it
// is imported lazily — no database means "use the API", not a broken route.
async function seasonStats(seasonId) {
  const expected = { skater: await reportCount('skater', seasonId), goalie: await reportCount('goalie', seasonId) };
  let reason;
  try {
    const { loadSeasonFromDb } = await import('@/lib/sim/dbStats');
    const fromDb = await loadSeasonFromDb(seasonId, expected);
    if (fromDb.ok) return { source: 'db', skaters: fromDb.skaters, goalies: fromDb.goalies };
    reason = `mirror incomplete (${fromDb.reason})`;
  } catch (err) {
    reason = `database unavailable (${err.message})`;
  }
  console.warn(`[sim/league] ${seasonId}: ${reason}; downloading from the stats API`);
  return { source: 'api', skaters: await fetchReport('skater', seasonId), goalies: await fetchReport('goalie', seasonId) };
}

async function currentSeasonId() {
  const data = await getJson(`${WEB}/standings/now`);
  const id = Number(data?.standings?.[0]?.seasonId);
  if (!id) throw new Error('Could not determine current season id');
  return id;
}

// Upstream requests can take a couple of minutes on a cold cache with
// rate-limit waits; routes that build set their maxDuration to this.
export const BUILD_SECONDS = 180;

export async function buildLeague() {
  const seasonId = await currentSeasonId();
  const prevId = seasonId - 10001;
  const prev2Id = seasonId - 20002;
  const rosters = await pool(NHL_TEAMS, async (t) => ({ slug: t.slug, data: await getJson(`${WEB}/roster/${t.slug}/current`) }));
  const cur = await seasonStats(seasonId);
  const prev = await seasonStats(prevId);
  // A third season, for players who missed most of the last one.
  const prev2 = await seasonStats(prev2Id);
  // Hits, blocks, takeaways, faceoffs and even-strength / shorthanded ice time
  // for the player attributes. Not in the Postgres mirror, so always from the
  // REST reports: ~60 more requests on a cold build, then cached for 6 hours.
  const realtimeCur = await fetchReport('skater', seasonId, 'realtime');
  const realtimePrev = await fetchReport('skater', prevId, 'realtime');
  const faceoffCur = await fetchReport('skater', seasonId, 'faceoffwins');
  const faceoffPrev = await fetchReport('skater', prevId, 'faceoffwins');
  const toiCur = await fetchReport('skater', seasonId, 'timeonice');
  const toiPrev = await fetchReport('skater', prevId, 'timeonice');
  const realtimePrev2 = await fetchReport('skater', prev2Id, 'realtime');
  const faceoffPrev2 = await fetchReport('skater', prev2Id, 'faceoffwins');
  const toiPrev2 = await fetchReport('skater', prev2Id, 'timeonice');
  // Real draft results for the last nine drafts (9 requests), for young
  // players' pedigree: where a player was picked shapes his projected ceiling
  // and, with no NHL record yet, his current rating (src/lib/sim/potential.js).
  // A draft that fails to load just leaves those players without pedigree.
  const lastDraft = Math.floor(seasonId / 10000) + 1;
  const drafts = await pool(
    Array.from({ length: 9 }, (_, i) => lastDraft - i),
    async (year) => {
      try {
        const d = await getJson(`${WEB}/draft/picks/${year}/all`);
        return { year, picks: d.picks ?? [] };
      } catch (err) {
        console.warn(`[sim/league] draft ${year} unavailable: ${err.message}`);
        return { year, picks: [] };
      }
    }
  );
  // The AHL feed (optional) before the league, so its players with NHL games
  // are rated with everyone else's NHL stats.
  let feed = null, ahlError = null;
  try {
    // The rosters' season, as assembleLeague reads it off the headshot URLs
    // (in the offseason, next season's camp rosters).
    const rosterSeason = Number(/\/mugs\/nhl\/(\d{8})\//.exec(JSON.stringify(rosters.map((r) => r.data)))?.[1]) || seasonId;
    feed = await fetchAhl(Math.floor(rosterSeason / 10000));
  } catch (err) {
    ahlError = err.message;
  }
  const normName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  const wanted = new Set((feed?.rosters ?? []).flatMap((t) => t.players.map((x) => normName(`${x.first_name ?? ''}${x.last_name ?? ''}`))));
  const { nhlByName, ...body } = assembleLeague({
    wanted,
    seasonId,
    rosters,
    reports: {
      skaterCur: cur.skaters, skaterPrev: prev.skaters, skaterPrev2: prev2.skaters,
      goalieCur: cur.goalies, goaliePrev: prev.goalies, goaliePrev2: prev2.goalies,
      realtimeCur, realtimePrev, realtimePrev2, faceoffCur, faceoffPrev, faceoffPrev2, toiCur, toiPrev, toiPrev2,
    },
    drafts,
  });
  // Real AHL rosters, rated against the league just built. Optional.
  let ahl = null, ahlSource;
  try {
    if (!feed) throw new Error(ahlError ?? 'AHL feed unavailable');
    const year = Math.floor((body.rosterSeasonId ?? seasonId + 10001) / 10000);
    const built = assembleAhl({ ...feed, nhlTeams: body.teams, nhlRosters: rosters, year, nhlByName });
    if (built.unplaced.length) console.warn(`[sim/league] AHL teams with no NHL affiliate in the table: ${built.unplaced.join(', ')}`);
    ahl = { seasonName: feed.seasonName, teams: built.teams };
    ahlSource = `feed (${feed.seasonName}, ${Object.values(built.teams).reduce((t, x) => t + x.length, 0)} players)`;
  } catch (err) {
    console.warn(`[sim/league] AHL rosters unavailable, the sim will generate them: ${err.message}`);
    ahlSource = `generated (${err.message})`;
  }
  return { ...body, ahl, ahlSource, statsSource: { [seasonId]: cur.source, [prevId]: prev.source, [prev2Id]: prev2.source } };
}
