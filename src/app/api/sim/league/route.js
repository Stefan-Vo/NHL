// ---------------------------------------------------------------------------
// GET /api/sim/league
//
// The league a new career starts from: a saved roster (src/lib/sim/
// rosterStore.js), the latest unless ?roster=<id> asks for another. Saved
// rosters freeze ratings, so they only change when the user makes a new one
// (POST /api/sim/rosters), and a load is one database read.
//
// With no saved roster yet (a new database), or no database at all, it builds
// one live (src/lib/sim/buildLeague.js, about a hundred upstream requests),
// and saves that as the first roster when it can. ?refresh=1 forces a live
// build that isn't saved; a live build is memoised in-process for six hours.
// ---------------------------------------------------------------------------

import { buildLeague } from '@/lib/sim/buildLeague';
import { loadRoster, rosterCount, saveRoster } from '@/lib/sim/rosterStore';

// A live build can take a couple of minutes (buildLeague.js BUILD_SECONDS).
export const maxDuration = 180;
const MEMO_MS = 6 * 3600 * 1000;
let memo = null; // { at, body }
let building = null; // in-flight build, shared by concurrent requests

const json = (text) => new Response(text, { headers: { 'content-type': 'application/json' } });

async function liveBuild(refresh) {
  if (!refresh && memo && Date.now() - memo.at < MEMO_MS) return memo.body;
  building ??= buildLeague().finally(() => { building = null; });
  const body = await building;
  memo = { at: Date.now(), body };
  return body;
}

export async function GET(request) {
  const url = new URL(request.url);
  const refresh = url.searchParams.get('refresh') === '1';
  const asked = url.searchParams.get('roster');
  if (!refresh) {
    try {
      const text = await loadRoster(asked ? Number(asked) : null);
      if (text) return json(text);
      if (asked) return Response.json({ error: `There's no roster ${asked}.` }, { status: 404 });
    } catch (err) {
      console.warn(`[sim/league] saved rosters unavailable, building live: ${err.message}`);
    }
  }
  try {
    const body = await liveBuild(refresh);
    // The very first build becomes Roster 1.
    if (!refresh) {
      try {
        if ((await rosterCount()) === 0) {
          const saved = await saveRoster(body, 'Roster 1');
          return json(await loadRoster(saved.id));
        }
      } catch (err) {
        console.warn(`[sim/league] couldn't save the first roster: ${err.message}`);
      }
    }
    return Response.json(body);
  } catch (err) {
    console.error('[sim/league] build failed:', err);
    return Response.json(
      { error: 'Could not load NHL rosters and stats right now. The NHL API may be rate-limiting; try again in a minute.' },
      { status: 502 }
    );
  }
}
