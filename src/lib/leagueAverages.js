/**
 * Skater-only NHL league averages for the 2025-26 season, computed once from
 * api.nhle.com/stats/rest/en/skater/summary (paginated across all 940
 * skaters with gamesPlayed >= 1). Hardcoded on purpose — aggregating the
 * full league live on every page load isn't worth the cost for a reference
 * line. Recompute and swap these four numbers if this ever needs updating
 * for a new season.
 */
export const LEAGUE_AVERAGES_2025_26 = {
  gamesPlayed: 50.24,
  goals: 8.6,
  assists: 14.53,
  points: 23.13,
};
