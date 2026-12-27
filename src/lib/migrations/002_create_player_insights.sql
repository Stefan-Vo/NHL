-- Migration: Create player_insights table — the AI analyst's persistent
-- memory. One row per player: the analyst's latest distilled conclusion,
-- overwritten (not appended) each time it re-analyzes that player, so a
-- future conversation about them starts from what it already concluded
-- instead of from scratch.

CREATE TABLE IF NOT EXISTS player_insights (
  player_id INTEGER PRIMARY KEY,
  player_name VARCHAR(255),
  summary TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
