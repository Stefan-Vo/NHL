import fs from 'node:fs/promises';
import path from 'node:path';

// ---------------------------------------------------------------------------
// The full-season skater census, shared by every route that needs to rank a
// player against the league.
//
// It joins two harvests by player id:
//   research/speed-vs-offense/data/season-*.json   Edge + production
//   research/defensive-metrics/data/defence-*.json Possession + defensive
//
// This lives here rather than inside a route because more than one route needs
// it, and each one keeping its own module-level cache would mean parsing the
// same ~300KB of JSON twice per cold start for identical data.
//
// The defensive harvest is optional. If it has not been run for a season, the
// rows simply lack those fields and the callers score them as unavailable,
// rather than the whole request failing.
// ---------------------------------------------------------------------------

const CENSUS_DIR = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');
const DEFENCE_DIR = path.join(process.cwd(), 'research', 'defensive-metrics', 'data');

export const SEASONS = ['20252026', '20242025', '20232024'];
export const MIN_GAMES = 40;

let cache = null;

export async function loadCensus(seasonId) {
  if (cache?.seasonId === seasonId) return cache.rows;

  const census = JSON.parse(
    await fs.readFile(path.join(CENSUS_DIR, `season-${seasonId}.json`), 'utf8')
  ).filter((r) => r.gp >= MIN_GAMES);

  let defence = [];
  try {
    defence = JSON.parse(await fs.readFile(path.join(DEFENCE_DIR, `defence-${seasonId}.json`), 'utf8'));
  } catch {
    defence = [];
  }
  const byId = new Map(defence.map((d) => [d.id, d]));

  const rows = census.map((r) => ({ ...r, ...(byId.get(r.id) ?? {}) }));
  cache = { seasonId, rows };
  return rows;
}

export function resolveSeason(requested) {
  return SEASONS.includes(requested) ? requested : SEASONS[0];
}

// --- shared rate helpers ---------------------------------------------------
// Season totals must be rate-adjusted before they are compared. This repo's own
// research measured distance-vs-games-played at r = 0.69, so ranking raw totals
// mostly ranks who played the most.

export const per60 = (row, key) =>
  row.toiMin > 0 && row[key] != null ? (row[key] / row.toiMin) * 60 : null;

// evenStrengthTimeOnIcePerGame and timeOnIcePerGame are SECONDS PER GAME.
export const minutesFrom = (secondsPerGame, gp) =>
  secondsPerGame != null && gp ? (secondsPerGame * gp) / 60 : null;

export const evPer60 = (row, key) => {
  const mins = minutesFrom(row.evenStrengthTimeOnIcePerGame, row.gp);
  return mins && row[key] != null ? (row[key] / mins) * 60 : null;
};

export const toiPer60 = (row, key) => {
  const mins = minutesFrom(row.timeOnIcePerGame, row.gp);
  return mins && row[key] != null ? (row[key] / mins) * 60 : null;
};
