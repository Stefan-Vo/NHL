import { predictNextSeason } from '@/lib/predictions';
import {
  readProfile,
  readSeasons,
  syncPlayer,
  profileToResponse,
  seasonRowToResponse,
} from '@/lib/playerMirror';

/**
 * GET /api/player/[id]/stats
 *
 * Multi-season stats for a player, served from the Postgres mirror.
 *
 * This used to call the NHL landing endpoint on EVERY request, with only the
 * historical seasons coming from the database. That was one upstream request
 * per player page view, which is what trips the NHL's 429 limiter.
 *
 * Now the database is the default path and the API is the fallback:
 *   hit           -> no upstream request at all
 *   miss or stale -> fetch once, mirror it, serve
 *
 * `?refresh=1` forces a re-sync, for debugging or after a bad ingest.
 */
export async function GET(request, { params }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!playerId) {
    return Response.json({ error: 'Player ID required.' }, { status: 400 });
  }

  const force = new URL(request.url).searchParams.get('refresh') === '1';

  try {
    let profile = await readProfile(playerId);
    let source = 'db';

    if (force || !profile || profile.is_stale) {
      try {
        const landing = await syncPlayer(playerId);
        if (landing) {
          profile = await readProfile(playerId);
          source = profile ? 'api' : source;
        }
      } catch (err) {
        // Upstream being down or rate-limited should not blank a page we
        // already have data for. A stale row beats an error.
        console.error(`Player ${playerId} sync failed, serving mirror:`, err.message);
        if (!profile) throw err;
        source = 'db-stale';
      }
    }

    if (!profile) {
      return Response.json({ error: 'Player not found.' }, { status: 404 });
    }

    const seasonRows = await readSeasons(playerId);
    const stats = seasonRows.map(seasonRowToResponse);

    const base = profileToResponse(profile);
    const prediction = predictNextSeason(stats, {
      birthDate: base.birthDate,
      position: base.position,
    });

    return Response.json({
      playerId,
      name: base.name,
      position: base.position,
      headshot: base.headshot,
      team: base.team,
      height: base.height,
      weight: base.weight,
      hometown: base.hometown,
      stats,
      prediction,
      career: base.career,
      source,
    });
  } catch (err) {
    console.error('Player stats fetch failed:', err);
    return Response.json({ error: 'Failed to fetch player stats.' }, { status: 502 });
  }
}
