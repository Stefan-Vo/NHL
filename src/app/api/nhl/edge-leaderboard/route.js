import fs from 'node:fs/promises';
import path from 'node:path';

// ---------------------------------------------------------------------------
// Custom Edge leaderboard — the Advanced Stats counterpart to
// /api/nhl/custom-leaderboard.
//
// Why this reads from disk instead of the Edge API: Edge only publishes a
// top-10 per metric league-wide, so there is no live endpoint that can rank
// every skater by skating speed. The research harvest in
// research/speed-vs-offense/data/ already holds a full season census
// (~600 qualified skaters per season, 3 seasons) with every Edge metric
// joined to production stats, so this serves ranked, filterable views off it.
//
// That makes this a SEASON SNAPSHOT, not live data — the UI labels the season
// explicitly for that reason. Re-run the research harvest to refresh it.
// ---------------------------------------------------------------------------

const DATA_DIR = path.join(process.cwd(), 'research', 'speed-vs-offense', 'data');

export const METRICS = {
  speedMax: { label: 'Top skating speed', unit: 'mph', decimals: 2, rateable: false },
  bursts20: { label: '20+ mph bursts', unit: '', decimals: 0, rateable: true },
  distance: { label: 'Distance skated', unit: 'mi', decimals: 1, rateable: true },
  shotSpeed: { label: 'Top shot speed', unit: 'mph', decimals: 2, rateable: false },
  ozone: { label: 'Offensive zone time', unit: '%', decimals: 1, rateable: false, isPct: true },
  hdShots: { label: 'High-danger shots', unit: '', decimals: 0, rateable: true },
  hdGoals: { label: 'High-danger goals', unit: '', decimals: 0, rateable: true },
  xgLite: { label: 'Expected goals (xG-lite)', unit: '', decimals: 1, rateable: true },
  shots: { label: 'Shots on goal', unit: '', decimals: 0, rateable: true },
  goals: { label: 'Goals', unit: '', decimals: 0, rateable: true },
  points: { label: 'Points', unit: '', decimals: 0, rateable: true },
  attempts: { label: 'Shot attempts', unit: '', decimals: 0, rateable: true },
};

export const SEASONS = ['20252026', '20242025', '20232024'];

const seasonLabel = (id) => `${String(id).slice(0, 4)}-${String(id).slice(6)}`;

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  const season = SEASONS.includes(searchParams.get('season')) ? searchParams.get('season') : SEASONS[0];
  const metricKey = METRICS[searchParams.get('metric')] ? searchParams.get('metric') : 'speedMax';
  const metric = METRICS[metricKey];
  const position = searchParams.get('position') || ''; // C | L | R | D | F
  const team = searchParams.get('team') || '';
  const minGames = Math.max(1, Number(searchParams.get('minGames')) || 40);
  const limit = Math.min(Math.max(1, Number(searchParams.get('limit')) || 25), 100);
  const per60 = searchParams.get('per60') === 'true' && metric.rateable;

  try {
    const raw = await fs.readFile(path.join(DATA_DIR, `season-${season}.json`), 'utf8');
    let rows = JSON.parse(raw);

    rows = rows.filter((r) => {
      if (r.gp < minGames) return false;
      if (team && r.team !== team) return false;
      if (position === 'F' && r.pos === 'D') return false;
      if (position === 'D' && r.pos !== 'D') return false;
      if (['C', 'L', 'R'].includes(position) && r.pos !== position) return false;
      return true;
    });

    const valueOf = (r) => {
      const base = r[metricKey];
      if (base == null) return null;
      if (per60 && r.toiMin > 0) return (base / r.toiMin) * 60;
      return base;
    };

    const ranked = rows
      .map((r) => ({ row: r, value: valueOf(r) }))
      .filter((x) => x.value != null)
      .sort((a, b) => b.value - a.value)
      .slice(0, limit)
      .map((x, i) => ({
        rank: i + 1,
        id: x.row.id,
        name: x.row.name,
        pos: x.row.pos,
        team: x.row.team,
        gp: x.row.gp,
        toiPerGame: x.row.toiPerGame,
        value: metric.isPct ? x.value * 100 : x.value,
        // production context so the table isn't just one number
        points: x.row.points,
        goals: x.row.goals,
        headshot:
          x.row.id && x.row.team
            ? `https://assets.nhle.com/mugs/nhl/${season}/${x.row.team}/${x.row.id}.png`
            : null,
      }));

    return Response.json({
      season,
      seasonLabel: seasonLabel(season),
      metric: metricKey,
      metricLabel: metric.label,
      unit: per60 ? `${metric.unit}/60`.replace(/^\/60$/, '/60') : metric.unit,
      per60,
      decimals: per60 ? Math.max(metric.decimals, 2) : metric.decimals,
      qualified: rows.length,
      rows: ranked,
    });
  } catch (err) {
    console.error('Edge leaderboard failed:', err);
    return Response.json({ error: 'Failed to build the Edge leaderboard.' }, { status: 502 });
  }
}
