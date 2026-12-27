/**
 * Next-season stat projection.
 *
 * Method: a weighted recent-form average (newest season counts most) plus a
 * dampened season-over-season trend, nudged by a light age curve. This is a
 * rough estimate, not a model — good enough to show a player's direction.
 *
 * `stats` must be the shape /api/player/[id]/stats returns: newest season first,
 * each row { season: "2024-25", gamesPlayed, goals, assists, points, ... }.
 * Returns null when there isn't enough clean history to say anything useful.
 */

const MIN_SEASONS = 3;
const MIN_GAMES_FOR_SEASON = 20; // drop injury-wrecked years that would skew the trend

function ageFromBirthDate(birthDate) {
  if (!birthDate) return null;
  const born = new Date(birthDate);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  const monthDelta = now.getMonth() - born.getMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getDate() < born.getDate())) age--;
  return age;
}

// Small multiplier — the trend already carries most player-specific decline.
function ageFactor(age) {
  if (age == null) return 1;
  if (age < 24) return 1.02;
  if (age <= 29) return 1.0;
  if (age <= 32) return 0.98;
  if (age <= 35) return 0.95;
  return 0.9;
}

// Least-squares slope of y over evenly spaced x (0, 1, 2, ...).
function linearSlope(values) {
  const n = values.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

// values are oldest -> newest
function projectMetric(values) {
  const clean = values.filter((v) => typeof v === 'number');
  if (clean.length < 2) return null;

  const weights = clean.map((_, i) => i + 1);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const weightedAvg = clean.reduce((acc, v, i) => acc + v * weights[i], 0) / weightSum;

  const slope = linearSlope(clean);

  return weightedAvg + slope * 0.5;
}

function nextSeasonLabel(stats) {
  const years = stats
    .map((s) => /^(\d{4})-\d{2}$/.exec(s.season || ''))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  if (years.length === 0) return 'Next season';
  const startYear = Math.max(...years) + 1;
  const endYear = (startYear + 1) % 100;
  return `${startYear}-${String(endYear).padStart(2, '0')}`;
}

export function predictNextSeason(stats, { birthDate, position } = {}) {
  if (position === 'G') return null;
  if (!Array.isArray(stats) || stats.length < MIN_SEASONS) return null;

  const usable = stats
    .filter((s) => (s.gamesPlayed ?? 0) >= MIN_GAMES_FOR_SEASON)
    .slice()
    .reverse(); // oldest -> newest

  if (usable.length < MIN_SEASONS) return null;

  const factor = ageFactor(ageFromBirthDate(birthDate));
  const scale = (raw, cap) => {
    if (raw == null) return null;
    const scaled = Math.max(0, Math.round(raw * factor));
    return cap ? Math.min(cap, scaled) : scaled;
  };

  const gamesPlayed = scale(projectMetric(usable.map((s) => s.gamesPlayed)), 82);
  const goals = scale(projectMetric(usable.map((s) => s.goals)));
  const assists = scale(projectMetric(usable.map((s) => s.assists)));
  let points = scale(projectMetric(usable.map((s) => s.points)));

  // Keep the headline number consistent with its parts.
  if (goals != null && assists != null) points = goals + assists;

  return {
    season: nextSeasonLabel(stats),
    gamesPlayed,
    goals,
    assists,
    points,
    basis: usable.length,
    isPrediction: true,
  };
}
