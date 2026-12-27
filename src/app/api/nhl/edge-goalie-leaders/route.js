// ---------------------------------------------------------------------------
// Goalie Edge leaders. Unlike skaters, the documented goalie top-10 report
// paths (goalie-sv-pct-top-10, goalie-5v5-top-10) 404 on the live API as of
// this writing — possibly renamed/deprecated. goalie-landing/now does work,
// but only exposes the single #1 leader per category, not a ranked list.
// So this is a "leaders" grid (one per category), not a top-10 leaderboard
// like the skater metrics get.
// ---------------------------------------------------------------------------

const CATEGORIES = [
  { key: 'highDangerSavePctg', label: 'High-danger save %', unit: 'pct', field: 'savePctg' },
  { key: 'highDangerSaves', label: 'High-danger saves', unit: 'count', field: 'saves' },
  { key: 'highDangerGoalsAgainst', label: 'Fewest high-danger goals against', unit: 'count', field: 'goalsAgainst' },
  { key: 'savePctg5v5', label: '5-on-5 save %', unit: 'pct', field: 'savePctg' },
  { key: 'gamesAbove900', label: 'Games with .900+ save %', unit: 'count', field: 'games' },
];

export async function GET() {
  try {
    const res = await fetch('https://api-web.nhle.com/v1/edge/goalie-landing/now', { next: { revalidate: 3600 } });
    if (!res.ok) throw new Error(`Edge API returned ${res.status}`);
    const json = await res.json();

    const leaders = CATEGORIES.map((cat) => {
      const entry = json.leaders?.[cat.key];
      if (!entry) return { ...cat, name: null, value: null };
      return {
        key: cat.key,
        label: cat.label,
        unit: cat.unit,
        id: entry.player?.id ?? null,
        name: `${entry.player?.firstName?.default ?? ''} ${entry.player?.lastName?.default ?? ''}`.trim(),
        team: entry.player?.team?.abbrev ?? null,
        teamLogo: entry.player?.team?.teamLogo?.light ?? null,
        headshot: entry.player?.headshot ?? null,
        value: entry[cat.field] ?? null,
      };
    });

    return Response.json({ leaders });
  } catch (err) {
    console.error('Goalie Edge leaders fetch failed:', err);
    return Response.json({ error: 'Failed to fetch goalie Edge leaders.' }, { status: 502 });
  }
}
