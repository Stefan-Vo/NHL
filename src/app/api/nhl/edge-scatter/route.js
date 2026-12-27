// ---------------------------------------------------------------------------
// Speed vs. points scatter data — are the league's top scorers also fast
// skaters, or is that a separate skill? Edge only exposes top-10 lists
// league-wide (no bulk sortable dataset), so a "fastest skaters vs their
// points" scatter would be sparse and skew toward depth players who are
// fast but don't score much. Instead: take the top point-scorers (a
// recognizable, well-populated cohort) and fetch each one's Edge max speed
// individually — same "curated list, N parallel calls" pattern already
// used elsewhere in this app (e.g. MilestoneTracker).
// ---------------------------------------------------------------------------

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const origin = new URL(request.url).origin;
  const limit = Math.min(Math.max(1, Number(searchParams.get('limit')) || 20), 30);

  try {
    const leadersRes = await fetch(
      `${origin}/api/nhl/custom-leaderboard?type=skater&stat=points&minGames=20&limit=${limit}`,
      { next: { revalidate: 3600 } }
    );
    if (!leadersRes.ok) throw new Error('Failed to fetch point leaders');
    const { rows } = await leadersRes.json();

    const points = await Promise.all(
      (rows ?? []).map(async (r) => {
        try {
          const edgeRes = await fetch(`${origin}/api/player/${r.id}/edge`, { next: { revalidate: 3600 } });
          if (!edgeRes.ok) return null;
          const edge = await edgeRes.json();
          const speed = edge?.type === 'skater' ? edge.data?.skatingSpeed?.speedMax?.imperial : null;
          if (speed == null) return null;
          return {
            id: r.id,
            name: r.name,
            team: r.team,
            headshot: r.headshot,
            points: r.value,
            speed,
          };
        } catch {
          return null;
        }
      })
    );

    return Response.json({ points: points.filter(Boolean) });
  } catch (err) {
    console.error('Edge scatter fetch failed:', err);
    return Response.json({ error: 'Failed to build scatter data.' }, { status: 502 });
  }
}
