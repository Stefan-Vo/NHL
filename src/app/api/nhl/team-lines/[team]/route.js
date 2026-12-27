import { getTeamLines } from '@/lib/teamLines';

/**
 * GET /api/nhl/team-lines/[team]
 *
 * The team's actual forward lines, defence pairs and goalie order, derived
 * from shift charts over its most recent regular-season games. See
 * src/lib/teamLines.js for the method and its limits.
 *
 * Served from a 6-hour cache in Postgres; games are cached permanently, so a
 * recompute only fetches games played since the last one.
 */
export async function GET(_request, { params }) {
  const { team } = await params;
  if (!/^[A-Za-z]{3}$/.test(team ?? '')) {
    return Response.json({ error: 'Team abbreviation required.' }, { status: 400 });
  }

  try {
    const lines = await getTeamLines(team);
    return Response.json(lines);
  } catch (err) {
    console.error(`Team lines failed for ${team}:`, err);
    return Response.json({ error: 'Could not work out lines for this team.' }, { status: 502 });
  }
}
