import db from './db.js';

// ---------------------------------------------------------------------------
// Actual line combinations, derived from NHL shift charts.
//
// The NHL publishes no line combinations, but it does publish every shift of
// every game (api.nhle.com/stats/rest/en/shiftcharts). Players who spend the
// most 5-on-5 time on the ice together are linemates:
//
//   1. For every second of a game, find which skaters each team had on the ice.
//   2. Keep only 5-on-5 seconds, so power-play and penalty-kill units don't
//      pollute the even-strength lines.
//   3. Sum, for every pair of teammates, the seconds they shared.
//   4. Greedily take the forward trio with the most shared time, remove it,
//      repeat four times; same for three defence pairs.
//
// This reflects what the coach actually did in recent games, not tonight's
// lineup. The NHL publishes no projected lines, so a morning-skate scratch or
// an injury announced today is invisible here. The UI says "from the last N
// games" for that reason.
//
// Positions and who dressed come from the current roster and each game's
// boxscore. An earlier prototype took positions from the season roster, which
// silently dropped call-ups and traded players and produced nonsense lines.
//
// COST: a finished game's shifts never change, so each game is fetched once,
// processed for both teams, and stored in game_line_data forever. A cold team
// costs roughly 2 requests per game plus the schedule and roster; after that a
// recompute costs the schedule, the roster and only the games played since.
// ---------------------------------------------------------------------------

const WEB = 'https://api-web.nhle.com/v1';
const STATS = 'https://api.nhle.com/stats/rest/en';

export const GAMES_WINDOW = 5;
const TTL_MS = 6 * 60 * 60 * 1000;
const PERIOD_SECONDS = 1200;

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`NHL request failed (${res.status}): ${url}`);
  return res.json();
}

const toSeconds = (mmss) => {
  const [m, s] = String(mmss).split(':').map(Number);
  return m * 60 + s;
};

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// "20262027" -> "20252026"
function previousSeason(seasonId) {
  const start = Number(String(seasonId).slice(0, 4));
  return `${start - 1}${start}`;
}

// A game counts once it is finished; regular season only. Preseason lineups are
// split squads and camp tryouts, so they would describe a team that never plays.
const isCompletedRegular = (g) => g.gameType === 2 && (g.gameState === 'OFF' || g.gameState === 'FINAL');

// ---------------------------------------------------------------------------
// Per-game processing. Produces a summary for BOTH teams from one fetch.
// ---------------------------------------------------------------------------

async function processGame(gameId) {
  const [box, shiftsJson] = await Promise.all([
    getJson(`${WEB}/gamecenter/${gameId}/boxscore`),
    getJson(`${STATS}/shiftcharts?cayenneExp=gameId=${gameId}`),
  ]);

  const home = box.homeTeam.abbrev;
  const away = box.awayTeam.abbrev;

  // Goalies for both sides, so they can be excluded from the skater count and
  // their starts recorded.
  const goalies = new Map(); // id -> { team, started, toi }
  for (const [side, abbrev] of [['homeTeam', home], ['awayTeam', away]]) {
    for (const g of box.playerByGameStats?.[side]?.goalies ?? []) {
      goalies.set(g.playerId, { team: abbrev, started: Boolean(g.starter), toi: toSeconds(g.toi ?? '0:00') });
    }
  }

  // second -> { [team]: Set<playerId> } of skaters on the ice.
  // typeCode 517 is a shift; the feed also carries goal events.
  const onIce = new Map();
  for (const s of shiftsJson.data ?? []) {
    if (s.typeCode !== 517 || !s.startTime || !s.endTime) continue;
    if (goalies.has(s.playerId)) continue;
    const offset = (s.period - 1) * PERIOD_SECONDS;
    const from = offset + toSeconds(s.startTime);
    const to = offset + toSeconds(s.endTime);
    for (let t = from; t < to; t++) {
      let slot = onIce.get(t);
      if (!slot) {
        slot = { [home]: new Set(), [away]: new Set() };
        onIce.set(t, slot);
      }
      // A Set, because some games carry duplicated shift rows.
      slot[s.teamAbbrev]?.add(s.playerId);
    }
  }

  const summary = {
    [home]: { toi5: {}, pairs: {}, goalies: {} },
    [away]: { toi5: {}, pairs: {}, goalies: {} },
  };

  for (const slot of onIce.values()) {
    if (slot[home].size !== 5 || slot[away].size !== 5) continue;
    for (const team of [home, away]) {
      const ids = [...slot[team]];
      const out = summary[team];
      for (const id of ids) out.toi5[id] = (out.toi5[id] ?? 0) + 1;
      for (let i = 0; i < ids.length; i++) {
        for (let k = i + 1; k < ids.length; k++) {
          const key = pairKey(ids[i], ids[k]);
          out.pairs[key] = (out.pairs[key] ?? 0) + 1;
        }
      }
    }
  }

  for (const [id, g] of goalies) summary[g.team].goalies[id] = { started: g.started, toi: g.toi };

  return {
    date: box.gameDate,
    teams: [
      { abbrev: home, opponent: away, payload: summary[home] },
      { abbrev: away, opponent: home, payload: summary[away] },
    ],
  };
}

// Read a game from the cache, or process it and store both teams.
async function getGameData(gameId, team) {
  try {
    const { rows } = await db.query(
      'SELECT payload, game_date, opponent FROM game_line_data WHERE game_id = $1 AND team_abbrev = $2',
      [gameId, team]
    );
    if (rows[0]) return { payload: rows[0].payload, date: rows[0].game_date, opponent: rows[0].opponent, cached: true };
  } catch (err) {
    // No database is a slower page, not a broken one.
    console.error('game_line_data read failed:', err.message);
  }

  const game = await processGame(gameId);
  for (const t of game.teams) {
    try {
      await db.query(
        `INSERT INTO game_line_data (game_id, team_abbrev, game_date, opponent, payload)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (game_id, team_abbrev) DO NOTHING`,
        [gameId, t.abbrev, game.date, t.opponent, JSON.stringify(t.payload)]
      );
    } catch (err) {
      console.error('game_line_data write failed:', err.message);
    }
  }
  const mine = game.teams.find((t) => t.abbrev === team);
  if (!mine) throw new Error(`Game ${gameId} does not involve ${team}`);
  return { payload: mine.payload, date: game.date, opponent: mine.opponent, cached: false };
}

// ---------------------------------------------------------------------------
// Which games to use
// ---------------------------------------------------------------------------

async function recentGames(team) {
  const current = await getJson(`${WEB}/club-schedule-season/${team}/now`);
  const seasonId = String(current.currentSeason ?? '');
  let games = (current.games ?? []).filter(isCompletedRegular).map((g) => ({ ...g, seasonId }));
  let fromPreviousSeason = false;

  // Early season, preseason or the summer: not enough games yet this season,
  // so top up from the end of last season. Players who have since left are
  // filtered out against the current roster afterwards.
  if (games.length < GAMES_WINDOW && seasonId) {
    const prevId = previousSeason(seasonId);
    const prev = await getJson(`${WEB}/club-schedule-season/${team}/${prevId}`);
    const prevGames = (prev.games ?? []).filter(isCompletedRegular).map((g) => ({ ...g, seasonId: prevId }));
    if (!games.length) fromPreviousSeason = true;
    games = [...prevGames, ...games];
  }

  return { games: games.slice(-GAMES_WINDOW), seasonId, fromPreviousSeason };
}

// ---------------------------------------------------------------------------
// Clustering
// ---------------------------------------------------------------------------

function mostCommon(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function buildLines({ toi5, pairs, goalies }, roster) {
  const together = (a, b) => pairs[pairKey(a, b)] ?? 0;
  const played = (id) => (toi5[id] ?? 0) > 0;

  let forwards = roster.forwards.filter((p) => played(p.id)).map((p) => p.id);
  let defence = roster.defensemen.filter((p) => played(p.id)).map((p) => p.id);
  const byId = new Map([...roster.forwards, ...roster.defensemen, ...roster.goalies].map((p) => [p.id, p]));

  // Cohesion: the share of the least-used member's 5-on-5 time spent with the
  // others. 97% means a settled unit; 40% means the coach kept mixing it up.
  const trioCohesion = (ids) => {
    const avgPair = (together(ids[0], ids[1]) + together(ids[0], ids[2]) + together(ids[1], ids[2])) / 3;
    return Math.min(1, avgPair / Math.min(...ids.map((id) => toi5[id])));
  };

  const lines = [];
  for (let line = 1; line <= 4 && forwards.length >= 3; line++) {
    let best = null;
    for (let i = 0; i < forwards.length; i++) {
      for (let j = i + 1; j < forwards.length; j++) {
        for (let k = j + 1; k < forwards.length; k++) {
          const ids = [forwards[i], forwards[j], forwards[k]];
          const score = together(ids[0], ids[1]) + together(ids[0], ids[2]) + together(ids[1], ids[2]);
          if (!best || score > best.score) best = { ids, score };
        }
      }
    }
    if (!best || best.score === 0) break;

    // Seat the trio: the natural centre with the most ice time takes C; wingers
    // go to their listed side where possible, anyone left fills the gap.
    const ids = [...best.ids].sort((a, b) => toi5[b] - toi5[a]);
    const pos = (id) => byId.get(id)?.positionCode;
    const c = ids.find((id) => pos(id) === 'C') ?? ids[0];
    const rest = ids.filter((id) => id !== c);
    const lw = rest.find((id) => pos(id) === 'L') ?? rest.find((id) => pos(id) !== 'R') ?? rest[0];
    const rw = rest.find((id) => id !== lw);

    lines.push({
      line,
      slots: { LW: lw, C: c, RW: rw },
      cohesion: Number(trioCohesion(best.ids).toFixed(2)),
      minutesTogether: Math.round(best.score / 3 / 60),
    });
    forwards = forwards.filter((id) => !best.ids.includes(id));
  }

  const pairsOut = [];
  for (let pair = 1; pair <= 3 && defence.length >= 2; pair++) {
    let best = null;
    for (let i = 0; i < defence.length; i++) {
      for (let j = i + 1; j < defence.length; j++) {
        const score = together(defence[i], defence[j]);
        if (!best || score > best.score) best = { ids: [defence[i], defence[j]], score };
      }
    }
    if (!best || best.score === 0) break;

    // Handedness decides the side: a left shot plays the left.
    const [a, b] = [...best.ids].sort((x, y) => toi5[y] - toi5[x]);
    const shoots = (id) => byId.get(id)?.shootsCatches;
    let ld = a;
    let rd = b;
    if (shoots(a) === 'R' && shoots(b) !== 'R') [ld, rd] = [b, a];
    else if (shoots(a) !== 'L' && shoots(b) === 'L') [ld, rd] = [b, a];

    pairsOut.push({
      pair,
      slots: { LD: ld, RD: rd },
      cohesion: Number(Math.min(1, best.score / Math.min(toi5[a], toi5[b])).toFixed(2)),
      minutesTogether: Math.round(best.score / 60),
    });
    defence = defence.filter((id) => !best.ids.includes(id));
  }

  // Starter: most starts in the window, ice time as the tiebreak.
  const goalieOrder = roster.goalies
    .map((p) => ({ id: p.id, ...(goalies[p.id] ?? { starts: 0, toi: 0 }) }))
    .filter((g) => g.starts > 0 || g.toi > 0 || g.dressed > 0)
    .sort((x, y) => y.starts - x.starts || y.toi - x.toi || (y.dressed ?? 0) - (x.dressed ?? 0));

  return {
    forwards: lines,
    defense: pairsOut,
    goalies: { starter: goalieOrder[0]?.id ?? null, backup: goalieOrder[1]?.id ?? null },
  };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

async function computeTeamLines(team) {
  const [{ games, fromPreviousSeason }, roster] = await Promise.all([
    recentGames(team),
    getJson(`${WEB}/roster/${team}/current`),
  ]);

  if (!games.length) {
    return { team, available: false, reason: 'No completed regular-season games to learn lines from yet.' };
  }

  // Sequential rather than all at once: a cold team is ~10 upstream requests,
  // and bursts are what trip the NHL's rate limiter (see CLAUDE.md). Each game
  // still fetches its boxscore and shifts in parallel.
  const agg = { toi5: {}, pairs: {}, goalies: {} };
  const used = [];
  let fetched = 0;
  for (const g of games) {
    const data = await getGameData(g.id, team);
    if (!data.cached) fetched++;
    const p = data.payload;
    for (const [id, s] of Object.entries(p.toi5)) agg.toi5[id] = (agg.toi5[id] ?? 0) + s;
    for (const [k, s] of Object.entries(p.pairs)) agg.pairs[k] = (agg.pairs[k] ?? 0) + s;
    for (const [id, gl] of Object.entries(p.goalies)) {
      const cur = agg.goalies[id] ?? { starts: 0, toi: 0, dressed: 0 };
      agg.goalies[id] = {
        starts: cur.starts + (gl.started ? 1 : 0),
        toi: cur.toi + gl.toi,
        dressed: cur.dressed + 1,
      };
    }
    used.push({ id: g.id, date: g.gameDate, opponent: data.opponent, seasonId: g.seasonId });
  }

  // Keys came back from JSON as strings; the roster uses numbers.
  const numeric = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [Number(k), v]));
  const lines = buildLines(
    { toi5: numeric(agg.toi5), pairs: agg.pairs, goalies: numeric(agg.goalies) },
    {
      forwards: roster.forwards ?? [],
      defensemen: roster.defensemen ?? [],
      goalies: roster.goalies ?? [],
    }
  );

  return {
    team,
    available: true,
    ...lines,
    basedOn: {
      games: used,
      from: used[0]?.date ?? null,
      to: used.at(-1)?.date ?? null,
      fromPreviousSeason,
    },
    upstreamGamesFetched: fetched,
    computedAt: new Date().toISOString(),
  };
}

// Two visitors opening the same cold team at once should share one computation
// rather than both hitting the NHL.
const inFlight = new Map();

export async function getTeamLines(team, { force = false } = {}) {
  const abbrev = String(team).toUpperCase();
  if (!/^[A-Z]{3}$/.test(abbrev)) throw new Error('Invalid team');

  if (!force) {
    try {
      const { rows } = await db.query('SELECT payload, computed_at FROM team_lines WHERE team_abbrev = $1', [abbrev]);
      const row = rows[0];
      if (row && Date.now() - new Date(row.computed_at).getTime() < TTL_MS) {
        return { ...row.payload, source: 'cache' };
      }
    } catch (err) {
      console.error('team_lines read failed:', err.message);
    }
  }

  if (inFlight.has(abbrev)) return inFlight.get(abbrev);

  const job = (async () => {
    try {
      const result = await computeTeamLines(abbrev);
      if (result.available) {
        try {
          await db.query(
            `INSERT INTO team_lines (team_abbrev, payload, computed_at) VALUES ($1, $2, now())
             ON CONFLICT (team_abbrev) DO UPDATE SET payload = EXCLUDED.payload, computed_at = now()`,
            [abbrev, JSON.stringify(result)]
          );
        } catch (err) {
          console.error('team_lines write failed:', err.message);
        }
      }
      return { ...result, source: 'computed' };
    } finally {
      inFlight.delete(abbrev);
    }
  })();

  inFlight.set(abbrev, job);
  return job;
}
