-- Saved rosters for the season simulator: each row is a finished league as
-- /api/sim/league serves it (every NHL and AHL player, rated), frozen at the
-- moment it was built. New careers start from one (the latest by default), so
-- ratings only change when a new roster is made (POST /api/sim/rosters).
-- See src/lib/sim/rosterStore.js.

CREATE TABLE IF NOT EXISTS sim_rosters (
  id           SERIAL PRIMARY KEY,
  label        TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  season_id    INTEGER,
  nhl_players  INTEGER,
  ahl_players  INTEGER,
  -- Where the build's data came from (statsSource, ahlSource), for the list.
  sources      JSONB,
  body         JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS sim_rosters_created_idx ON sim_rosters (created_at DESC);
