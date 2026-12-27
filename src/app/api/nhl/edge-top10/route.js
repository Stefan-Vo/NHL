// ---------------------------------------------------------------------------
// League-wide NHL Edge (puck/player tracking) top-10 leaderboards — fastest
// skaters, hardest shots, most ground covered, most offensive zone time.
// Same undocumented api-web.nhle.com/v1/edge/* family used by the player
// modal's Edge tab, just the top-10 report variants instead of per-player.
// ---------------------------------------------------------------------------

const METRICS = {
  speed: {
    url: 'https://api-web.nhle.com/v1/edge/skater-speed-top-10/all/max/now',
    label: 'Top speed',
    unit: 'mph',
    extract: (row) => row.maxSpeed?.imperial,
    // Burst tiers were already in the raw response but previously discarded.
    breakdown: (row) => ({
      '22+ mph': row.burstsOver22 ?? 0,
      '20-22 mph': row.bursts20To22 ?? 0,
      '18-20 mph': row.bursts18To20 ?? 0,
    }),
  },
  shotSpeed: {
    url: 'https://api-web.nhle.com/v1/edge/skater-shot-speed-top-10/all/max/now',
    label: 'Hardest shot',
    unit: 'mph',
    extract: (row) => row.hardestShot?.imperial,
    breakdown: (row) => ({
      '100+ mph': row.shotAttemptsOver100 ?? 0,
      '90-100 mph': row.shotAttempts90To100 ?? 0,
      '80-90 mph': row.shotAttempts80To90 ?? 0,
      '70-80 mph': row.shotAttempts70To80 ?? 0,
    }),
  },
  distance: {
    url: 'https://api-web.nhle.com/v1/edge/skater-distance-top-10/all/all/total/now',
    label: 'Distance skated',
    unit: 'mi',
    extract: (row) => row.distanceTotal?.imperial,
  },
  zoneTime: {
    url: 'https://api-web.nhle.com/v1/edge/skater-zone-time-top-10/all/all/offensive/now',
    label: 'Offensive zone time',
    unit: '%',
    extract: (row) => (row.offensiveZoneTime != null ? row.offensiveZoneTime * 100 : null),
    // Previously only offensive zone time was kept — neutral/defensive were
    // available in the same response but discarded.
    breakdown: (row) => ({
      Offensive: row.offensiveZoneTime != null ? row.offensiveZoneTime * 100 : 0,
      Neutral: row.neutralZoneTime != null ? row.neutralZoneTime * 100 : 0,
      Defensive: row.defensiveZoneTime != null ? row.defensiveZoneTime * 100 : 0,
    }),
  },
};

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const metric = METRICS[searchParams.get('metric')] ? searchParams.get('metric') : 'speed';
  const cfg = METRICS[metric];

  try {
    const res = await fetch(cfg.url, { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`Edge API returned ${res.status}`);
    const rows = await res.json();

    const leaders = (Array.isArray(rows) ? rows : []).slice(0, 10).map((row, i) => {
      // player.id isn't present in this report — it's embedded as the
      // trailing number in the slug (e.g. "connor-mcdavid-8478402").
      const slugMatch = /-(\d+)$/.exec(row.player?.slug ?? '');
      return {
        rank: i + 1,
        id: slugMatch ? Number(slugMatch[1]) : null,
        name: `${row.player?.firstName?.default ?? ''} ${row.player?.lastName?.default ?? ''}`.trim(),
        position: row.player?.position ?? null,
        team: row.player?.team?.abbrev ?? null,
        teamLogo: row.player?.team?.teamLogo?.light ?? null,
        headshot: row.player?.headshot ?? null,
        value: cfg.extract(row),
        breakdown: cfg.breakdown ? cfg.breakdown(row) : null,
      };
    });

    return Response.json({ metric, label: cfg.label, unit: cfg.unit, leaders });
  } catch (err) {
    console.error(`Edge top-10 fetch failed (${metric}):`, err);
    return Response.json({ error: 'Failed to fetch Edge leaderboard.' }, { status: 502 });
  }
}
