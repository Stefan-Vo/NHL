import { getLeaders, findPlayersByName, SKATER_STATS, GOALIE_STATS } from '@/lib/nhl';

/**
 * GET /api/nhl?stat=points&limit=10
 *   Current-season leaderboard for one stat category.
 *   Skater stats: points, goals, assists
 *   Goalie stats: wins, savePctg, goalsAgainstAverage, shutouts
 *   -> { stat, group, data: NormalizedLeader[] }
 */
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const stat = searchParams.get('stat');
  const limit = Math.min(Number(searchParams.get('limit')) || 10, 25);

  if (!stat) {
    return Response.json({ error: 'A stat query param is required.' }, { status: 400 });
  }

  const group = GOALIE_STATS.includes(stat) ? 'goalie' : 'skater';
  const known = group === 'goalie' ? GOALIE_STATS : SKATER_STATS;
  if (!known.includes(stat)) {
    return Response.json(
      { error: `Unknown stat "${stat}".`, allowed: [...SKATER_STATS, ...GOALIE_STATS] },
      { status: 400 },
    );
  }

  try {
    const data = await getLeaders(stat, { group, limit });
    return Response.json({ stat, group, data });
  } catch (err) {
    console.error('Leaderboard fetch failed:', err);
    return Response.json({ error: 'Failed to fetch NHL leaders.' }, { status: 502 });
  }
}

/**
 * POST /api/nhl   { name: string }
 *   Search players by name and return their current-season stat cards.
 *   -> { query, data: NormalizedPlayer[] }
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return Response.json({ error: 'A "name" string is required.' }, { status: 400 });
  }

  try {
    const data = await findPlayersByName(name, { limit: 6 });
    return Response.json({ query: name, data });
  } catch (err) {
    console.error('Player search failed:', err);
    return Response.json({ error: 'Failed to search NHL players.' }, { status: 502 });
  }
}
