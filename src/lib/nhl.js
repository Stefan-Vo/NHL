/**
 * Thin client for the public NHL APIs.
 *
 * Hosts:
 *   api-web.nhle.com      - stats, rosters, standings, player landing
 *   search.d3.nhle.com    - player name search
 *
 * Every function returns data in a normalized shape (see normalizePlayer /
 * normalizeLeader) so the UI never has to know about the raw NHL payloads.
 */

const WEB = 'https://api-web.nhle.com/v1';
const SEARCH = 'https://search.d3.nhle.com/api/v1';

// Category keys accepted by the *-stats-leaders endpoints.
export const SKATER_STATS = ['points', 'goals', 'assists'];
export const GOALIE_STATS = ['wins', 'savePctg', 'goalsAgainstAverage', 'shutouts'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * `retryOn429` defaults to 0 deliberately. The NHL limiter answers with a
 * `Retry-After` of roughly 42 seconds, and sitting on that inside a page render
 * would hang the request long past any sensible timeout — failing fast is
 * better there, because callers fall back to the Postgres mirror. Bulk scripts
 * have nobody waiting on them, so they pass a retry budget instead.
 */
async function getJson(url, { revalidate = 300, retryOn429 = 0 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      next: { revalidate },
    });

    if (res.status === 429 && attempt < retryOn429) {
      const wait = Number(res.headers.get('retry-after') ?? 45) * 1000;
      console.warn(`  NHL 429 — waiting ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      throw new Error(`NHL request failed (${res.status}): ${url}`);
    }
    return res.json();
  }
}

/** "20252026" -> "2025-26" */
export function seasonLabel(seasonId) {
  const s = String(seasonId ?? '');
  if (s.length !== 8) return '';
  return `${s.slice(0, 4)}-${s.slice(6)}`;
}

const nameOf = (obj) => obj?.default ?? (typeof obj === 'string' ? obj : '') ?? '';

// ---------------------------------------------------------------------------
// Player search
// ---------------------------------------------------------------------------

/**
 * Search players by name. Returns raw search rows
 * ({ playerId, name, positionCode, teamAbbrev, active, ... }).
 */
export async function searchPlayers(query, { limit = 8 } = {}) {
  const url = `${SEARCH}/search/player?culture=en-us&limit=${limit}&q=${encodeURIComponent(query)}`;
  const rows = await getJson(url);
  return Array.isArray(rows) ? rows : [];
}

/** Full player landing payload for one player id. */
export function getPlayerLanding(playerId, options) {
  return getJson(`${WEB}/player/${playerId}/landing`, options);
}

/**
 * Normalized player card. Built from a /player/{id}/landing payload.
 * Shape is the contract the UI (PlayerSpotlights) depends on.
 */
export function normalizePlayer(landing) {
  const season = landing?.featuredStats?.season;
  const cur = landing?.featuredStats?.regularSeason?.subSeason ?? {};
  const career = landing?.careerTotals?.regularSeason ?? {};
  const first = nameOf(landing?.firstName);
  const last = nameOf(landing?.lastName);

  return {
    id: landing?.playerId ?? null,
    name: `${first} ${last}`.trim() || 'Unknown player',
    firstName: first,
    lastName: last,
    position: landing?.position ?? null,
    sweaterNumber: landing?.sweaterNumber ?? null,
    isActive: Boolean(landing?.isActive),
    headshot: landing?.headshot ?? null,
    heroImage: landing?.heroImage ?? null,
    team: {
      name: nameOf(landing?.fullTeamName) || null,
      abbrev: landing?.currentTeamAbbrev ?? null,
      logo: landing?.teamLogo ?? null,
    },
    seasonLabel: seasonLabel(season),
    stats: {
      gamesPlayed: cur.gamesPlayed ?? null,
      goals: cur.goals ?? null,
      assists: cur.assists ?? null,
      points: cur.points ?? null,
      plusMinus: cur.plusMinus ?? null,
    },
    career: {
      gamesPlayed: career.gamesPlayed ?? null,
      goals: career.goals ?? null,
      assists: career.assists ?? null,
      points: career.points ?? null,
    },
  };
}

/**
 * Full search: name -> ranked matches -> per-player landing -> normalized cards.
 * Active players are preferred and returned first.
 */
export async function findPlayersByName(query, { limit = 6 } = {}) {
  const rows = await searchPlayers(query, { limit: limit * 2 });
  if (rows.length === 0) return [];

  const ranked = [...rows]
    .sort((a, b) => Number(b.active) - Number(a.active))
    .slice(0, limit);

  const settled = await Promise.allSettled(
    ranked.map((r) => getPlayerLanding(r.playerId)),
  );

  return settled
    .filter((s) => s.status === 'fulfilled' && s.value)
    .map((s) => normalizePlayer(s.value))
    // Drop name-matches with no NHL footprint (e.g. a player's relative who
    // shares a surname but never played).
    .filter((p) => p.isActive || p.stats.points != null || p.career.points != null);
}

// ---------------------------------------------------------------------------
// Leaderboards
// ---------------------------------------------------------------------------

/** One normalized leaderboard row. */
export function normalizeLeader(row) {
  const first = nameOf(row?.firstName);
  const last = nameOf(row?.lastName);
  return {
    id: row?.id ?? null,
    name: `${first} ${last}`.trim() || 'Unknown player',
    position: row?.position ?? null,
    sweaterNumber: row?.sweaterNumber ?? null,
    headshot: row?.headshot ?? null,
    team: {
      name: nameOf(row?.teamName) || null,
      abbrev: row?.teamAbbrev ?? null,
      logo: row?.teamLogo ?? null,
    },
    value: row?.value ?? null,
  };
}

/**
 * Current-season leaders for one stat category.
 * `group` is "skater" or "goalie". Returns normalized rows.
 */
export async function getLeaders(stat, { group = 'skater', limit = 10 } = {}) {
  const path = group === 'goalie' ? 'goalie-stats-leaders' : 'skater-stats-leaders';
  const url = `${WEB}/${path}/current?categories=${encodeURIComponent(stat)}&limit=${limit}`;
  const json = await getJson(url);
  const rows = Array.isArray(json?.[stat]) ? json[stat] : [];
  return rows.map(normalizeLeader);
}

/**
 * Format a raw database row into a normalized player season stat.
 * Database stores past seasons; current season comes from landing page.
 */
export function normalizeDbPlayerStats(row) {
  return {
    season: seasonLabel(row.season),
    gamesPlayed: row.games_played,
    goals: row.goals,
    assists: row.assists,
    points: row.points,
    plusMinus: row.plus_minus,
    powerPlayGoals: row.power_play_goals,
    powerPlayPoints: row.power_play_points,
    shorthandedGoals: row.short_handed_goals,
    shots: row.shots,
  };
}

// Full 32-team standings. Cached like every other NHL call here (300s) —
// standings move at most once per game night.
export async function getStandings() {
  const data = await getJson('https://api-web.nhle.com/v1/standings/now');
  return data.standings ?? [];
}
