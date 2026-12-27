// ---------------------------------------------------------------------------
// Real AHL rosters for the simulator: raw rows from the AHL's data feed
// (HockeyTech, see the league route) -> rated players for each NHL club's
// affiliate. Pure, like assembleLeague, so an offline script can build the
// identical league.
//
// Rating. AHL players are rated against each other, not converted from NHL
// production: an NHL player who scores little is still a 75 because he earns
// his ice time other ways, and an AHL veteran with the same NHL-equivalent
// production isn't, so a straight conversion would inflate every AHL
// veteran. Instead, last season's shrunk points per game (forwards and
// defencemen separately) or save percentage (goalies) is placed on a curve
// around the AHL level, which is anchored just under the league's own NHL
// depth (the same anchor gm.js's generated depth players use, so the AHL game
// model's tuning holds). Goals against assists, penalty minutes and faceoffs
// tilt the attributes. Players new to the AHL are rated from draft pedigree
// if young and drafted (as assembleLeague does for NHL rookies), otherwise a
// little under the AHL's middle. A player with NHL games in the last three
// seasons (`nhlByName`, rated by assembleLeague like any NHL player) keeps
// that rating with 40+ games, and meets the AHL one halfway with 20-39.
//
// Contracts come from the feed's status: NHL (a two-way NHL deal), AHL (an
// AHL-only deal) or PTO (a tryout, treated as AHL-only). Anyone already on
// an NHL roster is left out (matched by name and birth year).
// ---------------------------------------------------------------------------

import { playerOvr, clamp } from '@/lib/sim/engine';
import { project, pedigreeOvr, ratingsForOvr } from '@/lib/sim/potential';
import { AFFILIATES } from '@/lib/sim/ahl';

const normName = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const ATTR = ['sht', 'ply', 'skt', 'dfn', 'phy'];

// The inverse of the standard normal CDF (Acklam's approximation), for
// turning a percentile into a spot on the rating curve.
function probit(u) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (u < lo) { const q = Math.sqrt(-2 * Math.log(u)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (u > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - u)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = u - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// The curve: spread per standard deviation, and how a forward's,
// defenceman's and goalie's middle sits against the anchor.
export const AHL_RATING = { spread: 2.6, gkSpread: 2.2, dOffset: -1, newOffset: -2, priorGames: 15, priorF: 0.3, priorD: 0.18, priorShots: 400, priorSv: 0.895 };

// The anchor, from the NHL league just built: each club's 10th-12th best
// forwards (its fourth line) and its second goalie. Matches gm.js depthLevel.
function anchor(nhlTeams) {
  const fourth = [], backups = [];
  for (const t of nhlTeams) {
    const f = t.players.filter((p) => p.pos !== 'G' && p.pos !== 'D').map((p) => p.ovr).sort((a, b) => b - a);
    fourth.push(...f.slice(9, 12));
    const g = t.players.filter((p) => p.pos === 'G').map((p) => p.gk).sort((a, b) => b - a);
    if (g[1] != null) backups.push(g[1]);
  }
  return { sk: (median(fourth) ?? 80) - 7, gk: (median(backups) ?? 77) - 5 };
}

const posOf = (r) => {
  const p = String(r.position ?? '').toUpperCase();
  if (p === 'LW') return 'L';
  if (p === 'RW') return 'R';
  if (p === 'C' || p === 'D' || p === 'G') return p;
  // A plain 'F': by handedness, wingers on their forehand side.
  return r.shoots === 'L' ? 'L' : r.shoots === 'R' ? 'R' : 'C';
};
const ageOn = (birth, year) => {
  const d = new Date(`${birth}T00:00:00Z`);
  if (Number.isNaN(+d)) return null;
  // Age at the start of the season (October 1).
  const ref = Date.UTC(year, 9, 1);
  let age = year - d.getUTCFullYear();
  if (Date.UTC(year, d.getUTCMonth(), d.getUTCDate()) > ref) age--;
  return age;
};
// The feed's draft entry: year, round and, where it's given, the overall pick.
function draftOf(r) {
  const d = Array.isArray(r.draftinfo) ? r.draftinfo[0] : null;
  if (!d?.draft_year) return null;
  const round = Number(d.draft_round) || null;
  const rank = Number(d.draft_rank) || null;
  return { y: Number(d.draft_year), r: round, n: rank ?? (round ? round * 32 - 16 : null) };
}

// Shape attributes around a target overall: a style from ratingsForOvr,
// tilted by how he scored, then pulled back to the target.
function rateSkater(pos, target, st) {
  const base = ratingsForOvr(pos, target);
  const at = { ...base.at };
  if (st) {
    const pts = st.g + st.a;
    if (pts >= 5) {
      const share = st.g / pts - (pos === 'D' ? 0.25 : 0.42);
      at.sht += share * 14;
      at.ply -= share * 14;
    }
    if (st.gp >= 10) at.phy += clamp((st.pim / st.gp - 0.6) * 5, -4, 7);
    if (pos === 'C' && st.foa >= 100) at.fo += (st.fop - 0.5) * 60;
  }
  for (let i = 0; i < 2; i++) {
    const d = target - playerOvr({ pos, at });
    for (const k of ATTR) at[k] += d;
  }
  for (const k of Object.keys(at)) at[k] = Math.round(clamp(at[k], 35, pos === 'D' && (k === 'sht' || k === 'ply') ? 92 : 99));
  return { at, off: Math.round((at.sht + at.ply) / 2), def: at.dfn, gk: 0 };
}

// rosters: [{ teamId, teamName, players: feed roster rows }]; skaters and
// goalies: last season's feed stat rows; nhlTeams: assembleLeague's teams;
// nhlRosters: the raw NHL roster payloads (for names and birthdates);
// year: the season's first year. Returns { [nhl club]: [players] } and a
// list of AHL teams it couldn't place.
export function assembleAhl({ rosters, skaters, goalies, nhlTeams, nhlRosters, year, nhlByName = {} }) {
  const parentByName = new Map(Object.entries(AFFILIATES).map(([ab, [name]]) => [normName(name), ab]));
  const lvl = anchor(nhlTeams);
  // Who's already on an NHL roster: name + birth year.
  const onNhl = new Set();
  for (const { data } of nhlRosters ?? []) {
    for (const p of [...(data?.forwards ?? []), ...(data?.defensemen ?? []), ...(data?.goalies ?? [])]) {
      onNhl.add(`${normName(`${p.firstName?.default ?? ''}${p.lastName?.default ?? ''}`)}:${String(p.birthDate ?? '').slice(0, 4)}`);
    }
  }
  // Last season's lines by feed player id (a player traded mid-season has
  // one row per team: summed).
  const sk = new Map(), gl = new Map();
  for (const r of skaters ?? []) {
    const id = String(r.player_id);
    const s = sk.get(id) ?? { gp: 0, g: 0, a: 0, pim: 0, foa: 0, fow: 0 };
    s.gp += Number(r.games_played) || 0; s.g += Number(r.goals) || 0; s.a += Number(r.assists) || 0; s.pim += Number(r.penalty_minutes) || 0;
    s.foa += Number(r.faceoff_attempts) || 0; s.fow += Number(r.faceoff_wins) || 0;
    sk.set(id, s);
  }
  for (const s of sk.values()) s.fop = s.foa ? s.fow / s.foa : 0.5;
  for (const r of goalies ?? []) {
    const id = String(r.player_id);
    const g = gl.get(id) ?? { gp: 0, sa: 0, sv: 0, ga: 0 };
    g.gp += Number(r.games_played) || 0; g.sa += Number(r.shots) || 0; g.sv += Number(r.saves) || 0; g.ga += Number(r.goals_against) || 0;
    gl.set(id, g);
  }

  // Everyone to place, with his parent club.
  const rows = [], unplaced = [];
  for (const { teamName, players } of rosters) {
    const ab = parentByName.get(normName(teamName));
    if (!ab) { unplaced.push(teamName); continue; }
    for (const r of players) {
      if (!r.person_id && !r.id) continue;
      const key = `${normName(`${r.first_name ?? ''}${r.last_name ?? ''}`)}:${String(r.birthdate ?? '').slice(0, 4)}`;
      if (onNhl.has(key)) continue;
      rows.push({ ab, r, pos: posOf(r) });
    }
  }

  // Percentiles within each group, among players with a line.
  const shrunkPpg = (s, d) => (s.g + s.a + AHL_RATING.priorGames * (d ? AHL_RATING.priorD : AHL_RATING.priorF)) / (s.gp + AHL_RATING.priorGames);
  const shrunkSv = (g) => (g.sv + AHL_RATING.priorShots * AHL_RATING.priorSv) / (g.sa + AHL_RATING.priorShots);
  const score = ({ r, pos }) => {
    const id = String(r.id);
    if (pos === 'G') return gl.get(id)?.gp ? shrunkSv(gl.get(id)) : null;
    return sk.get(id)?.gp ? shrunkPpg(sk.get(id), pos === 'D') : null;
  };
  const groupOf = (pos) => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F');
  const zOf = {};
  for (const g of ['F', 'D', 'G']) {
    const list = rows.filter((x) => groupOf(x.pos) === g).map((x) => ({ x, v: score(x) })).filter((e) => e.v != null).sort((a, b) => a.v - b.v);
    list.forEach((e, i) => { zOf[e.x.r.id] = clamp(probit((i + 0.5) / list.length), -2.5, 2.5); });
  }

  const out = {};
  for (const { ab, r, pos } of rows) {
    const id = `h${r.id}`;
    const age = ageOn(r.birthdate, year);
    const dr = draftOf(r);
    const z = zOf[r.id];
    const st = pos === 'G' ? gl.get(String(r.id)) : sk.get(String(r.id));
    let rated;
    if (pos === 'G') {
      const gk = z != null ? lvl.gk + AHL_RATING.gkSpread * z
        : dr && (age ?? 30) <= 23 ? ratingsForOvr('G', pedigreeOvr(dr.n, age) - 2).gk : lvl.gk + AHL_RATING.newOffset;
      rated = { gk: Math.round(clamp(gk, 55, 92)), off: 0, def: 0 };
    } else {
      const mid = lvl.sk + (pos === 'D' ? AHL_RATING.dOffset : 0);
      const target = z != null ? mid + AHL_RATING.spread * z
        : dr && (age ?? 30) <= 23 ? pedigreeOvr(dr.n, age) + (pos === 'D' ? -3 : 0) : mid + AHL_RATING.newOffset;
      rated = rateSkater(pos, Math.round(clamp(target, 55, 90)), st);
    }
    // An NHL record outweighs (or tempers) the AHL one.
    const nhl = nhlByName[normName(`${r.first_name ?? ''}${r.last_name ?? ''}`)];
    if (nhl && nhl.gp >= 20 && nhl.grp === (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')) {
      const w = nhl.gp >= 40 ? 1 : 0.5;
      if (pos === 'G') rated = { ...rated, gk: Math.round(rated.gk + (nhl.gk - rated.gk) * w) };
      else {
        const at = { ...nhl.at };
        const d = (playerOvr({ pos, ...rated }) - playerOvr({ pos, at })) * (1 - w);
        for (const k of ATTR) at[k] = Math.round(at[k] + d);
        rated = { at, off: Math.round(nhl.off + d), def: at.dfn, gk: 0 };
      }
    }
    const ovr = playerOvr({ pos, ...rated });
    const status = String(r.status ?? '').toUpperCase();
    const p = {
      id,
      n: String(r.name ?? `${r.first_name ?? ''} ${r.last_name ?? ''}`).trim(),
      pos,
      ...(r.shoots === 'L' || r.shoots === 'R' ? { sh: r.shoots } : {}),
      no: Number(r.tp_jersey_number) || null,
      age,
      head: r.player_image || null,
      ...rated,
      sktEst: true,
      ovr,
      ...(project({ pos, age, ovr }, dr?.n) ?? {}),
      real: null,
      ...(dr ? { dr } : {}),
      // What he's on: an NHL contract, or an AHL-only one (tryouts too).
      ahlStatus: status === 'NHL' ? 'NHL' : 'AHL',
      // His real AHL line last season, for the profile.
      ...(st?.gp ? { ar: pos === 'G' ? { gp: st.gp, svp: st.sa ? st.sv / st.sa : null, gaa: null } : { gp: st.gp, g: st.g, a: st.a, p: st.g + st.a } } : {}),
    };
    (out[ab] ??= []).push(p);
  }
  return { teams: out, unplaced, anchor: lvl };
}
