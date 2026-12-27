import { loadCensus, resolveSeason, MIN_GAMES, per60, evPer60, toiPer60 } from '@/lib/playerCensus';

// ---------------------------------------------------------------------------
// Closest comparable players.
//
// Nearest-neighbour search over a z-scored feature vector built from Edge
// tracking, production, possession and usage. Four decisions do most of the
// work here:
//
//  1. RATE-ADJUST FIRST. Every accumulating total becomes a per-60 rate before
//     anything else. Comparing raw totals mostly finds players with similar
//     ice time, not similar games.
//
//  2. GROUP THE FEATURES, THEN WEIGHT THE GROUPS EQUALLY. Shooting has four
//     inputs and usage has two. Summing raw squared differences would silently
//     let shooting count twice as much as usage. Each group's distance is its
//     own mean-square, and the groups are then averaged, so "skating" counts
//     for exactly as much as "shooting" regardless of how many columns feed it.
//
//  3. COMPARE LIKE WITH LIKE. Defencemen are only compared to defencemen, and
//     forwards to forwards. A winger is never a defenceman's closest comp in
//     any useful sense, and without this the D pool gets swamped.
//
//  4. CALIBRATE THE SCORE AGAINST THE POSITION GROUP. Raw Euclidean distance
//     means nothing to a reader. The score is scaled so that the MEDIAN pair
//     inside the same position group lands at 50, which makes it honest in a
//     useful way: a player with no real comparable gets a low top score
//     (McDavid's best match scores in the 50s), while a player in a crowded
//     archetype scores in the 70s. The number says whether a good comp exists,
//     not just who is nearest.
// ---------------------------------------------------------------------------

const FEATURE_GROUPS = {
  skating: {
    label: 'Skating',
    of: (r) => [r.speedMax, per60(r, 'bursts20'), per60(r, 'distance')],
  },
  shooting: {
    label: 'Shooting',
    of: (r) => [r.shotSpeed, per60(r, 'shots'), per60(r, 'hdShots'), per60(r, 'xgLite')],
  },
  finishing: {
    label: 'Finishing',
    of: (r) => [per60(r, 'goals'), per60(r, 'hdGoals'), r.shootingPct],
  },
  playmaking: {
    label: 'Playmaking',
    of: (r) => [per60(r, 'assists'), per60(r, 'evPoints')],
  },
  defence: {
    label: 'Defensive',
    of: (r) => [r.satPct, r.usatPct, evPer60(r, 'evenStrengthGoalsAgainst')],
  },
  physical: {
    label: 'Physical',
    of: (r) => [toiPer60(r, 'hits'), toiPer60(r, 'blockedShots'), toiPer60(r, 'takeaways')],
  },
  usage: {
    label: 'Usage',
    of: (r) => [r.toiPerGame, r.ozone],
  },
};

const GROUP_KEYS = Object.keys(FEATURE_GROUPS);
const isForward = (pos) => pos !== 'D';

function buildVectors(rows) {
  // Column stats across the whole population, per group.
  const stats = {};
  for (const key of GROUP_KEYS) {
    const matrix = rows.map(FEATURE_GROUPS[key].of);
    stats[key] = matrix[0].map((_, i) => {
      const vals = matrix.map((m) => m[i]).filter((v) => v != null && Number.isFinite(v));
      if (!vals.length) return { mean: 0, sd: 1 };
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || 1;
      return { mean, sd };
    });
  }

  const vectors = new Map();
  for (const row of rows) {
    const v = {};
    for (const key of GROUP_KEYS) {
      v[key] = FEATURE_GROUPS[key]
        .of(row)
        // A missing input sits at the mean (z = 0) rather than dropping the
        // player, so one absent column cannot make someone look unique.
        .map((val, i) =>
          val == null || !Number.isFinite(val) ? 0 : (val - stats[key][i].mean) / stats[key][i].sd
        );
    }
    vectors.set(row.id, v);
  }
  return vectors;
}

function groupDistance(a, b, key) {
  let sum = 0;
  for (let i = 0; i < a[key].length; i += 1) sum += (a[key][i] - b[key][i]) ** 2;
  return Math.sqrt(sum / a[key].length);
}

function totalDistance(a, b) {
  let sum = 0;
  for (const key of GROUP_KEYS) sum += groupDistance(a, b, key) ** 2;
  return Math.sqrt(sum / GROUP_KEYS.length);
}

// Median distance inside a position group, sampled on a stride so this stays
// cheap. The exact median is not important; the scale it sets is.
function medianDistance(pool, vectors) {
  const samples = [];
  for (let i = 0; i < pool.length; i += 5) {
    for (let j = i + 1; j < pool.length; j += 9) {
      samples.push(totalDistance(vectors.get(pool[i].id), vectors.get(pool[j].id)));
    }
  }
  if (!samples.length) return 1;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)] || 1;
}

export async function GET(request, { params }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!playerId) {
    return Response.json({ error: 'A numeric player id is required.' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const season = resolveSeason(searchParams.get('season'));
  const limit = Math.min(Math.max(1, Number(searchParams.get('limit')) || 5), 12);

  try {
    const rows = await loadCensus(season);
    const subject = rows.find((r) => r.id === playerId);
    if (!subject) {
      return Response.json(
        {
          available: false,
          reason: `No comparables: this player isn't in the ${MIN_GAMES}+ games census for this season.`,
        },
        { status: 200 }
      );
    }

    const vectors = buildVectors(rows);
    const mine = vectors.get(subject.id);

    const pool = rows.filter(
      (r) => r.id !== subject.id && (subject.pos === 'D' ? r.pos === 'D' : isForward(r.pos))
    );
    if (pool.length < 2) {
      return Response.json({ available: false, reason: 'Not enough comparable players.' }, { status: 200 });
    }

    const median = medianDistance(pool, vectors);
    const toScore = (d) => Math.round(100 * Math.exp(-Math.LN2 * (d / median)));

    const ranked = pool
      .map((r) => ({ row: r, distance: totalDistance(mine, vectors.get(r.id)) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit)
      .map(({ row, distance }) => {
        const byGroup = GROUP_KEYS.map((key) => ({
          key,
          label: FEATURE_GROUPS[key].label,
          score: toScore(groupDistance(mine, vectors.get(row.id), key)),
        })).sort((a, b) => b.score - a.score);

        return {
          id: row.id,
          name: row.name,
          pos: row.pos,
          team: row.team,
          gp: row.gp,
          points: row.points,
          goals: row.goals,
          assists: row.assists,
          score: toScore(distance),
          // The two groups they match on and the one they don't. This is the
          // part that makes a comp arguable rather than a black box.
          closest: byGroup.slice(0, 2).map((g) => g.label),
          differs: byGroup[byGroup.length - 1].label,
          byGroup,
        };
      });

    return Response.json({
      available: true,
      season: Number(season),
      seasonLabel: `${season.slice(0, 4)}-${season.slice(6)}`,
      minGamesPlayed: MIN_GAMES,
      pool: pool.length,
      positionGroup: subject.pos === 'D' ? 'defencemen' : 'forwards',
      player: { id: subject.id, name: subject.name, pos: subject.pos, team: subject.team },
      comparables: ranked,
    });
  } catch (err) {
    console.error('Similar players failed:', err);
    return Response.json({ error: 'Failed to find comparable players.' }, { status: 502 });
  }
}
