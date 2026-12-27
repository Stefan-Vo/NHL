import { loadCensus, resolveSeason, MIN_GAMES } from '@/lib/playerCensus';

// ---------------------------------------------------------------------------
// Category percentiles for one skater.
//
// NHL Edge publishes a percentile per INDIVIDUAL metric, but nothing for a
// group of them — there is no "skating" percentile to fetch. So this derives
// one from the full-season census in research/speed-vs-offense/data/, the same
// file /api/nhl/edge-leaderboard reads (612 skaters with 40+ GP for 2025-26).
//
// Method, and why it isn't just an average of Edge's percentiles:
//
//  1. Accumulating totals are rate-adjusted to per-60 first. Bursts and
//     distance are season TOTALS and correlate heavily with ice time — the
//     research in this repo measured distance-vs-games-played at r=0.69 — so
//     ranking them raw mostly ranks who played most. speedMax, shotSpeed,
//     shootingPct and ozone are already rates/extremes and are left alone.
//  2. Each metric is converted to a z-score across the census.
//  3. A player's category score is the MEAN OF THEIR Z-SCORES, and the
//     reported percentile is that composite's rank among all players'
//     composites.
//
// Averaging the percentiles instead would not give a percentile: percentile is
// a rank, not a quantity, and the mean of two ranks is not the rank of the
// combination. Because these metrics are correlated (a fast skater tends to
// post many bursts), averaging ranks compresses toward the middle and
// understates genuinely elite skaters. Going through z-scores and re-ranking
// the composite produces a real population percentile.
//
// Caveat worth carrying into the UI: this is a season SNAPSHOT over skaters
// with 40+ GP, whereas the per-metric percentiles on the player page come live
// from Edge over its own qualifying population. The two can disagree slightly;
// they are measuring different things over different groups.
// ---------------------------------------------------------------------------

const per60 = (key) => (row) => (row.toiMin > 0 && row[key] != null ? (row[key] / row.toiMin) * 60 : null);
const raw = (key) => (row) => row[key] ?? null;

// evenStrengthTimeOnIcePerGame / timeOnIcePerGame are SECONDS PER GAME, so
// total minutes is (seconds/game * games) / 60.
const minutesFrom = (secondsPerGame, gp) =>
  secondsPerGame != null && gp ? (secondsPerGame * gp) / 60 : null;

const evPer60 = (key) => (row) => {
  const mins = minutesFrom(row.evenStrengthTimeOnIcePerGame, row.gp);
  return mins && row[key] != null ? (row[key] / mins) * 60 : null;
};

const toiPer60 = (key) => (row) => {
  const mins = minutesFrom(row.timeOnIcePerGame, row.gp);
  return mins && row[key] != null ? (row[key] / mins) * 60 : null;
};

// Turnover differential rather than a raw ratio: a ratio explodes for anyone
// with almost no giveaways and is undefined at zero, which would let a fourth
// liner who barely touches the puck outrank a genuine puck-mover.
const takeawayDiffPer60 = (row) => {
  const mins = minutesFrom(row.timeOnIcePerGame, row.gp);
  if (!mins || row.takeaways == null || row.giveaways == null) return null;
  return ((row.takeaways - row.giveaways) / mins) * 60;
};

const fixed = (digits, suffix = '') => (v) => (v == null ? null : `${Number(v).toFixed(digits)}${suffix}`);
const asPct = (v) => (v == null ? null : `${(Number(v) * 100).toFixed(1)}%`);

const CATEGORIES = [
  {
    key: 'skating',
    label: 'Skating',
    blurb: 'Top speed, how often they reach high speed, and how much ground they cover.',
    metrics: [
      { key: 'speedMax', label: 'Top skating speed', valueOf: raw('speedMax'), fmt: fixed(1, ' mph') },
      { key: 'bursts20', label: '20+ mph bursts / 60', valueOf: per60('bursts20'), fmt: fixed(1) },
      { key: 'distance', label: 'Distance skated / 60', valueOf: per60('distance'), fmt: fixed(2, ' mi') },
    ],
  },
  {
    key: 'shooting',
    label: 'Shooting',
    blurb: 'Shot velocity, shot volume, and how dangerous the chances are.',
    metrics: [
      { key: 'shotSpeed', label: 'Top shot speed', valueOf: raw('shotSpeed'), fmt: fixed(1, ' mph') },
      { key: 'shots', label: 'Shots / 60', valueOf: per60('shots'), fmt: fixed(1) },
      { key: 'hdShots', label: 'High-danger shots / 60', valueOf: per60('hdShots'), fmt: fixed(2) },
      { key: 'xgLite', label: 'Expected goals / 60', valueOf: per60('xgLite'), fmt: fixed(2) },
    ],
  },
  {
    key: 'finishing',
    label: 'Finishing',
    blurb: 'Turning those chances into goals.',
    metrics: [
      { key: 'goals', label: 'Goals / 60', valueOf: per60('goals'), fmt: fixed(2) },
      { key: 'hdGoals', label: 'High-danger goals / 60', valueOf: per60('hdGoals'), fmt: fixed(2) },
      { key: 'shootingPct', label: 'Shooting %', valueOf: raw('shootingPct'), fmt: asPct },
    ],
  },
  {
    key: 'defence',
    label: 'Defensive',
    blurb: 'Goals allowed on the ice, shot share, and turnover differential.',
    metrics: [
      // Fewer goals against is better, so this one metric is inverted before
      // it joins the composite.
      { key: 'evGA60', label: 'EV goals against / 60', valueOf: evPer60('evenStrengthGoalsAgainst'), fmt: fixed(2), invert: true },
      { key: 'satPct', label: 'Shot share (Corsi %)', valueOf: raw('satPct'), fmt: asPct },
      { key: 'usatPct', label: 'Unblocked shot share (Fenwick %)', valueOf: raw('usatPct'), fmt: asPct },
      { key: 'takeawayDiff', label: 'Takeaways - giveaways / 60', valueOf: takeawayDiffPer60, fmt: fixed(2) },
    ],
  },
  {
    key: 'physical',
    label: 'Physical',
    blurb: 'Hitting and shot blocking, adjusted for ice time.',
    metrics: [
      { key: 'hits', label: 'Hits / 60', valueOf: toiPer60('hits'), fmt: fixed(1) },
      { key: 'blockedShots', label: 'Blocked shots / 60', valueOf: toiPer60('blockedShots'), fmt: fixed(2) },
    ],
  },
  {
    key: 'offence',
    label: 'Offensive impact',
    blurb: 'Points production and how much time the team spends attacking.',
    metrics: [
      { key: 'points', label: 'Points / 60', valueOf: per60('points'), fmt: fixed(2) },
      { key: 'evPoints', label: 'Even-strength points / 60', valueOf: per60('evPoints'), fmt: fixed(2) },
      { key: 'ozone', label: 'Offensive zone time', valueOf: raw('ozone'), fmt: asPct },
    ],
  },
];

function zScores(values) {
  const present = values.filter((v) => v != null && Number.isFinite(v));
  if (present.length < 2) return values.map(() => null);
  const mean = present.reduce((a, b) => a + b, 0) / present.length;
  const variance = present.reduce((a, b) => a + (b - mean) ** 2, 0) / present.length;
  const sd = Math.sqrt(variance);
  if (!sd) return values.map(() => null);
  return values.map((v) => (v == null || !Number.isFinite(v) ? null : (v - mean) / sd));
}

// Mid-rank percentile: ties share the midpoint rather than all reading as
// "better than everyone tied with me".
function percentileOf(sorted, value) {
  let below = 0;
  let equal = 0;
  for (const v of sorted) {
    if (v < value) below += 1;
    else if (v === value) equal += 1;
  }
  return (below + equal / 2) / sorted.length;
}

export async function GET(request, { params }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!playerId) {
    return Response.json({ error: 'A numeric player id is required.' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const season = resolveSeason(searchParams.get('season'));

  try {
    const rows = await loadCensus(season);
    const index = rows.findIndex((r) => r.id === playerId);
    if (index === -1) {
      return Response.json(
        {
          available: false,
          season: Number(season),
          minGamesPlayed: MIN_GAMES,
          reason: `No category ranking: this player isn't in the ${MIN_GAMES}+ games census for this season.`,
        },
        { status: 200 }
      );
    }

    const categories = CATEGORIES.map((category) => {
      // Per-metric z-scores across the whole census, one column at a time.
      // A negated z-score lets an inverted metric (fewer goals against is
      // better) join the composite and its own percentile on the same
      // 'higher is better' scale as everything else.
      const columns = category.metrics.map((m) => {
        const z = zScores(rows.map((r) => m.valueOf(r)));
        return m.invert ? z.map((v) => (v == null ? null : -v)) : z;
      });

      // Composite per player = mean of that player's available z-scores.
      const composites = rows.map((_, i) => {
        const zs = columns.map((col) => col[i]).filter((z) => z != null);
        return zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : null;
      });

      const scored = composites.filter((c) => c != null);
      const mine = composites[index];
      if (mine == null || scored.length < 2) {
        return { key: category.key, label: category.label, blurb: category.blurb, percentile: null, metrics: [] };
      }

      const sorted = [...scored].sort((a, b) => a - b);
      const percentile = percentileOf(sorted, mine);

      return {
        key: category.key,
        label: category.label,
        blurb: category.blurb,
        percentile,
        rank: scored.filter((c) => c > mine).length + 1,
        population: scored.length,
        // Per-metric percentiles from the SAME census, so the breakdown is
        // internally consistent with the composite above it.
        metrics: category.metrics.map((m, mi) => {
          const col = columns[mi];
          const vals = col.filter((z) => z != null);
          const z = col[index];
          const value = m.valueOf(rows[index]);
          return {
            key: m.key,
            label: m.label,
            value,
            display: m.fmt ? m.fmt(value) : value,
            percentile: z == null || vals.length < 2 ? null : percentileOf([...vals].sort((a, b) => a - b), z),
          };
        }),
      };
    });

    return Response.json({
      available: true,
      season: Number(season),
      seasonLabel: `${season.slice(0, 4)}-${season.slice(6)}`,
      minGamesPlayed: MIN_GAMES,
      population: rows.length,
      player: { id: rows[index].id, name: rows[index].name, pos: rows[index].pos, team: rows[index].team, gp: rows[index].gp },
      categories,
    });
  } catch (err) {
    console.error('Edge category percentiles failed:', err);
    return Response.json({ error: 'Failed to build category percentiles.' }, { status: 502 });
  }
}
