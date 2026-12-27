// ---------------------------------------------------------------------------
// League-wide team Edge leaders — one leading club per tracked category.
// Like the goalie landing endpoint, this only exposes the #1 team per
// category rather than a ranked list, so the UI presents it as a set of
// "league leader" tiles, not a leaderboard.
// ---------------------------------------------------------------------------

const CATEGORIES = [
  { key: 'burstsOver22', label: '22+ mph bursts', field: 'bursts', unit: 'count' },
  { key: 'shotAttemptsOver90', label: 'Shot attempts 90+ mph', field: 'attempts', unit: 'count' },
  { key: 'highDangerSOG', label: 'High-danger shots on goal', field: 'sog', unit: 'count' },
  { key: 'offensiveZoneTime', label: 'Most offensive zone time', field: 'zoneTime', unit: 'pct' },
  { key: 'defensiveZoneTime', label: 'Most defensive zone time', field: 'zoneTime', unit: 'pct' },
  { key: 'neutralZoneTime', label: 'Most neutral zone time', field: 'zoneTime', unit: 'pct' },
];

export async function GET() {
  try {
    const res = await fetch('https://api-web.nhle.com/v1/edge/team-landing/now', {
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`Edge API returned ${res.status}`);
    const json = await res.json();

    const leaders = CATEGORIES.map((cat) => {
      const entry = json.leaders?.[cat.key];
      const team = entry?.team;
      return {
        key: cat.key,
        label: cat.label,
        unit: cat.unit,
        value: entry?.[cat.field] ?? null,
        team: team
          ? {
              id: team.id ?? null,
              abbrev: team.abbrev ?? null,
              name: [team.placeNameWithPreposition?.default, team.commonName?.default].filter(Boolean).join(' '),
              logo: team.teamLogo?.light ?? null,
              record:
                team.wins != null ? `${team.wins}-${team.losses ?? 0}-${team.otLosses ?? 0}` : null,
            }
          : null,
      };
    }).filter((l) => l.team && l.value != null);

    // distancePer60 is exposed as a nested object rather than a number, so it
    // needs its own extraction instead of the flat `field` lookup above.
    const dist = json.leaders?.distancePer60;
    if (dist?.team && dist.distanceSkated?.imperial != null) {
      leaders.push({
        key: 'distancePer60',
        label: 'Distance skated / 60',
        unit: 'miles',
        value: dist.distanceSkated.imperial,
        team: {
          id: dist.team.id ?? null,
          abbrev: dist.team.abbrev ?? null,
          name: [dist.team.placeNameWithPreposition?.default, dist.team.commonName?.default]
            .filter(Boolean)
            .join(' '),
          logo: dist.team.teamLogo?.light ?? null,
          record:
            dist.team.wins != null
              ? `${dist.team.wins}-${dist.team.losses ?? 0}-${dist.team.otLosses ?? 0}`
              : null,
        },
      });
    }

    return Response.json({ leaders });
  } catch (err) {
    console.error('Team Edge leaders fetch failed:', err);
    return Response.json({ error: 'Failed to fetch team Edge leaders.' }, { status: 502 });
  }
}
