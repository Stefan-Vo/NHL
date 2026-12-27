// ---------------------------------------------------------------------------
// GET /api/nhl/seasons
//
// The list of seasons a leaderboard can be built for, newest first.
//
// Two things this has to correct about the upstream list:
//
//   1. It runs AHEAD of reality. /stats/rest/en/season currently includes
//      20262027, which has not been played — leaving it in gives the user a
//      season picker whose top entry returns an empty board. So the list is
//      capped at the current season from standings/now.
//
//   2. It already omits 2004-05 (the lockout), which is correct and worth not
//      "fixing": there is no such season, and querying it 500s.
//
// Seasons before 1917-18 are not a concern — the endpoint starts at the
// league's first season.
// ---------------------------------------------------------------------------

import { seasonLabel } from '@/lib/leaderboardStats';

const STATS_REST = 'https://api.nhle.com/stats/rest/en';

export async function GET() {
  try {
    const [seasonRes, standingsRes] = await Promise.all([
      // Seasons change once a year; an hour of cache is generous.
      fetch(`${STATS_REST}/season`, { next: { revalidate: 3600 } }),
      fetch('https://api-web.nhle.com/v1/standings/now', { next: { revalidate: 3600 } }),
    ]);

    if (!seasonRes.ok) throw new Error(`season list returned ${seasonRes.status}`);
    if (!standingsRes.ok) throw new Error(`standings returned ${standingsRes.status}`);

    const seasonJson = await seasonRes.json();
    const standings = await standingsRes.json();

    const currentSeasonId = Number(standings?.standings?.[0]?.seasonId);
    if (!currentSeasonId) throw new Error('Could not determine current season id');

    const seasons = (seasonJson.data ?? [])
      .map((s) => Number(s.id))
      .filter((id) => id && id <= currentSeasonId)
      .sort((a, b) => b - a)
      .map((id) => ({ id, label: seasonLabel(id) }));

    return Response.json({ currentSeasonId, seasons });
  } catch (err) {
    console.error('Season list fetch failed:', err);
    return Response.json({ error: 'Failed to fetch seasons.' }, { status: 502 });
  }
}
