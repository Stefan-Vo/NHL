-- Migration: Create player_stats table for historical season data
-- This table stores NHL player stats for past seasons (not current)
-- Current season data is fetched from NHL API on-demand

CREATE TABLE IF NOT EXISTS player_stats (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL,
  player_name VARCHAR(255),
  season VARCHAR(8) NOT NULL,  -- Format: '20242025' (start year + end year)
  position VARCHAR(2),          -- C, L, R, D, G
  team_abbrev VARCHAR(3),       -- EDM, TOR, etc
  games_played INTEGER,
  goals INTEGER,
  assists INTEGER,
  points INTEGER,
  plus_minus INTEGER,
  power_play_goals INTEGER,
  power_play_points INTEGER,
  short_handed_goals INTEGER,
  shots INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  -- Ensure no duplicate season data per player
  UNIQUE(player_id, season)
);

-- Index for fast lookups by player_id
CREATE INDEX IF NOT EXISTS idx_player_stats_player_id ON player_stats(player_id);
CREATE INDEX IF NOT EXISTS idx_player_stats_season ON player_stats(season);
