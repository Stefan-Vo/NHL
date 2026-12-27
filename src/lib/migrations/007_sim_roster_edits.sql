-- Saved rosters can be edited by hand (the roster editor, PATCH
-- /api/sim/rosters): when one last was, and how many players carry an edit.

ALTER TABLE sim_rosters ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE sim_rosters ADD COLUMN IF NOT EXISTS edited_players INTEGER NOT NULL DEFAULT 0;
