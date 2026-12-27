-- Migration: ice time and goalie columns on player_stats.
--
-- The season simulator (/simulator) rates players from these rows instead of
-- re-downloading the stats REST reports. Its ratings need two things the
-- mirror was already receiving from the landing endpoint but not storing:
--
--   avg_toi_seconds  skaters: ice time per game. Drives defensive ratings and
--                    the shrinkage that stops a 40-minute sample looking elite.
--                    goalies: also per game, so GAA can be derived.
--   shots_against, goals_against, wins, games_started, shutouts
--                    goalies only; save % is derived, not stored, so it can
--                    never disagree with the counts it comes from.
--
-- Rows written before this migration have NULLs here until they are
-- re-synced (`npm run db:ingest -- --force`). The simulator treats a NULL as
-- "not in the database" and falls back to the NHL API for the whole season.

ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS avg_toi_seconds INTEGER;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS shots_against INTEGER;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS goals_against INTEGER;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS wins INTEGER;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS games_started INTEGER;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS shutouts INTEGER;
