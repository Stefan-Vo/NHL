import db from './db.js';
import { getPlayerLanding, seasonLabel } from './nhl.js';

// ---------------------------------------------------------------------------
// Read-through mirror of the NHL player landing endpoint.
//
// The route used to call the NHL API on every player page view. Now it asks
// Postgres first and only goes upstream when a row is missing or stale, which
// turns a per-request upstream call into at most one per player per TTL.
//
// Staleness is time-based rather than event-based because there is no feed to
// tell us a player's numbers changed. Six hours means a player page can trail
// last night's box score by part of a day; that is the deliberate trade for
// not being rate-limited. Lower it if freshness matters more than load.
// ---------------------------------------------------------------------------

const TTL_MS = Number(process.env.PLAYER_MIRROR_TTL_MS) || 6 * 60 * 60 * 1000;

const text = (v) => (typeof v === 'object' && v !== null ? v.default ?? null : v ?? null);

// Flatten a landing payload into the columns we mirror.
export function projectLanding(playerId, landing) {
  const career = landing?.careerTotals?.regularSeason ?? null;
  return {
    player_id: playerId,
    full_name: `${landing?.firstName?.default ?? ''} ${landing?.lastName?.default ?? ''}`.trim() || null,
    first_name: text(landing?.firstName),
    last_name: text(landing?.lastName),
    position: landing?.position ?? null,
    headshot: landing?.headshot ?? null,
    team_name: text(landing?.fullTeamName),
    team_abbrev: landing?.currentTeamAbbrev ?? null,
    team_logo: landing?.teamLogo ?? null,
    height_inches: landing?.heightInInches ?? null,
    height_cm: landing?.heightInCentimeters ?? null,
    weight_lbs: landing?.weightInPounds ?? null,
    weight_kg: landing?.weightInKilograms ?? null,
    birth_date: landing?.birthDate ?? null,
    birth_city: text(landing?.birthCity),
    birth_state: text(landing?.birthStateProvince),
    birth_country: landing?.birthCountry ?? null,
    is_active: landing?.isActive ?? null,
    career_gp: career?.gamesPlayed ?? null,
    career_goals: career?.goals ?? null,
    career_assists: career?.assists ?? null,
    career_points: career?.points ?? null,
    career_wins: career?.wins ?? null,
  };
}

const PROFILE_COLUMNS = [
  'player_id', 'full_name', 'first_name', 'last_name', 'position', 'headshot',
  'team_name', 'team_abbrev', 'team_logo',
  'height_inches', 'height_cm', 'weight_lbs', 'weight_kg',
  'birth_date', 'birth_city', 'birth_state', 'birth_country', 'is_active',
  'career_gp', 'career_goals', 'career_assists', 'career_points', 'career_wins',
];

export async function upsertProfile(row) {
  const values = PROFILE_COLUMNS.map((c) => row[c] ?? null);
  const placeholders = PROFILE_COLUMNS.map((_, i) => `$${i + 1}`).join(', ');
  const updates = PROFILE_COLUMNS.filter((c) => c !== 'player_id')
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(', ');

  await db.query(
    `INSERT INTO player_profiles (${PROFILE_COLUMNS.join(', ')})
     VALUES (${placeholders})
     ON CONFLICT (player_id) DO UPDATE SET ${updates}, synced_at = now()`,
    values
  );
}

// "20:55" or "3430:45" -> seconds. null for anything unparseable.
function clockToSeconds(v) {
  const m = /^(\d+):(\d{2})$/.exec(String(v ?? ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// A traded player has one seasonTotals row PER TEAM for that season (Panarin
// 2025-26: 52 GP with NYR, then 26 with LAK). player_stats is keyed on
// (player_id, season), so upserting the stints one by one left only the last
// team's numbers behind — every traded player's season read as a fraction of
// itself. Stints are summed into one row per season here instead.
//
// Ice time: skaters report a per-game average per stint, so the season value
// is the games-weighted mean. Goalies report total time on ice per stint; it
// is stored per game too, so both positions read the same column the same way.
function aggregateStints(stints, isGoalie) {
  const sum = (k) => {
    const vals = stints.map((t) => t[k]).filter((v) => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const gp = sum('gamesPlayed') ?? 0;
  let tocSeconds = 0;
  let tocKnown = gp > 0;
  for (const t of stints) {
    const secs = clockToSeconds(isGoalie ? t.timeOnIce : t.avgToi);
    if (secs == null) { if (t.gamesPlayed) tocKnown = false; continue; }
    tocSeconds += isGoalie ? secs : secs * (t.gamesPlayed ?? 0);
  }
  return {
    gamesPlayed: gp,
    goals: sum('goals'),
    assists: sum('assists'),
    points: sum('points'),
    plusMinus: sum('plusMinus'),
    powerPlayGoals: sum('powerPlayGoals'),
    powerPlayPoints: sum('powerPlayPoints'),
    shorthandedGoals: sum('shorthandedGoals'),
    shots: sum('shots'),
    avgToiSeconds: tocKnown ? Math.round(tocSeconds / gp) : null,
    shotsAgainst: isGoalie ? sum('shotsAgainst') : null,
    goalsAgainst: isGoalie ? sum('goalsAgainst') : null,
    wins: isGoalie ? sum('wins') : null,
    gamesStarted: isGoalie ? sum('gamesStarted') : null,
    shutouts: isGoalie ? sum('shutouts') : null,
  };
}

// The landing page carries every season the player has played, so one request
// refreshes the whole history rather than just the live season.
export async function upsertSeasons(playerId, landing) {
  const totals = landing?.seasonTotals ?? [];
  const currentSeason = landing?.featuredStats?.season ?? null;
  const isGoalie = landing?.position === 'G';

  // Regular season only, and NHL only: seasonTotals also contains junior and
  // European rows, which would otherwise be mixed in as if they were NHL years.
  const nhl = totals.filter((t) => t.gameTypeId === 2 && t.leagueAbbrev === 'NHL');
  if (!nhl.length) return 0;

  const bySeason = new Map();
  for (const t of nhl) {
    const key = String(t.season);
    if (!bySeason.has(key)) bySeason.set(key, []);
    bySeason.get(key).push(t);
  }

  for (const [season, stints] of bySeason) {
    const t = aggregateStints(stints, isGoalie);
    await db.query(
      `INSERT INTO player_stats (
         player_id, player_name, season, position, team_abbrev,
         games_played, goals, assists, points, plus_minus,
         power_play_goals, power_play_points, short_handed_goals, shots,
         is_current,
         avg_toi_seconds, shots_against, goals_against, wins, games_started, shutouts,
         synced_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21, now())
       ON CONFLICT (player_id, season) DO UPDATE SET
         player_name = EXCLUDED.player_name,
         position = EXCLUDED.position,
         team_abbrev = EXCLUDED.team_abbrev,
         games_played = EXCLUDED.games_played,
         goals = EXCLUDED.goals,
         assists = EXCLUDED.assists,
         points = EXCLUDED.points,
         plus_minus = EXCLUDED.plus_minus,
         power_play_goals = EXCLUDED.power_play_goals,
         power_play_points = EXCLUDED.power_play_points,
         short_handed_goals = EXCLUDED.short_handed_goals,
         shots = EXCLUDED.shots,
         is_current = EXCLUDED.is_current,
         avg_toi_seconds = EXCLUDED.avg_toi_seconds,
         shots_against = EXCLUDED.shots_against,
         goals_against = EXCLUDED.goals_against,
         wins = EXCLUDED.wins,
         games_started = EXCLUDED.games_started,
         shutouts = EXCLUDED.shutouts,
         synced_at = now()`,
      [
        playerId,
        `${landing?.firstName?.default ?? ''} ${landing?.lastName?.default ?? ''}`.trim() || null,
        season,
        landing?.position ?? null,
        landing?.currentTeamAbbrev ?? null,
        t.gamesPlayed,
        t.goals,
        t.assists,
        t.points,
        t.plusMinus,
        t.powerPlayGoals,
        t.powerPlayPoints,
        t.shorthandedGoals,
        t.shots,
        season === String(currentSeason),
        t.avgToiSeconds,
        t.shotsAgainst,
        t.goalsAgainst,
        t.wins,
        t.gamesStarted,
        t.shutouts,
      ]
    );
  }
  return bySeason.size;
}

// Fetch upstream and mirror in one step. Used by the route on a miss and by the
// bulk ingest script.
export async function syncPlayer(playerId, options) {
  const landing = await getPlayerLanding(playerId, options);
  if (!landing) return null;
  await upsertProfile(projectLanding(playerId, landing));
  await upsertSeasons(playerId, landing);
  return landing;
}

export async function readProfile(playerId) {
  const { rows } = await db.query(
    `SELECT *, (synced_at < now() - ($2::bigint || ' milliseconds')::interval) AS is_stale
       FROM player_profiles WHERE player_id = $1`,
    [playerId, TTL_MS]
  );
  return rows[0] ?? null;
}

export async function readSeasons(playerId) {
  const { rows } = await db.query(
    'SELECT * FROM player_stats WHERE player_id = $1 ORDER BY season DESC',
    [playerId]
  );
  return rows;
}

// Shape a mirrored row back into what the route already returns, so callers
// cannot tell whether an answer came from Postgres or the API.
export function profileToResponse(profile) {
  return {
    name: profile.full_name,
    position: profile.position,
    headshot: profile.headshot,
    team: { name: profile.team_name, abbrev: profile.team_abbrev, logo: profile.team_logo },
    height: { inches: profile.height_inches, cm: profile.height_cm },
    weight: { lbs: profile.weight_lbs, kg: profile.weight_kg },
    hometown: { city: profile.birth_city, state: profile.birth_state, country: profile.birth_country },
    career:
      profile.career_gp != null
        ? {
            gamesPlayed: profile.career_gp,
            goals: profile.career_goals,
            assists: profile.career_assists,
            points: profile.career_points,
            wins: profile.career_wins,
          }
        : null,
    birthDate: profile.birth_date ? new Date(profile.birth_date).toISOString().slice(0, 10) : null,
  };
}

export function seasonRowToResponse(row) {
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
    ...(row.is_current ? { isCurrent: true } : {}),
  };
}

export { TTL_MS };
