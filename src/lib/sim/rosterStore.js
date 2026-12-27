// ---------------------------------------------------------------------------
// Saved rosters (Postgres table sim_rosters, migration 006): finished
// leagues, each frozen when it was built, so a new career loads in one query
// and ratings only change when the user makes a new roster.
//
// A roster's body is exactly what /api/sim/league returns from a live build;
// loading one adds `roster: { id, label, createdAt }` so the client knows
// which it got. db.js throws at import when Postgres isn't configured, so it's
// imported lazily (as in dbStats.js): no database means rosters are simply
// unavailable and the league route builds live instead.
// ---------------------------------------------------------------------------

import fs from 'fs';
import path from 'path';
import { applyEdits, playersOf } from './rosterEdit.js';

async function db() {
  const { default: pool } = await import('@/lib/db');
  // The table, if this database hasn't had `npm run db:setup` since rosters
  // arrived (the migrations are idempotent).
  if (!tableReady) {
    const sql = (f) => fs.readFileSync(path.join(process.cwd(), 'src/lib/migrations', f), 'utf8');
    tableReady = pool.query(sql('006_create_sim_rosters.sql')).then(() => pool.query(sql('007_sim_roster_edits.sql')));
  }
  await tableReady;
  return pool;
}
let tableReady = null;

const summary = (r) => ({
  id: r.id, label: r.label, createdAt: r.created_at, seasonId: r.season_id,
  nhlPlayers: r.nhl_players, ahlPlayers: r.ahl_players, sources: r.sources,
  editedAt: r.edited_at ?? null, editedPlayers: r.edited_players ?? 0,
});
const COLS = 'id, label, created_at, season_id, nhl_players, ahl_players, sources, edited_at, edited_players';

// Every roster, newest first, without the bodies.
export async function listRosters() {
  const pool = await db();
  const { rows } = await pool.query(`SELECT ${COLS} FROM sim_rosters ORDER BY id DESC`);
  return rows.map(summary);
}

// One roster's body as JSON text (the latest when `id` is null), with its
// id, label and date folded in; null if there's no such roster.
export async function loadRoster(id = null) {
  const pool = await db();
  const sql = `SELECT jsonb_set(body, '{roster}', jsonb_build_object('id', id, 'label', label, 'createdAt', created_at))::text AS text
                 FROM sim_rosters ${id == null ? 'ORDER BY id DESC LIMIT 1' : 'WHERE id = $1'}`;
  const { rows } = await pool.query(sql, id == null ? [] : [id]);
  return rows[0]?.text ?? null;
}

// Save a freshly built league as the next roster. \`label\` defaults to
// "Roster N", N one more than the number saved so far.
export async function saveRoster(body, label = null) {
  const pool = await db();
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM sim_rosters');
  const name = (label ?? '').trim().slice(0, 60) || `Roster ${n + 1}`;
  const nhl = (body.teams ?? []).reduce((t, x) => t + (x.players?.length ?? 0), 0);
  const ahl = Object.values(body.ahl?.teams ?? {}).reduce((t, x) => t + x.length, 0);
  const { rows } = await pool.query(
    `INSERT INTO sim_rosters (label, season_id, nhl_players, ahl_players, sources, body)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLS}`,
    [name, body.rosterSeasonId ?? body.seasonId ?? null, nhl, ahl, JSON.stringify({ stats: body.statsSource ?? null, ahl: body.ahlSource ?? null }), JSON.stringify(body)]
  );
  return summary(rows[0]);
}

export async function rosterCount() {
  const pool = await db();
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM sim_rosters');
  return n;
}

// Hand edits to a roster's ratings (rosterEdit.js applyEdits), saved into it.
// Runs in a transaction with the row locked, so two saves can't interleave.
export async function editRoster(id, edits) {
  const pool = await db();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT body FROM sim_rosters WHERE id = $1 FOR UPDATE', [id]);
    if (!rows.length) { await client.query('ROLLBACK'); return { error: `No roster ${id}.` }; }
    const body = rows[0].body;
    const { changed, missing } = applyEdits(body, edits);
    const edited = [...playersOf(body).values()].filter(({ p }) => p.orig).length;
    const { rows: [r] } = await client.query(
      `UPDATE sim_rosters SET body = $2, edited_at = now(), edited_players = $3 WHERE id = $1 RETURNING ${COLS}`,
      [id, JSON.stringify(body), edited]
    );
    await client.query('COMMIT');
    return { roster: summary(r), changed, missing };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Remove a roster. The last one can't go: something has to start careers.
export async function deleteRoster(id) {
  const pool = await db();
  if ((await rosterCount()) <= 1) return 'That is the only roster. Make another before deleting it.';
  const { rowCount } = await pool.query('DELETE FROM sim_rosters WHERE id = $1', [id]);
  return rowCount ? null : `No roster ${id}.`;
}
