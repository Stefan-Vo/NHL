// ---------------------------------------------------------------------------
// Front office: contracts and the salary cap, trades, the draft and prospects,
// retirements, re-signing and free agency.
//
// Same rules as engine.js: pure JS on the one JSON-serialisable `lg` object,
// mutated in place, no DOM. Everything here lives under `lg.fo` plus a few
// fields on players (`con`, `pot`/`lik`/`ceil` from potential.js, `dr`, `ret`)
// and teams (`pros`).
// ensureFrontOffice() adds them to any league, including saves from before
// this file existed, so an in-progress career picks the features up.
//
// Money is in millions of dollars. A contract is { cap, yrs } where `yrs`
// counts the seasons left including the current one; the offseason starts by
// taking a year off every deal, so during the offseason `yrs` counts seasons
// from next season on and 0 means "expiring now".
//
// The offseason runs as phases after the Cup is won:
//   done -> beginOffseason() -> draft -> finishDraft() -> resign
//        -> finishResign() -> fa (a few "days" of free agency) -> startSeason()
// ---------------------------------------------------------------------------

import * as E from './engine.js';
import { dayDate } from './calendar.js';
import { FIRST_NAMES, LAST_NAMES } from './names.js';
// Real projected classes for upcoming drafts (data/draft-classes.json): the
// top of those classes is real players, the rest generated.
import REAL_CLASSES from './data/draft-classes.json';
import { ensureStaff, staffOffseason, startSeasonStaff, scoutRead, gemChance, scoutInsight, applyStaff, pickRegion, tickScouts, startKnowledge, dayKnowledge, stableU, regionOf, scoutsOf, famOf } from './staff.js';
import { ensureFacilities, facilityMods, tickFacilities, tickOffseason, seasonRevenue, aiFacilities, clampFunds, BUILDINGS, ROOMS, recordSeason, maybeRetireNumber, buyLand, LAND } from './facilities.js';
import { project, drawCeiling, expectedCeiling, draftValue, rescout, ratingsForOvr, pedigreeOvr } from './potential.js';
import { ensureAhl, ahlDay, closeAhlSeason, iceTime, affiliateOf } from './ahl.js';

const R = Math.random;
const rnd = (a, b) => a + R() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
const clamp = E.clamp;
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;
// Cap hits snap to $25k, like real ones.
const snap = (v) => Math.round(v * 40) / 40;
// 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st, 72nd.
const nth = (n) => { const t = n % 100, u = n % 10; return `${n}${t >= 11 && t <= 13 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`; };

export const ROSTER_MAX = 26;
// A club's minor leaguers are its AHL affiliate's roster (ahl.js): at least
// AHL_MIN at each position, filled with AHL depth players, and at most
// MINORS_MAX for AI clubs (the least valuable go each summer).
export const MINORS_MAX = 26;
export const AHL_MIN = { F: 14, D: 8, G: 3 };
export const DRAFT_ROUNDS = 3;
export const FA_DAYS = 5;
// A contract sent to the minors still counts against the cap, less this much
// (the NHL's "buried" allowance, roughly).
export const BURY = 1.15;
// Offseason teams may run up to 10% over the cap, as in the NHL, but must be
// under it before the season starts.
const OFFSEASON_OVERAGE = 1.1;
const CLASS_SIZE = 32 * DRAFT_ROUNDS + 34;
const LOG_MAX = 400;

// ---------------------------------------------------------------------------
// The cap
// ---------------------------------------------------------------------------

// Upper limit by a season's first year. 2025-26 to 2027-28 are the figures the
// NHL and NHLPA agreed in 2025; later years grow 4% a year, which is a guess.
const CAP_TABLE = { 2025: 95.5, 2026: 104, 2027: 113.5 };
export function capOf(season) {
  if (CAP_TABLE[season]) return CAP_TABLE[season];
  if (season < 2025) return CAP_TABLE[2025];
  let c = CAP_TABLE[2027];
  for (let y = 2028; y <= season; y++) c = Math.round(c * 1.04 * 10) / 10;
  return c;
}
export const floorOf = (season) => Math.round(capOf(season) * 0.74 * 10) / 10;
// League minimum salary: $775k in 2025-26 rising to about $850k, then about 2%
// a year. Approximate.
export const minSalary = (season) => (season <= 2025 ? 0.775 : snap(0.85 * 1.02 ** (season - 2026)));
export const maxSalary = (season) => snap(capOf(season) * 0.2);
const ELC_CAP = 0.95;

export const OFFSEASON_PHASES = ['draft', 'resign', 'fa'];
export const inOffseason = (lg) => OFFSEASON_PHASES.includes(lg.phase);
// The season the books are being kept for: next season once the offseason
// has started.
export const capSeason = (lg) => lg.season + (inOffseason(lg) ? 1 : 0);
export const capLimit = (lg) => capOf(capSeason(lg));

const ovrOf = (p) => p.ovr ?? E.playerOvr(p);
export const rosterIds = (t) => [...t.fwd, ...t.def, ...t.g, ...t.res];
const hit = (p) => (p?.con && p.con.yrs > 0 ? p.con.cap : 0);

export function payroll(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const roster = sum(rosterIds(t), (id) => hit(P[id]));
  const buried = sum(t.pros ?? [], (id) => Math.max(0, hit(P[id]) - BURY));
  const dead = sum(lg.fo?.dead[ab] ?? [], (d) => (d.yrs > 0 ? d.cap : 0));
  const total = roster + buried + dead;
  const cap = capLimit(lg);
  return { roster, buried, dead, total, cap, space: cap - total, floor: floorOf(capSeason(lg)) };
}

// Money committed in each of the next `n` seasons, for the roster page.
export function commitments(lg, ab, n = 4) {
  const t = lg.teams[ab];
  const ids = [...rosterIds(t), ...(t.pros ?? [])];
  const base = capSeason(lg);
  return Array.from({ length: n }, (_, k) => ({
    season: base + k,
    cap: capOf(base + k),
    total:
      sum(ids, (id) => {
        const p = lg.players[id];
        return p?.con && p.con.yrs > k ? p.con.cap : 0;
      }) + sum(lg.fo?.dead[ab] ?? [], (d) => (d.yrs > k ? d.cap : 0)),
  }));
}

// What a player would earn on the open market, before the asking-price
// adjustments. Exponential in OVR: a 65 earns the minimum, a 78 about $3.5M,
// an 85 about $6M, a 95 about $13M at a $104M cap. Scales with the cap.
export function marketValue(lg, p, season = capSeason(lg)) {
  const cap = capOf(season);
  const min = minSalary(season);
  let v = min + cap * 0.008 * Math.exp(0.0895 * (ovrOf(p) - 65));
  if (p.pos === 'G') v *= 0.85;
  const age = p.age ?? 27;
  if (age >= 34) v *= 0.6;
  else if (age >= 32) v *= 0.75;
  else if (age >= 30) v *= 0.9;
  return clamp(v, min, maxSalary(season));
}

export const isRfa = (p) => (p.age ?? 27) <= 25;
const termError = (p) => (maxTerm(p) === 1 ? `${p.n} will only sign a one-year deal.` : `${p.n} will sign for 1 to ${maxTerm(p)} years.`);
export const maxTerm = (p) => clamp(38 - (p.age ?? 27), 1, 8);

// Asking price per season for a new deal of `yrs` seasons with team `ab`.
// Restricted free agents (25 and under) have less leverage. Young players want
// more per year to sign long, since that buys out their prime; veterans take
// less per year for the security. Players ask a premium to join a club that
// missed the playoffs by a distance.
export function askingPrice(lg, p, yrs, ab) {
  const season = capSeason(lg);
  let v = marketValue(lg, p, season);
  const age = p.age ?? 27;
  if (isRfa(p)) v *= 0.85;
  if (age < 28) v *= 1 + 0.025 * (yrs - 2);
  else if (age >= 30) v *= 1 - 0.03 * (yrs - 1);
  if (ab && (lg.fo?.lastPct?.[ab] ?? 0.55) < 0.45 && ovrOf(p) >= 78) v *= 1.08;
  if (ab && lg.teams[ab]?.fac) v *= facilityMods(lg, ab).fa;
  return snap(clamp(v, minSalary(season), maxSalary(season)));
}

export const contractStatus = (p) => (!p.con ? (p.ahlc ? 'AHL' : p.t !== 'FA' && p.dr ? 'Unsigned' : 'FA') : p.con.elc ? 'ELC' : p.con.yrs <= 1 ? (isRfa(p) ? 'RFA' : 'UFA') : '');
// Last season of a contract, e.g. 2028 for a deal that runs through 2028-29.
export const contractEnds = (lg, p) => (p.con ? capSeason(lg) + p.con.yrs - 1 : null);
export const fmtMoney = (v) => {
  if (Math.abs(v) < 0.0005) return '$0';
  const sign = v < 0 ? '-' : '';
  const m = Math.abs(v);
  return m >= 1 ? `${sign}$${+m.toFixed(2)}M` : `${sign}$${Math.round(m * 1000)}K`;
};

// ---------------------------------------------------------------------------
// Setup and old-save upgrade
// ---------------------------------------------------------------------------

function blankStats(pos) {
  return pos === 'G' ? { gp: 0, w: 0, l: 0, otl: 0, sa: 0, ga: 0, so: 0 } : { gp: 0, g: 0, a: 0, sog: 0, pim: 0, hit: 0, blk: 0 };
}

// A made-up contract for a player with no real one: close to market value,
// with noise for deals signed in other years, and a term that suits his age.
function generatedContract(lg, p) {
  const age = p.age ?? 27;
  if (age <= 21) return { cap: ELC_CAP, yrs: ri(1, 3), elc: true };
  const ovr = ovrOf(p);
  const cap = snap(clamp(marketValue(lg, p) * rnd(0.7, 1.2), minSalary(capSeason(lg)), maxSalary(capSeason(lg))));
  const longest = ovr >= 82 ? 8 : ovr >= 75 ? 5 : 2;
  return { cap, yrs: ri(1, Math.min(longest, maxTerm(p))) };
}

// The trade and roster logic judges lineups the way engine.autoLines does.
const fwdScore = (p) => p.off * 0.7 + p.def * 0.3;
const defScore = (p) => p.def * 0.65 + p.off * 0.35;
export const groupOf = (p) => (p.pos === 'G' ? 'G' : p.pos === 'D' ? 'D' : 'F');
const groupScore = (p) => (p.pos === 'G' ? p.gk : p.pos === 'D' ? defScore(p) : fwdScore(p));
const DRESS = { F: 12, D: 6, G: 2 };

// Who a club would dress from a set of players: the best 12 F, 6 D, 2 G.
export function dressedFrom(P, ids) {
  const out = new Set();
  for (const g of ['F', 'D', 'G']) {
    ids.filter((id) => groupOf(P[id]) === g)
      .sort((a, b) => groupScore(P[b]) - groupScore(P[a]))
      .slice(0, DRESS[g])
      .forEach((id) => out.add(id));
  }
  return out;
}

// Potential for every young player: the scouts' projection where the league
// build didn't supply one (older saves), and the hidden ceiling, drawn once
// per career. Saves from the first front-office version stored the true
// ceiling in `pot` and a noisy estimate in `scout`; those are converted.
function ensurePotential(lg) {
  if ((lg.fo.pv ?? 0) >= 1) return;
  for (const p of Object.values(lg.players)) {
    if (p.lik == null && p.pot && p.scout != null) {
      p.ceil = p.pot;
      p.pot = Math.max((p.ovr ?? E.playerOvr(p)) + 1, p.scout);
      p.lik = project(p, p.dr?.n)?.lik ?? 0.5;
      delete p.scout;
    }
    if (p.lik == null && !p.ret) {
      const pr = project(p, p.dr?.n);
      if (pr) Object.assign(p, pr);
    }
    if (p.pot && p.lik != null && p.ceil == null) p.ceil = drawCeiling(p);
    delete p.scout;
  }
  lg.fo.pv = 1;
}

// Careers started before draft pedigree existed: take each player's real draft
// details from a fresh league build, and for rookies who haven't played a
// simulated season yet, the pedigree rating and projection too (a first
// overall pick saved as a 64 becomes the 76 the new build rates him).
// Call before ensureFrontOffice, which then fills in everything else.
export function mergePedigree(lg, data) {
  if ((lg.fo?.pv ?? 0) >= 1) return lg;
  for (const t of data.teams ?? []) {
    for (const d of t.players) {
      const p = lg.players[String(d.id)];
      if (!p) continue;
      if (d.dr && !p.dr) p.dr = d.dr;
      const fresh = p.age === d.age && !(p.hist?.length) && !p.s?.gp;
      if (fresh && d.ovr > (p.ovr ?? E.playerOvr(p))) {
        Object.assign(p, { at: d.at, off: d.off, def: d.def, gk: d.gk, ovr: d.ovr, sktEst: d.sktEst });
      }
      if (fresh && d.pot != null) Object.assign(p, { pot: d.pot, lik: d.lik });
    }
  }
  return lg;
}

// A draft saved mid-way before Draft Day existed gets its consensus board,
// feed and watch list.
function ensureDraftState(lg) {
  const d = lg.fo.draft;
  if (!d || d.rank) return;
  const all = [...d.pool, ...d.order.filter((x) => x.pid).map((x) => x.pid)].filter((id) => lg.players[id]);
  d.rank = {};
  all.sort((x, z) => draftValue(lg.players[z]) - draftValue(lg.players[x])).forEach((id, i) => { d.rank[id] = i + 1; });
  d.buzz ??= {};
  d.feed ??= d.order.filter((x) => x.pid).map((x) => ({ type: 'pick', n: x.n }));
  d.watch ??= [];
  d.started ??= d.i > 0;
}

export function ensureFrontOffice(lg) {
  // The league's rating scale (engine.js useScale) before anything reads ratings.
  E.useScale(lg);
  // Hockey sense arrived after many careers began: estimate it where missing.
  E.ensureHockeySense(lg);
  if (lg.fo) { ensurePotential(lg); ensureDraftState(lg); ensureClub(lg); ensureGms(lg); ensureNextClass(lg); return lg; }
  lg.fo = { v: 1, picks: [], log: [], dead: {}, draft: null, faDay: 0, retired: [], lastDraft: lg.season, deadline: 0, lastPct: {} };
  const P = lg.players;
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    t.pros ??= [];
    // Camp rosters run up to ~40. Keep the best 26 by lineup value (never
    // breaking the dressed lineup) and send the rest to the minors.
    const roster = rosterIds(t);
    if (roster.length > ROSTER_MAX) {
      const keep = new Set([...t.fwd, ...t.def, ...t.g]);
      const extra = t.res.slice().sort((a, b) => groupScore(P[b]) - groupScore(P[a]));
      const room = ROSTER_MAX - keep.size;
      t.res = extra.slice(0, Math.max(0, room));
      t.pros.push(...extra.slice(Math.max(0, room)));
    }
    for (const id of [...rosterIds(t), ...t.pros]) {
      const p = P[id];
      if (p.con) continue;
      if (p.rc) p.con = { cap: p.rc.cap, yrs: Math.max(1, p.rc.end - lg.season + 1), elc: !!p.rc.elc };
      else p.con = generatedContract(lg, p);
    }
    // Generated books can land well over the cap or under the floor; scale
    // the non-entry-level deals so every club starts legal and roughly full,
    // as real clubs are. Clubs on real contracts are left alone.
    const real = rosterIds(t).filter((id) => P[id].rc).length;
    if (real < rosterIds(t).length / 2) {
      const pr = payroll(lg, ab);
      const target = pr.total > pr.cap ? pr.cap * rnd(0.93, 0.99) : pr.total < pr.floor ? pr.floor * rnd(1.02, 1.12) : null;
      if (target) {
        const vets = rosterIds(t).map((id) => P[id]).filter((p) => !p.con.elc);
        const fixed = pr.total - sum(vets, (p) => p.con.cap);
        const k = (target - fixed) / Math.max(1, sum(vets, (p) => p.con.cap));
        for (const p of vets) p.con.cap = snap(clamp(p.con.cap * k, minSalary(lg.season), maxSalary(lg.season)));
      }
    }
    fixLineup(lg, ab);
  }
  lg.fo.lastPct = pctByTeam(lg);
  lg.fo.deadline = deadlineDay(lg);
  ensurePicks(lg);
  ensurePotential(lg);
  ensureClub(lg);
  ensureGms(lg);
  ensureNextClass(lg);
  return lg;
}

// Staff, facilities and the AHL, for any league that lacks them.
function ensureClub(lg) {
  const fresh = ensureFacilities(lg);
  ensureStaff(lg);
  if (fresh || !lg.teams[Object.keys(lg.teams)[0]]?.cm?.ahl) for (const ab of Object.keys(lg.teams)) applyStaff(lg, ab);
  lg.fo.waivers ??= [];
  lg.fo.claims ??= {};
  ensureAhl(lg);
  seedAffiliates(lg);
  fillAffiliates(lg);
}

// Finished construction: the building's level is up, the club's effects are
// refreshed, and the user hears about theirs.
function facilitiesDone(lg, done) {
  for (const x of done) {
    applyStaff(lg, x.ab);
    if (x.ab !== lg.user) continue;
    const what = x.room ? `${ROOMS[x.room].label} in the ${BUILDINGS[x.key].label}` : BUILDINGS[x.key].label;
    log(lg, 'facility', x.lv === 1 && !x.room ? `Your new ${what} is open.` : `Your ${what} upgrade is complete: now level ${x.lv}.`, [x.ab]);
  }
}

export function pctByTeam(lg) {
  const out = {};
  for (const ab of Object.keys(lg.teams)) {
    const r = lg.rec[ab];
    const gp = E.gpOf(r);
    out[ab] = gp ? E.pts(r) / (gp * 2) : 0.55;
  }
  return out;
}

// Trade deadline: the first slate on or after 6 March.
function deadlineDay(lg) {
  const cut = Date.UTC(lg.season + 1, 2, 6);
  for (let d = 0; d < lg.nDays; d++) if (dayDate(lg, d).getTime() >= cut) return d;
  return lg.nDays - 1;
}
export const tradeDeadlineDate = (lg) => dayDate(lg, lg.fo.deadline);

// Deadline Day (midseason.js) shuts the window at 3 PM on the day itself.
const deadlinePassed = (lg) => lg.day > lg.fo.deadline || (lg.day === lg.fo.deadline && lg.fo.dl?.y === lg.season && !!lg.fo.dl.closed);
export function tradeWindow(lg) {
  if (lg.phase === 'playoffs') return { open: false, why: 'No trades during the playoffs. Trading reopens once the Cup is won.' };
  if (lg.phase === 'regular' && deadlinePassed(lg)) return { open: false, why: 'The trade deadline has passed. Trading reopens after the playoffs.' };
  return { open: true };
}

// Told about every completed trade (midseason.js puts them in the Deadline
// Day feed). A module-level function, like the engine's day hook.
let tradeHook = null;
export const setTradeHook = (fn) => { tradeHook = fn; };

// ---------------------------------------------------------------------------
// Log
// ---------------------------------------------------------------------------

export function whenLabel(lg) {
  if (lg.phase === 'regular') return `${E.seasonLabelOf(lg.season)} · Day ${lg.day + 1}`;
  if (lg.phase === 'playoffs') return `${E.seasonLabelOf(lg.season)} · Playoffs`;
  if (lg.phase === 'draft') return `${lg.season + 1} offseason · Draft`;
  if (lg.phase === 'resign') return `${lg.season + 1} offseason · Re-signing`;
  if (lg.phase === 'fa') return `${lg.season + 1} offseason · FA day ${lg.fo.faDay}`;
  return `${E.seasonLabelOf(lg.season)} · Offseason`;
}
export function log(lg, type, text, teams = []) {
  lg.fo.log.unshift({ type, text, teams, when: whenLabel(lg) });
  if (lg.fo.log.length > LOG_MAX) lg.fo.log.length = LOG_MAX;
}

// Buying expansion land for the campus, with a line in the log.
export function purchaseLand(lg, ab, key) {
  const err = buyLand(lg, ab, key);
  if (!err) log(lg, 'facility', `${lg.teams[ab].name} bought the ${LAND[key].label} for $${LAND[key].cost}M to expand the campus.`, [ab]);
  return err;
}

// ---------------------------------------------------------------------------
// Rosters and lineups
// ---------------------------------------------------------------------------

// Make a club's lists agree with who is actually on it after players come and
// go. AI clubs re-pick their lines. The user's lines keep their order: a
// departed player's slot is refilled in place by the best reserve at his
// position, so one trade doesn't reshuffle every line.
// Take a player off a club's lists. Lines are LW-C-RW in threes, so a
// forward who leaves doesn't just close up the list (that slides everyone
// behind him along a slot and leaves wingers at centre): the players below
// him in his column move up a line, and the best reserve for that position
// takes the bottom line's slot. With no forward in reserve the slot closes up
// and fixLineup fills the end.
export function removeFromTeam(lg, t, id) {
  const P = lg.players;
  const i = t.fwd.indexOf(id);
  for (const k of ['def', 'g', 'res', 'pros']) if (t[k]) t[k] = t[k].filter((x) => x !== id);
  if (i < 0) return;
  const want = E.slotPos(i);
  const pool = t.res.filter((x) => x !== id && P[x] && !P[x].ret && P[x].pos !== 'G' && P[x].pos !== 'D').sort((a, b) => groupScore(P[b]) - groupScore(P[a]));
  const sub = pool.find((x) => E.slotFit(P[x], want) === 2) ?? pool.find((x) => E.slotFit(P[x], want) === 1) ?? pool[0];
  if (sub == null) { t.fwd.splice(i, 1); return; }
  let j = i;
  while (j + 3 < t.fwd.length) { t.fwd[j] = t.fwd[j + 3]; j += 3; }
  t.fwd[j] = sub;
  t.res = t.res.filter((x) => x !== sub);
}

export function fixLineup(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const mine = (id) => P[id] && P[id].t === ab && !P[id].ret;
  const inLists = new Set();
  for (const k of ['fwd', 'def', 'g', 'res', 'pros']) {
    t[k] = (t[k] ?? []).filter((id) => mine(id) && !inLists.has(id) && inLists.add(id));
  }
  for (const id in P) if (mine(id) && !inLists.has(id)) t.res.push(id);

  if (ab !== lg.user) {
    aiRoster(lg, ab);
    return;
  }
  const take = (group) => {
    const pool = t.res.filter((id) => groupOf(P[id]) === group).sort((a, b) => groupScore(P[b]) - groupScore(P[a]));
    const id = pool[0] ?? (group !== 'G' ? t.res.filter((x) => groupOf(P[x]) !== 'G').sort((a, b) => groupScore(P[b]) - groupScore(P[a]))[0] : null);
    if (id) t.res = t.res.filter((x) => x !== id);
    return id;
  };
  while (t.fwd.length < 12) { const id = take('F'); if (!id) break; t.fwd.push(id); }
  while (t.def.length < 6) { const id = take('D'); if (!id) break; t.def.push(id); }
  while (t.g.length < 2) { const id = take('G'); if (!id) break; t.g.push(id); }
  if (t.starter >= t.g.length) t.starter = 0;
  E.syncSpecialTeams(lg, ab);
}

// Signs a player coming up from the minors if he has no contract yet.
// A player on an AHL-only deal signs a one-year NHL contract at the minimum.
function ensureElc(lg, p) {
  if (p.con && p.con.yrs > 0) return;
  if (p.ahlc) {
    delete p.ahlc;
    p.con = { cap: minSalary(capSeason(lg)), yrs: 1 };
    return;
  }
  const age = p.age ?? 20;
  p.con = { cap: ELC_CAP, yrs: age <= 21 ? 3 : age <= 23 ? 2 : 1, elc: true };
}

// AI clubs: call up whoever is needed to dress a full lineup, promote
// prospects who are now better than the regulars, trim to ROSTER_MAX, then let
// engine.autoLines pick the lines.
function aiRoster(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const roster = () => rosterIds(t);
  const callUp = (id) => {
    t.pros = t.pros.filter((x) => x !== id);
    ensureElc(lg, P[id]);
    t.res.push(id);
  };
  for (const g of ['F', 'D', 'G']) {
    const need = DRESS[g] + (g === 'G' ? 0 : 1);
    let have = roster().filter((id) => groupOf(P[id]) === g).length;
    // A player on waivers stays on the wire until his day is up.
    const pool = t.pros.filter((id) => groupOf(P[id]) === g && !P[id].wv).sort((a, b) => groupScore(P[b]) - groupScore(P[a]));
    while (have < need && pool.length) { callUp(pool.shift()); have++; }
    // A prospect who would dress ahead of a current regular comes up.
    const dressed = dressedFrom(P, roster());
    const worst = Math.min(...roster().filter((id) => dressed.has(id) && groupOf(P[id]) === g).map((id) => groupScore(P[id])));
    for (const id of pool) if (groupScore(P[id]) > worst + 1 && (P[id].age ?? 20) >= 19) callUp(id);
  }
  // Over the limit: send down the youngest spares first (no cap cost), then
  // anyone left who wouldn't dress.
  let over = roster().length - ROSTER_MAX;
  if (over > 0) {
    const dressed = dressedFrom(P, roster());
    const spares = roster().filter((id) => !dressed.has(id)).sort((a, b) => hit(P[a]) - hit(P[b]) || groupScore(P[a]) - groupScore(P[b]));
    for (const id of spares) {
      if (over <= 0) break;
      t.res = t.res.filter((x) => x !== id);
      t.fwd = t.fwd.filter((x) => x !== id);
      t.def = t.def.filter((x) => x !== id);
      t.g = t.g.filter((x) => x !== id);
      t.pros.push(id);
      if (needsWaivers(lg, P[id])) waive(lg, P[id], ab);
      over--;
    }
  }
  E.autoLines(lg, ab);
}

// Player moves the user makes from the roster page. Each returns an error
// string or null.
export function callUp(lg, id) {
  const p = lg.players[id];
  const t = lg.teams[p.t];
  if (!t.pros.includes(id)) return `${p.n} is already on the roster.`;
  if (p.wv) return `${p.n} is on waivers until tomorrow. If nobody claims him, you can call him back up.`;
  if (rosterIds(t).length >= ROSTER_MAX) return `The roster is full (${ROSTER_MAX}). Send someone down first.`;
  const extra = p.con && p.con.yrs > 0 ? Math.min(BURY, p.con.cap) : ELC_CAP;
  if (!inOffseason(lg) && payroll(lg, p.t).space < extra - 1e-9) return `Calling ${p.n} up would put you over the cap.`;
  ensureElc(lg, p);
  t.pros = t.pros.filter((x) => x !== id);
  t.res.push(id);
  log(lg, 'move', `${lg.teams[p.t].name} call up ${p.n} from the minors.`, [p.t]);
  return null;
}
export function sendDown(lg, id) {
  const p = lg.players[id];
  const t = lg.teams[p.t];
  if (t.pros.includes(id)) return `${p.n} is already in the minors.`;
  removeFromTeam(lg, t, id);
  t.pros.push(id);
  fixLineup(lg, p.t);
  if (needsWaivers(lg, p)) {
    waive(lg, p, p.t);
    return null;
  }
  log(lg, 'move', `${lg.teams[p.t].name} send ${p.n} to ${affiliateOf(lg, p.t).name}.`, [p.t]);
  return null;
}

// ---------------------------------------------------------------------------
// Waivers. In the regular season a player who isn't exempt can only be sent
// down through waivers: he sits on the wire for a day (playing for the
// affiliate meanwhile), any club may claim him, and the worst club by points
// percentage among the claimants gets him, contract and all. Unclaimed, he
// stays down. Exemption is roughly the NHL's, from what the sim knows: young
// players (21 and under, goalies 22), players on AHL-only deals and unsigned
// prospects, and entry-level players with fewer than 80 NHL games (goalies
// 60), counting last real season and every season since.
// ---------------------------------------------------------------------------

export function nhlGames(p) {
  return (p.real?.gp ?? 0) + (p.hist ?? []).reduce((t, h) => t + (h.s?.gp ?? 0), 0) + (p.s?.gp ?? 0);
}
export function waiverExempt(p) {
  if (!p.con || p.ahlc) return true;
  const g = p.pos === 'G';
  if ((p.age ?? 27) <= (g ? 22 : 21)) return true;
  return !!p.con.elc && nhlGames(p) < (g ? 60 : 80);
}
// From the regular season's start; not while a new career's rosters are
// being cut down (before the AHL exists), which is training camp.
export const waiversApply = (lg) => lg.phase === 'regular' && !!lg.ahl;
export const needsWaivers = (lg, p) => waiversApply(lg) && !waiverExempt(p);

// AI clubs shuffle spares through waivers all season; the transactions log
// keeps the user's own, notable players (NOTABLE overall and up) and every
// claim, so the trades aren't crowded out.
const NOTABLE = 78;
const waiverNews = (lg, p, ab) => ab === lg.user || ovrOf(p) >= NOTABLE;
function waive(lg, p, ab) {
  p.wv = { from: ab, until: lg.day + 1 };
  lg.fo.waivers ??= [];
  lg.fo.claims ??= {};
  if (!lg.fo.waivers.includes(p.id)) lg.fo.waivers.push(p.id);
  if (waiverNews(lg, p, ab)) log(lg, 'move', `${lg.teams[ab].name} place ${p.n} on waivers.`, [ab]);
}
function offWaivers(lg, p) {
  delete p.wv;
  lg.fo.waivers = lg.fo.waivers.filter((x) => x !== p.id);
  delete lg.fo.claims[p.id];
}

// Waiver priority: the lowest points percentage first.
export function waiverOrder(lg) {
  const pct = pctByTeam(lg);
  return Object.keys(lg.teams).sort((a, b) => (pct[a] ?? 0.5) - (pct[b] ?? 0.5));
}
// Whether club `ab` can take on player p: the cap room, and a roster spot
// (an AI club may instead have a spare it will send down to make one).
function canClaim(lg, ab, p) {
  const t = lg.teams[ab];
  if (!t || ab === p.wv?.from || payroll(lg, ab).space < hit(p) - 1e-9) return false;
  if (rosterIds(t).length < ROSTER_MAX) return true;
  return ab !== lg.user && rosterIds(t).some((id) => !dressedFrom(lg.players, rosterIds(t)).has(id));
}
// An AI club claims a player who'd be a clear upgrade on its weakest dressed
// player at his position, isn't old, and is worth more than he costs; at most
// AI_CLAIMS a season, which keeps claims near the NHL's few dozen a year
// (each claim can push a spare of its own onto the wire).
const AI_CLAIMS = 2;
function aiWants(lg, ab, p) {
  if ((p.age ?? 27) >= 34 || !canClaim(lg, ab, p)) return false;
  if ((lg.fo.claimed?.[ab] ?? 0) >= AI_CLAIMS) return false;
  const t = lg.teams[ab];
  const P = lg.players;
  const g = groupOf(p);
  const dressed = dressedFrom(P, rosterIds(t));
  const worst = Math.min(...rosterIds(t).filter((id) => dressed.has(id) && groupOf(P[id]) === g).map((id) => groupScore(P[id])));
  if (!(groupScore(p) > worst + 2)) return false;
  return playerValue(lg, p, ab) > 0.6 + hit(p) * 0.15;
}

// The user's claim on a player on waivers, or taking it back.
export function claimOffWaivers(lg, id, on = true) {
  const p = lg.players[id];
  if (!p?.wv) return 'He is no longer on waivers.';
  if (!on) { delete lg.fo.claims[id]; return null; }
  if (p.wv.from === lg.user) return 'He is your own player. Call him back up instead.';
  if (!canClaim(lg, lg.user, p)) return `You'd need the cap room (${fmtMoney(hit(p))}) and a roster spot for ${p.n}.`;
  lg.fo.claims[id] = true;
  return null;
}
// Everyone on waivers now, with whether the user has put in a claim.
export const waiverWire = (lg) => (lg.fo.waivers ?? []).map((id) => lg.players[id]).filter((p) => p?.wv).map((p) => ({ p, from: p.wv.from, claimed: !!lg.fo.claims[p.id] }));

// Once a day: players whose day on the wire is up go to the highest-priority
// claimant, or stay down.
function resolveWaivers(lg) {
  const P = lg.players;
  for (const id of [...(lg.fo.waivers ?? [])]) {
    const p = P[id];
    if (!p?.wv) { lg.fo.waivers = lg.fo.waivers.filter((x) => x !== id); continue; }
    // Traded, released or recalled meanwhile.
    if (p.t !== p.wv.from || !lg.teams[p.t]?.pros.includes(id)) { offWaivers(lg, p); continue; }
    if (lg.day < p.wv.until) continue;
    const from = p.wv.from;
    const claimer = waiverOrder(lg).find((ab) => ab !== from && (ab === lg.user ? lg.fo.claims[id] && canClaim(lg, ab, p) : aiWants(lg, ab, p)));
    offWaivers(lg, p);
    if (!claimer) {
      if (waiverNews(lg, p, from)) log(lg, 'move', `${p.n} clears waivers and reports to ${affiliateOf(lg, from).name}.`, [from]);
      continue;
    }
    const t = lg.teams[from];
    t.pros = t.pros.filter((x) => x !== id);
    p.t = claimer;
    if (claimer !== lg.user) (lg.fo.claimed ??= {})[claimer] = (lg.fo.claimed[claimer] ?? 0) + 1;
    const ct = lg.teams[claimer];
    ct.res.push(id);
    log(lg, 'move', `${ct.name} claim ${p.n} off waivers from the ${t.name}.`, [claimer, from]);
    if (claimer === lg.user) fixLineup(lg, claimer);
    else aiRoster(lg, claimer);
  }
}

// ---------------------------------------------------------------------------
// AHL depth: players on AHL-only contracts who fill each affiliate's roster.
// They count against nothing; one called up signs an NHL deal at the
// minimum (ensureElc). Rated a little under NHL spares, from the league's own
// numbers so the gap holds on either rating scale.
// ---------------------------------------------------------------------------

let ahlSigned = 0;
function depthLevel(lg) {
  const P = lg.players;
  const med = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const teams = Object.values(lg.teams);
  return {
    sk: (med(teams.flatMap((t) => t.fwd.slice(9, 12).map((id) => P[id] && ovrOf(P[id])))) ?? 76) - 7,
    gk: (med(teams.flatMap((t) => t.g.slice(1).map((id) => P[id]?.gk))) ?? 76) - 5,
  };
}
function ahlDepth(lg, g, lvl) {
  const pos = g === 'G' ? 'G' : g === 'D' ? 'D' : pick(['C', 'C', 'L', 'R']);
  const age = R() < 0.45 ? ri(20, 23) : ri(24, 31);
  // Young ones a touch lower but with some upside; veterans steady.
  const target = Math.round((g === 'G' ? lvl.gk : lvl.sk) + (age <= 23 ? -2 : 0) + noise(2.4));
  // Made as a 19-year-old prospect (potential.project only projects
  // prospects), then given his real age, as journeyman() does.
  const p = makeProspect(lg, lg.season, 0, age <= 23 ? 140 : 220, { pos, age: 19, ovr: g === 'G' ? undefined : target });
  if (g === 'G') p.gk = clamp(target, 55, 90);
  const id = `a${lg.season}-${ahlSigned++}-${Math.floor(R() * 1e6)}`;
  Object.assign(p, { id, age, dr: null, ahlc: 1 });
  if (age > 23) Object.assign(p, { pot: null, lik: null, ceil: null });
  p.ovr = E.playerOvr(p);
  lg.players[id] = p;
  return p;
}
// A new career's real AHL rosters (engine.newLeague keeps them as
// lg.ahlSeed): each player joins his NHL club's minor leaguers. Those on NHL
// deals get one (the feed has no salaries): an entry-level deal if young and
// drafted, otherwise a cheap one- or two-year deal near the minimum; everyone
// else is on an AHL-only deal. Nobody already in the league is added twice.
function seedAffiliates(lg) {
  const seed = lg.ahlSeed;
  if (!seed) return;
  delete lg.ahlSeed;
  const season = capSeason(lg);
  for (const [ab, players] of Object.entries(seed)) {
    const t = lg.teams[ab];
    if (!t) continue;
    for (const raw of players) {
      if (lg.players[raw.id]) continue;
      const { ahlStatus, ...p } = raw;
      Object.assign(p, { t: ab, s: blankStats(p.pos), ps: blankStats(p.pos) });
      if (ahlStatus === 'NHL') {
        const age = p.age ?? 25;
        p.con = p.dr && age <= 23
          ? { cap: ELC_CAP, yrs: age <= 21 ? 3 : age <= 22 ? 2 : 1, elc: true }
          // Up to the buried allowance, so they cost nothing in the minors.
          : { cap: snap(clamp(marketValue(lg, p, season) * 0.55, minSalary(season), BURY)), yrs: R() < 0.5 ? 1 : 2 };
      } else p.ahlc = 1;
      lg.players[p.id] = p;
      t.pros.push(p.id);
    }
  }
}

// Top every affiliate up to AHL_MIN at each position.
export function fillAffiliate(lg, ab, lvl = depthLevel(lg)) {
  const t = lg.teams[ab];
  const P = lg.players;
  let added = 0;
  for (const g of ['F', 'D', 'G']) {
    let have = t.pros.filter((id) => P[id] && groupOf(P[id]) === g).length;
    while (have < AHL_MIN[g]) {
      const p = ahlDepth(lg, g, lvl);
      p.t = ab;
      t.pros.push(p.id);
      have++;
      added++;
    }
  }
  return added;
}
export function fillAffiliates(lg) {
  const lvl = depthLevel(lg);
  for (const ab of Object.keys(lg.teams)) fillAffiliate(lg, ab, lvl);
}

// Cost of releasing a player: a buyout charges a third of his cap hit (a sixth
// under 26) for twice the years left. Unsigned prospects cost nothing.
export function releaseCost(lg, p) {
  if (!p.con || p.con.yrs <= 0) return { cap: 0, yrs: 0 };
  return { cap: snap(p.con.cap / ((p.age ?? 27) < 26 ? 6 : 3)), yrs: p.con.yrs * 2 };
}
export function release(lg, id) {
  const p = lg.players[id];
  const ab = p.t;
  if (p.wv) offWaivers(lg, p);
  if (p.ahlc) {
    removeFromTeam(lg, lg.teams[ab], id);
    delete lg.players[id];
    log(lg, 'release', `${affiliateOf(lg, ab).name} release ${p.n}.`, [ab]);
    return null;
  }
  const cost = releaseCost(lg, p);
  if (cost.cap > 0) (lg.fo.dead[ab] ??= []).push({ n: p.n, cap: cost.cap, yrs: cost.yrs });
  toFreeAgency(lg, p);
  fixLineup(lg, ab);
  log(lg, 'release', `${lg.teams[ab].name} release ${p.n}${cost.cap ? ` (buyout: ${fmtMoney(cost.cap)} a season for ${cost.yrs})` : ''}.`, [ab]);
  return null;
}

function toFreeAgency(lg, p) {
  const t = lg.teams[p.t];
  if (t) removeFromTeam(lg, t, p.id);
  p.lastT = p.t;
  p.t = 'FA';
  p.con = null;
}

// ---------------------------------------------------------------------------
// Value: what an AI general manager thinks a player or pick is worth
// ---------------------------------------------------------------------------

// Value grows exponentially with an age- and potential-adjusted OVR: a 95 is
// worth about five 85s and a 70 almost nothing, which is what stops the AI
// taking four depth players for a star. Contracts add or subtract the money
// saved or wasted against market value over the next few years.
//
// With a club (`ab`) the value is that club's view: one well out of the race
// is rebuilding and prefers youth, one near the top is contending and pays
// for players who help now.
const V = (eq) => Math.exp((eq - 70) / 6);
export function teamMode(lg, ab) {
  const r = lg.rec[ab];
  const gp = E.gpOf(r);
  const pct = gp >= 20 ? E.pts(r) / (gp * 2) : lg.fo.lastPct?.[ab] ?? 0.55;
  return pct < 0.45 ? 'rebuild' : pct > 0.6 ? 'contend' : 'middle';
}
export function playerValue(lg, p, ab = null) {
  const ovr = ovrOf(p);
  const age = p.age ?? 27;
  let eq = ovr;
  if (p.pot && age <= 23) eq = Math.max(ovr, ovr + (expectedCeiling(p) - ovr) * 0.8);
  else if (p.pot && age <= 25) eq = Math.max(ovr, ovr + (expectedCeiling(p) - ovr) * 0.4);
  else if (age <= 23) eq += (24 - age) * 0.9;
  else if (age >= 36) eq -= 9;
  else if (age >= 34) eq -= 6;
  else if (age >= 32) eq -= 3.5;
  else if (age >= 30) eq -= 1.5;
  const mode = ab && lg.teams[ab] ? teamMode(lg, ab) : 'middle';
  if (mode === 'rebuild') eq += age <= 24 ? 1.5 : age >= 30 ? -2 : 0;
  if (mode === 'contend') eq += age >= 28 && ovr >= 78 ? 1 : 0;
  let v = V(eq);
  if (p.con && p.con.yrs > 0) {
    const surplus = marketValue(lg, p) - p.con.cap;
    const yrs = Math.min(p.con.yrs, 4);
    v += surplus > 0 ? surplus * yrs * 0.08 : surplus * yrs * 0.12;
  }
  return v;
}

export const draftYear = (lg) => (lg.fo.lastDraft >= lg.season + 1 ? lg.season + 2 : lg.season + 1);

export function ensurePicks(lg) {
  const first = draftYear(lg);
  lg.fo.picks = lg.fo.picks.filter((pk) => pk.y >= first);
  for (const y of [first, first + 1]) {
    for (let r = 1; r <= DRAFT_ROUNDS; r++) {
      for (const o of Object.keys(lg.teams)) {
        const id = `${y}-${r}-${o}`;
        if (!lg.fo.picks.some((pk) => pk.id === id)) lg.fo.picks.push({ id, y, r, o, ow: o });
      }
    }
  }
}
export const picksOf = (lg, ab) => lg.fo.picks.filter((pk) => pk.ow === ab).sort((a, b) => a.y - b.y || a.r - b.r);
export const pickLabel = (lg, pk) => `${pk.y} ${E.ord(pk.r)} round${pk.o !== pk.ow ? ` (${pk.o})` : ''}`;

// Where a pick is likely to land: known once the draft order is set,
// otherwise the club's current standing, and mid-round for later years.
export function projectedSlot(lg, pk) {
  if (lg.fo.draft && lg.fo.draft.y === pk.y) {
    const s = lg.fo.draft.order.find((x) => x.r === pk.r && x.o === pk.o);
    if (s) return s.n - (pk.r - 1) * 32;
  }
  if (pk.y !== lg.season + 1) return 16;
  const pct = pctByTeam(lg);
  const worstFirst = Object.keys(lg.teams).sort((a, b) => pct[a] - pct[b]);
  const played = E.gpOf(lg.rec[pk.o]);
  // Early in a season standings mean little; shade toward the middle.
  const w = Math.min(1, played / 40);
  return Math.round((worstFirst.indexOf(pk.o) + 1) * w + 16 * (1 - w));
}
export function pickValue(lg, pk) {
  const s = projectedSlot(lg, pk);
  const eq = pk.r === 1 ? 85 - (s - 1) * 0.28 : pk.r === 2 ? 74 - (s - 1) * 0.1 : 71 - (s - 1) * 0.06;
  return V(eq - (pk.y > lg.season + 1 ? 0.8 : 0));
}

// ---------------------------------------------------------------------------
// General managers: every AI club has one, with tendencies that shape how he
// values a deal, and a relationship with the user that history moves.
// ---------------------------------------------------------------------------

export const GM_TRAITS = {
  aggressive: { label: 'Aggressive trader', blurb: 'Deals often and settles for a smaller edge. Sends you offers.' },
  prospects: { label: 'Prospect hoarder', blurb: 'Pays extra for young players and prospects, and hates giving his up.' },
  veterans: { label: 'Loves veterans', blurb: 'Pays for proven players now; cooler on kids.' },
  picks: { label: 'Loves draft picks', blurb: 'Values picks well above the board, both ways.' },
  dump: { label: 'Salary dump specialist', blurb: 'Takes on bad contracts for a price and likes shedding salary.' },
  difficult: { label: 'Difficult negotiator', blurb: 'Wants a clear win, runs out of patience fast.' },
  loyal: { label: 'Loyal trading partner', blurb: 'Remembers who he deals with; history counts double.' },
};
const TRAIT_KEYS = Object.keys(GM_TRAITS);

// The real general managers for 2026-27 (checked October 2026; Detroit's is
// interim), each with tendencies that are this sim's reading of his
// reputation, not a published measure. Eight are aggressive traders, about
// what random GMs average, since that trait drives how often AI clubs deal.
const REAL_GMS = {
  ANA: ['Pat Verbeek', ['prospects', 'difficult']],
  BOS: ['Don Sweeney', ['veterans']],
  BUF: ['Jarmo Kekäläinen', ['prospects']],
  CGY: ['Craig Conroy', ['picks']],
  CAR: ['Eric Tulsky', ['difficult', 'picks']],
  CHI: ['Kyle Davidson', ['dump', 'picks']],
  COL: ['Joe Sakic', ['aggressive', 'veterans']],
  CBJ: ['Don Waddell', ['aggressive']],
  DAL: ['Jim Nill', ['veterans', 'loyal']],
  DET: ['Shawn Horcoff', ['prospects']],
  EDM: ['Stan Bowman', ['veterans']],
  FLA: ['Bill Zito', ['aggressive', 'veterans']],
  LAK: ['Ken Holland', ['veterans', 'loyal']],
  MIN: ['Bill Guerin', ['veterans']],
  MTL: ['Kent Hughes', ['prospects', 'picks']],
  NSH: ['Chris MacFarland', ['veterans']],
  NJD: ['Sunny Mehta', ['picks']],
  NYI: ['Mathieu Darche', ['prospects']],
  NYR: ['Chris Drury', ['veterans', 'difficult']],
  OTT: ['Steve Staios', ['aggressive']],
  PHI: ['Daniel Brière', ['prospects', 'picks']],
  PIT: ['Kyle Dubas', ['aggressive', 'dump']],
  SJS: ['Mike Grier', ['prospects', 'dump']],
  SEA: ['Jason Botterill', ['picks']],
  STL: ['Alexander Steen', ['loyal']],
  TBL: ['Julien BriseBois', ['aggressive', 'veterans']],
  TOR: ['John Chayka', ['aggressive', 'dump']],
  UTA: ['Bill Armstrong', ['prospects', 'dump']],
  VAN: ['Ryan Johnson', ['loyal']],
  VGK: ['Kelly McCrimmon', ['aggressive', 'veterans']],
  WSH: ['Chris Patrick', ['veterans']],
  WPG: ['Kevin Cheveldayoff', ['loyal', 'difficult']],
};

// Every AI club's GM: the real one where there is one, otherwise a generated
// name and one or two random tendencies; and his standing with the user. rel
// runs -20..20; deals counts trades together.
function ensureGms(lg) {
  lg.fo.gms ??= {};
  for (const ab of Object.keys(lg.teams)) {
    if (lg.fo.gms[ab]) continue;
    const real = REAL_GMS[ab];
    const traits = real ? [...real[1]] : [pick(TRAIT_KEYS)];
    if (!real && R() < 0.55) {
      const second = pick(TRAIT_KEYS.filter((k) => k !== traits[0] && !(traits[0] === 'prospects' && k === 'veterans') && !(traits[0] === 'veterans' && k === 'prospects')));
      traits.push(second);
    }
    lg.fo.gms[ab] = { n: real ? real[0] : `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, traits, rel: 0, deals: 0, pat: patienceOf(traits), cool: null, log: [] };
  }
  // Careers begun with generated GMs get the real ones once, keeping each
  // club's relationship and trade history with the user.
  if (!lg.fo.realGms) {
    for (const [ab, [n, traits]] of Object.entries(REAL_GMS)) {
      const gm = lg.fo.gms[ab];
      if (!gm) continue;
      gm.n = n;
      gm.traits = [...traits];
      gm.pat = patienceOf(gm.traits);
    }
    lg.fo.realGms = 1;
  }
  lg.fo.offers ??= [];
}
const patienceOf = (traits) => (traits.includes('difficult') ? 2 : traits.includes('aggressive') ? 4 : 3);
export const gmOf = (lg, ab) => lg.fo.gms?.[ab] ?? null;
const has = (gm, t) => !!gm?.traits.includes(t);
export function relLabel(rel) {
  return rel >= 12 ? 'Close partners' : rel >= 5 ? 'Friendly' : rel > -5 ? 'Neutral' : rel > -12 ? 'Wary' : 'Hostile';
}
function talk(lg, ab, who, text) {
  const gm = gmOf(lg, ab);
  if (!gm) return;
  gm.log.unshift({ who, text, when: whenLabel(lg) });
  gm.log.length = Math.min(gm.log.length, 12);
}

// Is a club's GM refusing to talk right now?
export function talksClosed(lg, ab) {
  const gm = gmOf(lg, ab);
  if (!gm?.cool) return false;
  if (gm.cool.phase !== lg.phase || (lg.phase === 'regular' && lg.day >= gm.cool.day)) {
    gm.cool = null;
    gm.pat = patienceOf(gm.traits);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Trades
// ---------------------------------------------------------------------------
//
// A deal: { a, b, give: { players, picks }, get: { players, picks } }, where
// `give` goes from club a to club b. The AI side is b. It accepts when what it
// receives, discounted for players it has no room to dress, beats what it gives
// up by 10% (30% for a club's best player or anyone 88+), and both clubs stay
// cap-legal.

// Salary retention: the sending club keeps paying part of a player's cap hit
// for the rest of his deal, as dead money. At most 50% of a contract, and a
// club can carry at most three retained contracts at once (NHL rules).
// A deal carries it as `retain: { [playerId]: 0-50 }`.
export const MAX_RETAIN = 50;
export const MAX_RETAINED = 3;
export const retainedCount = (lg, ab) => (lg.fo.dead[ab] ?? []).filter((d) => d.ret && d.yrs > 0).length;
const retainPct = (deal, id) => Math.max(0, Math.min(MAX_RETAIN, deal.retain?.[id] ?? 0)) / 100;
// What a player costs the club receiving him, after retention.
const netHit = (p, pct) => hit(p) * (1 - pct);
// The player as the receiving club sees him: same player, smaller cap hit.
const asReceived = (p, pct) => (pct && p.con ? { ...p, con: { ...p.con, cap: p.con.cap * (1 - pct) } } : p);

const STRICT = 1.1;
const STAR_STRICT = 1.3;
const FRICTION = 0.15;
const PICK_STRICT = 1.03;

function capAfter(lg, ab, outIds, inIds, deal = {}) {
  const t = lg.teams[ab];
  const P = lg.players;
  const onRoster = new Set(rosterIds(t));
  const counted = (id) => (onRoster.has(id) ? hit(P[id]) : Math.max(0, hit(P[id]) - BURY));
  const kept = (id) => hit(P[id]) * retainPct(deal, id);
  return payroll(lg, ab).total - sum(outIds, counted) + sum(outIds, kept) + sum(inIds, (id) => netHit(P[id], retainPct(deal, id)));
}

// Cap summary for one side of a deal, for the trade screen.
export function capSummary(lg, deal, ab) {
  const P = lg.players;
  const out = ab === deal.a ? deal.give.players : deal.get.players;
  const inn = ab === deal.a ? deal.get.players : deal.give.players;
  const incoming = sum(inn, (id) => netHit(P[id], retainPct(deal, id)));
  const outgoing = sum(out, (id) => hit(P[id]));
  const retained = sum(out, (id) => hit(P[id]) * retainPct(deal, id));
  const before = payroll(lg, ab);
  const after = capAfter(lg, ab, out, inn, deal);
  return { incoming, outgoing, retained, net: after - before.total, after, cap: before.cap, space: before.cap - after };
}

// The GM's tendencies tilt his values (the user's own side has no GM).
const youngAsset = (p) => (p.age ?? 27) <= 22 || (p.pot && (p.age ?? 27) <= 23);
const vetAsset = (p) => (p.age ?? 27) >= 29 && ovrOf(p) >= 78;
function tiltIn(gm, p, v) {
  if (has(gm, 'prospects') && youngAsset(p)) v *= 1.3;
  if (has(gm, 'veterans')) v *= vetAsset(p) ? 1.25 : youngAsset(p) ? 0.9 : 1;
  // A salary-dump specialist minds a bad contract far less.
  if (has(gm, 'dump') && v < 0) v *= 0.4;
  return v;
}
const tiltOut = (gm, p, v) => (has(gm, 'prospects') && youngAsset(p) ? v * 1.35 : v);
const pickTilt = (gm, incoming) => (has(gm, 'picks') ? (incoming ? 1.35 : 1.3) : 1);

// One asset as club `ab`'s GM sees it on its own, for the trade screen:
// `incoming` true if the club would receive it. Leaves out the roster-fit
// adjustments sideValue makes, which depend on the whole deal.
export function assetValue(lg, ab, kind, id, incoming, retain = 0) {
  const gm = gmOf(lg, ab);
  if (kind === 'picks') {
    const pk = lg.fo.picks.find((x) => x.id === id);
    return pk ? pickValue(lg, pk) * pickTilt(gm, incoming) : 0;
  }
  const p = lg.players[id];
  if (!p) return 0;
  if (!incoming) return tiltOut(gm, p, playerValue(lg, p, ab));
  return tiltIn(gm, p, playerValue(lg, asReceived(p, retainPct({ retain: { [id]: retain } }, id)), ab));
}

// Trade value as a 0-1 bar fill, and a word for it. Log scale, since value
// grows exponentially with rating: 0.3 (a fringe body) is empty and
// VALUE_MAX (a 90+ OVR star in his prime) is full.
const VALUE_MIN = 0.3, VALUE_MAX = 30;
export const valueFill = (v) => (v <= VALUE_MIN ? 0 : Math.min(1, Math.log(v / VALUE_MIN) / Math.log(VALUE_MAX / VALUE_MIN)));
export function valueTier(v) {
  if (v <= 0) return 'Negative';
  if (v >= 20) return 'Franchise';
  if (v >= 8) return 'Premium';
  if (v >= 3.5) return 'Strong';
  if (v >= 1.5) return 'Useful';
  if (v >= 0.5) return 'Depth';
  return 'Minimal';
}

// How club `ab` values a set of incoming and outgoing players and picks.
function sideValue(lg, ab, inIds, outIds, inPicks, outPicks, deal = {}) {
  const t = lg.teams[ab];
  const P = lg.players;
  const after = rosterIds(t).filter((id) => !outIds.includes(id)).concat(inIds);
  const dressedAfter = dressedFrom(P, after);
  const dressedNow = new Set([...t.fwd, ...t.def, ...t.g]);
  const gm = gmOf(lg, ab);
  const pickIn = pickTilt(gm, true), pickOut = pickTilt(gm, false);
  let inV = sum(inIds, (id) => {
    const p = P[id];
    const v = tiltIn(gm, p, playerValue(lg, asReceived(p, retainPct(deal, id)), ab));
    // A veteran who wouldn't crack the lineup is worth half to this club.
    return !dressedAfter.has(id) && (p.age ?? 27) > 23 && !p.pot && v > 0 ? v * 0.5 : v;
  }) + sum(inPicks, (pk) => pickValue(lg, pk) * pickIn);
  let outV = sum(outIds, (id) => {
    const v = tiltOut(gm, P[id], playerValue(lg, P[id], ab));
    // Spares it isn't dressing are easier to part with.
    return !dressedNow.has(id) && v > 0 ? v * 0.7 : v;
  }) + sum(outPicks, (pk) => pickValue(lg, pk) * pickOut);
  // Keeping part of an outgoing player's salary costs the club that money
  // for each year left on his deal.
  outV += sum(outIds, (id) => {
    const pct = retainPct(deal, id);
    return pct && P[id].con ? P[id].con.cap * pct * Math.min(P[id].con.yrs, 4) * 0.12 : 0;
  });
  // Salary-dump specialists count cap space freed as value.
  if (has(gm, 'dump')) {
    const freed = sum(outIds, (id) => hit(P[id]) * (1 - retainPct(deal, id))) - sum(inIds, (id) => netHit(P[id], retainPct(deal, id)));
    if (freed > 0) inV += freed * 0.25;
  }
  return { inV, outV };
}

const pickObjs = (lg, ids) => ids.map((id) => lg.fo.picks.find((pk) => pk.id === id)).filter(Boolean);

export function evaluateTrade(lg, deal) {
  const { a, b } = deal;
  const P = lg.players;
  const fail = (reason, extra = {}) => ({ ok: false, reason, ratio: 0, ...extra });
  const tw = tradeWindow(lg);
  if (!tw.open) return fail(tw.why);
  const give = deal.give.players, get = deal.get.players;
  const givePk = pickObjs(lg, deal.give.picks), getPk = pickObjs(lg, deal.get.picks);
  if (!give.length && !get.length && !givePk.length && !getPk.length) return fail('Add players or picks to both sides.');
  if (!get.length && !getPk.length) return fail(`Pick something from ${lg.teams[b].name} to ask for.`);
  if (!give.length && !givePk.length) return fail('Add something to offer.');

  for (const [ab, out] of [[a, give], [b, get]]) {
    const retaining = out.filter((id) => retainPct(deal, id) > 0);
    if (!retaining.length) continue;
    const bad = retaining.find((id) => !P[id].con || P[id].con.yrs <= 0);
    if (bad) return fail(`${P[bad].n} has no contract to retain salary on.`);
    if (retainedCount(lg, ab) + retaining.length > MAX_RETAINED) {
      return fail(`${lg.teams[ab].name} can only carry ${MAX_RETAINED} retained contracts at once (they have ${retainedCount(lg, ab)}).`);
    }
  }
  const capA = capAfter(lg, a, give, get, deal), capB = capAfter(lg, b, get, give, deal);
  const limit = capLimit(lg) * (inOffseason(lg) ? OFFSEASON_OVERAGE : 1);
  const cap = { [a]: capA, [b]: capB };
  const beforeA = payroll(lg, a).total, beforeB = payroll(lg, b).total;
  if (capA > limit + 1e-9 && capA > beforeA) return fail(`${lg.teams[a].name} would be ${fmtMoney(capA - limit)} over the cap.`, { cap });
  if (capB > limit + 1e-9 && capB > beforeB) return fail(`${lg.teams[b].name} would be ${fmtMoney(capB - limit)} over the cap and can't take on the money.`, { cap });

  // Each club must still have enough bodies, counting the minors but not AHL
  // depth on AHL-only deals (every affiliate has plenty, so they'd let any
  // deal through).
  for (const [ab, out, inn] of [[a, give, get], [b, get, give]]) {
    const t = lg.teams[ab];
    const left = [...rosterIds(t), ...t.pros].filter((id) => !out.includes(id) && !P[id]?.ahlc).concat(inn);
    const n = (g) => left.filter((id) => groupOf(P[id]) === g).length;
    if (n('G') < 2) return fail(`${t.name} would be left with fewer than two goalies.`, { cap });
    if (n('F') + n('D') < 18) return fail(`${t.name} would be left without 18 skaters.`, { cap });
  }
  if (a === lg.user) {
    const size = rosterIds(lg.teams[a]).filter((id) => !give.includes(id)).length + get.length;
    if (size > ROSTER_MAX) return fail(`You'd have ${size} players on the roster (max ${ROSTER_MAX}). Send someone to the minors first.`, { cap });
  }

  const { inV, outV } = sideValue(lg, b, give, get, givePk, getPk, deal);
  const t = lg.teams[b];
  const best = rosterIds(t).filter((id) => P[id].pos !== 'G').sort((x, y) => ovrOf(P[y]) - ovrOf(P[x]))[0];
  const star = get.find((id) => ovrOf(P[id]) >= 88 || id === best);
  // Picks-for-picks swaps (mostly draft day) are close to even in the real
  // NHL, so the premium is small; with players involved it's the usual 10%.
  const picksOnly = !give.length && !get.length;
  // Each GM's bar: aggressive traders settle for less, difficult ones want a
  // clear win, and with the user the relationship moves it (double for a
  // loyal GM): up to about 12% easier with a close partner, harder if hostile.
  const gm = gmOf(lg, b);
  const base = picksOnly ? PICK_STRICT : star ? STAR_STRICT : has(gm, 'difficult') ? 1.25 : has(gm, 'aggressive') ? 1.04 : STRICT;
  const relMult = a === lg.user && gm ? 1 - clamp(gm.rel, -20, 20) * 0.006 * (has(gm, 'loyal') ? 2 : 1) : 1;
  const friction = picksOnly ? 0.05 : FRICTION + (has(gm, 'difficult') ? 0.3 : 0);
  const need = outV * base * relMult + friction;
  const ratio = need > 0 ? inV / need : 2;
  if (inV >= need) return { ok: true, ratio, reason: `${t.name} accept.`, cap };
  const short = need - inV;
  const reason = star && inV >= outV * STRICT
    ? `${t.name} won't move ${P[star].n} without a clear overpay.`
    : ratio > 0.85
      ? `${t.name} are close. Add a little more.`
      : `Not enough value for ${t.name}. They'd want roughly a ${short > 3 ? 'first-round pick or a good young player' : short > 1 ? 'second-round pick or a decent prospect' : 'depth piece'} more.`;
  return { ok: false, ratio, reason, cap };
}

export function executeTrade(lg, deal) {
  const { a, b } = deal;
  const P = lg.players;
  for (const [from, ids] of [[a, deal.give.players], [b, deal.get.players]]) {
    for (const id of ids) {
      const pct = retainPct(deal, id);
      if (!pct || !P[id].con) continue;
      const kept = snap(P[id].con.cap * pct);
      (lg.fo.dead[from] ??= []).push({ n: `${P[id].n} (retained ${Math.round(pct * 100)}%)`, cap: kept, yrs: P[id].con.yrs, ret: true });
      P[id].con = { ...P[id].con, cap: snap(P[id].con.cap - kept) };
    }
  }
  const move = (ids, to) => ids.forEach((id) => {
    const from = lg.teams[P[id].t];
    removeFromTeam(lg, from, id);
    P[id].t = to;
    // Arrives on the NHL roster unless he's an unsigned prospect.
    (P[id].con ? lg.teams[to].res : lg.teams[to].pros).push(id);
  });
  move(deal.give.players, b);
  move(deal.get.players, a);
  // A pick traded during the draft changes hands in the draft order too.
  const movePick = (pk, to) => {
    pk.ow = to;
    const slot = lg.fo.draft?.y === pk.y && lg.fo.draft.order.find((x) => x.r === pk.r && x.o === pk.o && !x.pid);
    if (slot) slot.ow = to;
  };
  for (const pk of pickObjs(lg, deal.give.picks)) movePick(pk, b);
  for (const pk of pickObjs(lg, deal.get.picks)) movePick(pk, a);
  fixLineup(lg, a);
  fixLineup(lg, b);
  const side = (players, picks) => [...players.map((id) => P[id].n), ...pickObjs(lg, picks).map((pk) => logPickLabel(lg, pk))].join(', ') || 'nothing';
  const text = `${lg.teams[a].name} trade ${side(deal.give.players, deal.give.picks)} to ${lg.teams[b].name} for ${side(deal.get.players, deal.get.picks)}.`;
  log(lg, 'trade', text, [a, b]);
  tradeHook?.(lg, deal, text);
  for (const other of [a, b]) {
    if ((a === lg.user || b === lg.user) && other !== lg.user && gmOf(lg, other)) {
      const gm = gmOf(lg, other);
      gm.deals++;
      gm.rel = clamp(gm.rel + (has(gm, 'loyal') ? 4 : 3), -20, 20);
    }
  }
  if (lg.fo.draft) (lg.fo.draft.feed ??= []).push({ type: 'trade', text, teams: [a, b], at: lg.fo.draft.i });
}

// Players on AHL-only deals belong to the affiliate, and a player on waivers
// is on the wire: neither can be traded.
export const tradable = (p) => !!p && !p.ahlc && !p.wv;
// Everything club `ab` could put in a deal.
export function assetsOf(lg, ab) {
  const t = lg.teams[ab];
  return { players: [...rosterIds(t), ...t.pros].filter((id) => tradable(lg.players[id])), picks: picksOf(lg, ab).map((pk) => pk.id) };
}

// "What would it take?": the cheapest additions from the user's side that get
// the deal over the line, trying single assets first, then pairs.
// `kinds` limits what may be added: draft-day deals use picks only.
export function suggestAdditions(lg, deal, maxAdd = Infinity, kinds = ['players', 'picks']) {
  if (evaluateTrade(lg, deal).ok) return deal;
  const mine = assetsOf(lg, deal.a);
  const P = lg.players;
  const cands = [
    ...mine.players.filter((id) => !deal.give.players.includes(id)).map((id) => ({ kind: 'players', id, v: playerValue(lg, P[id]) })),
    ...mine.picks.filter((id) => !deal.give.picks.includes(id)).map((id) => ({ kind: 'picks', id, v: pickValue(lg, lg.fo.picks.find((pk) => pk.id === id)) })),
  ].filter((c) => c.v > 0.05 && c.v <= maxAdd && kinds.includes(c.kind)).sort((x, y) => x.v - y.v);
  const withAdds = (adds) => {
    const d = { ...deal, give: { players: [...deal.give.players], picks: [...deal.give.picks] } };
    for (const c of adds) d.give[c.kind].push(c.id);
    return d;
  };
  for (const c of cands) { const d = withAdds([c]); if (evaluateTrade(lg, d).ok) return d; }
  const top = cands.slice(-12);
  let best = null;
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const v = top[i].v + top[j].v;
      if (v > maxAdd || (best && v >= best.v)) continue;
      const d = withAdds([top[i], top[j]]);
      if (evaluateTrade(lg, d).ok) best = { d, v };
    }
  }
  return best?.d ?? null;
}

// ---------------------------------------------------------------------------
// Negotiation: propose a deal and the GM accepts, counters with what it would
// take, or turns it down. Lowball offers cost patience and goodwill; run out
// of patience and he stops taking calls for a while.
// ---------------------------------------------------------------------------

const LINES = {
  accept: ['You have a deal.', "Done. Pleasure doing business.", "That works for us. I'll call the league."],
  counter: ["We're close. Here's what gets it done.", 'Add this and we have a deal.', "I can't do it as is, but I can do this."],
  lowball: ["That's not a serious offer.", "You're going to have to do a lot better than that.", "Come on. I'm not giving him away."],
  reject: ["I don't see a deal there.", "We'll pass.", 'Not something we can do.'],
  closed: ["I'm done talking for now. Call me in a couple of weeks.", "We're not going anywhere with this. Let's pick it up later."],
  star: ['He is not available unless you blow me away.', "That's our cornerstone. It would take a lot more."],
};
const traitLine = (gm, kind) => {
  if (kind === 'counter' && has(gm, 'picks')) return 'Put a pick in there and we can talk.';
  if (kind === 'counter' && has(gm, 'prospects')) return 'I need a young piece back to make this work.';
  if (kind === 'lowball' && has(gm, 'difficult')) return 'Waste my time again and we are done.';
  if (kind === 'accept' && gm.deals >= 2) return 'Good doing business with you again.';
  return pick(LINES[kind]);
};

export function negotiate(lg, deal) {
  const b = deal.b;
  const gm = gmOf(lg, b);
  const say = (kind, extra = {}) => {
    const text = traitLine(gm, kind);
    talk(lg, b, 'gm', text);
    return { kind, text, ...extra };
  };
  if (!gm) return { kind: 'reject', text: 'No one to talk to.' };
  if (talksClosed(lg, b)) return { kind: 'closed', text: `${gm.n} isn't taking your calls right now.` };
  talk(lg, b, 'you', 'Sent an offer.');
  const v = evaluateTrade(lg, deal);
  if (v.ok) {
    executeTrade(lg, deal);
    gm.pat = patienceOf(gm.traits);
    return say('accept');
  }
  // Not a value problem (cap, roster, window): pass it on as is.
  if (!v.ratio) { talk(lg, b, 'gm', v.reason); return { kind: 'reject', text: v.reason }; }
  if (v.ratio >= 0.72) {
    const counter = suggestAdditions(lg, deal, Infinity, ['picks', 'players']);
    if (counter && counter !== deal) return say('counter', { counter: { b, give: counter.give, get: counter.get, retain: deal.retain } });
    return say(/overpay/.test(v.reason) ? 'star' : 'reject', { reason: v.reason });
  }
  gm.pat--;
  gm.rel = clamp(gm.rel - (has(gm, 'difficult') ? 2 : 1), -20, 20);
  if (gm.pat <= 0) {
    gm.cool = { phase: lg.phase, day: lg.day + 10 };
    return say('closed');
  }
  return say('lowball', { reason: v.reason });
}

// ---------------------------------------------------------------------------
// AI GMs calling the user with offers. Aggressive traders call most. An offer
// is built to be fair to the user by the same valuation any GM uses, and only
// sent if the GM would do it himself. Offers lapse after about ten days.
// ---------------------------------------------------------------------------

export function aiOffer(lg) {
  const user = lg.user;
  if (!lg.teams[user] || (lg.fo.offers?.length ?? 0) >= 4) return null;
  const P = lg.players;
  const callers = Object.keys(lg.teams).filter((ab) => ab !== user && !talksClosed(lg, ab) && !lg.fo.offers.some((o) => o.from === ab));
  const weighted = callers.flatMap((ab) => (has(gmOf(lg, ab), 'aggressive') ? [ab, ab, ab] : [ab]));
  if (!weighted.length) return null;
  const from = pick(weighted);
  const spot = weakestSpot(lg, from);
  const targets = rosterIds(lg.teams[user]).filter((id) => groupOf(P[id]) === spot.g && ovrOf(P[id]) >= spot.floor && ovrOf(P[id]) <= 91);
  if (!targets.length) return null;
  const target = pick(targets);
  // The caller's pieces, cheapest first, added until the user is roughly
  // square by the usual valuation; the caller pays up to a quarter over his
  // own value for a player who fills his biggest need.
  const pieces = [
    ...[...lg.teams[from].res, ...lg.teams[from].pros].filter((id) => tradable(lg.players[id])).map((id) => ({ kind: 'players', id })),
    ...picksOf(lg, from).map((pk) => ({ kind: 'picks', id: pk.id })),
  ];
  const give = { players: [], picks: [] };
  const userSide = () => sideValue(lg, user, give.players, [target], pickObjs(lg, give.picks), []);
  const priced = pieces.map((c) => ({ ...c, v: c.kind === 'players' ? playerValue(lg, P[c.id], user) : pickValue(lg, lg.fo.picks.find((x) => x.id === c.id)) }))
    .filter((c) => c.v > 0.1).sort((x, y) => x.v - y.v);
  for (const c of priced.slice().reverse()) {
    const { inV, outV } = userSide();
    if (inV >= outV * 0.95) break;
    if (give.players.length + give.picks.length >= 3) break;
    if (c.v > (outV - inV) * 2.2 + 0.3) continue;
    give[c.kind].push(c.id);
  }
  const u = userSide();
  if (!(give.players.length + give.picks.length) || u.inV < u.outV * 0.95) return null;
  const mine = sideValue(lg, from, [target], give.players, [], pickObjs(lg, give.picks));
  if (mine.inV * 1.25 < mine.outV) return null;
  // Cap, roster and window rules still apply.
  const v = evaluateTrade(lg, { a: user, b: from, give: { players: [target], picks: [] }, get: give });
  if (!v.ok && !v.ratio) return null;
  const offer = { id: `o${Date.now().toString(36)}${Math.floor(R() * 1e4)}`, from, give, get: { players: [target], picks: [] }, left: 10, phase: lg.phase };
  lg.fo.offers.push(offer);
  talk(lg, from, 'gm', `Sent you an offer for ${P[target].n}.`);
  return offer;
}

// Accept an AI offer: re-checked, since rosters and caps move.
export function acceptOffer(lg, id) {
  const o = lg.fo.offers.find((x) => x.id === id);
  if (!o) return 'That offer is gone.';
  const deal = { a: lg.user, b: o.from, give: o.get, get: o.give };
  const P = lg.players;
  const stillThere = [...deal.give.players, ...deal.get.players].every((pid) => P[pid] && (deal.give.players.includes(pid) ? P[pid].t === lg.user : P[pid].t === o.from));
  lg.fo.offers = lg.fo.offers.filter((x) => x.id !== id);
  if (!stillThere) return 'The players in that offer have moved on.';
  const v = evaluateTrade(lg, deal);
  if (!v.ok && !v.ratio) return v.reason;
  executeTrade(lg, deal);
  talk(lg, o.from, 'gm', traitLine(gmOf(lg, o.from), 'accept'));
  return null;
}
export function declineOffer(lg, id) {
  const o = lg.fo.offers.find((x) => x.id === id);
  lg.fo.offers = lg.fo.offers.filter((x) => x.id !== id);
  if (o) talk(lg, o.from, 'you', 'Passed on the offer.');
  return null;
}
function ageOffers(lg) {
  for (const o of lg.fo.offers ?? []) o.left--;
  // Offers lapse after their time, at a change of phase, or when the trade
  // window closes.
  const open = tradeWindow(lg).open;
  lg.fo.offers = (lg.fo.offers ?? []).filter((o) => open && o.left > 0 && o.phase === lg.phase);
}

// ---------------------------------------------------------------------------
// Draft-day trades
// ---------------------------------------------------------------------------

// Picks still to be made in the draft under way, with their slot in the order.
export function livePicks(lg) {
  const d = lg.fo.draft;
  if (!d) return [];
  return d.order.slice(d.i).map((slot) => ({ slot, pk: lg.fo.picks.find((x) => x.y === d.y && x.r === slot.r && x.o === slot.o) })).filter((x) => x.pk);
}
// For the transaction log: a pick in the draft under way reads by number.
function logPickLabel(lg, pk) {
  const slot = lg.fo.draft?.y === pk.y && lg.fo.draft.order.find((s) => s.r === pk.r && s.o === pk.o && !s.pid);
  return slot ? `the ${nth(slot.n)} pick in ${pk.y}` : pickLabel(lg, pk);
}
export function livePickLabel(lg, pk) {
  const slot = lg.fo.draft?.y === pk.y && lg.fo.draft.order.find((s) => s.r === pk.r && s.o === pk.o && !s.pid);
  return slot ? `#${slot.n} overall${pk.o !== pk.ow ? ` (from ${pk.o})` : ''}` : pickLabel(lg, pk);
}

// Trading up: the cheapest picks-only package the owner of `pickId` takes,
// falling back to players and prospects if picks alone won't do it.
export function tradeUpAsk(lg, pickId) {
  const pk = lg.fo.picks.find((x) => x.id === pickId);
  if (!pk || pk.ow === lg.user) return null;
  const base = { a: lg.user, b: pk.ow, give: { players: [], picks: [] }, get: { players: [], picks: [pickId] } };
  return suggestAdditions(lg, base, Infinity, ['picks']) ?? suggestAdditions(lg, base);
}

// Trading down: what each club would give, in picks, for one of the user's.
// Each club offers the most it would still accept; the best few come back.
export function draftOffers(lg, pickId, n = 5) {
  const pk = lg.fo.picks.find((x) => x.id === pickId);
  if (!pk || pk.ow !== lg.user) return [];
  const offers = [];
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const theirs = picksOf(lg, ab).map((x) => ({ id: x.id, v: pickValue(lg, x) })).sort((x, y) => y.v - x.v).slice(0, 8);
    let best = null;
    const tryIds = (ids) => {
      const v = sum(ids, (id) => theirs.find((x) => x.id === id).v);
      if (best && v <= best.v) return;
      const deal = { a: lg.user, b: ab, give: { players: [], picks: [pickId] }, get: { players: [], picks: ids } };
      if (evaluateTrade(lg, deal).ok) best = { deal, v };
    };
    for (let i = 0; i < theirs.length; i++) {
      tryIds([theirs[i].id]);
      for (let j = i + 1; j < theirs.length; j++) tryIds([theirs[i].id, theirs[j].id]);
    }
    if (best) offers.push(best);
  }
  return offers.sort((x, y) => y.v - x.v).slice(0, n).map((o) => o.deal);
}

// Now and then the club on the clock trades down with another AI club, as
// happens a handful of times at every real draft.
function aiDraftTrade(lg) {
  const d = lg.fo.draft;
  const slot = d.order[d.i];
  const cur = lg.fo.picks.find((x) => x.y === d.y && x.r === slot.r && x.o === slot.o);
  if (!cur) return;
  const buyers = [...new Set(d.order.slice(d.i + 1).map((s) => s.ow))].filter((ab) => ab !== lg.user && ab !== slot.ow);
  if (!buyers.length) return;
  const buyer = pick(buyers);
  const deal = suggestAdditions(lg, { a: buyer, b: slot.ow, give: { players: [], picks: [] }, get: { players: [], picks: [cur.id] } }, pickValue(lg, cur) * 1.3, ['picks']);
  if (deal) executeTrade(lg, deal);
}

// ---------------------------------------------------------------------------
// AI-to-AI trades
// ---------------------------------------------------------------------------

// The thinnest part of a club's lineup against the league: forwards (top
// nine), defence (top four) or the starting goalie.
export function weakestSpot(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const top = (ids, n) => ids.map((id) => ovrOf(P[id])).sort((x, y) => y - x).slice(0, n);
  const F = top(t.fwd, 9), D = top(t.def, 4), G = top(t.g, 1);
  const league = lg.fo._avg ?? (lg.fo._avg = leagueAverages(lg));
  const gaps = [
    { g: 'F', gap: league.F - sum(F) / Math.max(1, F.length), floor: F.at(-1) ?? 60 },
    { g: 'D', gap: league.D - sum(D) / Math.max(1, D.length), floor: D.at(-1) ?? 60 },
    { g: 'G', gap: (league.G - (G[0] ?? 60)) * 0.8, floor: G[0] ?? 60 },
  ];
  return gaps.sort((x, y) => y.gap - x.gap)[0];
}

// League-wide averages of the same groups, cached until the season turns over.
function leagueAverages(lg) {
  const P = lg.players;
  const acc = { F: [], D: [], G: [] };
  for (const t of Object.values(lg.teams)) {
    acc.F.push(...t.fwd.map((id) => ovrOf(P[id])).sort((x, y) => y - x).slice(0, 9));
    acc.D.push(...t.def.map((id) => ovrOf(P[id])).sort((x, y) => y - x).slice(0, 4));
    acc.G.push(...t.g.map((id) => ovrOf(P[id])).sort((x, y) => y - x).slice(0, 1));
  }
  const mean = (a) => (a.length ? sum(a) / a.length : 75);
  return { F: mean(acc.F), D: mean(acc.D), G: mean(acc.G) };
}

export function tryAiTrade(lg) {
  const ai = Object.keys(lg.teams).filter((ab) => ab !== lg.user);
  const pct = pctByTeam(lg);
  // Contenders buy more often in season.
  const buyers = ai.sort((x, y) => pct[y] - pct[x]);
  const aggressive = ai.filter((ab) => has(gmOf(lg, ab), 'aggressive'));
  const buyer = aggressive.length && R() < 0.35 ? pick(aggressive) : R() < 0.65 ? pick(buyers.slice(0, 16)) : pick(buyers);
  const spot = weakestSpot(lg, buyer);
  const P = lg.players;
  const targets = [];
  for (const seller of ai) {
    if (seller === buyer) continue;
    for (const id of rosterIds(lg.teams[seller])) {
      const p = P[id];
      if (groupOf(p) !== spot.g || (p.age ?? 27) > 33) continue;
      const o = ovrOf(p);
      if (o >= spot.floor + 3 && o <= 90) targets.push({ id, seller, fit: o - spot.floor });
    }
  }
  if (!targets.length) return false;

  // The buyer's tradeable pieces, most valuable first: spares, prospects, picks.
  const bt = lg.teams[buyer];
  const pieces = [
    ...[...bt.res, ...bt.pros].filter((id) => tradable(P[id])).map((id) => ({ kind: 'players', id, v: playerValue(lg, P[id]) })),
    ...picksOf(lg, buyer).map((pk) => ({ kind: 'picks', id: pk.id, v: pickValue(lg, pk) })),
  ].filter((c) => c.v > 0.1).sort((x, y) => y.v - x.v);
  // Only chase players it could pay for with two of them.
  const budget = sum(pieces.slice(0, 2), (c) => c.v);
  const affordable = targets.filter((x) => playerValue(lg, P[x.id]) * STRICT + FRICTION <= budget * 0.9);
  if (!affordable.length) return false;
  const target = pick(affordable);
  const want = playerValue(lg, P[target.id]);
  // The cheapest one- or two-piece offer the seller accepts. The player fills
  // the buyer's biggest hole, so it will pay up to about 1.35 times his value.
  const deal = suggestAdditions(lg, { a: buyer, b: target.seller, give: { players: [], picks: [] }, get: { players: [target.id], picks: [] } }, want * 1.35 + 0.3);
  if (!deal) return false;
  executeTrade(lg, deal);
  return deal;
}

// Called by the engine after every regular-season day (setDayHook below).
// About one attempt every three days, and three a day in the week before the
// deadline. Most attempts find no deal.
function aiDay(lg) {
  if (!lg.fo || lg.phase !== 'regular') return;
  ahlDay(lg, fillAffiliates);
  resolveWaivers(lg);
  facilitiesDone(lg, tickFacilities(lg, 1));
  tickScouts(lg, 1);
  scoutingDay(lg);
  ageOffers(lg);
  if (deadlinePassed(lg)) return;
  const tries = lg.day >= lg.fo.deadline - 6 ? 3 : R() < 0.3 ? 1 : 0;
  for (let i = 0; i < tries; i++) tryAiTrade(lg);
  if (R() < (lg.day >= lg.fo.deadline - 6 ? 0.35 : 0.1)) aiOffer(lg);
}
E.setDayHook(aiDay);

// ---------------------------------------------------------------------------
// Offseason: retirements and the draft
// ---------------------------------------------------------------------------

// Chance of retiring this summer by age. Stars and players with years left on
// a deal hang on longer; unsigned veterans go sooner.
function retireChance(p, unsigned, mult = 1) {
  const age = (p.age ?? 27) - (p.pos === 'G' ? 1 : 0);
  let c = age <= 32 ? 0 : age === 33 ? 0.06 : age === 34 ? 0.12 : age === 35 ? 0.22 : age === 36 ? 0.35 : age === 37 ? 0.5 : age === 38 ? 0.65 : 0.8;
  if (ovrOf(p) >= 85) c *= 0.5;
  if (!unsigned && p.con && p.con.yrs > 0) c *= 0.5;
  if (unsigned && age >= 31) c += 0.3;
  return Math.min(0.95, c * mult);
}

export function beginOffseason(lg) {
  if (lg.phase !== 'done') return;
  lg.fo.lastPct = pctByTeam(lg);
  const P = lg.players;
  lg.phase = 'draft';

  // Contracts lose a year first, so a deal ending this summer reads as 0.
  for (const id in P) if (P[id].con) P[id].con.yrs--;
  for (const ab in lg.fo.dead) lg.fo.dead[ab] = lg.fo.dead[ab].map((d) => ({ ...d, yrs: d.yrs - 1 })).filter((d) => d.yrs > 0);

  const retired = [];
  for (const id in P) {
    const p = P[id];
    if (p.ret || p.t === 'DRAFT') continue;
    const unsigned = p.t === 'FA';
    if (R() < retireChance(p, unsigned, lg.teams[p.t] ? facilityMods(lg, p.t).retire : 1)) {
      const ab = p.t;
      if (lg.teams[ab]) removeFromTeam(lg, lg.teams[ab], id);
      p.ret = lg.season;
      retired.push(p);
      if (lg.teams[ab] && maybeRetireNumber(lg, ab, p, lg.season + 1)) {
        log(lg, 'retire', `${lg.teams[ab].name} will retire ${p.n}'s number${p.no != null ? ` ${p.no}` : ''}.`, [ab]);
      }
    }
  }
  lg.fo.retired.push(...retired.map((p) => p.id));
  for (const p of retired.sort((x, y) => ovrOf(y) - ovrOf(x))) {
    if (ovrOf(p) >= 80 || p.t === lg.user) log(lg, 'retire', `${p.n} retires at ${p.age}${lg.teams[p.t] ? ` (${lg.teams[p.t].name})` : ''}.`, lg.teams[p.t] ? [p.t] : []);
  }
  for (const ab of Object.keys(lg.teams)) fixLineup(lg, ab);

  for (const n of staffOffseason(lg, lg.fo.lastPct)) log(lg, 'staff', n.text, [n.ab]);
  // Grudges and goodwill fade a little over the summer; everyone takes calls again.
  for (const gm of Object.values(lg.fo.gms ?? {})) { gm.rel = Math.round(gm.rel * 0.7); gm.cool = null; gm.pat = patienceOf(gm.traits); }
  lg.fo.offers = [];
  recordSeason(lg, lg.season + 1, (ab) => lg.teams[ab].div);
  for (const ab of Object.keys(lg.teams)) {
    const rounds = lg.po ? lg.po.rounds.filter((r) => r.some((se) => se.hi === ab || se.lo === ab)).length : 0;
    const rev = seasonRevenue(lg, ab, lg.fo.lastPct[ab] ?? 0.5, rounds);
    lg.teams[ab].fac.funds = clampFunds(Math.round((lg.teams[ab].fac.funds + rev) * 10) / 10);
    if (ab === lg.user) log(lg, 'facility', `Club revenue for the season: $${rev}M banked for facilities.`, [ab]);
  }
  aiFacilities(lg);
  makeDraft(lg);
  log(lg, 'phase', `The ${lg.season + 1} offseason begins. ${retired.length} players retire.`);
}

// NHL-style lottery odds for the 16 non-playoff clubs, worst first. Two draws;
// a winner can move up at most 10 places.
export const LOTTERY = [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6, 5, 3.5, 3, 2.5, 2, 1.5, 0.5, 0.5];

function draftOrder(lg) {
  const all = Object.keys(lg.teams);
  const byPts = (list) => list.slice().sort((x, y) => E.pts(lg.rec[x]) - E.pts(lg.rec[y]) || lg.rec[x].row - lg.rec[y].row);
  const po = lg.po;
  const inPo = new Set(po ? po.rounds[0].flatMap((se) => [se.hi, se.lo]) : []);
  const out = byPts(all.filter((ab) => !inPo.has(ab)));
  // Playoff clubs by how far they got, then points; the champion picks last.
  const lostIn = (ab) => {
    if (!po) return 0;
    for (let r = 0; r < po.rounds.length; r++) if (po.rounds[r].some((se) => (se.hi === ab || se.lo === ab) && se.w && se.w !== ab)) return r;
    return 9;
  };
  const playoff = all.filter((ab) => inPo.has(ab)).sort((x, y) => lostIn(x) - lostIn(y) || E.pts(lg.rec[x]) - E.pts(lg.rec[y]));
  const lottery = [];
  const order = out.slice();
  for (let draw = 0; draw < 2 && order.length >= 2; draw++) {
    const eligible = order.slice(draw);
    const odds = eligible.map((ab) => LOTTERY[out.indexOf(ab)] ?? 0);
    let r = R() * sum(odds);
    let win = eligible[eligible.length - 1];
    for (let i = 0; i < eligible.length; i++) { r -= odds[i]; if (r <= 0) { win = eligible[i]; break; } }
    const from = order.indexOf(win);
    const to = Math.max(draw, from - 10);
    order.splice(from, 1);
    order.splice(to, 0, win);
    lottery.push({ ab: win, from: from + 1, to: to + 1 });
  }
  return { order: [...order, ...playoff], lottery, lotPool: out };
}

// Amateur clubs by scouting region (staff.js REGIONS), for generated prospects.
const AMATEUR_CLUBS = {
  ohl: ['London Knights (OHL)', 'Kitchener Rangers (OHL)', 'Oshawa Generals (OHL)', 'Soo Greyhounds (OHL)', 'Ottawa 67\'s (OHL)', 'Windsor Spitfires (OHL)',
    'Barrie Colts (OHL)', 'Sudbury Wolves (OHL)', 'Kingston Frontenacs (OHL)', 'Guelph Storm (OHL)', 'Erie Otters (OHL)', 'Flint Firebirds (OHL)'],
  whl: ['Everett Silvertips (WHL)', 'Kamloops Blazers (WHL)', 'Regina Pats (WHL)', 'Calgary Hitmen (WHL)', 'Portland Winterhawks (WHL)', 'Spokane Chiefs (WHL)',
    'Edmonton Oil Kings (WHL)', 'Saskatoon Blades (WHL)', 'Red Deer Rebels (WHL)', 'Vancouver Giants (WHL)', 'Lethbridge Hurricanes (WHL)', 'Tri-City Americans (WHL)'],
  qmjhl: ['Rimouski Océanic (QMJHL)', 'Halifax Mooseheads (QMJHL)', 'Drummondville Voltigeurs (QMJHL)', 'Moncton Wildcats (QMJHL)',
    'Sherbrooke Phoenix (QMJHL)', 'Rouyn-Noranda Huskies (QMJHL)', 'Charlottetown Islanders (QMJHL)', 'Baie-Comeau Drakkar (QMJHL)', 'Gatineau Olympiques (QMJHL)'],
  ushl: ['Sioux City Musketeers (USHL)', 'Youngstown Phantoms (USHL)', 'Tri-City Storm (USHL)', 'Green Bay Gamblers (USHL)', 'Waterloo Black Hawks (USHL)',
    'Lincoln Stars (USHL)', 'Dubuque Fighting Saints (USHL)', 'Madison Capitols (USHL)', 'Fargo Force (USHL)', 'Muskegon Lumberjacks (USHL)'],
  ncaa: ['Boston College (NCAA)', 'University of Minnesota (NCAA)', 'University of Denver (NCAA)', 'Boston University (NCAA)', 'University of Michigan (NCAA)',
    'University of North Dakota (NCAA)', 'Michigan State University (NCAA)', 'Providence College (NCAA)', 'Harvard University (NCAA)', 'Quinnipiac University (NCAA)'],
  ntdp: ['USNTDP U18', 'USNTDP U17'],
  prep: ['Shattuck-St. Mary\'s (Prep)', 'Edina (High School)', 'Hill-Murray (High School)', 'Cushing Academy (Prep)', 'Avon Old Farms (Prep)', 'Warroad (High School)'],
  swe: ['Djurgårdens IF J20 (Sweden)', 'Färjestad BK J20 (Sweden)', 'Luleå HF J20 (Sweden)', 'HV71 J20 (Sweden)', 'Rögle BK J20 (Sweden)', 'Växjö Lakers J20 (Sweden)'],
  fin: ['Jokerit U20 (Finland)', 'HIFK U20 (Finland)', 'Tappara U20 (Finland)', 'Kärpät U20 (Finland)', 'TPS U20 (Finland)', 'Lukko U20 (Finland)'],
  rus: ['SKA-1946 St. Petersburg (MHL)', 'Loko Yaroslavl (MHL)', 'Tolpar Ufa (MHL)', 'Irbis Kazan (MHL)', 'Stalnye Lisy Magnitogorsk (MHL)', 'Avto Yekaterinburg (MHL)'],
  eur: ['HC Oceláři Třinec U20 (Czechia)', 'HC Sparta Praha U20 (Czechia)', 'HK Nitra (Slovakia)', 'EV Zug U20 (Switzerland)', 'Eisbären Berlin U20 (Germany)', 'Red Bull Salzburg U20 (Austria)'],
};

// A generated draft prospect. `rank` is where the class ranks him, and he is
// projected like a real player picked there (potential.js), give or take, so
// generated classes look like real ones. `force` pins the position, current
// OVR, name, age and amateur club (journeymen and real prospects use it).
function makeProspect(lg, y, k, rank, force = {}) {
  const r = R();
  const pos = force.pos ?? (r < 0.08 ? 'G' : r < 0.4 ? 'D' : r < 0.62 ? 'C' : r < 0.81 ? 'L' : 'R');
  const age = force.age ?? (R() < 0.7 ? 18 : 19);
  const slot = rank + 1;
  // Real prospects keep close to their published ranking; generated ones
  // vary more.
  const spread = force.n ? 0.35 : 1;
  const off = pos === 'D' ? -3 : pos === 'G' ? -2 : 0;
  const target = force.ovr ?? Math.round(clamp(pedigreeOvr(slot, age) + off + noise(2.5 * spread), 45, 82));
  // Real prospects' regions come from their clubs (staff.js regionOf).
  const reg = force.club ? null : pickRegion();
  const p = {
    id: `d${y}-${k}`,
    n: force.n ?? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    ...(force.club ? { club: force.club } : force.n || force.ovr != null ? {} : { club: pick(AMATEUR_CLUBS[reg]), reg }),
    pos, sh: force.sh ?? (R() < 0.63 ? 'L' : 'R'), no: null, age, head: force.head ?? null, sktEst: false, real: null,
    ...ratingsForOvr(pos, target),
    s: blankStats(pos), ps: blankStats(pos),
    t: 'DRAFT', con: null, dr: { y },
  };
  p.ovr = E.playerOvr(p);
  const pr = project(p, slot);
  p.pot = Math.round(clamp(pr.pot + noise(1.5 * spread), p.ovr + 1, 99));
  p.lik = Math.round(clamp(pr.lik + noise(0.08 * spread), 0.1, 0.95) * 100) / 100;
  p.ceil = drawCeiling(p);
  return p;
}
// The next draft class. It's made at the start of each season (ensureNextClass)
// so it can be followed all year, and taken over by makeDraft when the
// offseason begins. { y, pool, rank, buzz, watch }.
function makeClass(lg, y) {
  const pool = [];
  // Where a real projected class exists for this draft, its players fill the
  // top of the class in ranking order. They're projected like anyone picked
  // at that spot, so the ratings are the sim's, not a scout's.
  const real = REAL_CLASSES[y]?.players ?? [];
  for (let k = 0; k < CLASS_SIZE; k++) {
    const rp = real[k];
    const p = makeProspect(lg, y, k, k, rp ? { pos: rp.pos, n: rp.n, club: rp.club, head: rp.head, age: 18 } : {});
    lg.players[p.id] = p;
    pool.push(p.id);
  }
  // The consensus board: where the class ranks by expected ceiling. Reaches
  // and fallers are measured against it.
  const rank = {};
  pool.slice().sort((x, z) => draftValue(lg.players[z]) - draftValue(lg.players[x])).forEach((id, i) => { rank[id] = i + 1; });
  // What makes a draft unpredictable, hidden from the board: a couple of
  // highly ranked prospects carry a red flag clubs see in interviews and
  // medicals and slide, and a few mid-round names are late risers some clubs
  // love. Each club also weighs every prospect a little differently.
  const byRank = pool.slice().sort((x, z) => rank[x] - rank[z]);
  const buzz = {};
  for (const id of byRank.slice(2, 20).sort(() => R() - 0.5).slice(0, 2)) buzz[id] = -rnd(3.5, 6);
  for (const id of byRank.slice(18, 60).sort(() => R() - 0.5).slice(0, 3)) buzz[id] = rnd(3, 5.5);
  // Late bloomers: a few prospects the consensus has too low. Their true
  // ceiling sits well above the projection; good scouts find them (gems).
  for (const id of byRank.slice(30, 120).sort(() => R() - 0.5).slice(0, 5)) {
    const p = lg.players[id];
    p.ceil = Math.min(99, p.pot + Math.round(rnd(4, 10)));
    p.bloom = true;
  }
  // Boom-or-bust prospects: a few long shots deep in the class with Elite
  // upside hidden behind a modest consensus projection. Their ceiling stays
  // low unless they break through in development (engine.breakthroughChance).
  for (const id of byRank.slice(64, 220).filter((x) => !lg.players[x].bloom).sort(() => R() - 0.5).slice(0, ri(4, 6))) {
    const p = lg.players[id];
    const off = p.pos === 'D' ? -3 : p.pos === 'G' ? -2 : 0;
    p.ceil = Math.min(p.ceil, p.pot);
    p.raw = { hi: Math.min(99, ri(92, 96) + off), lo: p.ceil, done: null };
    p.lik = Math.round(rnd(0.12, 0.24) * 100) / 100;
  }
  addTraits(lg, pool, buzz);
  return { y, pool, rank, buzz, watch: [] };
}

// Hidden traits: work ethic (-2 to 2; development, engine.developPlayer) and
// off-ice red flags. The prospects who slide on draft day (negative buzz)
// carry a flag, as do a few others. Interviews and deep knowledge reveal them.
function addTraits(lg, pool, buzz) {
  for (const id of pool) {
    const p = lg.players[id];
    if (!p || p.tr) continue;
    p.tr = { eth: Math.max(-2, Math.min(2, Math.round(noise(0.9)))), flag: false };
  }
  const flagged = [...Object.keys(buzz ?? {}).filter((id) => buzz[id] < 0), ...pool.filter(() => R() < 0.03)];
  for (const id of flagged) {
    const p = lg.players[id];
    if (p?.tr) { p.tr.flag = true; p.tr.eth = Math.min(p.tr.eth, -1); }
  }
}
// What the club knows of a prospect's character. Boardroom interviews
// (offseason.js askQuestion) reveal only what was asked (p.ivq); an older
// interview (p.iv without p.ivq) revealed work ethic and red flags together.
export const traitsKnown = (p) => {
  const kn = p.kn ?? 0;
  if (p.ivq) return { eth: !!p.ivq.eth || kn >= 0.75, flag: !!p.ivq.flag || kn >= 0.6, coach: !!p.ivq.coach, comp: !!p.ivq.comp, weak: p.ivq.weakKey ?? null };
  return { eth: !!p.iv || kn >= 0.75, flag: !!p.iv || kn >= 0.6, coach: false, comp: false, weak: null };
};

// The scouting calendar for a class: events where scouts get a close look at
// the prospects attending. Each has a date, limited scout slots, and who
// plays in it. The Draft Combine's interviews open when the regular season
// ends (interviewOpen).
export const SCOUT_EVENTS = [
  { key: 'wjc', name: 'World Juniors', date: [11, 26], slots: 2, blurb: 'The best under-20s in the world, in one tournament.' },
  { key: 'tpg', name: 'Top Prospects Game', date: [0, 22], slots: 2, blurb: 'The top CHL and US draft prospects on one sheet of ice.' },
  { key: 'u18', name: 'U18 Worlds', date: [3, 10], slots: 3, blurb: 'The draft-year Europeans and the US national program.' },
];
export const IV_SLOTS = 12;
const NA_REG = ['whl', 'ohl', 'qmjhl', 'ushl', 'ncaa', 'ntdp', 'prep'];
function eventDay(lg, [m, d]) {
  for (let i = 0; i < lg.nDays; i++) {
    const dt = dayDate(lg, i);
    const y = dt.getUTCFullYear(), target = new Date(Date.UTC(m >= 8 ? lg.season : lg.season + 1, m, d));
    if (dt >= target && y >= lg.season) return i;
  }
  return lg.nDays - 1;
}
function makeEvents(lg, cls) {
  const byRank = cls.pool.slice().sort((a, b) => cls.rank[a] - cls.rank[b]).filter((id) => lg.players[id]);
  const reg = (id) => regionOf(lg.players[id]);
  const pools = {
    wjc: byRank.slice(0, 60).filter(() => R() < 0.45).slice(0, 24),
    tpg: byRank.filter((id) => NA_REG.includes(reg(id))).slice(0, 40),
    u18: byRank.filter((id) => !NA_REG.includes(reg(id)) || reg(id) === 'ntdp').slice(0, 40),
  };
  cls.events = SCOUT_EVENTS.map((e) => ({ key: e.key, day: eventDay(lg, e.date), pool: pools[e.key], sent: [], done: false }));
  cls.iv ??= [];
}
export function sendToEvent(lg, key, scoutId) {
  const cls = nextClass(lg);
  const ev = cls?.events?.find((e) => e.key === key);
  if (!ev) return 'No such event this season.';
  if (ev.done || lg.phase !== 'regular' || lg.day >= ev.day) return 'That event has already happened.';
  if (ev.sent.includes(scoutId)) { ev.sent = ev.sent.filter((x) => x !== scoutId); return null; }
  const spec = SCOUT_EVENTS.find((e) => e.key === key);
  if (ev.sent.length >= spec.slots) return `Only ${spec.slots} scouts can go to the ${spec.name}.`;
  ev.sent.push(scoutId);
  return null;
}
// One day of the season's scouting: knowledge grows where scouts cover
// prospects; events on their day give everyone attending a close look.
function scoutingDay(lg) {
  const cls = nextClass(lg);
  if (!cls || !lg.user || !lg.teams[lg.user]) return;
  const P = lg.players;
  for (const id of cls.pool) { const p = P[id]; if (p) p.kn = Math.min(0.95, (p.kn ?? 0.2) + dayKnowledge(lg, lg.user, p)); }
  for (const ev of cls.events ?? []) {
    if (ev.done || lg.day < ev.day) continue;
    ev.done = true;
    const spec = SCOUT_EVENTS.find((e) => e.key === ev.key);
    const scouts = ev.sent.map((sid) => lg.staff.people[sid]).filter((x) => x?.t === lg.user);
    const q = scouts.length ? Math.max(...scouts.map((x) => x.r.acc)) / 100 : 0;
    // Without anyone there, the video still tells you something.
    const gain = scouts.length ? 0.12 + 0.3 * q : 0.05;
    for (const id of ev.pool) { const p = P[id]; if (p) p.kn = Math.min(0.95, (p.kn ?? 0.2) + gain); }
    log(lg, 'draft', scouts.length
      ? `Your scouts watched ${ev.pool.length} draft prospects at the ${spec.name}.`
      : `The ${spec.name} is over. You sent nobody; your staff watched on video.`, [lg.user]);
  }
  // Reads refresh weekly, and after an event.
  if (lg.day % 7 === 0 || (cls.events ?? []).some((e) => e.done && e.day === lg.day)) readClass(lg, cls.pool);
}

export const interviewOpen = (lg) => !!nextClass(lg) && (lg.phase === 'playoffs' || lg.phase === 'done' || (lg.phase === 'regular' && lg.day >= lg.nDays - 1));
export function interview(lg, id) {
  const cls = nextClass(lg);
  if (!cls) return 'No class to interview right now.';
  if (!interviewOpen(lg)) return 'Draft Combine interviews open when the regular season ends.';
  cls.iv ??= [];
  if (cls.iv.includes(id)) return 'Already interviewed.';
  if (cls.iv.length >= IV_SLOTS) return `You've used all ${IV_SLOTS} interview slots.`;
  const p = lg.players[id];
  cls.iv.push(id);
  p.iv = true;
  p.kn = Math.min(0.95, (p.kn ?? 0.2) + 0.1);
  readClass(lg, [id]);
  return null;
}

// The user's scouts' read on the class (staff.js scoutRead). The board and
// cards show this, not the consensus. Made once when the class appears (an
// early look) and again when it's announced for the draft, from wherever the
// scouts are then. A late bloomer once spotted stays spotted.
export function readClass(lg, pool) {
  for (const id of pool) {
    const p = lg.players[id];
    const wasGem = !!p.sv?.gem;
    p.sv = scoutRead(lg, lg.user, p);
    if (p.bloom && (wasGem || stableU(`${lg.user}:${id}:gem`) < gemChance(lg, lg.user, p))) {
      p.sv.gem = true;
      p.sv.pot = Math.max(p.sv.pot, Math.round((p.pot + p.ceil) / 2));
    }
  }
}

// During the season: next summer's class, made once (and for saves from before
// it existed).
export function ensureNextClass(lg) {
  if (!lg.fo || lg.fo.draft || inOffseason(lg)) return;
  const y = lg.season + 1;
  if (lg.fo.next?.y !== y) lg.fo.next = makeClass(lg, y);
  const cls = lg.fo.next;
  if (!cls.tv) { addTraits(lg, cls.pool, cls.buzz); cls.tv = 1; }
  if (!cls.events) makeEvents(lg, cls);
  // Known and read by the user's scouts; again if the user has changed clubs
  // (or picked one, in a new career).
  if (lg.user && lg.teams[lg.user] && cls.readBy !== lg.user) {
    for (const id of cls.pool) { const p = lg.players[id]; if (p) { p.kn = startKnowledge(lg, lg.user, p); delete p.iv; delete p.ivq; } }
    cls.iv = [];
    readClass(lg, cls.pool);
    cls.readBy = lg.user;
  }
}
export const nextClass = (lg) => (lg.fo?.next?.y === lg.season + 1 ? lg.fo.next : null);
export function toggleNextWatch(lg, id) {
  const c = nextClass(lg);
  if (!c) return 'No class to follow right now.';
  c.watch = c.watch.includes(id) ? c.watch.filter((x) => x !== id) : [...c.watch, id];
  return null;
}

function makeDraft(lg) {
  const y = lg.season + 1;
  const { order, lottery, lotPool } = draftOrder(lg);
  const picks = [];
  for (let r = 1; r <= DRAFT_ROUNDS; r++) {
    order.forEach((o, i) => {
      const pk = lg.fo.picks.find((x) => x.y === y && x.r === r && x.o === o);
      picks.push({ r, n: (r - 1) * 32 + i + 1, o, ow: pk?.ow ?? o, pid: null });
    });
  }
  // The class followed all season, if there is one; otherwise a new one.
  const cls = lg.fo.next?.y === y ? lg.fo.next : makeClass(lg, y);
  lg.fo.next = null;
  const pool = cls.pool.filter((id) => lg.players[id]);
  readClass(lg, pool);
  lg.fo.draft = { y, order: picks, i: 0, pool, lottery, lotPool, rank: cls.rank, buzz: cls.buzz, feed: [], watch: cls.watch ?? [], started: false };
}

const slot0 = (d) => d.order[d.i];
export const onTheClock = (lg) => lg.fo.draft?.order[lg.fo.draft.i] ?? null;

// "Montreal", "Tampa Bay", "NY Rangers": how a draft announcer names a club.
const TWO_WORD_NAMES = ['Maple Leafs', 'Red Wings', 'Blue Jackets', 'Golden Knights'];
export function clubPlace(lg, ab) {
  const name = lg.teams[ab]?.name ?? ab;
  if (name.startsWith('New York ')) return `NY ${name.slice(9)}`;
  const two = TWO_WORD_NAMES.find((x) => name.endsWith(x));
  return two ? name.slice(0, -two.length - 1) : name.split(' ').slice(0, -1).join(' ') || name;
}

// ---------------------------------------------------------------------------
// Team needs: how thin a club's organisation is at each position, counting
// NHL regulars now and prospects likely to become one.
// ---------------------------------------------------------------------------

const NEED_GROUPS = [
  { key: 'C', label: 'Centre', test: (p) => p.pos === 'C', want: 6 },
  { key: 'W', label: 'Wing', test: (p) => p.pos === 'L' || p.pos === 'R', want: 10 },
  { key: 'D', label: 'Defence', test: (p) => p.pos === 'D', want: 8 },
  { key: 'G', label: 'Goaltending', test: (p) => p.pos === 'G', want: 2 },
];
export function teamNeeds(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const ids = [...rosterIds(t), ...t.pros];
  // An NHL regular counts fully (half from 31, when he's on the way down); a
  // prospect counts by how likely he is to become one.
  const worth = (p) => {
    const ovr = ovrOf(p), age = p.age ?? 27;
    const reg = p.pos === 'D' ? 73 : p.pos === 'G' ? 74 : 76;
    if (ovr >= reg) return age >= 31 ? 0.5 : 1;
    return p.pot && p.pot >= reg + 4 ? (p.lik ?? 0.5) : 0;
  };
  return NEED_GROUPS.map((g) => {
    const have = sum(ids.filter((id) => g.test(P[id])), (id) => worth(P[id]));
    return { key: g.key, label: g.label, need: Math.max(0, (g.want - have) / g.want) };
  }).sort((x, y) => y.need - x.need);
}
const needKeyOf = (p) => (p.pos === 'C' ? 'C' : p.pos === 'D' ? 'D' : p.pos === 'G' ? 'G' : 'W');

// What a club on the clock is after, for the draft-day display.
export function draftLean(lg, ab) {
  const top = teamNeeds(lg, ab)[0];
  return top && top.need >= 0.25 ? { key: top.key, text: `Looking for: ${top.label}` } : { key: null, text: 'Best player available' };
}

const QUOTES = {
  steal: (c, name, rk, n) => [`${name} was ranked #${rk} and slides to ${c} at ${n}. That could be a steal.`, `The fall is over: ${c} scoops up the #${rk} prospect.`],
  fell: (c) => [`${c} is happy to see this one drop.`, `He slipped a few spots, and ${c} pounces.`],
  bigReach: (c) => [`A big reach. ${c} clearly had him much higher than everyone else.`, `Nobody saw that coming. ${c} goes well off the board.`],
  reach: (c) => [`${c} goes a little off the board.`, `A bit of a reach, but ${c} believes in him.`],
  need: (c, name, rk, n, label) => [`${c} addresses a need at ${label.toLowerCase()}.`, `${c} fills a hole on the depth chart.`],
  bpa: (c) => [`${c} gets their guy.`, `Best player available for ${c}.`, `${c} sticks to its board.`],
  user: (c) => [`${c} makes its selection.`],
};

function makePick(lg, pid, meta = {}) {
  const d = lg.fo.draft;
  const slot = d.order[d.i];
  const p = lg.players[pid];
  slot.pid = pid;
  d.pool = d.pool.filter((x) => x !== pid);
  // A used pick can't be traded any more.
  lg.fo.picks = lg.fo.picks.filter((x) => !(x.y === d.y && x.r === slot.r && x.o === slot.o));
  p.t = slot.ow;
  p.dr = { y: d.y, r: slot.r, n: slot.n, t: slot.ow };
  lg.teams[slot.ow].pros.push(pid);
  // A club that saw a boom-or-bust prospect's upside carries its own read of
  // him: Elite potential, long odds.
  if (p.raw) {
    const saw = slot.ow === lg.user ? !!p.sv?.raw : R() < 0.1 + scoutInsight(lg, slot.ow);
    if (saw) { p.pot = Math.max(p.pot, p.sv?.raw ? p.sv.pot : p.raw.hi - ri(0, 2)); p.lik = Math.min(p.lik, p.sv?.raw ? p.sv.lik : 0.18); }
  }

  // How the pick reads against the consensus board.
  const rk = d.rank?.[pid] ?? slot.n;
  // Boards drift further apart as the draft goes on, so later rounds need a
  // bigger gap before it counts as a reach or a slide.
  const k = 1 + (slot.r - 1) * 0.6;
  const early = (rk - slot.n) / k, late = (slot.n - rk) / k;
  const kind = slot.ow === lg.user ? 'user'
    : late >= 10 ? 'steal' : late >= 5 ? 'fell'
      : early >= 12 ? 'bigReach' : early >= 6 ? 'reach'
        : meta.need ? 'need' : 'bpa';
  const lines = QUOTES[kind](clubPlace(lg, slot.ow), p.n, rk, slot.n, meta.need?.label ?? '');
  slot.meta = { rank: rk, kind, quote: pick(lines), need: meta.need?.label ?? null };
  (d.feed ??= []).push({ type: 'pick', n: slot.n });
  d.i++;
  if (slot.r === 1 || slot.ow === lg.user) {
    log(lg, 'draft', `${lg.teams[slot.ow].name} take ${p.n} (${p.pos}) ${nth(slot.n)} overall.`, [slot.ow]);
  }
}

// One AI pick. The club weighs each prospect by expected ceiling, its own
// read on him (the hidden risers and red flags, plus a little disagreement),
// and how badly it needs his position; now and then it falls for someone and
// reaches. Returns the slot just filled.
export function aiPickOne(lg) {
  const d = lg.fo.draft;
  if (d.i >= d.order.length) return null;
  if (slot0(d).ow !== lg.user && (slot0(d).r === 1 ? R() < 0.08 : R() < 0.04)) aiDraftTrade(lg);
  const slot = d.order[d.i];
  const t = lg.teams[slot.ow];
  const P = lg.players;
  const needs = Object.fromEntries(teamNeeds(lg, slot.ow).map((x) => [x.key, x]));
  const goalies = t.pros.filter((id) => P[id].pos === 'G').length;
  // A club that has fallen for a player takes him from a wider window.
  const smitten = R() < (slot.r === 1 ? 0.09 : 0.06);
  const insight = scoutInsight(lg, slot.ow);
  const eye = gemChance(lg, slot.ow);
  let best = null, bestScore = -1e9;
  for (const id of d.pool) {
    const p = P[id];
    const nd = needs[needKeyOf(p)];
    let score = draftValue(p) + (d.buzz?.[id] ?? 0) + rnd(-2.5, 2.5) + (p.ovr - 60) * 0.05 + (nd?.need ?? 0) * (p.pos === 'G' ? 1.2 : 2.5);
    score += ((p.ceil ?? p.pot) - p.pot) * insight * 0.8;
    if (p.bloom && R() < eye) score += 3;
    if (p.tr?.flag && R() < 0.25 + insight) score -= 4;
    // A boom-or-bust prospect tempts clubs whose scouts see the upside, more
    // so if they trust their development staff to bring it out.
    if (p.raw && R() < insight * 0.6) score += 1.5 + Math.max(0, lg.teams[slot.ow].cm?.devY ?? 0) * 1.5;
    if (p.pos === 'G' && goalies >= 2) score -= 6;
    // Goalies take longest to develop and are the hardest to project; clubs
    // rarely spend a first-round pick on one.
    if (p.pos === 'G' && slot.r === 1) score -= 3;
    if (smitten && (d.rank?.[id] ?? 999) <= slot.n + 25) score += rnd(0, 9);
    if (score > bestScore) { bestScore = score; best = id; }
  }
  const nd = needs[needKeyOf(P[best])];
  makePick(lg, best, { need: nd && nd.need >= 0.5 ? nd : null });
  return slot;
}

// Runs AI picks until the user is on the clock or the draft is over.
export function advanceDraft(lg) {
  const d = lg.fo.draft;
  d.started = true;
  while (d.i < d.order.length && d.order[d.i].ow !== lg.user) aiPickOne(lg);
}
export function userPick(lg, pid) {
  const slot = onTheClock(lg);
  if (!slot || slot.ow !== lg.user) return 'You are not on the clock.';
  if (!lg.fo.draft.pool.includes(pid)) return 'That player is gone.';
  makePick(lg, pid);
  return null;
}
// The user's remaining picks are made for them by the same logic as the AI.
export function autoDraftRest(lg) {
  const d = lg.fo.draft;
  d.started = true;
  while (d.i < d.order.length) aiPickOne(lg);
}
// The user's own list of prospects to watch on draft day.
export function toggleWatch(lg, pid) {
  const d = lg.fo.draft;
  d.watch = d.watch?.includes(pid) ? d.watch.filter((x) => x !== pid) : [...(d.watch ?? []), pid];
}

export function finishDraft(lg) {
  const d = lg.fo.draft;
  if (d.i < d.order.length) autoDraftRest(lg);
  for (const id of d.pool) delete lg.players[id];
  lg.fo.lastDraft = d.y;
  lg.fo.draftHistory = [{ y: d.y, first: d.order.filter((s) => s.r === 1).map((s) => ({ n: s.n, ow: s.ow, pid: s.pid })) }, ...(lg.fo.draftHistory ?? [])].slice(0, 5);
  lg.fo.draft = null;
  ensurePicks(lg);
  startResign(lg);
}

// ---------------------------------------------------------------------------
// Re-signing
// ---------------------------------------------------------------------------

export function expiringOf(lg, ab) {
  const t = lg.teams[ab];
  return [...rosterIds(t), ...t.pros].filter((id) => {
    const p = lg.players[id];
    return p.con && p.con.yrs <= 0;
  });
}

function startResign(lg) {
  lg.phase = 'resign';
  // Some unrestricted free agents want to test the market no matter what,
  // more of them on clubs that missed the playoffs.
  for (const ab of Object.keys(lg.teams)) {
    for (const id of expiringOf(lg, ab)) {
      const p = lg.players[id];
      p.walk = !isRfa(p) && R() < 0.15 + ((lg.fo.lastPct[ab] ?? 0.55) < 0.5 ? 0.2 : 0);
    }
  }
}

// `agreed` is a negotiated salary (negotiateContract below); without it the player
// signs at his asking price, and one set on testing the market won't.
export function resign(lg, id, yrs, agreed = null) {
  const p = lg.players[id];
  const ab = p.t;
  if (!p.con || p.con.yrs > 0) return `${p.n} isn't expiring.`;
  if (p.walk && agreed == null) return `${p.n} wants to test free agency.`;
  if (yrs < 1 || yrs > maxTerm(p)) return termError(p);
  const price = agreed ?? askingPrice(lg, p, yrs, ab);
  const after = payroll(lg, ab).total + price;
  if (after > capLimit(lg) * OFFSEASON_OVERAGE) return `That would put you ${fmtMoney(after - capLimit(lg) * OFFSEASON_OVERAGE)} past the offseason limit (cap + 10%).`;
  p.con = { cap: price, yrs };
  delete p.walk;
  delete p.neg;
  log(lg, 'sign', `${lg.teams[ab].name} re-sign ${p.n}: ${yrs} ${yrs === 1 ? 'year' : 'years'}, ${fmtMoney(price)} a season.`, [ab]);
  return null;
}

function aiResign(lg, ab) {
  const P = lg.players;
  const t = lg.teams[ab];
  const exp = expiringOf(lg, ab).sort((a, b) => playerValue(lg, P[b]) - playerValue(lg, P[a]));
  const keepers = rosterIds(t).filter((id) => !exp.includes(id));
  for (const id of exp) {
    const p = P[id];
    const age = p.age ?? 27;
    const yrs = age <= 25 ? ri(2, 5) : age <= 30 ? ri(2, 6) : ri(1, 2);
    const term = Math.min(yrs, maxTerm(p));
    const price = askingPrice(lg, p, term, ab);
    const dressed = dressedFrom(P, [...keepers, id]);
    const wanted = dressed.has(id) || age <= 23;
    if (p.walk || !wanted || payroll(lg, ab).total + price > capLimit(lg) * 0.98) continue;
    p.con = { cap: price, yrs: term };
    keepers.push(id);
    if (ovrOf(p) >= 84) log(lg, 'sign', `${t.name} re-sign ${p.n}: ${term} years, ${fmtMoney(price)} a season.`, [ab]);
  }
}

export function finishResign(lg) {
  for (const ab of Object.keys(lg.teams)) if (ab !== lg.user) aiResign(lg, ab);
  const P = lg.players;
  for (const id of Object.keys(P)) {
    const p = P[id];
    if (p.ret || !lg.teams[p.t] || !p.con || p.con.yrs > 0) continue;
    const from = p.t;
    toFreeAgency(lg, p);
    if (ovrOf(p) >= 84 || from === lg.user) log(lg, 'fa', `${p.n} becomes a free agent (${lg.teams[from].name}).`, [from]);
  }
  for (const id of Object.keys(P)) delete P[id].walk;
  for (const ab of Object.keys(lg.teams)) fixLineup(lg, ab);
  lg.phase = 'fa';
  lg.fo.faDay = 1;
}

// ---------------------------------------------------------------------------
// Free agency
// ---------------------------------------------------------------------------

export const freeAgents = (lg) => Object.values(lg.players).filter((p) => p.t === 'FA' && !p.ret).sort((a, b) => ovrOf(b) - ovrOf(a));

export function signFreeAgent(lg, id, yrs, ab = lg.user, agreed = null) {
  const p = lg.players[id];
  if (p.t !== 'FA') return `${p.n} is no longer a free agent.`;
  if (lg.phase === 'playoffs') return 'Signings reopen after the playoffs.';
  if (yrs < 1 || yrs > maxTerm(p)) return termError(p);
  const t = lg.teams[ab];
  if (rosterIds(t).length >= ROSTER_MAX) return `The roster is full (${ROSTER_MAX}). Send someone to the minors first.`;
  const price = agreed ?? askingPrice(lg, p, yrs, ab);
  const limit = capLimit(lg) * (inOffseason(lg) ? OFFSEASON_OVERAGE : 1);
  const after = payroll(lg, ab).total + price;
  if (after > limit + 1e-9) return `Not enough cap space: that leaves you ${fmtMoney(after - limit)} over${inOffseason(lg) ? ' the offseason limit (cap + 10%)' : ''}.`;
  p.t = ab;
  p.con = { cap: price, yrs };
  delete p.neg;
  t.res.push(id);
  fixLineup(lg, ab);
  if (ab === lg.user || ovrOf(p) >= 78) log(lg, 'sign', `${t.name} sign ${p.n}: ${yrs} ${yrs === 1 ? 'year' : 'years'}, ${fmtMoney(price)} a season.`, [ab]);
  return null;
}

// One day of free agency: AI clubs with a lineup spot and the cap room sign
// players, the best ones first and fastest.
function aiFreeAgencyDay(lg, day) {
  const P = lg.players;
  const rate = [0.5, 0.4, 0.35, 0.3, 0.3][day - 1] ?? 0.3;
  const ai = Object.keys(lg.teams).filter((ab) => ab !== lg.user);
  for (const p of freeAgents(lg)) {
    if (R() > rate * (ovrOf(p) >= 70 ? 1 : 0.5)) continue;
    const age = p.age ?? 27;
    const yrs = Math.min(maxTerm(p), age <= 27 ? ri(2, 6) : age <= 31 ? ri(1, 4) : ri(1, 2));
    const fits = [];
    for (const ab of ai) {
      const t = lg.teams[ab];
      if (rosterIds(t).length >= ROSTER_MAX) continue;
      const price = askingPrice(lg, p, yrs, ab);
      if (payroll(lg, ab).total + price > capLimit(lg) * 0.99) continue;
      const roster = rosterIds(t);
      const dressed = dressedFrom(P, [...roster, p.id]);
      const short = roster.filter((id) => groupOf(P[id]) === groupOf(p)).length < DRESS[groupOf(p)] + (groupOf(p) === 'G' ? 0 : 1);
      if (dressed.has(p.id) || short) fits.push(ab);
    }
    if (!fits.length) continue;
    signFreeAgent(lg, p.id, yrs, pick(fits));
  }
}

export function nextFreeAgencyDay(lg) {
  if (lg.phase !== 'fa') return null;
  aiFreeAgencyDay(lg, lg.fo.faDay);
  tickScouts(lg, 4);
  for (let i = 0; i < 2; i++) tryAiTrade(lg);
  lg.fo.faDay++;
  return null;
}

// ---------------------------------------------------------------------------
// Contract negotiation (the user's side)
// ---------------------------------------------------------------------------
//
// Signing a free agent or re-signing one of your own is a negotiation. The
// player has an asking price and a hidden floor below it; how far he'll come
// down depends on how much he wants to play for you. That interest is built
// from things the user can see and work on: how good the team is, recent Cups,
// facilities, the role he'd get, the head coach and his history with the club,
// less the pull of other clubs' offers. Each offer is accepted, countered or
// turned down. Offers well short cost patience; at zero he stops taking your
// calls (until the next free-agency day, or for a week in season).
//
// Talks live on the player as `p.neg` and are cleared when he signs.

// A clock for "stop calling": free-agency days in the offseason, game days in
// season.
const talkClock = (lg) => (lg.phase === 'fa' ? 1000 + lg.fo.faDay : lg.phase === 'resign' ? 1000 : inOffseason(lg) ? 999 : lg.day);
// How many years a player would like, by age.
export const preferredTerm = (p) => Math.min(maxTerm(p), (p.age ?? 27) <= 26 ? 5 : (p.age ?? 27) <= 30 ? 4 : (p.age ?? 27) <= 33 ? 2 : 1);
const negotiable = (lg, p, ab) => (p.t === 'FA' ? 'fa' : p.t === ab && p.con && p.con.yrs <= 0 && lg.phase === 'resign' ? 'resign' : null);

// Other clubs with the roster spot and cap room to sign him, during the
// offseason market. Their interest is the user's competition.
function rivalsFor(lg, p, ab) {
  if (!inOffseason(lg) || ovrOf(p) < 72) return 0;
  const price = askingPrice(lg, p, preferredTerm(p), null);
  return Object.keys(lg.teams).filter((x) => {
    if (x === ab || rosterIds(lg.teams[x]).length >= ROSTER_MAX || payroll(lg, x).total + price > capLimit(lg) * 0.99) return false;
    // Only clubs he would actually dress for.
    return dressedFrom(lg.players, [...rosterIds(lg.teams[x]), p.id]).has(p.id);
  }).length;
}

// How much he wants to play for club `ab`: a 0-100 score and the factors
// behind it, each { label, v } in points.
export function contractInterest(lg, p, ab = lg.user) {
  const t = lg.teams[ab];
  const P = lg.players;
  const age = p.age ?? 27;
  const factors = [];
  const add = (label, v, note) => { if (Math.abs(v) >= 0.5) factors.push({ label, v: Math.round(v), note }); };

  // Team status: this season once it's under way, else last season.
  const r = lg.rec[ab];
  const gp = r ? E.gpOf(r) : 0;
  const pct = gp >= 10 ? E.pts(r) / (gp * 2) : lg.fo.lastPct?.[ab] ?? 0.55;
  const status = (pct - 0.55) * 110 * (age >= 30 ? 1.4 : age <= 24 ? 0.7 : 1);
  add(pct >= 0.6 ? 'Contender' : pct < 0.47 ? 'Rebuilding club' : 'Playoff bubble', status, `${Math.round(pct * 1000) / 10}% of points`);

  // Recent Cups, the last five seasons.
  const cups = (t.fac?.hist?.cups ?? []).filter((y) => y >= lg.season - 4).length;
  if (cups) add(cups > 1 ? `${cups} recent Stanley Cups` : 'Recent Stanley Cup', Math.min(16, cups * 9));

  // Facilities: the same free-agency effect that trims asking prices.
  if (t.fac) add('Facilities', (1 - facilityMods(lg, ab).fa) * 260, 'Lounge, Trophy Room, Hall of Fame, residences');

  // Role: where he'd slot in with the current roster.
  const g = groupOf(p);
  const mates = rosterIds(t).filter((id) => id !== p.id && P[id] && groupOf(P[id]) === g);
  const rank = mates.filter((id) => groupScore(P[id]) > groupScore(p)).length;
  const top = { F: 6, D: 4, G: 1 }[g];
  if (rank < top) add(g === 'G' ? 'Starting job' : g === 'D' ? 'Top-four role' : 'Top-six role', 12);
  else if (rank < DRESS[g]) add('Regular lineup spot', 4);
  else add('No clear role', -12);

  // The head coach's standing, relative to a league-average 70.
  const hc = lg.staff?.people?.[t.staff?.hc];
  if (hc) {
    const vals = Object.values(hc.r);
    add(`Head coach ${hc.n}`, ((vals.reduce((a, b) => a + b, 0) / vals.length) - 70) * 0.6);
  }

  // History with the club.
  if (p.t === ab) add('Knows the club', 8);
  else if (p.lastT === ab) add('Former player', 6);
  if (p.walk) add('Wants to test the market', -25);

  // Other suitors in the offseason market: clubs with room that would dress him.
  const rivals = rivalsFor(lg, p, ab);
  if (rivals) add(`${rivals} other ${rivals === 1 ? 'club' : 'clubs'} with room`, -Math.min(12, rivals * 0.6));

  // Talks that went badly earlier.
  if (p.neg?.ab === ab && p.neg.sour) add('Earlier talks went badly', -p.neg.sour * 4);

  const score = clamp(Math.round(50 + factors.reduce((a, f) => a + f.v, 0)), 3, 97);
  return { score, factors: factors.sort((a, b) => b.v - a.v), rivals };
}

// What he needs for `yrs` seasons: the asking price, plus a premium for a
// term far from what he wants.
export function requiredPrice(lg, p, yrs, ab = lg.user) {
  const off = Math.abs(yrs - preferredTerm(p));
  return snap(clamp(askingPrice(lg, p, yrs, ab) * (1 + 0.025 * off), minSalary(capSeason(lg)), maxSalary(capSeason(lg))));
}

// How far below the ask he'll go, as a share: 2% for a club he has no time
// for, up to 18% for one he badly wants to join.
const flexOf = (score) => 0.02 + (score / 100) * 0.16;

function talksFor(lg, p, ab) {
  if (p.neg && p.neg.ab === ab && p.neg.season === lg.season) return p.neg;
  const { score } = contractInterest(lg, p, ab);
  p.neg = {
    ab, season: lg.season,
    patience: clamp(2 + Math.round(score / 25), 2, 6),
    noise: Math.round((R() * 0.06 - 0.03) * 1000) / 1000, // his floor, give or take 3%
    closed: null, sour: 0, counter: null, log: [],
  };
  return p.neg;
}

// Everything the negotiation screen shows. Doesn't change anything.
export function negotiationState(lg, id, ab = lg.user) {
  const p = lg.players[id];
  const mode = negotiable(lg, p, ab);
  const interest = contractInterest(lg, p, ab);
  const neg = p.neg?.ab === ab && p.neg.season === lg.season ? p.neg : null;
  const closed = neg?.closed != null && talkClock(lg) < neg.closed;
  return {
    mode, interest, closed,
    patience: neg ? neg.patience : clamp(2 + Math.round(interest.score / 25), 2, 6),
    counter: neg?.counter ?? null,
    log: neg?.log ?? [],
    pref: preferredTerm(p),
    maxTerm: maxTerm(p),
    min: minSalary(capSeason(lg)),
    max: maxSalary(capSeason(lg)),
  };
}

// A rough read of how he'd take an offer, for the live meter. Built on his
// floor without the hidden noise, so it can be a few percent out either way.
export function offerRead(lg, id, cap, yrs, ab = lg.user) {
  const p = lg.players[id];
  const req = requiredPrice(lg, p, yrs, ab);
  const est = req * (1 - flexOf(contractInterest(lg, p, ab).score));
  const r = cap / est;
  if (cap >= req) return { key: 'yes', label: 'Matches his ask', tone: 'emerald' };
  if (r >= 1.03) return { key: 'likely', label: 'He should take it', tone: 'emerald' };
  if (r >= 0.97) return { key: 'close', label: 'Could go either way', tone: 'amber' };
  if (r >= 0.9) return { key: 'counter', label: 'Expect a counter', tone: 'amber' };
  if (r >= 0.8) return { key: 'short', label: 'Well short', tone: 'rose' };
  return { key: 'insult', label: 'Insulting', tone: 'rose' };
}

const CONTRACT_LINES = {
  accept: ['We have a deal.', "He's in. Draw up the papers.", 'Done. He wanted to be here.'],
  counter: ["We're close. Meet us here and he signs.", "He likes the fit, but the number has to move.", 'Not quite. This is where we need to be.'],
  reject: ["That's not going to get it done.", "We're too far apart on money.", 'He expected more than that.'],
  insult: ["Frankly, that's insulting.", "Let's not waste each other's time.", "He's hurt you'd come in that low."],
  closed: ["He's done talking for now.", "We'll pick this up another time. Maybe.", 'Call us when you are serious.'],
};

// Make an offer: `cap` a season for `yrs` seasons. Returns { error } or
// { kind: accept | counter | reject | insult | closed, text, counter }.
export function negotiateContract(lg, id, cap, yrs, ab = lg.user) {
  const p = lg.players[id];
  const mode = negotiable(lg, p, ab);
  if (!mode) return { error: p.t === ab ? `${p.n} isn't up for a new contract right now.` : `${p.n} is no longer a free agent.` };
  if (lg.phase === 'playoffs') return { error: 'Signings reopen after the playoffs.' };
  if (yrs < 1 || yrs > maxTerm(p)) return { error: termError(p) };
  const season = capSeason(lg);
  cap = snap(clamp(cap, minSalary(season), maxSalary(season)));
  if (mode === 'fa' && rosterIds(lg.teams[ab]).length >= ROSTER_MAX) return { error: `The roster is full (${ROSTER_MAX}). Send someone to the minors first.` };
  const limit = capLimit(lg) * (inOffseason(lg) ? OFFSEASON_OVERAGE : 1);
  const after = payroll(lg, ab).total + cap;
  if (after > limit + 1e-9) return { error: `Not enough cap space: that offer leaves you ${fmtMoney(after - limit)} over${inOffseason(lg) ? ' the offseason limit (cap + 10%)' : ''}.` };

  const neg = talksFor(lg, p, ab);
  if (neg.closed != null && talkClock(lg) < neg.closed) return { error: `${p.n}'s camp isn't taking your calls right now. Try again ${inOffseason(lg) ? 'on the next free-agency day' : 'in a few days'}.` };
  neg.closed = null;

  const req = requiredPrice(lg, p, yrs, ab);
  const floor = snap(req * (1 - flexOf(contractInterest(lg, p, ab).score) + neg.noise));
  const say = (kind, extra = {}) => {
    const text = pick(CONTRACT_LINES[kind]);
    neg.log.push({ you: `${fmtMoney(cap)} × ${yrs}`, kind, text, counter: extra.counter ? `${fmtMoney(extra.counter.cap)} × ${extra.counter.yrs}` : null });
    if (neg.log.length > 12) neg.log.shift();
    return { kind, text, ...extra };
  };

  // A counter he made is always good if you meet it.
  const meetsCounter = neg.counter && yrs === neg.counter.yrs && cap >= neg.counter.cap - 1e-9;
  if (cap >= floor - 1e-9 || meetsCounter) {
    const err = mode === 'fa' ? signFreeAgent(lg, id, yrs, ab, cap) : resign(lg, id, yrs, cap);
    if (err) return { error: err };
    return { ...say('accept'), signed: true };
  }

  const r = cap / floor;
  neg.patience -= r < 0.8 ? 2 : 1;
  if (r < 0.8) neg.sour++;
  if (neg.patience <= 0) {
    neg.closed = talkClock(lg) + (inOffseason(lg) ? 1 : 7);
    neg.patience = 2;
    neg.counter = null;
    neg.sour++;
    return say('closed');
  }
  if (r >= 0.9) {
    // Counter between his floor and his ask, nearer the ask when he's
    // barely interested. Steers the term toward what he wants.
    const toward = yrs === preferredTerm(p) ? yrs : yrs + Math.sign(preferredTerm(p) - yrs);
    const reqT = requiredPrice(lg, p, toward, ab);
    const floorT = reqT * (1 - flexOf(contractInterest(lg, p, ab).score) + neg.noise);
    const counter = { cap: snap(Math.max(floorT, (Math.max(cap, floorT) + reqT) / 2)), yrs: toward };
    neg.counter = counter;
    return say('counter', { counter });
  }
  return say(r < 0.8 ? 'insult' : 'reject');
}

// A replacement-level veteran for a club that can't find anyone at a
// position. Rare; only when free agency has run dry.
let journeymen = 0;
function journeyman(lg, g) {
  const pos = g === 'G' ? 'G' : g === 'D' ? 'D' : pick(['C', 'L', 'R']);
  const id = `j${lg.season}-${journeymen++}-${Math.floor(R() * 1e6)}`;
  const p = makeProspect(lg, lg.season, 0, 200, { pos, ovr: 64 });
  Object.assign(p, { id, age: ri(27, 31), pot: null, lik: null, ceil: null, dr: null });
  lg.players[id] = p;
  return p;
}

// Why the user can't start the season yet, if they can't.
export function seasonBlocker(lg) {
  if (!lg.teams[lg.user]) return null;
  const pr = payroll(lg, lg.user);
  if (pr.total > pr.cap + 1e-9) return `You're ${fmtMoney(pr.total - pr.cap)} over the ${fmtMoney(pr.cap)} cap. Trade, release or send down players to get under it.`;
  const t = lg.teams[lg.user];
  const P = lg.players;
  const n = (g) => rosterIds(t).filter((id) => groupOf(P[id]) === g).length;
  const fix = 'Call players up on Roster & cap, or sign free agents.';
  if (n('G') < 2) return `You need two goalies on the roster (you have ${n('G')}). ${fix}`;
  if (n('F') + n('D') < 18) return `You need at least 18 skaters on the roster (you have ${n('F') + n('D')}). ${fix}`;
  return null;
}

// End of free agency: remaining days run, AI clubs set their rosters, and the
// new season starts. Returns an error string if the user isn't cap-compliant.
export function startSeason(lg) {
  if (lg.phase !== 'fa') return null;
  const blocked = seasonBlocker(lg);
  if (blocked) return blocked;
  while (lg.fo.faDay <= FA_DAYS) nextFreeAgencyDay(lg);
  const P = lg.players;

  // Players outside NHL rosters age and develop here; engine.newSeason
  // handles everyone on one.
  // In the minors, ice time counts: a young player who played a full season
  // high in the AHL lineup grows up to about 0.45 a year faster per
  // attribute; one who sat in the stands about 0.3 slower. The affiliate's
  // coach adds his share (staff.js, cm.ahl.dev).
  for (const ab of Object.keys(lg.teams)) {
    const cm = lg.teams[ab].cm;
    for (const id of lg.teams[ab].pros) {
      const p = P[id];
      const play = (p.age ?? 20) <= 23 ? 0.5 * (iceTime(p) - 0.6) : 0;
      const minors = cm ? { ...cm, devY: cm.devY + (cm.devPros ?? 0) + (cm.ahl?.dev ?? 0) + play } : null;
      if (p.age != null) p.age++;
      E.developPlayer(p, minors);
    }
  }
  for (const p of freeAgents(lg)) { if (p.age != null) p.age++; E.developPlayer(p); }

  // Prospects who never made it are let go; AI clubs also cap their minor
  // league depth (the least valuable go) so saves don't grow without limit.
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    for (const id of [...t.pros]) {
      const p = P[id];
      // AHL depth turns over: the older ones and a few others move on, and
      // fillAffiliates signs new ones.
      if (p.ahlc) {
        if ((p.age ?? 25) >= 32 || R() < 0.2) { t.pros = t.pros.filter((x) => x !== id); delete P[id]; }
        continue;
      }
      if ((p.age ?? 20) >= 25 && ovrOf(p) < 66 && (!p.con || p.con.yrs <= 0 || p.con.cap < 1.5)) toFreeAgency(lg, p);
    }
    if (ab !== lg.user && t.pros.length > MINORS_MAX) {
      const cut = t.pros.slice().sort((x, y) => playerValue(lg, P[x]) - playerValue(lg, P[y])).slice(0, t.pros.length - MINORS_MAX);
      for (const id of cut) toFreeAgency(lg, P[id]);
    }
  }

  // An AI club still short of bodies signs the cheapest free agents who fill
  // the gap, over the roster limit or cap if it must (aiRoster trims after).
  // If the market has nobody at that position, it signs a journeyman.
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const t = lg.teams[ab];
    for (const g of ['F', 'D', 'G']) {
      const need = DRESS[g] + (g === 'G' ? 0 : 1);
      while (rosterIds(t).concat(t.pros).filter((id) => groupOf(P[id]) === g).length < need) {
        const fa = freeAgents(lg).filter((p) => groupOf(p) === g).sort((x, y) => askingPrice(lg, x, 1, ab) - askingPrice(lg, y, 1, ab))[0] ?? journeyman(lg, g);
        fa.t = ab;
        fa.con = { cap: askingPrice(lg, fa, 1, ab), yrs: 1 };
        t.res.push(fa.id);
      }
    }
    fixLineup(lg, ab);
  }

  // Unsigned veterans and fringe players leave the league; the rest stay
  // available to sign during the season.
  const fas = freeAgents(lg);
  fas.forEach((p, i) => {
    if (i >= 80 || (p.age ?? 27) >= 34 || ovrOf(p) < 62) delete P[p.id];
  });
  for (const id of lg.fo.retired) delete P[id];
  lg.fo.retired = [];

  closeAhlSeason(lg);
  lg.fo.claimed = {};
  E.newSeason(lg);
  ensureAhl(lg);
  fillAffiliates(lg);
  facilitiesDone(lg, tickOffseason(lg));
  startSeasonStaff(lg);
  if (lg.teams[lg.user]) fixLineup(lg, lg.user);
  // Everyone has developed; the scouts update their projections.
  for (const p of Object.values(lg.players)) if (p.pot) rescout(p);
  // News of the user's boom-or-bust prospects, once each way.
  for (const p of Object.values(lg.players)) {
    if (!p.raw?.done || p.raw.told || p.t !== lg.user) continue;
    p.raw.told = true;
    if (p.raw.done === 'boom') log(lg, 'dev', `${p.n} has broken through! The long shot now projects as a potential star, at ${p.raw.age}.`, [lg.user]);
    else log(lg, 'dev', `${p.n}'s upside never came: the long shot tops out short of it.`, [lg.user]);
  }
  lg.fo.faDay = 0;
  lg.fo.deadline = deadlineDay(lg);
  lg.fo._avg = null;
  ensurePicks(lg);
  ensureNextClass(lg);
  log(lg, 'phase', `The ${E.seasonLabelOf(lg.season)} season begins.`);
  return null;
}
