// Raw NHL payloads -> the league body /api/sim/league serves. Pure, so the
// route and offline calibration scripts build byte-identical leagues.
//
//   rosters: [{ slug, data: <roster/{team}/current response> }]
//   reports: { skaterCur, skaterPrev, skaterPrev2, goalieCur, goaliePrev, goaliePrev2 } — summary rows
//            { realtimeCur/Prev/Prev2, faceoffCur/Prev/Prev2, toiCur/Prev/Prev2 } — for attributes
//
// Three seasons, weighted toward the latest, so a player who missed most of
// the last one (Barkov, 2025-26) is rated from the season before rather than
// sliding toward replacement level. Built on rating scale 2 (ratings.js).
//
// Skating comes from a frozen NHL Edge snapshot (src/lib/sim/data/edge-snapshot.json,
// rebuilt by scripts/build-sim-edge-snapshot.js), not a live fetch: Edge is one
// request per player, ~950 per build, which the rate limiter will not allow.

import { ageFromBirthDate } from '@/lib/ui';
import { combineSkaterRows, combineGoalieRows, combineRealtimeRows, combineFaceoffRows, combineToiRows, rateSkaters, rateGoalies, PRIOR_WEIGHT, PRIOR2_WEIGHT, NO_DATA, NO_DATA_ATTRS_2, NO_DATA_SKATER_2 } from '@/lib/sim/ratings';
import { playerOvr, useScale } from '@/lib/sim/engine';
import { project, pedigreeOvr, ratingsForOvr } from '@/lib/sim/potential';
import EDGE from '@/lib/sim/data/edge-snapshot.json';
// Real cap hits, if any have been imported (scripts/import-sim-contracts.js).
// Players without one get a generated contract in gm.js.
import CONTRACTS from '@/lib/sim/data/contracts.json';

// What the UI shows as a player's real line: the most recent season he
// actually played, unweighted — not the blended totals behind the rating.
function latestLine(bySeason, id) {
  for (const { seasonId, map } of bySeason) {
    const r = map.get(id);
    if (r?.gamesPlayed) return { seasonId, row: r };
  }
  return null;
}

const normName = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

// name -> draft entries, from draft/picks/{year}/all. The draft feed has no
// player ids, so players are matched by name, and namesakes by draft age.
function draftIndex(drafts) {
  const idx = new Map();
  for (const { year, picks } of drafts ?? []) {
    for (const pk of picks) {
      const key = normName(`${pk.firstName?.default ?? ''}${pk.lastName?.default ?? ''}`);
      if (!idx.has(key)) idx.set(key, []);
      idx.get(key).push({ y: year, r: pk.round, n: pk.overallPick, t: pk.teamAbbrev });
    }
  }
  return idx;
}
function findDraft(idx, p) {
  const list = idx.get(normName(`${p.firstName?.default ?? ''}${p.lastName?.default ?? ''}`));
  if (!list) return null;
  const born = Number(String(p.birthDate ?? '').slice(0, 4));
  return list.find((d) => !born || (d.y - born >= 17 && d.y - born <= 21)) ?? null;
}

// Young players with no NHL record, or only a handful of games, are rated
// from where they were drafted rather than as replacement level: a first
// overall pick at 18 is not a 64. Offsets match potential.js's tier scales.
const POS_OFFSET = { D: -3, G: -2 };
function pedigreeRated(pos, n, age) {
  const ovr = Math.round(pedigreeOvr(n, age) + (POS_OFFSET[pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F'] ?? 0));
  return { ovr, ...ratingsForOvr(pos, ovr) };
}

// `wanted`: normalised names (normName) of players off NHL rosters whose NHL
// ratings are wanted too (AHL players with NHL games, for assembleAhl.js).
// They come back as `nhlByName`, which the route doesn't send to clients.
export { normName };
export function assembleLeague({ seasonId, rosters, reports, drafts, wanted = null }) {
  // Everything built here is on rating scale 2 (pedigree, tiers).
  useScale({ scale: 2 });
  const draftsByName = draftIndex(drafts);
  const prevId = seasonId - 10001;
  const prev2Id = seasonId - 20002;
  const {
    skaterCur, skaterPrev, skaterPrev2 = [], goalieCur, goaliePrev, goaliePrev2 = [],
    realtimeCur = [], realtimePrev = [], realtimePrev2 = [], faceoffCur = [], faceoffPrev = [], faceoffPrev2 = [], toiCur = [], toiPrev = [], toiPrev2 = [],
  } = reports;
  const both = (cur, prev, prev2 = []) => [{ rows: cur, weight: 1 }, { rows: prev, weight: PRIOR_WEIGHT }, { rows: prev2, weight: PRIOR2_WEIGHT }];
  // Each skater's best full season (40+ games) of the three, per 82 games,
  // for the scoring floors.
  const best = new Map();
  for (const rows of [skaterCur, skaterPrev, skaterPrev2]) {
    for (const r of rows) {
      const gp = r.gamesPlayed ?? 0;
      if (gp < 40) continue;
      const pts82 = ((r.points ?? 0) / gp) * 82, g82 = ((r.goals ?? 0) / gp) * 82;
      const cur = best.get(r.playerId);
      if (!cur || pts82 > cur.pts82) best.set(r.playerId, { pts82, g82 });
    }
  }

  // Ages, for hockey sense's experience part.
  const ages = new Map();
  for (const { data } of rosters) for (const p of [...(data.forwards ?? []), ...(data.defensemen ?? [])]) ages.set(p.id, ageFromBirthDate(p.birthDate));
  const skaterRatings = rateSkaters(combineSkaterRows(both(skaterCur, skaterPrev, skaterPrev2)), {
    realtime: combineRealtimeRows(both(realtimeCur, realtimePrev, realtimePrev2)),
    faceoffs: combineFaceoffRows(both(faceoffCur, faceoffPrev, faceoffPrev2)),
    toi: combineToiRows(both(toiCur, toiPrev, toiPrev2)),
    edge: EDGE.players,
    ages,
    best,
    scale: 2,
  });
  const goalieRatings = rateGoalies(combineGoalieRows(both(goalieCur, goaliePrev, goaliePrev2)));

  const index = (rows) => new Map(rows.map((r) => [r.playerId, r]));
  // NHL games over the two rating seasons, to spot tiny samples.
  const gpOf = (rows) => { const m = new Map(); for (const r of rows) m.set(r.playerId, (m.get(r.playerId) ?? 0) + (r.gamesPlayed ?? 0)); return m; };
  const gpSk = gpOf([...skaterCur, ...skaterPrev, ...skaterPrev2]);
  const gpG = gpOf([...goalieCur, ...goaliePrev, ...goaliePrev2]);
  const skLines = [{ seasonId, map: index(skaterCur) }, { seasonId: prevId, map: index(skaterPrev) }, { seasonId: prev2Id, map: index(skaterPrev2) }];
  const gLines = [{ seasonId, map: index(goalieCur) }, { seasonId: prevId, map: index(goaliePrev) }, { seasonId: prev2Id, map: index(goaliePrev2) }];

  let rosterSeasonId = null;
  const teams = rosters.map(({ slug, data }) => {
    const players = [];
    for (const p of [...(data.forwards ?? []), ...(data.defensemen ?? []), ...(data.goalies ?? [])]) {
      // Headshot URLs carry the roster's season: /mugs/nhl/20262027/TOR/...
      rosterSeasonId ??= Number(/\/mugs\/nhl\/(\d{8})\//.exec(p.headshot ?? '')?.[1]) || null;
      const base = {
        id: p.id,
        n: `${p.firstName?.default ?? ''} ${p.lastName?.default ?? ''}`.trim(),
        pos: p.positionCode,
        // Shoots (catches, for a goalie) L or R: decides a defenceman's side.
        ...(p.shootsCatches === 'L' || p.shootsCatches === 'R' ? { sh: p.shootsCatches } : {}),
        no: p.sweaterNumber ?? null,
        age: ageFromBirthDate(p.birthDate),
        head: p.headshot ?? null,
        // { cap, end, elc }: end is the last season's first year (2028 = through 2028-29).
        ...(CONTRACTS.players[p.id] ? { rc: CONTRACTS.players[p.id] } : {}),
      };
      const dr = findDraft(draftsByName, p);
      if (dr) base.dr = dr;
      const young = (base.age ?? 30) <= 21;
      if (p.positionCode === 'G') {
        const line = latestLine(gLines, p.id);
        let gk = goalieRatings.get(p.id)?.gk ?? NO_DATA.goalie;
        if (dr && young && (gpG.get(p.id) ?? 0) < 15) gk = Math.max(gk, pedigreeRated('G', dr.n, base.age).gk);
        const ovr = playerOvr({ pos: 'G', gk });
        players.push({
          ...base, off: 0, def: 0,
          gk,
          ovr,
          ...project({ pos: 'G', age: base.age, ovr }, dr?.n),
          real: line && { season: line.seasonId, gp: line.row.gamesPlayed, w: line.row.wins, svp: line.row.savePct, gaa: line.row.goalsAgainstAverage },
        });
      } else {
        const line = latestLine(skLines, p.id);
        const r = skaterRatings.get(p.id);
        let rated = {
          pos: p.positionCode,
          off: r?.off ?? NO_DATA.skater,
          def: r?.def ?? NO_DATA_SKATER_2,
          at: r?.at ?? { ...NO_DATA_ATTRS_2 },
        };
        let estimated = r ? r.sktEst : true;
        if (dr && young && (gpSk.get(p.id) ?? 0) < 20) {
          const ped = pedigreeRated(p.positionCode, dr.n, base.age);
          if (ped.ovr > playerOvr(rated)) { rated = { pos: p.positionCode, off: ped.off, def: ped.def, at: ped.at }; estimated = true; }
        }
        const ovr = playerOvr(rated);
        players.push({
          ...base, gk: 0,
          off: rated.off,
          def: rated.def,
          at: rated.at,
          // Skating is a guess when he has no Edge data; the profile says so.
          sktEst: estimated,
          ovr,
          ...project({ pos: p.positionCode, age: base.age, ovr }, dr?.n),
          real: line && { season: line.seasonId, gp: line.row.gamesPlayed, g: line.row.goals, a: line.row.assists, p: line.row.points },
        });
      }
    }
    if (!players.length) throw new Error(`Roster for ${slug} came back empty`);
    return { slug, players };
  });

  // Ratings for the wanted names, from any of the three seasons' reports:
  // { pos group, NHL games, ratings }.
  const nhlByName = {};
  if (wanted?.size) {
    for (const r of [...skaterCur, ...skaterPrev, ...skaterPrev2]) {
      const k = normName(r.skaterFullName);
      if (!k || !wanted.has(k) || nhlByName[k]) continue;
      const rt = skaterRatings.get(r.playerId);
      if (rt) nhlByName[k] = { grp: r.positionCode === 'D' ? 'D' : 'F', gp: gpSk.get(r.playerId) ?? 0, off: rt.off, def: rt.def, at: rt.at };
    }
    for (const r of [...goalieCur, ...goaliePrev, ...goaliePrev2]) {
      const k = normName(r.goalieFullName);
      if (!k || !wanted.has(k) || nhlByName[k]) continue;
      const rt = goalieRatings.get(r.playerId);
      if (rt) nhlByName[k] = { grp: 'G', gp: gpG.get(r.playerId) ?? 0, gk: rt.gk };
    }
  }

  return {
    nhlByName,
    seasonId,
    rosterSeasonId: rosterSeasonId ?? seasonId,
    ratingSeasons: [seasonId, prevId, prev2Id],
    edgeSeasonId: EDGE.seasonId,
    priorWeight: PRIOR_WEIGHT,
    // The rating scale (engine.js useScale): 2 is the bell curve around 80.
    scale: 2,
    builtAt: new Date().toISOString(),
    teams,
  };
}
