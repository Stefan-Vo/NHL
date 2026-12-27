// ---------------------------------------------------------------------------
// NHL Edge (puck/player tracking) stats for one player — skating speed,
// shot speed, distance skated, zone time, shot location, all with league
// percentiles baked in. Undocumented/unofficial API (api-web.nhle.com/v1/edge/*),
// same host the rest of the app already relies on, but this specific family
// isn't part of NHL's official docs and could change without notice.
//
// Skaters and goalies have different Edge report shapes, so this tries the
// skater report first and falls back to the goalie report — cleaner than
// trusting a `position` field that isn't always passed in from every caller.
// ---------------------------------------------------------------------------

async function getEdgeJson(url) {
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) return null;
  return res.json();
}

export async function GET(request, { params }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!playerId) {
    return Response.json({ error: 'Player ID required.' }, { status: 400 });
  }

  try {
    const skater = await getEdgeJson(`https://api-web.nhle.com/v1/edge/skater-detail/${playerId}/now`);
    if (skater) {
      return Response.json({ type: 'skater', data: skater });
    }

    const goalie = await getEdgeJson(`https://api-web.nhle.com/v1/edge/goalie-detail/${playerId}/now`);
    if (goalie) {
      return Response.json({ type: 'goalie', data: goalie });
    }

    return Response.json({ error: 'No Edge stats available for this player.' }, { status: 404 });
  } catch (err) {
    console.error('Edge stats fetch failed:', err);
    return Response.json({ error: 'Failed to fetch Edge stats.' }, { status: 502 });
  }
}
