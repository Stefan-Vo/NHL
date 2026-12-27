-- Migration: caches for derived line combinations (src/lib/teamLines.js).
--
-- Lines are derived from NHL shift charts: who shared the most 5-on-5 ice time.
-- Two layers, because they age differently:
--
-- game_line_data: one row per (game, team). A completed game's shifts never
-- change, so this is written once and read forever. Each game is processed for
-- BOTH teams at once, so an opponent's lines later reuse the same fetch.
--
-- team_lines: the final lines for a team, recomputed when older than the TTL.
-- Recomputing is cheap once the games are cached here: it only costs the
-- schedule and roster lookups plus any games played since.

CREATE TABLE IF NOT EXISTS game_line_data (
  game_id      BIGINT      NOT NULL,
  team_abbrev  VARCHAR(4)  NOT NULL,
  game_date    DATE,
  opponent     VARCHAR(4),
  payload      JSONB       NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, team_abbrev)
);

CREATE TABLE IF NOT EXISTS team_lines (
  team_abbrev  VARCHAR(4)  PRIMARY KEY,
  payload      JSONB       NOT NULL,
  computed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
