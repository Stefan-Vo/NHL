// Season stats for the simulator, read from the Postgres player mirror
// (player_stats) instead of the stats REST `summary` reports.
//
// Rows come back in the REST report shape (playerId, positionCode,
// timeOnIcePerGame, savePct, ...) so assembleLeague/ratings don't know or care
// which source they came from.
//
// Completeness is the whole game here. Ratings are percentiles, so a season
// with players missing silently re-scales everyone else (CLAUDE.md: a partial
// harvest "fails into bad statistics, not an obvious error"). The caller
// passes the REST report's own row count for each season, and a season whose
// mirror is short of it is refused — the caller then fetches that season from
// the API instead. The mirror falls short when:
//   - player_stats rows predate migration 004 (avg_toi_seconds is NULL), or
//   - players debuted since the last `npm run db:ingest`, or
//   - the previous season was never ingested (`--season <id>`): the default
//     ingest only visits players with a game THIS season, so anyone who
//     played last year but not this one is absent.

import db from '@/lib/db';

// A few debuts since the last ingest shouldn't force a full API download:
// they're fringe call-ups whose absence moves no percentile meaningfully.
// Anything beyond this is treated as an incomplete mirror.
const MAX_MISSING = (expected) => Math.max(5, Math.floor(expected * 0.01));

export async function loadSeasonFromDb(seasonId, expected) {
  // The name (player_profiles) is for matching AHL players with NHL games
  // (assembleLeague's nhlByName); the REST reports carry it as
  // skaterFullName / goalieFullName.
  const { rows } = await db.query(
    `SELECT s.player_id, s.position, s.games_played, s.goals, s.assists, s.points, s.shots, s.plus_minus,
            s.avg_toi_seconds, s.shots_against, s.goals_against, s.wins, p.full_name
       FROM player_stats s
       LEFT JOIN player_profiles p ON p.player_id = s.player_id
      WHERE s.season = $1 AND s.games_played > 0`,
    [String(seasonId)]
  );

  const skaters = [];
  const goalies = [];
  for (const r of rows) {
    if (r.position === 'G') {
      if (r.shots_against == null || r.goals_against == null) continue; // pre-004 row
      const toiTotal = r.avg_toi_seconds != null ? r.avg_toi_seconds * r.games_played : null;
      goalies.push({
        playerId: r.player_id,
        goalieFullName: r.full_name ?? null,
        gamesPlayed: r.games_played,
        shotsAgainst: r.shots_against,
        goalsAgainst: r.goals_against,
        saves: r.shots_against - r.goals_against,
        wins: r.wins,
        savePct: r.shots_against ? (r.shots_against - r.goals_against) / r.shots_against : null,
        goalsAgainstAverage: toiTotal ? (r.goals_against * 3600) / toiTotal : null,
      });
    } else {
      if (r.avg_toi_seconds == null) continue; // pre-004 row
      skaters.push({
        playerId: r.player_id,
        skaterFullName: r.full_name ?? null,
        positionCode: r.position,
        gamesPlayed: r.games_played,
        goals: r.goals,
        assists: r.assists,
        points: r.points,
        shots: r.shots,
        plusMinus: r.plus_minus,
        timeOnIcePerGame: r.avg_toi_seconds,
      });
    }
  }

  const short = (have, want) => want - have > MAX_MISSING(want);
  const problems = [];
  if (short(skaters.length, expected.skater)) problems.push(`skaters ${skaters.length}/${expected.skater}`);
  if (short(goalies.length, expected.goalie)) problems.push(`goalies ${goalies.length}/${expected.goalie}`);
  return problems.length ? { ok: false, reason: problems.join(', ') } : { ok: true, skaters, goalies };
}
