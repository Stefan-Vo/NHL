// ---------------------------------------------------------------------------
// /api/sim/rosters — the simulator's saved rosters (src/lib/sim/rosterStore.js)
//
//   GET                 every roster, newest first (no bodies)
//   POST {label?}       build a league from live data now and save it as the
//                       next roster (takes a minute or two)
//   PATCH ?id=<id> {edits}  hand edits to its ratings (src/lib/sim/
//                       rosterEdit.js): { [player id]: { at } | { gk } |
//                       { revert: true } }
//   DELETE ?id=<id>     remove one (not the last)
//
// POST, PATCH and DELETE write to the database and POST makes about a hundred
// upstream requests, so they're only open in development, or with the
// x-sim-admin header matching SIM_ADMIN_TOKEN when that's set. GET is
// harmless and always open.
// ---------------------------------------------------------------------------

import { buildLeague } from '@/lib/sim/buildLeague';
import { listRosters, saveRoster, deleteRoster, editRoster } from '@/lib/sim/rosterStore';

// A build can take a couple of minutes (buildLeague.js BUILD_SECONDS).
export const maxDuration = 180;

function allowed(request) {
  const token = process.env.SIM_ADMIN_TOKEN;
  if (token) return request.headers.get('x-sim-admin') === token;
  return process.env.NODE_ENV !== 'production';
}
const denied = () => Response.json({ error: 'Changing rosters is turned off here.' }, { status: 403 });
let building = null; // one build at a time

export async function GET() {
  try {
    return Response.json({ rosters: await listRosters() });
  } catch (err) {
    return Response.json({ rosters: [], error: `Saved rosters are unavailable (${err.message}).` }, { status: 503 });
  }
}

export async function POST(request) {
  if (!allowed(request)) return denied();
  if (building) return Response.json({ error: 'A roster is already being built. Try again when it finishes.' }, { status: 409 });
  const { label = null } = await request.json().catch(() => ({}));
  try {
    building = buildLeague();
    const body = await building;
    const saved = await saveRoster(body, typeof label === 'string' ? label : null);
    return Response.json({ roster: saved });
  } catch (err) {
    console.error('[sim/rosters] build failed:', err);
    return Response.json({ error: `Couldn't build a new roster: ${err.message}. The NHL API may be rate-limiting; try again in a few minutes.` }, { status: 502 });
  } finally {
    building = null;
  }
}

export async function PATCH(request) {
  if (!allowed(request)) return denied();
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return Response.json({ error: 'Which roster?' }, { status: 400 });
  const { edits } = await request.json().catch(() => ({}));
  if (!edits || typeof edits !== 'object' || !Object.keys(edits).length) return Response.json({ error: 'No changes to save.' }, { status: 400 });
  if (Object.keys(edits).length > 5000) return Response.json({ error: 'Too many changes in one save.' }, { status: 400 });
  try {
    const out = await editRoster(id, edits);
    return out.error ? Response.json(out, { status: 404 }) : Response.json(out);
  } catch (err) {
    console.error('[sim/rosters] edit failed:', err);
    return Response.json({ error: `Couldn't save the changes: ${err.message}` }, { status: 500 });
  }
}

export async function DELETE(request) {
  if (!allowed(request)) return denied();
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return Response.json({ error: 'Which roster?' }, { status: 400 });
  try {
    const err = await deleteRoster(id);
    return err ? Response.json({ error: err }, { status: 400 }) : Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
