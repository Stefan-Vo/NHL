// ---------------------------------------------------------------------------
// NHL Edge tracking data for one team. Same undocumented Edge API family as
// the per-player routes, with two quirks worth knowing:
//
//  1. It keys off the NHL's NUMERIC team id, not the tri-code —
//     edge/team-detail/EDM/now 404s, edge/team-detail/22/now works. The id
//     for each club lives in src/lib/teams.js.
//  2. The /now alias 307-redirects to /{seasonId}/{gameType}, so the fetch
//     must follow redirects (fetch does by default; don't set redirect:
//     'manual' here).
//
// Team payloads report `rank` (1-32) rather than the percentile the player
// endpoints return — the UI converts for display.
// ---------------------------------------------------------------------------

export async function GET(request, { params }) {
  const { teamId } = await params;
  const id = Number(teamId);
  if (!id) {
    return Response.json({ error: 'A numeric team id is required.' }, { status: 400 });
  }

  try {
    const res = await fetch(`https://api-web.nhle.com/v1/edge/team-detail/${id}/now`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) {
      return Response.json({ error: 'No Edge data available for this team.' }, { status: 404 });
    }
    return Response.json(await res.json());
  } catch (err) {
    console.error('Team Edge fetch failed:', err);
    return Response.json({ error: 'Failed to fetch team Edge stats.' }, { status: 502 });
  }
}
