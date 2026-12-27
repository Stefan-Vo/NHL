// ---------------------------------------------------------------------------
// Custom leaderboard builder — unlike /api/nhl (which only supports the
// fixed categories the *-stats-leaders/current endpoint exposes), this uses
// the fuller api.nhle.com/stats/rest API so users can pick any stat, filter
// by position/team, and set a minimum games-played threshold.
//
// `?columns=all` returns EVERY stat for each row, not just the sorted one, so
// the UI can render a full table. That needs two upstream calls for skaters,
// because the stats are split across the `summary` and `realtime` reports:
//
//   1. Query the report holding the sort stat, sorted and limited. That fixes
//      both which players appear and what order they appear in.
//   2. Query the other report for exactly those player ids, via
//      `cayenneExp: playerId in (...)`, then merge on playerId.
//
// Fetching both reports in full and intersecting would be wrong as well as
// slow: the API caps at 100 rows, so the top 25 by hits are not necessarily
// inside the top 100 by points. Pinning step 2 to the ids from step 1 is what
// keeps the two halves of the row describing the same player.
//
// `?season=` picks the season; it defaults to the current one. Not every stat
// exists in every season, and the API does not say so — asking for hits in
// 2003-04 returns a full page of zeros, not an error. So the season is checked
// against each stat's `since` (see src/lib/leaderboardStats.js): an impossible
// sort is refused outright, and columns the season cannot fill are left out
// rather than rendered as a wall of zeros.
// ---------------------------------------------------------------------------

import {
  SKATER_STATS,
  GOALIE_STATS,
  statReport,
  sortDirection,
  statQualifier,
  isStatAvailable,
  availableStats,
  needsSeasonMinimum,
  seasonLabel,
} from '@/lib/leaderboardStats';

const STATS_REST = 'https://api.nhle.com/stats/rest/en';

const POSITIONS = new Set(['C', 'L', 'R', 'D']);

async function getCurrentSeasonId() {
  const res = await fetch('https://api-web.nhle.com/v1/standings/now', { next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`standings request failed (${res.status})`);
  const data = await res.json();
  const seasonId = data?.standings?.[0]?.seasonId;
  if (!seasonId) throw new Error('Could not determine current season id');
  return seasonId;
}

// The league's own games-played cutoff for rate-stat leaders in a season. It
// is not a constant: 25 games in an 82-game season, 17 in the 56-game 2020-21.
// Returns null if the season record can't be read, in which case the caller
// falls back to the user's own minimum rather than failing the request.
async function getSeasonMinimumGames(seasonId) {
  try {
    const res = await fetch(`${STATS_REST}/season?cayenneExp=id=${seasonId}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const min = json?.data?.[0]?.minimumRegularGamesForGoalieStatsLeaders;
    return Number.isFinite(min) && min > 0 ? min : null;
  } catch (err) {
    console.error('Season minimum lookup failed:', err.message);
    return null;
  }
}

function buildUrl({ type, report, sort, limit, factCayenneExp, cayenneExp }) {
  const params = new URLSearchParams({
    isAggregate: 'false',
    isGame: 'false',
    start: '0',
    limit: String(limit),
    cayenneExp,
  });
  if (sort) params.set('sort', JSON.stringify(sort));
  if (factCayenneExp) params.set('factCayenneExp', factCayenneExp);
  return `${STATS_REST}/${type}/${report}?${params}`;
}

async function fetchReport(url) {
  const res = await fetch(url, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error(`NHL stats API returned ${res.status}`);
  return res.json();
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') === 'goalie' ? 'goalie' : 'skater';
  const statFields = type === 'goalie' ? GOALIE_STATS : SKATER_STATS;

  const requestedStat = searchParams.get('stat');
  const stat = statFields[requestedStat] ? requestedStat : type === 'goalie' ? 'wins' : 'points';
  const wantsAllColumns = searchParams.get('columns') === 'all';

  // Season ids are always 8 digits (20252026). Anything else is ignored rather
  // than interpolated into a cayenneExp.
  const rawSeason = searchParams.get('season');
  const requestedSeason = /^\d{8}$/.test(rawSeason ?? '') ? Number(rawSeason) : null;

  const position = type === 'skater' ? searchParams.get('position') : null; // C | L | R | D | null
  const team = searchParams.get('team'); // abbrev, e.g. "TOR", or null
  const minGames = Math.max(1, Number(searchParams.get('minGames')) || 1);
  const limit = Math.min(Math.max(1, Number(searchParams.get('limit')) || 25), 50);

  try {
    const currentSeasonId = await getCurrentSeasonId();
    // A season past the current one has no games; fall back rather than
    // returning an empty board that looks like a bug.
    const seasonId =
      requestedSeason && requestedSeason <= currentSeasonId ? requestedSeason : currentSeasonId;

    // Refuse to rank by a stat the season never recorded. Silently sorting by a
    // column of zeros would produce a plausible-looking but meaningless board,
    // which is the failure mode this whole `since` mechanism exists to prevent.
    if (!isStatAvailable(statFields, stat, seasonId)) {
      return Response.json(
        {
          error: `${statFields[stat].label} was not recorded in ${seasonLabel(seasonId)}.`,
          stat,
          seasonId,
          availableFrom: statFields[stat].since,
        },
        { status: 400 }
      );
    }

    // Columns this season can actually fill.
    const seasonStats = availableStats(statFields, seasonId);

    let cayenneExp = `gameTypeId=2 and seasonId=${seasonId}`;
    if (position && POSITIONS.has(position)) {
      cayenneExp += ` and positionCode="${position}"`;
    }
    if (team) {
      cayenneExp += ` and teamAbbrevs likeIgnoreCase "%${team.replace(/"/g, '')}%"`;
    }

    // Hits and friends live in the `realtime` report; asking `summary` for
    // them returns 400, not an empty list. See src/lib/leaderboardStats.js.
    const primaryReport = statReport(statFields, stat);
    const direction = sortDirection(statFields, stat);

    // Some stats are meaningless without a minimum sample. faceoffWinPct is
    // the case in point: a winger who took one draw and won it ranks first at
    // 100%, and minGames cannot screen that out because he played all season.
    const qualifier = statQualifier(statFields, stat);

    // Save % and GAA need the league's season-specific minimum, applied as a
    // FLOOR under whatever the caller asked for. Without it, sorting by save
    // percentage returns whoever played one game and stopped everything.
    let effectiveMinGames = minGames;
    if (needsSeasonMinimum(statFields, stat)) {
      const seasonMin = await getSeasonMinimumGames(seasonId);
      if (seasonMin) effectiveMinGames = Math.max(minGames, seasonMin);
    }

    const primaryFact = [`gamesPlayed>=${effectiveMinGames}`, qualifier]
      .filter(Boolean)
      .join(' and ');

    const primary = await fetchReport(
      buildUrl({
        type,
        report: primaryReport,
        sort: [{ property: stat, direction }],
        limit,
        factCayenneExp: primaryFact,
        cayenneExp,
      })
    );

    const baseRows = primary.data ?? [];

    // Pull the remaining reports for exactly these players, keyed by id.
    const extras = new Map();
    if (wantsAllColumns && baseRows.length) {
      const otherReports = [
        ...new Set(seasonStats.map((k) => statReport(statFields, k))),
      ].filter((r) => r !== primaryReport);

      const ids = baseRows.map((r) => r.playerId).filter(Boolean);
      if (otherReports.length && ids.length) {
        const idFilter = `${cayenneExp} and playerId in (${ids.join(',')})`;
        const results = await Promise.all(
          otherReports.map((report) =>
            fetchReport(
              buildUrl({ type, report, limit: ids.length, cayenneExp: idFilter })
            ).catch((err) => {
              // A secondary report failing should blank those columns, not
              // take down the whole leaderboard.
              console.error(`Secondary report "${report}" failed:`, err.message);
              return { data: [] };
            })
          )
        );
        for (const json of results) {
          for (const row of json.data ?? []) {
            extras.set(row.playerId, { ...(extras.get(row.playerId) ?? {}), ...row });
          }
        }
      }
    }

    const rows = baseRows.map((row, i) => {
      const primaryTeam = row.teamAbbrevs?.split(',')[0] ?? null;
      const merged = { ...row, ...(extras.get(row.playerId) ?? {}) };

      const stats = wantsAllColumns
        ? Object.fromEntries(seasonStats.map((k) => [k, merged[k] ?? null]))
        : undefined;

      return {
        rank: i + 1,
        id: row.playerId,
        name: type === 'goalie' ? row.goalieFullName : row.skaterFullName,
        position: row.positionCode ?? 'G',
        team: primaryTeam,
        gamesPlayed: row.gamesPlayed,
        value: row[stat] ?? null,
        ...(stats ? { stats } : {}),
        headshot: row.playerId && primaryTeam
          ? `https://assets.nhle.com/mugs/nhl/${seasonId}/${primaryTeam}/${row.playerId}.png`
          : null,
        teamLogo: primaryTeam ? `https://assets.nhle.com/logos/nhl/svg/${primaryTeam}_light.svg` : null,
      };
    });

    return Response.json({
      type,
      stat,
      statLabel: statFields[stat].label,
      direction,
      seasonId,
      seasonLabel: seasonLabel(seasonId),
      currentSeasonId,
      // What was actually required, which may exceed what was asked for.
      minGames: effectiveMinGames,
      minGamesRaised: effectiveMinGames > minGames ? minGames : undefined,
      // Which columns this season supports, so the table renders the same set
      // the route actually filled.
      columns: wantsAllColumns ? seasonStats : undefined,
      rows,
    });
  } catch (err) {
    console.error('Custom leaderboard fetch failed:', err);
    return Response.json({ error: 'Failed to fetch custom leaderboard.' }, { status: 502 });
  }
}
