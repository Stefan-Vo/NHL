// Shared formatting + derived stats for NHL Edge data. Lives here rather
// than inside a component so the player modal and the Edge player subpage
// stay in agreement instead of drifting apart.

export function ordinal(n) {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]}`;
}

export function percentileLabel(p) {
  if (p == null || Number.isNaN(p)) return null;
  return `${ordinal(Math.round(p * 100))} percentile`;
}

export function mph(v) {
  return v == null ? null : `${Number(v).toFixed(1)} mph`;
}

export function miles(v) {
  return v == null ? null : `${Number(v).toFixed(1)} mi`;
}

export function pct(v) {
  return v == null ? null : `${(Number(v) * 100).toFixed(1)}%`;
}

// Goals above expected, derived from Edge's danger-bucketed shot data:
// expected goals = (shots from each danger zone) x (league shooting % for
// that zone), so a player beating it is finishing better than an average
// shooter would from the same spots.
//
// Important: Edge's high/mid/long buckets do NOT cover every shot. Checked
// against sogDetails, the buckets map exactly onto the detailed zones:
//   high = Crease + Low Slot
//   mid  = High Slot + L/R Circle
//   long = L/R Point + Center Point
// Everything else — Behind the Net, L/R Corner, L/R Net Side, Outside L/R,
// Offensive Neutral Zone — gets no danger grade, which is why a player's
// graded goals fall short of their real goal total (MacKinnon: 45 of 53).
//
// Those ungraded shots are all bad-angle/perimeter spots, NOT a random
// sample, so do NOT scale expected goals up to the full shot count to make
// the totals reconcile — that assumes wrap-arounds convert like slot
// chances and badly overstates the result. Edge publishes no league
// shooting % for those zones, so both sides here exclude them.
export function goalsAboveExpected(sogSummary) {
  const buckets = (sogSummary ?? []).filter(
    (s) => s.locationCode !== 'all' && typeof s.shots === 'number' && typeof s.shootingPctgLeagueAvg === 'number'
  );
  if (!buckets.length) return null;

  let expected = 0;
  let goals = 0;
  let shots = 0;
  for (const b of buckets) {
    expected += b.shots * b.shootingPctgLeagueAvg;
    goals += b.goals ?? 0;
    shots += b.shots;
  }
  if (!shots) return null;

  const all = (sogSummary ?? []).find((s) => s.locationCode === 'all');
  return {
    expected,
    goals,
    shots,
    totalShots: all?.shots ?? null,
    totalGoals: all?.goals ?? null,
    diff: goals - expected,
  };
}
