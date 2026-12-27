-- Migration: mirror of the NHL player landing page.
--
-- Before this, /api/player/[id]/stats read historical seasons from
-- player_stats but ALWAYS called the NHL landing endpoint for identity,
-- career totals and the current season. That meant one upstream request per
-- player page view, which is what trips the NHL's 429 limiter.
--
-- This table holds everything the route needs from that endpoint so the API
-- call becomes a cache miss rather than the default path. `synced_at` drives
-- the refresh: rows older than the route's TTL are re-fetched and upserted.

CREATE TABLE IF NOT EXISTS player_profiles (
  player_id      INTEGER PRIMARY KEY,
  full_name      TEXT,
  first_name     TEXT,
  last_name      TEXT,
  position       VARCHAR(2),
  headshot       TEXT,

  team_name      TEXT,
  team_abbrev    VARCHAR(4),
  team_logo      TEXT,

  height_inches  INTEGER,
  height_cm      INTEGER,
  weight_lbs     INTEGER,
  weight_kg      INTEGER,

  birth_date     DATE,
  birth_city     TEXT,
  birth_state    TEXT,
  birth_country  TEXT,
  is_active      BOOLEAN,

  -- Career regular-season totals. wins is goalies only and stays null for
  -- skaters, which is why these are columns rather than a NOT NULL block.
  career_gp      INTEGER,
  career_goals   INTEGER,
  career_assists INTEGER,
  career_points  INTEGER,
  career_wins    INTEGER,

  synced_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The refresh sweep asks "what is stale?", so this is the index that matters.
CREATE INDEX IF NOT EXISTS idx_player_profiles_synced_at ON player_profiles(synced_at);
CREATE INDEX IF NOT EXISTS idx_player_profiles_team ON player_profiles(team_abbrev);

-- player_stats was built for PAST seasons only, with the current one always
-- coming from the API. Mirroring means the current season lands here too, so
-- rows need a marker distinguishing a live season from a finished one.
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS is_current BOOLEAN DEFAULT FALSE;
ALTER TABLE player_stats ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ DEFAULT now();
