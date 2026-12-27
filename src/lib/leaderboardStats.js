// Stat definitions shared by /api/nhl/custom-leaderboard (which queries them)
// and the /leaderboards UI (which lists and formats them). These previously
// existed as two hand-maintained copies that had to be kept in step.
//
// `report` is the important part. The NHL stats REST API splits skater stats
// across several reports, and asking the wrong one fails loudly rather than
// returning empty:
//
//   /skater/summary?sort=hits  ->  400 {"message":"Invalid report property: hits"}
//
// Box-score stats live in `summary`; hits, blocked shots, takeaways and
// giveaways live in `realtime`. Both reports accept the same cayenneExp
// filters (season, position, team) and factCayenneExp (gamesPlayed), and both
// return skaterFullName/positionCode/teamAbbrevs/gamesPlayed, so the route
// only has to swap the path. Stats with no `report` default to `summary`.
//
// `decimals`/`stripLeadingZero` drive display formatting via formatStatValue —
// don't re-implement per-stat rounding in a component, which is how the page
// and these definitions drifted apart the first time.
//
// Note on giveaways: this is the one stat here where a HIGHER value is worse.
// It still sorts descending like everything else, so the "leaders" are the
// players who cough the puck up most. That's a legitimate thing to rank, but
// it isn't a compliment — hence `higherIsBetter: false`, which the UI can use
// if it ever wants to caveat it.
//
// `since` is the first season a stat actually exists, and it matters because
// the API does NOT tell you when you've asked for one that doesn't. Measured
// against the real endpoints:
//
//   hits in 2003-04  ->  200 OK, 884 rows, every hits value 0
//   faceoffs in 1995-96 -> 200 OK, every totalFaceoffWins null
//
// So a season picker without this would happily render a "hits leaderboard"
// for 1995 — 900 players tied on zero, ordered arbitrarily, no error anywhere.
// That's the same failure mode as the throttled harvest in CLAUDE.md: it fails
// into plausible-looking bad data rather than into an exception.
//
//   SEASON_FLOOR.realtime (2005-06) — the NHL began recording hits, blocked
//     shots, takeaways and giveaways after the lockout. 2004-05 has no season
//     at all, so the list from /stats/rest/en/season skips it.
//   SEASON_FLOOR.faceoffs (1997-98) — faceoff counts and time on ice start
//     here; earlier seasons return null rather than 0.
//
// Box-score stats (goals, assists, shots, +/-) go back to 1917 and carry no
// `since`. Goalie stats were spot-checked to 1967-68 and need none either.

export const SEASON_FLOOR = {
  realtime: 20052006,
  faceoffs: 19971998,
};

export const SKATER_STATS = {
  points: { label: 'Points', group: 'Scoring' },
  goals: { label: 'Goals', group: 'Scoring' },
  assists: { label: 'Assists', group: 'Scoring' },
  pointsPerGame: { label: 'Points/GP', decimals: 2, group: 'Scoring' },
  ppPoints: { label: 'PP Points', group: 'Scoring' },
  gameWinningGoals: { label: 'GW Goals', group: 'Scoring' },
  shots: { label: 'Shots', group: 'Scoring' },
  plusMinus: { label: '+/-', group: 'Scoring' },

  hits: { label: 'Hits', report: 'realtime', group: 'Physical & defensive', since: SEASON_FLOOR.realtime },
  blockedShots: {
    label: 'Blocked Shots',
    report: 'realtime',
    group: 'Physical & defensive',
    since: SEASON_FLOOR.realtime,
  },
  takeaways: {
    label: 'Takeaways',
    report: 'realtime',
    group: 'Physical & defensive',
    since: SEASON_FLOOR.realtime,
  },
  giveaways: {
    label: 'Giveaways',
    report: 'realtime',
    group: 'Physical & defensive',
    higherIsBetter: false,
    since: SEASON_FLOOR.realtime,
  },
  penaltyMinutes: { label: 'PIM', group: 'Physical & defensive' },

  totalFaceoffWins: {
    label: 'FO Wins',
    report: 'faceoffwins',
    group: 'Faceoffs',
    since: SEASON_FLOOR.faceoffs,
  },
  totalFaceoffs: {
    label: 'FO Taken',
    report: 'faceoffwins',
    group: 'Faceoffs',
    since: SEASON_FLOOR.faceoffs,
  },
  // faceoffWinPct is unusable without a minimum-draws qualifier: wingers who
  // took a single faceoff and won it sit at 100%, and minGames does not screen
  // them out because they played a full season, they just never take draws.
  // `qualifier` is applied to factCayenneExp only when this stat is the sort
  // key, so the column stays visible for everyone without filtering the board.
  faceoffWinPct: {
    label: 'FO %',
    report: 'faceoffwins',
    group: 'Faceoffs',
    decimals: 1,
    isPct: true,
    qualifier: 'totalFaceoffs>=200',
    since: SEASON_FLOOR.faceoffs,
  },

  // Per-60 needs BOTH the realtime counts and time on ice, so it inherits the
  // later of the two floors.
  hitsPer60: {
    label: 'Hits/60',
    report: 'realtime',
    decimals: 2,
    group: 'Per 60 minutes',
    since: SEASON_FLOOR.realtime,
  },
  blockedShotsPer60: {
    label: 'Blocks/60',
    report: 'realtime',
    decimals: 2,
    group: 'Per 60 minutes',
    since: SEASON_FLOOR.realtime,
  },
  takeawaysPer60: {
    label: 'Takeaways/60',
    report: 'realtime',
    decimals: 2,
    group: 'Per 60 minutes',
    since: SEASON_FLOOR.realtime,
  },
  giveawaysPer60: {
    label: 'Giveaways/60',
    report: 'realtime',
    decimals: 2,
    group: 'Per 60 minutes',
    higherIsBetter: false,
    since: SEASON_FLOOR.realtime,
  },
};

// Save % and GAA are rates, so they need a games-played minimum for the same
// reason faceoffWinPct does: without one, a goalie who played a single game and
// stopped every shot leads the league at 1.000. Measured, not hypothetical —
// that is exactly what minGames=1 returned.
//
// The threshold can't be a constant, because it depends on how long the season
// was: 25 games in an 82-game year, but 17 in the 56-game 2020-21 and 24 in the
// truncated 2019-20. The NHL publishes its own figure per season as
// `minimumRegularGamesForGoalieStatsLeaders`, so `minGamesFrom` tells the route
// to look it up rather than guess. See getSeasonMinimumGames() in
// /api/nhl/custom-leaderboard.
export const GOALIE_STATS = {
  wins: { label: 'Wins' },
  savePct: {
    label: 'Save %',
    decimals: 3,
    stripLeadingZero: true,
    minGamesFrom: 'goalieLeaders',
  },
  // Lower is better, so a GAA leaderboard must sort ascending. Sorting it
  // descending lists the WORST goalies first, which is what it used to do.
  goalsAgainstAverage: {
    label: 'GAA',
    decimals: 2,
    higherIsBetter: false,
    minGamesFrom: 'goalieLeaders',
  },
  shutouts: { label: 'Shutouts' },
  saves: { label: 'Saves' },
};

export const DEFAULT_REPORT = 'summary';

// 'ASC' for the handful of stats where a smaller number is the better one
// (GAA, giveaways). Everything else ranks high-to-low.
export function sortDirection(stats, key) {
  return stats[key]?.higherIsBetter === false ? 'ASC' : 'DESC';
}

// Extra factCayenneExp clause a stat needs to be rankable at all. Applied
// only when the stat is being sorted by.
export function statQualifier(stats, key) {
  return stats[key]?.qualifier ?? null;
}

// True when ranking by this stat is meaningless below the league's official
// games-played minimum for that season.
export function needsSeasonMinimum(stats, key) {
  return stats[key]?.minGamesFrom === 'goalieLeaders';
}

export function statReport(stats, key) {
  return stats[key]?.report ?? DEFAULT_REPORT;
}

// Was this stat being recorded in the given season? Callers pass a season id
// like 20052026; no season means "current", where everything exists.
export function isStatAvailable(stats, key, seasonId) {
  const since = stats[key]?.since;
  if (!since || !seasonId) return true;
  return Number(seasonId) >= since;
}

// The subset of a stat set that the given season actually has data for. The UI
// uses this to drop columns and dropdown entries rather than render a column of
// zeros, and the route uses it to skip fetching a report that cannot answer.
export function availableStats(stats, seasonId) {
  return Object.keys(stats).filter((key) => isStatAvailable(stats, key, seasonId));
}

// Human-readable reason a stat is missing, for the one-line note in the UI.
export function unavailableReason(stats, key, seasonId) {
  if (isStatAvailable(stats, key, seasonId)) return null;
  return `${stats[key].label} was not recorded before ${seasonLabel(stats[key].since)}`;
}

// "20052006" -> "2005-06". Duplicated from src/lib/nhl.js on purpose: this
// module is imported by client components, and nhl.js pulls in fetch helpers
// that have no business in a browser bundle.
export function seasonLabel(seasonId) {
  const s = String(seasonId ?? '');
  if (s.length !== 8) return '';
  return `${s.slice(0, 4)}-${s.slice(6)}`;
}

// Flat [{ key, label }] — used for defaults (the first entry is the stat a
// leaderboard opens on), so declaration order matters. Pass a season to drop
// stats that season never recorded.
export function statOptions(stats, seasonId) {
  return availableStats(stats, seasonId).map((key) => ({ key, label: stats[key].label }));
}

// [{ group, options }] for rendering <optgroup>. Stats without a `group` fall
// into a single unlabelled bucket, which is what the goalie list wants.
export function statOptionGroups(stats, seasonId) {
  const groups = [];
  for (const key of availableStats(stats, seasonId)) {
    const def = stats[key];
    const name = def.group ?? '';
    let bucket = groups.find((g) => g.group === name);
    if (!bucket) {
      bucket = { group: name, options: [] };
      groups.push(bucket);
    }
    bucket.options.push({ key, label: def.label });
  }
  return groups;
}

export function formatStatValue(stats, key, value) {
  if (value == null) return '-';
  const def = stats[key];
  // The API sends faceoff share as 0-1; nobody reads "0.558" as a win rate.
  if (def?.isPct) return `${(Number(value) * 100).toFixed(def.decimals ?? 1)}%`;
  if (!def?.decimals) return value;
  const out = Number(value).toFixed(def.decimals);
  return def.stripLeadingZero ? out.replace(/^0/, '') : out;
}
