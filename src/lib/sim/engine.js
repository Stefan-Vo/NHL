// ---------------------------------------------------------------------------
// Season simulator engine. Pure JS, no DOM and no React, so it runs the same in
// the browser and in a Node calibration script.
//
// Everything operates on one plain, JSON-serialisable `lg` (league) object —
// the page keeps it in a ref and persists it to localStorage, so nothing in
// here may hold class instances, Maps or functions.
//
// Game model: a game advances in 10-second ticks. Each tick, whoever is on the
// ice for each side is drawn by ice-time weight, then each team rolls for a
// shot (rate driven by attacking OFF vs defending DEF), then for a penalty.
// Shots become goals against the goalie's GK rating. Power plays, pulled
// goalies, 3-on-3 OT, shootouts and endless playoff OT all fall out of that.
//
// Calibration: TUNING was fitted by simulating full seasons on ratings built
// from real 2024-26 stats (src/lib/sim/ratings.js). Result over 3 seasons:
// 3.01 goals and 28.5 shots per team-game, .894 save %, 20.5% power play on
// ~3 chances a game, team points spanning ~45-125, forwards leading scoring. The spreads are large
// (60) on purpose: real ratings run 58-96, and at the original 16 a p10 vs
// p90 goalie meant 2.5x the goals against — real save % spread is ~1.35x.
// If you change how ratings are derived, re-run a season and re-check those
// numbers before trusting the sim.
//
// Re-checked after special-teams units were added (5 seasons, all AI clubs):
// 3.02 goals, 28.5 shots, .897 save %, 20.7% power play on 2.96 chances.
//
// Re-tuned 2026-09-26 after goalies were re-rated from save % and elite
// skaters were given room above 96 (see ratings.js). 10 seasons against real
// 2025-26: 3.07 goals (3.08), 28.7 shots (27.8), .896 save % (.896), 21.1% PP
// (21.1), team points 61-119 with SD 13.2 (58-121, 13.2), top scorer 122
// (138), 6.5 hundred-point players (8), save % range .878-.914 (.870-.921).
// Still off: games reaching overtime, about 20% against a real 24.8%.
//
// Re-tuned 2026-09-27 when players got attributes (ratings.js rateSkaters) and
// the engine started using them. 10 seasons against real 2025-26: 3.05 goals
// (3.08), 27.9 shots (27.8), .893 save % (.896), 20.8% PP (21.1), team points
// 57-121 with SD 13.4 (58-121, 13.2), top scorer 128 (138), 8.7 hundred-point
// players (8), 14.2 forty-goal scorers (15), top-10 scorers 1.70 assists per
// goal (1.75), defencemen 15.3% of goals (14.9%).
//
// Re-tuned 2026-09-30 when line identities and chemistry started counting at
// 5-on-5 (unitProfile). They add scoring on net (scoring lines get the most
// ice time), so shotRate 0.08 -> 0.0786, goalBase 0.09 -> 0.0886, penaltyRate
// 0.0105 -> 0.0102 (energy lines draw penalties) and ppGoalMult 1.52 -> 1.54
// hold the league where it was. On the current real-roster league, effects
// off at the old constants vs on at the new (5 and 12 seasons): 2.97 / 2.99
// goals, 26.6 / 26.7 shots, .888 / .888 save %, 20.8 / 20.2% PP on 3.16 /
// 3.19 chances, team points SD 12.7 / 13.3.
//
// Re-checked 2026-10-04 when power-play and penalty-kill strategies arrived
// (PP_SYSTEMS, PK_SYSTEMS; AI clubs pick what suits their first unit). Each
// strategy is about break-even at a league-average fit, but every club picks
// its best, which lifted PP% half a point; ppGoalMult 1.54 -> 1.51 puts it
// back. 20 seasons each, strategies off vs on: 2.98 / 3.00 goals, 26.7 /
// 26.7 shots, .888 / .888 save %, 20.0 / 20.15% PP on 3.2 chances, team
// points SD 13.5 / 14.2.
// ---------------------------------------------------------------------------

import { DIVISIONS } from '@/lib/teams';
import { dayDate } from './calendar.js';

export const TUNING = {
  shotRate: 0.0786, // shots per team per 10s tick at even strength and even ratings
  shotSpread: 60, // how strongly OFF-vs-DEF moves the shot rate (bigger = weaker)
  goalBase: 0.0886, // goal probability for a shooter rated equal to the goalie
  goalSpread: 60,
  // Shooter and assist choice now read the shooting and playmaking attributes.
  // Wide shot spread + tight assist spread is what makes stars assist-heavy the
  // way real ones are: top-10 scorers get 1.70 assists per goal (real 1.75) and
  // there are 14 forty-goal scorers (real 15).
  shooterSpread: 30, // who takes the shot: weight exp(sht / shooterSpread)
  assistSpread: 6, // who gets the assists: weight exp(ply / assistSpread)
  penaltyRate: 0.0102,
  // Rating scale 2 (useScale) lifts the bottom of every lineup, and with it
  // shot volume: this brings a scale-2 league back to about 55 shots and 6
  // goals a game.
  scale2Shot: 0.95,
  // Scale 2 also narrows the gap between a star and an ordinary player, so the
  // shooter and assist picks are sharpened to give stars their old share.
  scale2Spread: 0.8,
  // Raised from 1.85 / 1.45 when special-teams units arrived: penalty kills
  // staffed by each club's best defenders kill better than the old "third line
  // kills" rule, which dropped league PP% from 20.7 to 18.9. These restore it.
  ppShotMult: 1.95,
  pkShotMult: 0.35,
  ppGoalMult: 1.51,
  extraAttackerMult: 1.45,
  ot3ShotMult: 2,
  ot3GoalMult: 1.15,
  emptyNetGoal: 0.6,
  // Attributes (see ATTR_KEYS). skateWeight: share of a unit's attacking
  // strength that comes from skating rather than OFF. faceoffSpread: how much
  // the better centre on the ice tilts possession; a 20-point faceoff edge
  // (about 60% against 50%) is worth roughly +4% shots.
  skateWeight: 0.2,
  faceoffSpread: 500,
  // Who takes the penalty: weight exp(phy / penaltySpread) among those on ice.
  penaltySpread: 25,
  // Scales every line identity and chemistry effect (unitProfile); 0 turns
  // them off, which is how their calibration was checked.
  unitWeight: 1,
  // Scales the power-play and penalty-kill strategies; 0 turns them off.
  stWeight: 1,
  // Hits and blocked shots are recorded only; nothing in the game reads them,
  // so goals and shots stay exactly as calibrated. hitRate: hits per team per
  // tick for an average lineup (about 22 a game, the 2020s NHL), more for a
  // physical one (hitTeamSpread). hitSpread: who throws it, by phy, which is
  // built mostly from real hits per 60. blockPerShot: blocked attempts per shot
  // on goal (real 0.53, 2022-26); a D is blockD times as likely as a forward to
  // be in the lane, then weight exp(def / blockSpread).
  hitRate: 0.067,
  hitTeamSpread: 10,
  hitSpread: 12,
  blockPerShot: 0.53,
  blockD: 2.6,
  blockSpread: 18,
};

export const FW = [0.36, 0.3, 0.22, 0.12]; // forward line ice-time shares
export const DW = [0.42, 0.34, 0.24]; // defence pair shares

// Special teams. Each club has two power-play units of five and two
// penalty-kill units of four. Units are position-free, so a power play can
// run four forwards and one defenceman the way most NHL PP1s do. The first
// unit gets the larger share of the time, as it does in real deployment.
export const PP_SIZE = 5;
export const PK_SIZE = 4;
export const PPW = [0.62, 0.38]; // share of power-play time per unit
export const PKW = [0.55, 0.45]; // share of penalty-kill time per unit
const HOMEPAT = [1, 1, 0, 0, 1, 0, 1]; // 2-2-1-1-1, 1 = higher seed hosts
export const ROUND_NAMES = ['First round', 'Second round', 'Conference final', 'Cup final'];
const INFRACTIONS = ['tripping', 'hooking', 'slashing', 'holding', 'interference', 'roughing', 'high-sticking', 'cross-checking', 'delay of game', 'boarding'];

const R = Math.random;
const rnd = (a, b) => a + R() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------
// Player attributes
// ---------------------------------------------------------------------------
// Skaters carry seven attributes on the same scale as OFF/DEF (58-96, with room
// above 96 for true outliers): sht shooting, ply playmaking, skt skating, dfn
// defence, iq hockey sense, phy physical, fo faceoffs. Built from real stats in
// ratings.js.
//
// Each has a job in the engine:
//   sht  who takes the shot and whether it beats the goalie
//   ply  who collects the assists
//   skt  part of a unit's shot generation, alongside OFF
//   dfn  the team's defence in shot suppression (it is DEF)
//   fo   a small possession edge for the better centre on the ice
//   iq   two-way hockey sense: reading the play at both ends. Counts in the
//        overall and drives the "smart" systems (the 1-2-2 and 1-3-1
//        forechecks, zone coverage). A late bloomer: it grows into the late
//        20s and holds while skating fades.
//   phy  who takes penalties. Deliberately NOT a success factor: the
//        league-evolution study found hits correlate negatively with scoring
//        for both positions, because they mark players without the puck.
//
// Saves from before attributes existed have none, so every accessor falls back
// to the rating that used to do the job, and those careers play as before.
// Rating scale. 1: the original linear percentile scale (58-96); 2: the bell
// curve around 80 (ratings.js). A league carries its scale (`lg.scale`, 1 for
// careers begun before scale 2) and `useScale` makes it current, so tiers,
// pedigree and tuning read the right numbers. A module-level binding, like
// dayHook, because lg must stay JSON; every entry point (newLeague,
// gm.ensureFrontOffice, assembleLeague) sets it.
export let SCALE = 1;
export function useScale(lg) { SCALE = lg?.scale === 2 ? 2 : 1; return SCALE; }

export const ATTR_KEYS = ['sht', 'ply', 'skt', 'dfn', 'iq', 'phy', 'fo'];
export const ATTR_LABELS = { sht: 'Shooting', ply: 'Playmaking', skt: 'Skating', dfn: 'Defence', iq: 'Hockey sense', phy: 'Physical', fo: 'Faceoffs' };
export const shtOf = (p) => p.at?.sht ?? p.off;
export const plyOf = (p) => p.at?.ply ?? p.off;
export const sktOf = (p) => p.at?.skt ?? p.off;
export const foOf = (p) => p.at?.fo ?? 77;
export const phyOf = (p) => p.at?.phy ?? 77;
export const iqOf = (p) => p.at?.iq ?? Math.round(((p.at?.dfn ?? p.def ?? 70) + (p.at?.ply ?? p.off ?? 70)) / 2);

// Hockey sense for a player rated before it existed (saves, cached league
// data, generated players): his defence and playmaking, nudged by age since
// sense grows with experience.
export function estimateIq(p) {
  const age = p.age ?? 26;
  const ageAdj = clamp((age - 25) * 0.8, -4, 4);
  // Minus 4: real hockey sense (ratings.js) runs about that much below the
  // defence/playmaking blend at the median.
  return Math.round(clamp(0.45 * (p.at?.dfn ?? p.def ?? 70) + 0.45 * (p.at?.ply ?? p.off ?? 70) + 0.1 * (p.at?.skt ?? 70) + ageAdj - 4, 45, 97));
}
// Give every skater hockey sense and recompute overalls with it. Returns
// whether anything changed. Idempotent (lg.iqv).
export function ensureHockeySense(lg) {
  if (lg.iqv === 1) return false;
  for (const p of Object.values(lg.players)) {
    if (p.pos === 'G' || !p.at) continue;
    if (p.at.iq == null) p.at.iq = estimateIq(p);
    p.ovr = playerOvr(p);
  }
  lg.iqv = 1;
  return true;
}

// What an overall means by position: a centre is judged on faceoffs too, a
// defenceman mostly on defence. Weights sum to 1 per position.
const OVR_WEIGHTS = {
  C: { sht: 0.26, ply: 0.27, skt: 0.13, dfn: 0.15, iq: 0.09, phy: 0.03, fo: 0.07 },
  W: { sht: 0.35, ply: 0.25, skt: 0.14, dfn: 0.12, iq: 0.09, phy: 0.05, fo: 0 },
  D: { sht: 0.09, ply: 0.22, skt: 0.13, dfn: 0.39, iq: 0.1, phy: 0.07, fo: 0 },
};
// Goalies have one real measure (save %), rated 69-89 by ratings.js. Shown on
// the same 58-96 feel as skaters so a great goalie doesn't read as mediocre
// next to a forward. Display only; the engine keeps using gk.
const goalieOvr = (gk) => Math.round(clamp(58 + ((gk - 69) * 38) / 20, 45, 99));

export function playerOvr(p) {
  if (p.pos === 'G') return goalieOvr(p.gk);
  if (!p.at) return Math.round(clamp(p.pos === 'D' ? p.off * 0.4 + p.def * 0.6 : p.off * 0.7 + p.def * 0.3, 40, 99));
  const w = OVR_WEIGHTS[p.pos === 'D' ? 'D' : p.pos === 'C' ? 'C' : 'W'];
  let v = 0;
  for (const k of ATTR_KEYS) v += (w[k] ?? 0) * (k === 'iq' && p.at.iq == null ? estimateIq(p) : p.at[k]);
  return Math.round(clamp(v, 40, 99));
}
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
export const opp = (s) => (s === 'h' ? 'a' : 'h');
export const ord = (n) => ['1st', '2nd', '3rd'][n - 1] || `${n}th`;

function wpick(items, wf) {
  let tot = 0;
  const ws = items.map((i) => { const w = wf(i); tot += w; return w; });
  let r = R() * tot;
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}
function widx(ws) {
  let r = R();
  for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return i; }
  return ws.length - 1;
}

export const shortName = (p) => {
  const [first, ...rest] = p.n.split(' ');
  return rest.length ? `${first[0]}. ${rest.join(' ')}` : p.n;
};
export const lastName = (p) => p.n.split(' ').slice(1).join(' ') || p.n;

const blankSk = () => ({ gp: 0, g: 0, a: 0, sog: 0, pim: 0, hit: 0, blk: 0 });
const blankG = () => ({ gp: 0, w: 0, l: 0, otl: 0, sa: 0, ga: 0, so: 0 });
// ppg/ppo: power-play goals and chances. pkga/pkt: power-play goals allowed
// and times shorthanded. Saves from before these existed read them as 0.
const blankRec = () => ({ w: 0, l: 0, otl: 0, gf: 0, ga: 0, row: 0, strk: '', ppg: 0, ppo: 0, pkga: 0, pkt: 0 });

// ---------------------------------------------------------------------------
// League creation from /api/sim/league
// ---------------------------------------------------------------------------

export function newLeague(data) {
  const lg = {
    v: 2,
    // `roster`: the saved roster it came from ({ id, label, createdAt }), if any.
    source: { seasonId: data.seasonId, ratingSeasons: data.ratingSeasons, builtAt: data.builtAt, roster: data.roster ?? null },
    season: Number(String(data.rosterSeasonId ?? data.seasonId + 10001).slice(0, 4)),
    user: null, day: 0, phase: 'regular',
    teams: {}, players: {}, rec: {}, games: [], nDays: 0, po: null, history: [], lastUser: null,
    scale: data.scale === 2 ? 2 : 1,
    shv: 1, // players carry handedness (mergeHandedness)
  };
  useScale(lg);
  const bySlug = new Map(data.teams.map((t) => [t.slug, t]));
  for (const div of DIVISIONS) {
    for (const t of div.teams) {
      const team = { ab: t.slug, name: t.name, conf: div.conference, div: div.name, accent: t.accent, tactic: 'balanced', starter: 0, fwd: [], def: [], g: [], res: [] };
      lg.teams[t.slug] = team;
      lg.rec[t.slug] = blankRec();
      for (const p of bySlug.get(t.slug)?.players ?? []) {
        const id = String(p.id);
        if (lg.players[id]) continue; // listed on two camp rosters; first club keeps him
        lg.players[id] = { ...p, id, t: t.slug, s: p.pos === 'G' ? blankG() : blankSk(), ps: p.pos === 'G' ? blankG() : blankSk() };
        team.res.push(id);
      }
      autoLines(lg, t.slug);
    }
  }
  buildSchedule(lg);
  // Real AHL rosters from the league route (assembleAhl.js), placed on each
  // club's affiliate by gm.js (seedAffiliates), which then drops this.
  if (data.ahl?.teams) lg.ahlSeed = data.ahl.teams;
  return lg;
}

const fwdScore = (p) => p.off * 0.7 + p.def * 0.3;
const defScore = (p) => p.def * 0.65 + p.off * 0.35;

// Dress the best 12 F / 6 D / 2 G; everyone else is a reserve. A short club
// (camp cuts, injuries) borrows skaters from the other group rather than
// leaving a hole the engine can't fill.
// Forward lines are stored in threes, LW-C-RW: slot i plays FWD_SLOTS[i % 3].
export const FWD_SLOTS = ['L', 'C', 'R'];
export const slotPos = (i) => FWD_SLOTS[i % 3];
// How well a forward suits a slot: 2 natural, 1 a centre on the wing (they
// move over easily), 0 anything else (a winger at centre, or the off wing).
export const slotFit = (p, pos) => (!p ? 0 : p.pos === pos ? 2 : pos !== 'C' && p.pos === 'C' ? 1 : 0);

// Arrange forwards into LW-C-RW lines. Centres go down the middle, best
// first; short of natural centres, whoever is best on the draw takes the
// middle. The rest pair up on the wings by quality, each line looking a
// couple of places down the list for someone on the other side before it
// settles for an off wing.
export function arrangeForwards(P, ids) {
  const score = (id) => fwdScore(P[id]);
  const pool = ids.filter((id) => P[id]).sort((a, b) => score(b) - score(a));
  const nLines = Math.min(4, Math.ceil(pool.length / 3));
  const cs = pool.filter((id) => P[id].pos === 'C').slice(0, nLines);
  const others = pool.filter((id) => !cs.includes(id));
  const draw = (id) => (P[id].at?.fo ?? 50) + score(id) * 0.5;
  while (cs.length < nLines && others.length) {
    others.sort((a, b) => draw(b) - draw(a));
    cs.push(others.shift());
  }
  cs.sort((a, b) => score(b) - score(a));
  const wings = pool.filter((id) => !cs.includes(id));
  const out = [];
  for (let l = 0; l < nLines; l++) {
    const first = wings.shift();
    let lw, rw;
    if (first == null) lw = rw = null;
    else {
      // The side the best winger left wants, then the partner for the other.
      const side = slotFit(P[first], 'R') > slotFit(P[first], 'L') ? 'R' : 'L';
      const other = side === 'L' ? 'R' : 'L';
      const look = wings.slice(0, 3);
      const mate = look.find((id) => slotFit(P[id], other) === 2) ?? look.find((id) => slotFit(P[id], other) === 1) ?? wings[0] ?? null;
      if (mate != null) wings.splice(wings.indexOf(mate), 1);
      [lw, rw] = side === 'L' ? [first, mate] : [mate, first];
    }
    out.push(lw ?? null, cs[l] ?? null, rw ?? null);
  }
  return out;
}

// Pair the top six D by quality, each on his forehand side: a left shot on
// the left, a right shot on the right. Short of right shots, a pair may trade
// partners with the next pair if the two are close in quality.
function sidePairs(P, ids) {
  const out = ids.slice();
  const hand = (id) => handOf(P[id]);
  for (let i = 0; i + 1 < out.length; i += 2) {
    if (hand(out[i]) === hand(out[i + 1])) {
      // Look one pair down for a partner of the other hand, within 3 points.
      const want = hand(out[i]) === 'L' ? 'R' : 'L';
      for (const j of [i + 2, i + 3]) {
        if (j >= out.length || hand(out[j]) !== want) continue;
        if (Math.abs(defScore(P[out[j]]) - defScore(P[out[i + 1]])) > 3) continue;
        [out[i + 1], out[j]] = [out[j], out[i + 1]];
        break;
      }
    }
    if (hand(out[i]) === 'R' && hand(out[i + 1]) === 'L') [out[i], out[i + 1]] = [out[i + 1], out[i]];
  }
  return out;
}

export function autoLines(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const all = [...t.fwd, ...t.def, ...t.g, ...t.res].filter((id) => P[id]);
  const byPos = (f) => all.filter((id) => f(P[id].pos));
  const F = byPos((p) => p !== 'D' && p !== 'G').sort((x, y) => fwdScore(P[y]) - fwdScore(P[x]));
  const D = byPos((p) => p === 'D').sort((x, y) => defScore(P[y]) - defScore(P[x]));
  const G = byPos((p) => p === 'G').sort((x, y) => P[y].gk - P[x].gk);
  // The twelve best forwards, but with four natural centres if the club has
  // them close enough in quality: a centre within 8 points dresses ahead of
  // the weakest winger.
  const top = F.slice(0, 12);
  const extraC = F.slice(12).filter((id) => P[id].pos === 'C');
  while (top.filter((id) => P[id].pos === 'C').length < 4 && extraC.length) {
    const wingers = top.filter((id) => P[id].pos !== 'C');
    const weakest = wingers[wingers.length - 1];
    const c = extraC[0];
    if (weakest == null || fwdScore(P[c]) < fwdScore(P[weakest]) - 8) break;
    top.splice(top.indexOf(weakest), 1, c);
    extraC.shift();
  }
  t.fwd = arrangeForwards(P, top).filter((id) => id != null);
  t.def = sidePairs(P, D.slice(0, 6));
  const spareD = D.slice(6);
  const spareF = F.filter((id) => !top.includes(id));
  while (t.fwd.length < 12 && spareD.length) t.fwd.push(spareD.shift());
  while (t.def.length < 6 && spareF.length) t.def.push(spareF.shift());
  t.g = G.slice(0, 2);
  t.res = [...spareF, ...spareD, ...G.slice(2)];
  t.starter = 0;
  syncSpecialTeams(lg, ab);
}

const ppScore = (p) => p.off;
const pkScore = (p) => p.def;

// Best available by score, from a pool of ids, skipping any already used.
function takeBest(P, pool, used, n, score) {
  const out = [];
  for (const id of [...pool].sort((x, y) => score(P[y]) - score(P[x]))) {
    if (out.length >= n) break;
    if (!used.has(id)) { out.push(id); used.add(id); }
  }
  return out;
}

// Build the special-teams units from scratch.
//   PP1: the four best attacking forwards and the best attacking defenceman
//   PP2: the next three forwards and next two defencemen
//   PK:  two forwards and two defencemen each, by defence
// A short club falls back to whoever is dressed rather than leaving a hole.
export function autoSpecialTeams(lg, ab, which = 'both') {
  const t = lg.teams[ab];
  const P = lg.players;
  const dressed = [...t.fwd, ...t.def];
  const F = dressed.filter((id) => P[id].pos !== 'D');
  const D = dressed.filter((id) => P[id].pos === 'D');
  const unit = (used, nF, nD, score, size) => {
    const u = [...takeBest(P, F, used, nF, score), ...takeBest(P, D, used, nD, score)];
    return u.concat(takeBest(P, dressed, used, size - u.length, score));
  };
  if (which !== 'pk') {
    const used = new Set();
    t.pp = [unit(used, 4, 1, ppScore, PP_SIZE), unit(used, 3, 2, ppScore, PP_SIZE)];
  }
  if (which !== 'pp') {
    const used = new Set();
    t.pk = [unit(used, 2, 2, pkScore, PK_SIZE), unit(used, 2, 2, pkScore, PK_SIZE)];
  }
}

// Keep the units valid after roster changes: create them if a save predates
// special teams, drop anyone no longer dressed or listed twice, and refill the
// gaps with the best available player. A deliberate choice the user made
// survives untouched as long as that player is still dressed.
export function syncSpecialTeams(lg, ab) {
  const t = lg.teams[ab];
  if (!Array.isArray(t.pp) || !Array.isArray(t.pk)) autoSpecialTeams(lg, ab);
  const P = lg.players;
  const dressed = new Set([...t.fwd, ...t.def]);
  const isD = (id) => P[id]?.pos === 'D';
  const fix = (units, size, score) => {
    const used = new Set();
    const kept = units.map((u) => (u || []).filter((id) => dressed.has(id) && !used.has(id) && used.add(id)));
    return kept.map((u, i) => {
      // Replace like with like: a defenceman who drops out is replaced by the
      // best available defenceman, so sending a unit's only D to the press box
      // doesn't silently leave it with nobody on the point.
      const lost = (units[i] || []).filter((id) => !u.includes(id));
      const out = [...u];
      for (const id of lost) {
        if (out.length >= size) break;
        const pool = [...dressed].filter((x) => isD(x) === isD(id));
        out.push(...takeBest(P, pool, used, 1, score));
      }
      return out.concat(takeBest(P, [...dressed], used, size - out.length, score)).slice(0, size);
    });
  };
  t.pp = fix(t.pp.slice(0, 2).concat([[], []]).slice(0, 2), PP_SIZE, ppScore);
  t.pk = fix(t.pk.slice(0, 2).concat([[], []]).slice(0, 2), PK_SIZE, pkScore);
}

export function lineupProblem(lg, ab) {
  const t = lg.teams[ab];
  const n = (ids) => ids.filter((id) => lg.players[id]).length;
  if (n(t.fwd) < 12 || n(t.def) < 6) return `${t.name} can't dress 18 skaters.`;
  if (n(t.g) < 1) return `${t.name} has no goalie.`;
  return null;
}

// 82 games: 26 in-division (4 vs five rivals, 3 vs two), 3 vs each of the 8
// other-division conference teams, 2 vs each of the 16 in the other conference.
// The two 3-game rivals come from removing two disjoint perfect matchings.
export function buildSchedule(lg) {
  const abs = Object.keys(lg.teams);
  const games = [];
  const skip = new Set();
  const key = (x, y) => (x < y ? x + y : y + x);
  for (const div of DIVISIONS) {
    const m = div.teams.map((t) => t.slug);
    [[0, 1], [2, 3], [4, 5], [6, 7], [1, 2], [3, 4], [5, 6], [7, 0]].forEach(([i, j]) => skip.add(key(m[i], m[j])));
  }
  for (let i = 0; i < abs.length; i++) {
    for (let j = i + 1; j < abs.length; j++) {
      const A = lg.teams[abs[i]], B = lg.teams[abs[j]];
      const n = A.div === B.div ? 4 - (skip.has(key(A.ab, B.ab)) ? 1 : 0) : A.conf === B.conf ? 3 : 2;
      const flip = R() < 0.5;
      for (let q = 0; q < n; q++) {
        const aHome = (q % 2 === 0) !== flip;
        games.push({ d: -1, h: aHome ? A.ab : B.ab, a: aHome ? B.ab : A.ab, p: 0 });
      }
    }
  }
  // Pack into days, prioritising teams with the most games left so the
  // schedule doesn't end with a long tail of one-game days.
  let rem = games.slice();
  let d = 0;
  const left = Object.fromEntries(abs.map((a) => [a, 0]));
  rem.forEach((g) => { left[g.h]++; left[g.a]++; });
  while (rem.length) {
    const busy = new Set();
    const next = [];
    const pr = new Map(rem.map((g) => [g, left[g.h] + left[g.a] + R() * 30]));
    rem.sort((x, y) => pr.get(y) - pr.get(x));
    for (const g of rem) {
      if (!busy.has(g.h) && !busy.has(g.a) && R() < 0.62) {
        g.d = d; busy.add(g.h); busy.add(g.a); left[g.h]--; left[g.a]--;
      } else next.push(g);
    }
    rem = next;
    d++;
  }
  games.sort((x, y) => x.d - y.d);
  lg.games = games;
  lg.nDays = d;
}

// Games for a day, by index into lg.games. Derived, so it's rebuilt rather
// than persisted; cached on a WeakMap keyed by the games array.
const dayIndexCache = new WeakMap();
function dayIndex(lg) {
  let idx = dayIndexCache.get(lg.games);
  if (!idx) {
    idx = [];
    lg.games.forEach((g, i) => (idx[g.d] || (idx[g.d] = [])).push(i));
    dayIndexCache.set(lg.games, idx);
  }
  return idx;
}
export const gamesOnDay = (lg, d) => (dayIndex(lg)[d] || []).map((i) => lg.games[i]);

// ---------------------------------------------------------------------------
// Ratings and standings
// ---------------------------------------------------------------------------

export function teamRatings(lg, ab) {
  const t = lg.teams[ab];
  const P = lg.players;
  const f = t.fwd.map((id) => P[id]).filter(Boolean); // skip stale ids
  const d = t.def.map((id) => P[id]).filter(Boolean); // skip stale ids
  let oF = 0, dF = 0, oD = 0, dD = 0;
  for (let l = 0; l < 4; l++) {
    const ln = f.slice(l * 3, l * 3 + 3);
    if (ln.length) { oF += FW[l] * avg(ln.map((p) => p.off)); dF += FW[l] * avg(ln.map((p) => p.def)); }
  }
  for (let l = 0; l < 3; l++) {
    const ln = d.slice(l * 2, l * 2 + 2);
    if (ln.length) { oD += DW[l] * avg(ln.map((p) => p.off)); dD += DW[l] * avg(ln.map((p) => p.def)); }
  }
  const off = oF * 0.82 + oD * 0.18;
  const def = dF * 0.42 + dD * 0.58;
  const g = P[t.g[t.starter || 0]]?.gk ?? 50;
  return { off: Math.round(off), def: Math.round(def), g: Math.round(g), ovr: Math.round(off * 0.37 + def * 0.33 + g * 0.3) };
}

export const pts = (r) => r.w * 2 + r.otl;
export const gpOf = (r) => r.w + r.l + r.otl;
export function sortTeams(lg, list) {
  return list.slice().sort((x, y) => {
    const a = lg.rec[x], b = lg.rec[y];
    return pts(b) - pts(a) || gpOf(a) - gpOf(b) || b.row - a.row || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || x.localeCompare(y);
  });
}
export const teamsWhere = (lg, f) => Object.keys(lg.teams).filter((a) => f(lg.teams[a]));
export const recStr = (lg, ab) => { const r = lg.rec[ab]; return `${r.w}-${r.l}-${r.otl}`; };

// ---------------------------------------------------------------------------
// Line identities and chemistry
// ---------------------------------------------------------------------------
// Who plays with whom changes how a unit plays, not just how much each player
// skates. Every forward line and defence pair gets a profile: an identity
// (what the line is built to do) and chemistry notes (how its pieces fit),
// each with an effect. Effects are fractions, applied at 5-on-5 only:
//   shots  own shot rate          allow  the other side's shot rate
//   q      own goal chance         qa     the other side's goal chance
//   pim    own penalty rate        draw   the other side's penalty rate
// Every identity trades something away, so building lines is a choice of
// style rather than a free bonus. Styles are measured against the league:
// each attribute as a z-score among dressed forwards (or defencemen).

const STYLE_ATTRS = ['sht', 'ply', 'skt', 'dfn', 'iq', 'phy'];
const styleAttr = (p, k) => (k === 'sht' ? shtOf(p) : k === 'ply' ? plyOf(p) : k === 'skt' ? sktOf(p) : k === 'iq' ? iqOf(p) : k === 'phy' ? phyOf(p) : p.at?.dfn ?? p.def);

// Handedness. Real players carry `sh` from the roster feed; anyone without it
// (generated before it existed, older saves) gets a fixed hand from his id,
// about 63% left, the NHL's split.
function idHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
export const handLabel = (p) => `${p?.pos === 'G' ? 'Catches' : 'Shoots'} ${handOf(p)}`;
export const handOf = (p) => (p?.sh === 'L' || p?.sh === 'R' ? p.sh : idHash(String(p?.id ?? '')) % 100 < 63 ? 'L' : 'R');

// Saves from before handedness: copy each real player's hand from a fresh
// league build (the /api/sim/league body). Generated players keep handOf's
// fallback. Once per save (lg.shv).
export function mergeHandedness(lg, data) {
  const hands = new Map();
  for (const t of data?.teams ?? []) for (const p of t.players ?? []) if (p.sh) hands.set(String(p.id), p.sh);
  for (const p of Object.values(lg.players)) if (!p.sh && hands.has(p.id)) p.sh = hands.get(p.id);
  lg.shv = 1;
}

// League means and spreads, per attribute, for dressed forwards and
// defencemen. Memoised per sim day (outside lg, which must stay JSON).
let normMemo = { lg: null, key: null, v: null };
export function styleNorms(lg) {
  const key = `${lg.season}:${lg.phase}:${lg.day}:${lg.po?.round ?? 0}`;
  if (normMemo.lg === lg && normMemo.key === key) return normMemo.v;
  const groups = { F: [], D: [] };
  for (const t of Object.values(lg.teams)) {
    for (const id of t.fwd) { const p = lg.players[id]; if (p && p.pos !== 'D' && p.pos !== 'G') groups.F.push(p); }
    for (const id of t.def) { const p = lg.players[id]; if (p && p.pos === 'D') groups.D.push(p); }
  }
  const v = {};
  for (const [grp, ps] of Object.entries(groups)) {
    v[grp] = {};
    for (const k of STYLE_ATTRS) {
      const xs = ps.map((p) => styleAttr(p, k));
      const m = xs.length ? avg(xs) : 80;
      const sd = xs.length > 1 ? Math.sqrt(avg(xs.map((x) => (x - m) ** 2))) : 5;
      v[grp][k] = [m, Math.max(sd, 1)];
    }
  }
  normMemo = { lg, key, v };
  return v;
}
const zOf = (N, p) => Object.fromEntries(STYLE_ATTRS.map((k) => [k, (styleAttr(p, k) - N[k][0]) / N[k][1]]));

// What each identity does at full strength. A line that only just fits one
// gets part of it (`str`, 0.4-1).
export const LINE_IDENTITIES = {
  scoring: {
    name: 'Scoring line', needs: 'Shooting and playmaking',
    blurb: 'Built to score: more shots and better ones, but it gives some back the other way.',
    eff: { shots: 0.08, q: 0.04, allow: 0.06 },
  },
  shutdown: {
    name: 'Shutdown line', needs: 'Defence and hockey sense',
    blurb: 'Smothers whoever it faces. Few shots against, and few chances of its own.',
    eff: { shots: -0.06, allow: -0.1, qa: -0.03 },
  },
  rush: {
    name: 'Rush line', needs: 'Skating',
    blurb: 'Beats teams through the neutral zone for odd-man rushes and quality chances. A 1-3-1 trap halves that.',
    eff: { shots: 0.02, q: 0.06, allow: 0.04 },
  },
  energy: {
    name: 'Energy line', needs: 'Physical play',
    blurb: 'Hits, forechecks and wins the wall. Draws penalties, takes a few, and keeps it simple at both ends.',
    eff: { shots: -0.02, allow: -0.03, draw: 0.25, pim: 0.1 },
  },
  twoway: {
    name: 'Two-way line', needs: 'Above average at both ends',
    blurb: 'Good at both ends with no weakness to attack.',
    eff: { shots: 0.03, allow: -0.03 },
  },
};
export const PAIR_IDENTITIES = {
  balanced: { name: 'Puck mover + shutdown', blurb: 'One carries the puck out, the other stays home. The classic pairing.', eff: { shots: 0.03, allow: -0.03 } },
  shutdown: { name: 'Shutdown pair', blurb: 'Two stay-at-home defenders: hard to score on, little offence.', eff: { shots: -0.04, allow: -0.07 } },
  offensive: { name: 'Offensive pair', blurb: 'Both join the rush. More offence, and more chances against.', eff: { shots: 0.06, allow: 0.05 } },
};

// A forward line's style on four axes (league z-scores): offence, defence,
// speed, physicality. The identity is the axis that stands out; a line good
// at both ends is two-way; a line with nothing standing out has none.
function forwardIdentity(zs) {
  const m = (k) => avg(zs.map((z) => z[k]));
  const ax = { scoring: (m('sht') + m('ply')) / 2, shutdown: (m('dfn') + m('iq')) / 2, rush: m('skt'), energy: m('phy') };
  if (ax.scoring > 0.25 && ax.shutdown > 0.25 && Math.abs(ax.scoring - ax.shutdown) < 0.4) {
    return { key: 'twoway', str: clamp(Math.min(ax.scoring, ax.shutdown) / 0.8, 0.4, 1) };
  }
  let best = null;
  for (const [k, v] of Object.entries(ax)) {
    const others = Object.entries(ax).filter(([j]) => j !== k).map(([, x]) => x);
    const margin = v - avg(others);
    if (v < 0.15 || margin < 0.3) continue;
    if (k === 'energy' && ax.scoring > 0.2) continue; // a physical line that scores is a scoring line
    if (!best || margin > best.margin) best = { key: k, margin };
  }
  return best ? { key: best.key, str: clamp(0.4 + (best.margin - 0.3) / 0.9, 0.4, 1) } : null;
}

function forwardNotes(ps, zs) {
  const notes = [];
  // Out of position: a winger at centre, a winger on the other wing, a
  // defenceman up front. (A centre on the wing is normal.)
  let offWing = 0, atC = 0, dUp = 0;
  ps.forEach((p, k) => {
    if (!p) return;
    if (p.pos === 'D') dUp++;
    else if (slotFit(p, FWD_SLOTS[k]) === 0) { if (k === 1) atC++; else offWing++; }
  });
  if (atC) notes.push({ text: 'Winger at centre', kind: 'warn', why: 'Loses draws and the middle of the ice', eff: { shots: -0.03, allow: 0.02 } });
  if (offWing) notes.push({ text: offWing > 1 ? 'Both wingers off wing' : 'Off wing', kind: 'warn', why: 'Receiving passes on the backhand, shooting from the wrong side', eff: { shots: -0.02 * offWing, q: -0.015 * offWing } });
  if (dUp) notes.push({ text: 'Defenceman at forward', kind: 'warn', why: 'Out of his depth in the offensive zone', eff: { shots: -0.04 * dUp } });
  const live = zs.filter(Boolean);
  if (live.length < 3) return notes;
  const maker = live.findIndex((z) => z.ply >= 0.7);
  const finisher = live.findIndex((z, i) => i !== maker && z.sht >= 0.7);
  if (maker >= 0 && finisher >= 0) notes.push({ text: 'Playmaker + finisher', kind: 'good', why: 'Someone to make the pass and someone to bury it', eff: { q: 0.04 } });
  else if (live.every((z) => z.sht < -0.2)) notes.push({ text: 'No finisher', kind: 'warn', why: 'Nobody who can reliably beat a goalie', eff: { q: -0.04 } });
  if (live.every((z) => z.ply < -0.2)) notes.push({ text: 'No playmaker', kind: 'warn', why: 'Nobody to carry the puck in or find the open man', eff: { shots: -0.03 } });
  return notes;
}

function pairNotes(ps, zs) {
  const notes = [];
  const [ld, rd] = ps;
  if (ld && rd && ld.pos === 'D' && rd.pos === 'D') {
    const hl = handOf(ld), hr = handOf(rd);
    if (hl === 'L' && hr === 'R') notes.push({ text: 'Left and right shot', kind: 'good', why: 'Both on their forehand for breakout passes', eff: { allow: -0.01 } });
    else if (hl === 'R' && hr === 'L') notes.push({ text: 'Both on their off side', kind: 'warn', why: 'Every breakout pass is on the backhand', eff: { shots: -0.03, allow: 0.04 } });
    else notes.push({ text: hl === 'L' ? 'Two left shots' : 'Two right shots', kind: 'warn', why: 'One of them plays his off side', eff: { shots: -0.02, allow: 0.02 } });
  }
  const fwdAtD = ps.filter((p) => p && p.pos !== 'D').length;
  if (fwdAtD) notes.push({ text: 'Forward on defence', kind: 'warn', why: 'Out of position in his own end', eff: { allow: 0.05 * fwdAtD } });
  const live = zs.filter(Boolean);
  if (live.length === 2 && live.every((z) => z.dfn < -0.3)) notes.push({ text: 'Leaky in their own end', kind: 'warn', why: 'Neither defends well', eff: { allow: 0.05 } });
  return notes;
}
function pairIdentity(zs) {
  if (zs.length < 2 || zs.some((z) => !z)) return null;
  const mover = (z) => z.ply >= 0.4 || z.skt >= 0.6;
  const shut = (z) => z.dfn >= 0.4;
  const [a, b] = zs;
  if ((mover(a) && shut(b)) || (mover(b) && shut(a))) return { key: 'balanced', str: 1 };
  if (shut(a) && shut(b)) return { key: 'shutdown', str: 1 };
  if (mover(a) && mover(b) && !shut(a) && !shut(b)) return { key: 'offensive', str: 1 };
  return null;
}

const EFF_KEYS = ['shots', 'allow', 'q', 'qa', 'pim', 'draw'];
const EFF_CAP = 0.2;
function sumEff(parts) {
  const out = Object.fromEntries(EFF_KEYS.map((k) => [k, 0]));
  for (const [e, w] of parts) for (const k of EFF_KEYS) out[k] += (e?.[k] ?? 0) * w;
  for (const k of EFF_KEYS) out[k] = clamp(out[k], -EFF_CAP, EFF_CAP);
  return out;
}

// The profile of club ab's forward line l ('fwd') or pair l ('def'), from
// the players in those slots now: { identity, notes, eff }. identity is
// { key, str, name, blurb, needs, eff } or null.
export function unitProfile(lg, ab, grp, l) {
  const t = lg.teams[ab];
  const N = styleNorms(lg);
  const size = grp === 'fwd' ? 3 : 2;
  const ps = t[grp].slice(l * size, l * size + size).map((id) => lg.players[id] ?? null);
  while (ps.length < size) ps.push(null);
  const zs = ps.map((p) => (p ? zOf(p.pos === 'D' ? N.D : N.F, p) : null));
  const live = zs.filter(Boolean);
  const idn = grp === 'fwd' ? (live.length === 3 ? forwardIdentity(live) : null) : pairIdentity(live);
  const table = grp === 'fwd' ? LINE_IDENTITIES : PAIR_IDENTITIES;
  const identity = idn ? { ...idn, ...table[idn.key] } : null;
  const notes = grp === 'fwd' ? forwardNotes(ps, zs) : pairNotes(ps, zs);
  const eff = sumEff([[identity?.eff, identity?.str ?? 0], ...notes.map((n) => [n.eff, 1])]);
  return { identity, notes, eff };
}

// Forward line `line` and pair `pair` together, as the game sums and caps
// them (without the trap's cut, which depends on the opponent).
export function unitEffect(lg, ab, line, pair) {
  return sumEff([[unitProfile(lg, ab, 'fwd', line).eff, 1], [unitProfile(lg, ab, 'def', pair).eff, 1]]);
}

// Each forward line with each pair, as the game applies them: the two
// profiles summed and capped, plus the part of a rush line's edge that a
// trap takes away.
function unitTable(lg, ab) {
  const FX = [0, 1, 2, 3].map((l) => unitProfile(lg, ab, 'fwd', l));
  const DX = [0, 1, 2].map((l) => unitProfile(lg, ab, 'def', l));
  return FX.map((f) => DX.map((d) => {
    const e = sumEff([[f.eff, 1], [d.eff, 1]]);
    if (f.identity?.key === 'rush') e.rush = { shots: f.identity.eff.shots * f.identity.str * 0.5, q: f.identity.eff.q * f.identity.str * 0.5 };
    return e;
  }));
}

// ---------------------------------------------------------------------------
// Game engine
// ---------------------------------------------------------------------------

function linesOf(lg, ab) {
  syncSpecialTeams(lg, ab);
  const t = lg.teams[ab];
  const P = lg.players;
  const f = t.fwd.map((id) => P[id]).filter(Boolean); // skip stale ids
  const d = t.def.map((id) => P[id]).filter(Boolean); // skip stale ids
  return {
    F: [0, 1, 2, 3].map((i) => f.slice(i * 3, i * 3 + 3)),
    D: [0, 1, 2].map((i) => d.slice(i * 2, i * 2 + 2)),
    PP: t.pp.map((u) => u.map((id) => P[id]).filter(Boolean)),
    PK: t.pk.map((u) => u.map((id) => P[id]).filter(Boolean)),
    ALL: f.concat(d),
    // [forward line][pair] -> the unit's 5-on-5 effects.
    UX: unitTable(lg, ab),
  };
}

// Fit a special-teams unit to the number of skaters actually allowed: trim a
// five-man PP to four in 4-on-3 overtime, or add the best remaining skater when
// the goalie is pulled on a power play. Trimming keeps a defenceman if the unit
// has one, so nobody runs a PP with no one at the point.
function fitUnit(unit, n, all, score) {
  let sk = [...unit].sort((x, y) => score(y) - score(x));
  if (sk.length > n) {
    const top = sk.slice(0, n);
    const bestD = sk.find((p) => p.pos === 'D');
    if (bestD && !top.includes(bestD)) top[n - 1] = bestD;
    sk = top;
  }
  if (sk.length < n) {
    const extra = all.filter((p) => !sk.includes(p)).sort((x, y) => score(y) - score(x));
    sk = sk.concat(extra.slice(0, n - sk.length));
  }
  return sk;
}
function chooseGoalie(lg, ab, playoff) {
  const t = lg.teams[ab];
  if (ab === lg.user) return t.g[t.starter || 0] ?? t.g[0];
  return playoff || R() < 0.8 || !t.g[1] ? t.g[0] : t.g[1];
}

export function createGame(lg, h, a, playoff) {
  return {
    h, a, playoff: !!playoff, key: playoff ? 'ps' : 's',
    score: { h: 0, a: 0 }, sog: { h: 0, a: 0 }, period: 1, tip: 0,
    pen: { h: 0, a: 0 }, pulled: { h: false, a: false },
    events: [], shots: [], done: false, ot: '', so: false, delta: {}, gd: {},
    ppg: { h: 0, a: 0 }, ppo: { h: 0, a: 0 }, hit: { h: 0, a: 0 }, blk: { h: 0, a: 0 },
    // Live-game coaching (see "Coach mode" below). `coach[s]` is set only for
    // a side the user is coaching; everything else plays as before.
    coach: {}, fat: { h: 0, a: 0 }, boost: { h: 0, a: 0 }, to: { h: false, a: false }, talk: { h: 0, a: 0 },
    L: { h: linesOf(lg, h), a: linesOf(lg, a) },
    G: { h: chooseGoalie(lg, h, playoff), a: chooseGoalie(lg, a, playoff) },
  };
}

const isOT3 = (g) => !g.playoff && g.period === 4;
const periodLen = (g) => (g.period <= 3 || g.playoff ? 120 : 30);
const perShort = (g) => (g.period <= 3 ? ord(g.period) : g.playoff && g.period > 4 ? `${g.period - 3}OT` : 'OT');

export function clockStr(g, remaining) {
  const len = periodLen(g) * 10;
  const sec = remaining ? len - g.tip * 10 : g.tip * 10;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
export const perLabel = (g) => (g.done ? `Final${g.ot ? ` / ${g.ot}` : ''}` : perShort(g));

// `pid` is the player the event is about (the scorer, for goals), so the feed
// can show his headshot.
function ev(g, type, text, s, pid) {
  g.events.push({ type, text, s, pid, per: perShort(g), clk: clockStr(g, false) });
}
const D = (g, p) => g.delta[p.id] || (g.delta[p.id] = { g: 0, a: 0, sog: 0, pim: 0, hit: 0, blk: 0 });
const GD = (g, id, s) => g.gd[id] || (g.gd[id] = { sa: 0, ga: 0, s });

// The user's club plays whatever plan they picked; AI clubs chase when
// trailing in the third and sit on a late lead.
function tactic(lg, g, s) {
  const ab = g[s];
  if (ab === lg.user) return lg.teams[ab].tactic;
  const diff = g.score[s] - g.score[opp(s)];
  if (g.period === 3 && diff < 0) return 'aggressive';
  if (g.period === 3 && diff > 0 && g.tip > 60) return 'defensive';
  return 'balanced';
}
// ---------------------------------------------------------------------------
// Forechecking systems. A club plays one at even strength; how well it works
// depends on the forwards on the ice. `fit` is their weighted ratings for the
// system; `mid` is a league-average club's fit for it, and 6 points either
// side of that is a perfect or a poor fit, between the `good` and `poor` effects:
// [change to your shot rate, change to the shots you allow].
// ---------------------------------------------------------------------------
export const FORECHECKS = {
  '1-2-2': {
    name: 'Balanced', label: '1-2-2', needs: 'Hockey sense, then defence',
    blurb: 'One forward pressures, two hold the half-walls. Safe and steady.',
    w: { iq: 0.45, dfn: 0.3, skt: 0.25 }, mid: 79.5, mid2: 82.2, good: [0.03, -0.05], poor: [-0.02, 0.02],
  },
  '2-1-2': {
    name: 'Aggressive', label: '2-1-2', needs: 'Speed, then physicality',
    blurb: 'Two forwards hunt the puck deep. Creates turnovers, but slow feet give up odd-man rushes.',
    w: { skt: 0.55, phy: 0.3, dfn: 0.15 }, mid: 75.5, mid2: 79.9, good: [0.12, 0.02], poor: [0.03, 0.12],
  },
  '1-3-1': {
    name: 'Neutral-zone trap', label: '1-3-1', needs: 'Hockey sense and defence',
    blurb: 'Clog the middle and wait for mistakes. Kills the other team’s offence, and some of yours.',
    w: { iq: 0.45, dfn: 0.4, skt: 0.15 }, mid: 80, mid2: 82.5, good: [-0.06, -0.14], poor: [-0.08, -0.03],
  },
  lwl: {
    name: 'Left-wing lock', label: 'LW lock', needs: 'Two-way forwards',
    blurb: 'The left winger drops back beside the D. Hard to break out against.',
    w: { dfn: 0.35, iq: 0.25, skt: 0.2, phy: 0.2 }, mid: 78.5, mid2: 81.4, good: [-0.01, -0.09], poor: [-0.04, 0.01],
  },
};
export const FORECHECK_ORDER = ['1-2-2', '2-1-2', '1-3-1', 'lwl'];
const fcAttr = (p, k) => (k === 'iq' ? iqOf(p) : p.at?.[k] ?? (k === 'dfn' || k === 'phy' ? p.def : p.off));
// Fit of a group of skaters for a system: forwards only (they do the forechecking).
export function fcFit(players, key) {
  const S = FORECHECKS[key] ?? FORECHECKS['1-2-2'];
  const fs = players.filter((p) => p && p.pos !== 'D' && p.pos !== 'G');
  if (!fs.length) return 78;
  return fs.reduce((t, p) => t + Object.entries(S.w).reduce((s, [k, w]) => s + fcAttr(p, k) * w, 0), 0) / fs.length;
}
// Where a fit sits between poor (-1) and good (+1) for a system.
// `mid2` is the league-average fit on rating scale 2.
const midOf = (S) => (SCALE === 2 ? S.mid2 ?? S.mid : S.mid);
export const fcEff = (key, fit) => clamp((fit - midOf(FORECHECKS[key] ?? FORECHECKS['1-2-2'])) / 6, -1, 1);
export function fcEffect(key, fit) {
  const S = FORECHECKS[key] ?? FORECHECKS['1-2-2'];
  const t = (fcEff(key, fit) + 1) / 2;
  return { own: S.poor[0] + (S.good[0] - S.poor[0]) * t, allow: S.poor[1] + (S.good[1] - S.poor[1]) * t };
}
// A club's fit for a system over its dressed lines, weighted by ice time.
export function teamFcFit(lg, ab, key) {
  const t = lg.teams[ab];
  const P = lg.players;
  let sum = 0, w = 0;
  for (let l = 0; l < 4; l++) {
    const ps = t.fwd.slice(l * 3, l * 3 + 3).map((id) => P[id]).filter(Boolean);
    if (!ps.length) continue;
    sum += fcFit(ps, key) * FW[l];
    w += FW[l];
  }
  return w ? sum / w : 78;
}
// The system that suits a club best: the most shots for, less shots against.
export function bestForecheck(lg, ab) {
  let best = '1-2-2', bestV = -Infinity;
  for (const k of FORECHECK_ORDER) {
    const e = fcEffect(k, teamFcFit(lg, ab, k));
    const v = e.own - e.allow;
    if (v > bestV) { bestV = v; best = k; }
  }
  return best;
}
// The user's club plays what they picked; AI clubs what suits them best
// (worked out once per game).
function forecheck(lg, g, s) {
  const ab = g[s];
  if (ab === lg.user) return lg.teams[ab].forecheck ?? '1-2-2';
  g.fc ??= {};
  return (g.fc[s] ??= bestForecheck(lg, ab));
}
// The forecheck's effect on side s's shot rate: its own system, and the one
// the other side plays against it.
function fcMul(lg, g, s, ice) {
  const o = opp(s);
  const mine = fcEffect(forecheck(lg, g, s), fcFit(ice[s].sk, forecheck(lg, g, s)));
  const theirs = fcEffect(forecheck(lg, g, o), fcFit(ice[o].sk, forecheck(lg, g, o)));
  return (1 + mine.own) * (1 + theirs.allow);
}

// ---------------------------------------------------------------------------
// Defensive-zone coverage. Like the forecheck, a club plays one at even
// strength and it works as well as the skaters on the ice suit it (all five
// defend). Effects on the other side's attack, between `good` and `poor`:
// [change to shots against, change to the chance a shot against goes in];
// `pim` scales how often the club takes penalties.
// ---------------------------------------------------------------------------
export const COVERAGES = {
  man: {
    name: 'Man-to-man', needs: 'Skating, then physicality and defence',
    blurb: 'Every skater shadows an opponent all over the zone.',
    pros: ['Fewer shots against: no time or space', 'Takes away the cycle and the point shot'],
    cons: ['Beaten players leave men open in the slot', 'More penalties from chasing'],
    w: { skt: 0.4, phy: 0.3, dfn: 0.3 }, mid: 77, mid2: 80.7, good: [-0.12, -0.01], poor: [0.01, 0.1], pim: 1.1,
  },
  zone: {
    name: 'Zone', needs: 'Hockey sense, then defence',
    blurb: 'Each skater guards an area and collapses to the slot.',
    pros: ['Protects the slot: lower-quality shots against', 'Fewer penalties'],
    cons: ['Gives up more shots from the point and the perimeter', 'A smart passing team can find the seams'],
    w: { iq: 0.55, dfn: 0.3, skt: 0.15 }, mid: 79.5, mid2: 82.5, good: [0.06, -0.08], poor: [0.09, -0.02], pim: 0.94,
  },
};
export const COVERAGE_ORDER = ['man', 'zone'];
// Fit of the skaters on the ice for a coverage: forwards and D alike.
export function covFit(players, key) {
  const S = COVERAGES[key] ?? COVERAGES.zone;
  const sk = players.filter((p) => p && p.pos !== 'G');
  if (!sk.length) return midOf(S);
  return sk.reduce((t, p) => t + Object.entries(S.w).reduce((s2, [k, w]) => s2 + fcAttr(p, k) * w, 0), 0) / sk.length;
}
export const covEff = (key, fit) => clamp((fit - midOf(COVERAGES[key] ?? COVERAGES.zone)) / 6, -1, 1);
export function covEffect(key, fit) {
  const S = COVERAGES[key] ?? COVERAGES.zone;
  const t = (covEff(key, fit) + 1) / 2;
  return { shots: S.poor[0] + (S.good[0] - S.poor[0]) * t, quality: S.poor[1] + (S.good[1] - S.poor[1]) * t, pim: S.pim };
}
// A club's fit over its dressed five-man units (each forward line with the
// pair that most often joins it), weighted by the forwards' ice time.
export function teamCovFit(lg, ab, key) {
  const t = lg.teams[ab];
  const P = lg.players;
  let sum = 0, w = 0;
  for (let l = 0; l < 4; l++) {
    const d = Math.min(l, 2);
    const ps = [...t.fwd.slice(l * 3, l * 3 + 3), ...t.def.slice(d * 2, d * 2 + 2)].map((id) => P[id]).filter(Boolean);
    if (!ps.length) continue;
    sum += covFit(ps, key) * FW[l];
    w += FW[l];
  }
  return w ? sum / w : midOf(COVERAGES[key] ?? COVERAGES.zone);
}
// Goals against, roughly: shots allowed times the chance each goes in, with
// a little for the penalties taken.
export function bestCoverage(lg, ab) {
  let best = 'zone', bestV = Infinity;
  for (const k of COVERAGE_ORDER) {
    const e = covEffect(k, teamCovFit(lg, ab, k));
    const v = (1 + e.shots) * (1 + e.quality) * (1 + (e.pim - 1) * 0.15);
    if (v < bestV) { bestV = v; best = k; }
  }
  return best;
}
function coverage(lg, g, s) {
  const ab = g[s];
  if (ab === lg.user) return lg.teams[ab].coverage ?? 'zone';
  g.cov ??= {};
  return (g.cov[s] ??= bestCoverage(lg, ab));
}
// What side o's coverage does to side s's attack.
const covAgainst = (lg, g, s, ice) => {
  const o = opp(s);
  const k = coverage(lg, g, o);
  return covEffect(k, covFit(ice[o].sk, k));
};

// ---------------------------------------------------------------------------
// Special-teams strategies. Like the forecheck, each works as well as the
// unit on the ice suits it (`w`, attribute weights over its skaters), on a
// -1..1 scale around `mid2`, the league-average fit of every club's two
// units on the real-roster league (6 points either side; `mid` is the same
// on the old rating scale, 3 lower),
// and each trades something away. Effects are fractions:
//   power play    shots (its shot rate), q (its goal chance)
//   penalty kill  allow (the power play's shot rate), qa (its goal chance),
//                 sh (the kill's own shot rate)
// The user's club plays t.ppSys / t.pkSys; AI clubs whatever suits their
// first unit best (memoised per game on g.pps / g.pks).
// ---------------------------------------------------------------------------
export const PP_SYSTEMS = {
  '131': {
    name: '1-3-1', needs: 'Playmaking, then shooting',
    blurb: 'Flanks, a bumper in the slot, a net-front screen and one point. Moves the puck to find the best look.',
    w: { ply: 0.5, sht: 0.35, iq: 0.15 }, mid: 82.5, mid2: 85.5,
    good: { shots: 0.06, q: 0.05 }, poor: { shots: -0.05, q: -0.05 },
  },
  umbrella: {
    name: 'Umbrella', needs: 'Shooting, then physical play',
    blurb: 'Three across the top and two at the net. Fires from the point through traffic: lots of shots, fewer clean looks.',
    w: { sht: 0.55, phy: 0.25, ply: 0.2 }, mid: 80.3, mid2: 83.3,
    good: { shots: 0.15, q: -0.03 }, poor: { shots: 0.03, q: -0.12 },
  },
  overload: {
    name: 'Overload', needs: 'Skating and playmaking',
    blurb: 'Four on one side, cycling low to pull the box apart. Fewer shots, better ones.',
    w: { skt: 0.4, ply: 0.4, iq: 0.2 }, mid: 80.6, mid2: 83.6,
    good: { shots: -0.02, q: 0.14 }, poor: { shots: -0.11, q: 0.03 },
  },
};
export const PP_ORDER = ['131', 'umbrella', 'overload'];
export const PK_SYSTEMS = {
  box: {
    name: 'Box', needs: 'Defence',
    blurb: 'Four in a box that collapses on the slot. Gives up shots from outside, few good ones.',
    w: { dfn: 0.6, phy: 0.2, iq: 0.2 }, mid: 82.1, mid2: 85.1,
    good: { allow: 0.04, qa: -0.11, sh: 0 }, poor: { allow: 0.1, qa: -0.02, sh: 0 },
  },
  diamond: {
    name: 'Diamond', needs: 'Skating, then hockey sense',
    blurb: 'One high, two wide, one low. Takes away the point and the seams; a beaten diamond leaves a lane.',
    w: { skt: 0.45, iq: 0.35, dfn: 0.2 }, mid: 80.3, mid2: 83.3,
    good: { allow: -0.11, qa: 0.02, sh: 0.05 }, poor: { allow: -0.03, qa: 0.1, sh: 0 },
  },
  pressure: {
    name: 'Pressure', needs: 'Skating and defence',
    blurb: 'Chase the puck everywhere. Kills shots against and creates shorthanded chances, at a real risk.',
    w: { skt: 0.5, dfn: 0.3, phy: 0.2 }, mid: 79, mid2: 82,
    good: { allow: -0.13, qa: 0.05, sh: 0.4 }, poor: { allow: 0, qa: 0.13, sh: 0.15 },
  },
};
export const PK_ORDER = ['box', 'diamond', 'pressure'];

// A group of skaters' fit for a system, and where it sits (-1..1).
export function stFit(players, S) {
  const sk = players.filter((p) => p && p.pos !== 'G');
  if (!sk.length) return midOf(S);
  return sk.reduce((t, p) => t + Object.entries(S.w).reduce((a, [k, w]) => a + fcAttr(p, k) * w, 0), 0) / sk.length;
}
export const stEff = (S, fit) => clamp((fit - midOf(S)) / 6, -1, 1);
export function stEffect(S, fit) {
  const t = (stEff(S, fit) + 1) / 2;
  return Object.fromEntries(Object.keys(S.good).map((k) => [k, S.poor[k] + (S.good[k] - S.poor[k]) * t]));
}
// A club's first unit, for choosing and for the editor.
const unitPlayers = (lg, ab, kind, u = 0) => (lg.teams[ab][kind]?.[u] ?? []).map((id) => lg.players[id]).filter(Boolean);
// The strategy that suits a club's first unit best: on the power play the
// most goals ((1 + shots)(1 + q)); on the kill the fewest against, with a
// little credit for shorthanded chances.
export function bestPp(lg, ab) {
  const ps = unitPlayers(lg, ab, 'pp');
  let best = '131', bestV = -Infinity;
  for (const k of PP_ORDER) {
    const e = stEffect(PP_SYSTEMS[k], stFit(ps, PP_SYSTEMS[k]));
    const v = (1 + e.shots) * (1 + e.q);
    if (v > bestV) { bestV = v; best = k; }
  }
  return best;
}
export function bestPk(lg, ab) {
  const ps = unitPlayers(lg, ab, 'pk');
  let best = 'box', bestV = Infinity;
  for (const k of PK_ORDER) {
    const e = stEffect(PK_SYSTEMS[k], stFit(ps, PK_SYSTEMS[k]));
    const v = (1 + e.allow) * (1 + e.qa) - e.sh * 0.12;
    if (v < bestV) { bestV = v; best = k; }
  }
  return best;
}
function ppSys(lg, g, s) {
  const ab = g[s];
  if (ab === lg.user) return PP_SYSTEMS[lg.teams[ab].ppSys] ? lg.teams[ab].ppSys : '131';
  g.pps ??= {};
  return (g.pps[s] ??= bestPp(lg, ab));
}
function pkSys(lg, g, s) {
  const ab = g[s];
  if (ab === lg.user) return PK_SYSTEMS[lg.teams[ab].pkSys] ? lg.teams[ab].pkSys : 'box';
  g.pks ??= {};
  return (g.pks[s] ??= bestPk(lg, ab));
}
// The effects for side s on the power play (and o killing it), from the
// skaters on the ice.
function ppEffect(lg, g, s, ice) {
  const S = PP_SYSTEMS[ppSys(lg, g, s)];
  return stEffect(S, stFit(ice[s].sk, S));
}
function pkEffect(lg, g, s, ice) {
  const S = PK_SYSTEMS[pkSys(lg, g, s)];
  return stEffect(S, stFit(ice[s].sk, S));
}

function tacMul(lg, g, s) {
  let m = 1;
  const own = tactic(lg, g, s), o = tactic(lg, g, opp(s));
  if (own === 'aggressive') m *= 1.15; else if (own === 'defensive') m *= 0.87;
  if (o === 'aggressive') m *= 1.08; else if (o === 'defensive') m *= 0.86;
  return m;
}

// Coaching and morale (staff.js via gm.js). `t.cm` holds a club's staff
// effects in rating points, all zero for an average staff; `t.morale` runs
// 0-100 around 50. Leagues without staff (tuning lab, calibration scripts)
// have neither and play exactly as before.
const cmOf = (lg, ab) => lg.teams[ab].cm;
const moraleAdj = (lg, ab) => (lg.teams[ab].morale != null ? (lg.teams[ab].morale - 50) * 0.03 : 0);

function onIce(g, s) {
  const o = opp(s), L = g.L[s];
  let n;
  if (isOT3(g)) n = g.pen[s] > 0 ? 3 : g.pen[o] > 0 ? 4 : 3;
  else n = 5 - (g.pen[s] > 0 ? 1 : 0);
  if (g.pulled[s]) n++;
  const nD = n <= 3 ? 1 : 2, nF = n - nD;
  const pp = g.pen[o] > 0 && g.pen[s] === 0;
  const pk = g.pen[s] > 0 && g.pen[o] === 0;
  // Special teams send out a unit, rotating by share of the time. A game
  // created from an old save without units falls through to even strength.
  if (pp && L.PP) return { sk: fitUnit(L.PP[widx(PPW)], n, L.ALL, ppScore), n };
  if (pk && L.PK) return { sk: fitUnit(L.PK[widx(PKW)], n, L.ALL, pkScore), n };
  const dep = DEPLOY[g.coach?.[s]?.deploy];
  const li = widx(dep?.F ?? FW), di = widx(dep?.D ?? DW);
  const F = L.F[li].concat(L.F[li === 0 ? 1 : 0]);
  const Dp = L.D[di].concat(L.D[di === 0 ? 1 : 0]);
  // The line and pair's identity and chemistry count at 5-on-5 (and with a
  // goalie pulled), not in 3-on-3 overtime. A game begun before units had
  // profiles has no UX and plays as before.
  const ux = isOT3(g) ? null : L.UX?.[li]?.[di] ?? null;
  return { sk: F.slice(0, nF).concat(Dp.slice(0, nD)), n, ux };
}
// A unit's effect k, with a rush line slowed by the other side's trap.
function uxOf(lg, g, s, ice, k) {
  const u = ice[s].ux;
  if (!u) return 0;
  if (u.rush && (k === 'shots' || k === 'q') && forecheck(lg, g, opp(s)) === '1-3-1') return (u[k] - u.rush[k]) * TUNING.unitWeight;
  return u[k] * TUNING.unitWeight;
}

export function step(lg, g) {
  if (g.done) return;
  const len = periodLen(g);
  for (const s of ['h', 'a']) {
    const manual = g.coach?.[s]?.pull;
    let want = false;
    if (manual != null) want = manual;
    else if (g.period === 3) {
      const rem = len - g.tip;
      const diff = g.score[opp(s)] - g.score[s];
      want = g.pen[s] === 0 && ((diff === 1 && rem <= 12) || (diff === 2 && rem <= 18));
    } else continue;
    if (want && !g.pulled[s]) { g.pulled[s] = true; ev(g, 'info', `${g[s]} pulls the goalie for an extra attacker`, s); }
    else if (!want && g.pulled[s]) { g.pulled[s] = false; ev(g, 'info', `${g[s]} goalie returns to the net`, s); }
  }
  // Fatigue from how hard the top line is ridden, and a timeout's jump.
  for (const s of ['h', 'a']) {
    const d = g.coach?.[s]?.deploy;
    if (d) g.fat[s] = clamp(g.fat[s] + (d === 'top' ? 0.04 : d === 'roll' ? -0.08 : -0.03), 0, 10);
    if (g.boost[s] > 0) g.boost[s]--;
  }
  const ice = { h: onIce(g, 'h'), a: onIce(g, 'a') };
  // Who is out there, for the live view (jersey numbers on the ice).
  g.ice = { h: ice.h.sk.map((p) => p.id), a: ice.a.sk.map((p) => p.id) };
  const order = R() < 0.5 ? ['h', 'a'] : ['a', 'h'];
  let evented = false;
  for (const s of order) {
    const o = opp(s);
    const cs = cmOf(lg, g[s]), co = cmOf(lg, g[o]);
    const att = avg(ice[s].sk.map((p) => (1 - TUNING.skateWeight) * p.off + TUNING.skateWeight * sktOf(p))) + (cs?.off ?? 0) + moraleAdj(lg, g[s]) + (s === 'h' ? cs?.home ?? 0 : 0) + coachAtt(g, s);
    const dfn = avg(ice[o].sk.map((p) => p.def)) + (co?.def ?? 0) + moraleAdj(lg, g[o]) * 0.5 + coachDef(g, o);
    let rate = TUNING.shotRate * Math.exp((att - dfn) / TUNING.shotSpread) * tacMul(lg, g, s) * (SCALE === 2 ? TUNING.scale2Shot : 1);
    // Possession off the draw: the best faceoff man each side has on the ice.
    rate *= Math.exp((bestFo(ice[s].sk) - bestFo(ice[o].sk)) / TUNING.faceoffSpread);
    const adv = ice[s].n - ice[o].n;
    // The forecheck only plays at even strength.
    if (adv === 0 && !g.pulled[s] && !g.pulled[o]) {
      rate *= fcMul(lg, g, s, ice) * (1 + covAgainst(lg, g, s, ice).shots);
      // Line identities and chemistry: this side's unit, and the one it faces.
      rate *= (1 + uxOf(lg, g, s, ice, 'shots')) * (1 + uxOf(lg, g, o, ice, 'allow'));
    }
    // A power play's threat depends on the coach running it and the coach
    // running the penalty kill against it.
    if (adv > 0) {
      if (g.pulled[s] && g.pen[o] === 0) rate *= TUNING.extraAttackerMult;
      else {
        // The power play's strategy against the kill's.
        const pe = ppEffect(lg, g, s, ice), ke = pkEffect(lg, g, o, ice);
        rate *= TUNING.ppShotMult * Math.max(0.7, 1 + (cs?.st ?? 0) - (co?.st ?? 0) * 0.7) * (1 + pe.shots * TUNING.stWeight) * (1 + ke.allow * TUNING.stWeight);
      }
    } else if (adv < 0) {
      rate *= TUNING.pkShotMult;
      // A pressure kill creates shorthanded chances.
      if (g.pen[s] > 0 && g.pen[o] === 0) rate *= 1 + pkEffect(lg, g, s, ice).sh * TUNING.stWeight;
    }
    if (isOT3(g)) rate *= TUNING.ot3ShotMult;
    if (R() < rate) { shot(lg, g, s, ice); evented = true; break; }
  }
  if (g.done) return;
  if (!evented) {
    for (const s of order) {
      const ux = ice[s].n === ice[opp(s)].n ? (1 + uxOf(lg, g, s, ice, 'pim')) * (1 + uxOf(lg, g, opp(s), ice, 'draw')) : 1;
      if (g.pen[s] === 0 && R() < TUNING.penaltyRate * (COVERAGES[coverage(lg, g, s)]?.pim ?? 1) * ux) { penalty(g, s, ice); break; }
    }
  }
  for (const s of ['h', 'a']) hitCheck(g, s, ice);
  for (const s of ['h', 'a']) {
    if (g.pen[s] > 0) { g.pen[s]--; if (g.pen[s] === 0) ev(g, 'info', `${g[s]} back to full strength`, s); }
  }
  g.tip++;
  if (g.tip >= len) endPeriod(lg, g);
}

function shot(lg, g, s, ice) {
  const o = opp(s);
  const spreadK = SCALE === 2 ? TUNING.scale2Spread : 1;
  const shooter = wpick(ice[s].sk, (p) => Math.exp(shtOf(p) / (TUNING.shooterSpread * spreadK)) * (p.pos === 'D' ? 0.45 : 1));
  const empty = g.pulled[o];
  const goalie = lg.players[g.G[o]];
  const adv = ice[s].n - ice[o].n;
  const gk = goalie.gk + (cmOf(lg, g[o])?.gk ?? 0);
  let pg = empty ? TUNING.emptyNetGoal : TUNING.goalBase * Math.exp((shtOf(shooter) - gk) / TUNING.goalSpread);
  if (adv > 0 && !empty) {
    pg *= TUNING.ppGoalMult;
    if (g.pen[o] > 0) pg *= (1 + ppEffect(lg, g, s, ice).q * TUNING.stWeight) * (1 + pkEffect(lg, g, o, ice).qa * TUNING.stWeight);
  }
  if (isOT3(g)) pg *= TUNING.ot3GoalMult;
  // The other side's coverage, at even strength.
  if (!empty && adv === 0) pg *= (1 + covAgainst(lg, g, s, ice).quality) * (1 + uxOf(lg, g, s, ice, 'q')) * (1 + uxOf(lg, g, o, ice, 'qa'));
  pg = clamp(pg, 0.025, 0.6);
  const goal = R() < pg;

  // Rink coordinates in feet, 200 x 85. Home attacks the right-hand net.
  const net = s === 'h' ? 189 : 11, dir = s === 'h' ? -1 : 1;
  const dist = goal ? rnd(7, 32) : rnd(8, 58), ang = rnd(-1.15, 1.15);
  let x = net + dir * Math.cos(ang) * dist, y = 42.5 + Math.sin(ang) * dist;
  x = s === 'h' ? clamp(x, 128, 196) : clamp(x, 4, 72);
  y = clamp(y, 5, 80);

  if (!goal && empty) { ev(g, 'shot', `${g[s]} · ${shortName(shooter)} misses the empty net`, s); return; }
  // Attempts that never reached the net, in proportion to those that did.
  if (!empty && R() < TUNING.blockPerShot) blockShot(g, o, ice);
  g.sog[s]++;
  D(g, shooter).sog++;
  if (!empty) GD(g, goalie.id, o).sa++;
  // `pid` and `tt` (ticks into the game) are for the live view.
  g.shots.push({ x, y, s, goal, per: g.period, pid: shooter.id, tt: (g.period - 1) * 120 + g.tip });
  if (!goal) { ev(g, 'shot', `${g[s]} shot · ${shortName(shooter)}, saved by ${lastName(goalie)}`, s, shooter.id); return; }

  g.score[s]++;
  D(g, shooter).g++;
  if (!empty) GD(g, goalie.id, o).ga++;
  const mates = ice[s].sk.filter((p) => p !== shooter);
  const ast = [];
  if (mates.length && R() < 0.9) {
    const a1 = wpick(mates, (p) => Math.exp(plyOf(p) / (TUNING.assistSpread * spreadK)));
    ast.push(a1);
    const rest = mates.filter((p) => p !== a1);
    if (rest.length && R() < 0.72) ast.push(wpick(rest, (p) => Math.exp(plyOf(p) / (TUNING.assistSpread * spreadK))));
  }
  ast.forEach((p) => D(g, p).a++);
  const tags = [];
  if (adv > 0 && g.pen[o] > 0) { tags.push('PP'); g.ppg[s]++; g.pen[o] = 0; }
  if (adv < 0) tags.push('SH');
  if (empty) tags.push('EN');
  const tot = lg.players[shooter.id][g.key].g + g.delta[shooter.id].g;
  ev(g, 'goal', `${g[s]} · ${shooter.n} (${tot})${ast.length ? ` from ${ast.map(shortName).join(', ')}` : ', unassisted'}${tags.length ? ` · ${tags.join(' ')}` : ''}`, s, shooter.id);
  // After a goal both goalies go back in; the coach can pull again.
  for (const k of ['h', 'a']) if (g.coach?.[k]) g.coach[k].pull = null;
  if (g.period >= 4) finish(g);
}

// Faceoff strength a unit brings: its best forward at the dot.
function bestFo(sk) {
  let best = 0;
  for (const p of sk) if (p.pos !== 'D') best = Math.max(best, foOf(p));
  return best || 77;
}

// A hit by side s this tick: likelier for a physical group, and thrown by the
// most physical players on the ice. Recorded only.
function hitCheck(g, s, ice) {
  const sk = ice[s].sk;
  if (!sk.length) return;
  const mid = SCALE === 2 ? 80 : 77;
  if (R() >= TUNING.hitRate * Math.exp((avg(sk.map(phyOf)) - mid) / TUNING.hitTeamSpread)) return;
  D(g, wpick(sk, (p) => Math.exp(phyOf(p) / TUNING.hitSpread))).hit++;
  (g.hit ??= { h: 0, a: 0 })[s]++;
}

// A blocked shot by side s, the side being shot at. Recorded only.
function blockShot(g, s, ice) {
  const sk = ice[s].sk;
  if (!sk.length) return;
  D(g, wpick(sk, (p) => (p.pos === 'D' ? TUNING.blockD : 1) * Math.exp((p.def ?? 75) / TUNING.blockSpread))).blk++;
  (g.blk ??= { h: 0, a: 0 })[s]++;
}

function penalty(g, s, ice) {
  // Physical players take more penalties; nobody is immune.
  const p = wpick(ice[s].sk, (x) => Math.exp(phyOf(x) / TUNING.penaltySpread));
  D(g, p).pim += 2;
  g.pen[s] = 12;
  g.ppo[opp(s)]++;
  ev(g, 'pen', `${g[s]} · ${shortName(p)}, ${pick(INFRACTIONS)} (2:00)`, s);
}

function endPeriod(lg, g) {
  const tied = g.score.h === g.score.a;
  g.fat = { h: g.fat.h * 0.4, a: g.fat.a * 0.4 };
  if (g.period < 3) { ev(g, 'period', `End of ${ord(g.period)} period`); g.period++; g.tip = 0; return; }
  if (g.period === 3) {
    if (!tied) { finish(g); return; }
    ev(g, 'period', 'End of regulation, heading to overtime');
    g.period = 4; g.tip = 0; g.pulled = { h: false, a: false };
    return;
  }
  if (g.playoff) { ev(g, 'period', 'End of overtime, still tied'); g.period++; g.tip = 0; return; }
  ev(g, 'period', 'Overtime ends, shootout');
  shootout(lg, g);
  finish(g);
}

function shootout(lg, g) {
  g.so = true;
  const shooters = (s) => g.L[s].F.flat().concat(g.L[s].D.flat()).sort((x, y) => y.off - x.off);
  const sh = { h: shooters('h'), a: shooters('a') };
  const sc = { h: 0, a: 0 };
  const attempt = (s, i) => {
    const p = sh[s][i % sh[s].length];
    const gk = lg.players[g.G[opp(s)]];
    const ok = R() < clamp(0.33 * Math.exp((p.off - gk.gk) / 15), 0.12, 0.6);
    ev(g, 'so', `${g[s]} · ${shortName(p)} ${ok ? 'scores' : 'is stopped'}`, s);
    return ok;
  };
  let r = 0;
  for (; r < 3; r++) {
    if (attempt('a', r)) sc.a++;
    if (sc.a > sc.h + (3 - r)) break;
    if (attempt('h', r)) sc.h++;
    if (Math.abs(sc.h - sc.a) > 2 - r) break;
  }
  if (r < 3) r++;
  while (sc.h === sc.a && r < 40) { if (attempt('a', r)) sc.a++; if (attempt('h', r)) sc.h++; r++; }
  if (sc.h === sc.a) sc.h++;
  g.soScore = sc;
  g.score[sc.h > sc.a ? 'h' : 'a']++;
}

function finish(g) {
  g.done = true;
  if (g.so) g.ot = 'SO';
  else if (g.period >= 4) g.ot = g.playoff && g.period > 4 ? `${g.period - 3}OT` : 'OT';
  g.pulled = { h: false, a: false };
  ev(g, 'period', `Final${g.ot ? ` / ${g.ot}` : ''}: ${g.a} ${g.score.a}, ${g.h} ${g.score.h}`);
}

// ---------------------------------------------------------------------------
// Coach mode: the user's in-game calls in a live game
// ---------------------------------------------------------------------------
//
// deploy: 'top' rides the top line and pair (more offence, but fatigue builds
// and eats it within about a period), 'roll' spreads the ice time (a little
// less punch, fatigue recovers), 'balanced' is the normal rotation.
// pull: true / false forces the goalie out or in; null leaves it to the
// automatic late-game pull. A goal resets it.
// Timeout: once a game; clears fatigue and gives two minutes of jump.
// Intermission: legs partly recover (endPeriod); the coach can change the
// lines (refreshLines picks them up) and give one pep talk, a jump for the
// first two minutes of the next period.
const DEPLOY = {
  top: { F: [0.46, 0.33, 0.15, 0.06], D: [0.5, 0.35, 0.15] },
  roll: { F: [0.28, 0.26, 0.24, 0.22], D: [0.36, 0.33, 0.31] },
};
function coachAtt(g, s) {
  const d = g.coach?.[s]?.deploy;
  return (d === 'top' ? 3 : d === 'roll' ? -1 : 0) - g.fat[s] * 0.6 + (g.boost[s] > 0 ? 4 : 0);
}
const coachDef = (g, s) => -g.fat[s] * 0.35 + (g.boost[s] > 0 ? 2 : 0);

export function coachGame(g, s) {
  g.coach[s] ??= { deploy: 'balanced', pull: null };
  return g.coach[s];
}
export function setDeploy(g, s, deploy) { coachGame(g, s).deploy = deploy; }
export function setPull(g, s, pull) { coachGame(g, s).pull = pull; }

export function callTimeout(g, s) {
  if (g.done) return 'The game is over.';
  if (g.to[s]) return 'You have already used your timeout.';
  g.to[s] = true;
  g.fat[s] = 0;
  g.boost[s] = 12;
  ev(g, 'info', `${g[s]} call a timeout`, s);
  return null;
}

// The club's lines changed mid-game (between periods, in a timeout): the game
// uses them from the next shift.
export function refreshLines(lg, g, s) {
  g.L[s] = linesOf(lg, g[s]);
}

export function pepTalk(g, s) {
  if (g.done) return 'The game is over.';
  if (g.talk[s] === g.period) return 'You have already spoken to the room this intermission.';
  g.talk[s] = g.period;
  g.boost[s] = 12;
  ev(g, 'info', `${g[s]} come out of the room fired up`, s);
  return null;
}

export function swapGoalie(lg, g, s) {
  if (g.done) return 'The game is over.';
  const t = lg.teams[g[s]];
  const other = t.g.find((id) => id !== g.G[s] && lg.players[id]);
  if (!other) return 'No backup goalie on the roster.';
  GD(g, g.G[s], s);
  g.G[s] = other;
  GD(g, other, s);
  ev(g, 'info', `${g[s]} change goalies: ${shortName(lg.players[other])} comes in`, s);
  return null;
}

// The box score so far, for the live game's stats view.
export function gameStats(g) {
  const side = (s) => {
    const shots = g.shots.filter((x) => x.s === s);
    const byPer = {};
    for (const x of shots) {
      const k = x.per ?? 1;
      byPer[k] ??= { sog: 0, g: 0 };
      byPer[k].sog++;
      if (x.goal) byPer[k].g++;
    }
    const pens = g.events.filter((e) => e.type === 'pen' && e.s === s).length;
    return { goals: g.score[s], sog: g.sog[s], ppg: g.ppg[s], ppo: g.ppo[s], pim: pens * 2, byPer, to: g.to[s], hit: g.hit?.[s] ?? 0, blk: g.blk?.[s] ?? 0 };
  };
  return { h: side('h'), a: side('a') };
}

export function runQuick(lg, h, a, playoff) {
  const g = createGame(lg, h, a, playoff);
  while (!g.done) step(lg, g);
  return g;
}

// Stats and standings are written only here, once a game is final, so a live
// game abandoned mid-way never leaves half a box score behind.
export function commitGame(lg, g) {
  const k = g.key;
  for (const s of ['h', 'a']) {
    const t = lg.teams[g[s]];
    t.fwd.concat(t.def).forEach((id) => lg.players[id][k].gp++);
  }
  for (const [id, d] of Object.entries(g.delta)) {
    const st = lg.players[id][k];
    st.g += d.g; st.a += d.a; st.sog += d.sog; st.pim += d.pim;
    // Seasons begun before hits and blocks existed have neither.
    st.hit = (st.hit ?? 0) + (d.hit ?? 0); st.blk = (st.blk ?? 0) + (d.blk ?? 0);
  }
  for (const s of ['h', 'a']) {
    // Every goalie who played gets his shots; the one in net at the end gets
    // the decision. A shutout needs one goalie for the whole game.
    const ids = new Set([g.G[s], ...Object.entries(g.gd).filter(([, d]) => d.s === s).map(([id]) => id)]);
    const win = g.score[s] > g.score[opp(s)];
    for (const id of ids) {
      const st = lg.players[id]?.[k];
      if (!st) continue;
      const d = g.gd[id] || { sa: 0, ga: 0 };
      st.gp++; st.sa += d.sa; st.ga += d.ga;
      if (id === g.G[s]) { if (win) st.w++; else if (g.ot && !g.playoff) st.otl++; else st.l++; }
      if (ids.size === 1 && d.ga === 0 && d.sa > 0 && !g.so) st.so++;
    }
  }
  if (!g.playoff) {
    for (const s of ['h', 'a']) {
      const r = lg.rec[g[s]], win = g.score[s] > g.score[opp(s)];
      r.gf += g.score[s]; r.ga += g.score[opp(s)];
      r.ppg = (r.ppg ?? 0) + g.ppg[s];
      r.ppo = (r.ppo ?? 0) + g.ppo[s];
      r.pkga = (r.pkga ?? 0) + g.ppg[opp(s)];
      r.pkt = (r.pkt ?? 0) + g.ppo[opp(s)];
      const c = win ? 'W' : g.ot ? 'O' : 'L';
      if (win) { r.w++; if (g.ot !== 'SO') r.row++; } else if (g.ot) r.otl++; else r.l++;
      const n = r.strk && r.strk[0] === c ? parseInt(r.strk.slice(1), 10) + 1 : 1;
      r.strk = c + n;
    }
  }
  // Morale: wins lift it, losses sap it (less so under a motivating coach),
  // and it drifts back toward steady.
  for (const s of ['h', 'a']) {
    const t = lg.teams[g[s]];
    if (t.morale == null) continue;
    const win = g.score[s] > g.score[opp(s)];
    const delta = win ? 3 : g.ot && !g.playoff ? -1 : -3 * (1 - (t.cm?.mot ?? 0));
    t.morale = clamp(t.morale + delta + (50 - t.morale) * 0.06, 20, 80);
  }
}

export function threeStars(lg, g) {
  const sc = [];
  for (const [id, d] of Object.entries(g.delta)) {
    if (d.g || d.a) sc.push({ id, v: d.g * 3 + d.a * 1.8 + d.sog * 0.25, line: `${d.g} G, ${d.a} A` });
  }
  for (const s of ['h', 'a']) {
    const id = g.G[s], d = g.gd[id] || { sa: 0, ga: 0 }, sv = d.sa - d.ga;
    const win = g.score[s] > g.score[opp(s)];
    sc.push({ id, v: sv * 0.16 + (win ? 1.5 : 0) + (d.ga === 0 && d.sa > 0 ? 3 : 0), line: `${sv} saves on ${d.sa}` });
  }
  return sc.sort((a, b) => b.v - a.v).slice(0, 3).map((x) => ({ id: x.id, line: x.line }));
}

function recordUser(lg, g, label) {
  lg.lastUser = {
    h: g.h, a: g.a, hs: g.score.h, as: g.score.a, ot: g.ot, hsog: g.sog.h, asog: g.sog.a,
    stars: threeStars(lg, g), label, playoff: g.playoff,
    pp: { h: `${g.ppg.h}/${g.ppo.h}`, a: `${g.ppg.a}/${g.ppo.a}` },
  };
}

// ---------------------------------------------------------------------------
// Season flow. Functions that may hand a game to the live view return
// { live: {kind, ...} }; the page plays it and then calls finishLive().
// ---------------------------------------------------------------------------

export const userGameOn = (lg, d) => gamesOnDay(lg, d).find((g) => g.h === lg.user || g.a === lg.user);

function applyResult(lg, gr, g) {
  // Before commitGame, which changes nothing the box reads but keeps the
  // lineups as they were for this game.
  if (lg.user && (gr.h === lg.user || gr.a === lg.user)) gr.box = boxScore(lg, g);
  commitGame(lg, g);
  gr.hs = g.score.h; gr.as = g.score.a; gr.hsog = g.sog.h; gr.asog = g.sog.a; gr.ot = g.ot; gr.p = 1;
}

// A finished game's box score, compact enough to keep on every one of the
// user's schedule entries (it lives in the save; lg.games is rebuilt each
// season). Skaters are [id, g, a, sog, pim, hit, blk] (older boxes stop at pim): the user's whole lineup, the
// opponent's only those on the scoresheet. Goalies are [id, sa, ga]. Periods
// are { [period]: { g, sog } }. `ev` is the scoring and penalty summary.
export function boxScore(lg, g) {
  const stats = gameStats(g);
  const side = (s) => {
    const t = lg.teams[g[s]];
    const mine = g[s] === lg.user;
    const sk = [...t.fwd, ...t.def]
      .map((id) => { const d = g.delta[id] || {}; return [id, d.g || 0, d.a || 0, d.sog || 0, d.pim || 0, d.hit || 0, d.blk || 0]; })
      .filter((r) => mine || r[1] || r[2] || r[4]);
    const gk = Object.entries(g.gd).filter(([, d]) => d.s === s).map(([id, d]) => [id, d.sa, d.ga]);
    if (!gk.length && g.G[s]) gk.push([g.G[s], 0, 0]);
    return { sk, gk, per: stats[s].byPer, pp: [g.ppg[s], g.ppo[s]], pim: stats[s].pim, hit: stats[s].hit, blk: stats[s].blk };
  };
  return {
    h: side('h'), a: side('a'), so: !!g.so,
    ev: g.events.filter((e) => e.type === 'goal' || e.type === 'pen').map(({ type, text, s, pid, per, clk }) => ({ type, text, s, pid, per, clk })),
    stars: threeStars(lg, g),
  };
}
function simDay(lg, skipUser) {
  for (const gr of gamesOnDay(lg, lg.day)) {
    if (gr.p) continue;
    if (skipUser && (gr.h === lg.user || gr.a === lg.user)) continue;
    applyResult(lg, gr, runQuick(lg, gr.h, gr.a, false));
  }
}
// Called after every regular-season day, so the front office (gm.js) can let
// AI clubs trade as the season goes rather than all at once. A module-level
// function, not part of lg, because lg must stay JSON. Unset in the tuning lab
// and calibration scripts, which therefore sim exactly as before.
let dayHook = null;
export const setDayHook = (fn) => { dayHook = fn; };
function advanceDay(lg) {
  lg.day++;
  dayHook?.(lg);
}
function endDay(lg) {
  advanceDay(lg);
  if (lg.day >= lg.nDays) startPlayoffs(lg);
}
// Mid-season events (midseason.js) stop the sim on their day: the hook says
// whether something must happen before slate lg.day is played. Unset in the
// tuning lab and calibration scripts, which never stop.
let stopHook = null;
export const setStopHook = (fn) => { stopHook = fn; };
export const stopsHere = (lg) => lg.phase === 'regular' && lg.day < lg.nDays && !!stopHook?.(lg);

// Play the user's next game: sims every day before it and every other game on
// its day, then either plays it instantly or hands it back for the live view.
export function playNext(lg, live) {
  if (lg.phase === 'playoffs') return playoffDay(lg, live);
  if (lg.phase !== 'regular') return {};
  while (lg.day < lg.nDays && !userGameOn(lg, lg.day)) {
    if (stopsHere(lg)) return { stop: true };
    simDay(lg);
    advanceDay(lg);
  }
  if (lg.day >= lg.nDays) { startPlayoffs(lg); return {}; }
  if (stopsHere(lg)) return { stop: true };
  simDay(lg, true);
  const gr = userGameOn(lg, lg.day);
  if (live) return { live: { kind: 'reg', gr, h: gr.h, a: gr.a, label: `Day ${lg.day + 1} · Regular season` } };
  const g = runQuick(lg, gr.h, gr.a, false);
  applyResult(lg, gr, g);
  recordUser(lg, g, `Day ${lg.day + 1}`);
  endDay(lg);
  return {};
}
// Sim every slate dated before `date` (a Date or UTC ms), quick-simming the
// user's games, and leave the calendar on that date, which can be an off day
// (calendar.js currentDate). A date past the last slate sims the rest of the
// regular season, which starts the playoffs as usual.
// An event on the way (stopsHere) halts it on the event's date instead.
export function simToDate(lg, date) {
  const t = +date;
  while (lg.phase === 'regular' && lg.day < lg.nDays && dayDate(lg, lg.day).getTime() < t) {
    if (stopsHere(lg)) return { stop: true };
    simDay(lg);
    endDay(lg);
  }
  if (lg.phase === 'regular') lg.cal = t;
  return {};
}
export function simDays(lg, n) {
  for (let i = 0; i < n && lg.phase === 'regular'; i++) {
    if (stopsHere(lg)) return { stop: true };
    simDay(lg);
    endDay(lg);
  }
  return {};
}
export function simRegularSeason(lg) {
  while (lg.phase === 'regular') {
    if (stopsHere(lg)) return { stop: true };
    simDay(lg);
    endDay(lg);
  }
  return {};
}

function mkSeries(lg, a, b, conf) {
  const [hi, lo] = sortTeams(lg, [a, b]);
  return { conf, hi, lo, hw: 0, lw: 0, w: null, g: [] };
}
export function playoffSeeds(lg, conf) {
  return sortTeams(lg, teamsWhere(lg, (t) => t.conf === conf)).slice(0, 8);
}
export const R1_PAIRS = [[0, 7], [3, 4], [1, 6], [2, 5]];

function startPlayoffs(lg) {
  lg.phase = 'playoffs';
  const seeds = {};
  const r1 = [];
  for (const conf of ['Eastern', 'Western']) {
    const top = playoffSeeds(lg, conf);
    top.forEach((ab, i) => (seeds[ab] = i + 1));
    R1_PAIRS.forEach(([x, y]) => r1.push(mkSeries(lg, top[x], top[y], conf)));
  }
  lg.po = { round: 1, rounds: [r1], seeds, champ: null, day: 0 };
}

export const inSeries = (lg, se) => se.hi === lg.user || se.lo === lg.user;
export function seriesHomeAway(se) {
  const n = se.hw + se.lw;
  return HOMEPAT[n] ? [se.hi, se.lo] : [se.lo, se.hi];
}
function applySeries(lg, se, g) {
  commitGame(lg, g);
  const win = g.score.h > g.score.a ? g.h : g.a;
  if (win === se.hi) se.hw++; else se.lw++;
  se.g.push({ h: g.h, a: g.a, hs: g.score.h, as: g.score.a, ot: g.ot });
  if (se.hw === 4) se.w = se.hi; else if (se.lw === 4) se.w = se.lo;
}
const playoffLabel = (lg, se) => `${ROUND_NAMES[lg.po.round - 1]} · Game ${se.hw + se.lw}`;

export function playoffDay(lg, live) {
  const round = lg.po.rounds[lg.po.round - 1];
  let userSe = null;
  for (const se of round) {
    if (se.w) continue;
    if (live && inSeries(lg, se)) { userSe = se; continue; }
    const [h, a] = seriesHomeAway(se);
    const g = runQuick(lg, h, a, true);
    applySeries(lg, se, g);
    if (inSeries(lg, se)) recordUser(lg, g, playoffLabel(lg, se));
  }
  if (userSe) {
    const [h, a] = seriesHomeAway(userSe);
    return { live: { kind: 'po', se: userSe, h, a, label: `${ROUND_NAMES[lg.po.round - 1]} · Game ${userSe.hw + userSe.lw + 1}` } };
  }
  finishPlayoffDay(lg);
  return {};
}

function finishPlayoffDay(lg) {
  lg.po.day++;
  const round = lg.po.rounds[lg.po.round - 1];
  if (!round.every((se) => se.w)) return;
  const w = round.map((se) => se.w);
  if (lg.po.round === 4) {
    const f = round[0];
    lg.po.champ = w[0];
    lg.phase = 'done';
    lg.history.unshift({ season: lg.season, champ: w[0], ru: f.w === f.hi ? f.lo : f.hi, res: `${Math.max(f.hw, f.lw)}–${Math.min(f.hw, f.lw)}` });
    return;
  }
  const next = [];
  for (let i = 0; i < w.length; i += 2) {
    const conf = round[i].conf === round[i + 1].conf ? round[i].conf : 'Final';
    next.push(mkSeries(lg, w[i], w[i + 1], conf));
  }
  lg.po.rounds.push(next);
  lg.po.round++;
}
export function simRound(lg) {
  const r = lg.po.round;
  while (lg.phase === 'playoffs' && lg.po.round === r) playoffDay(lg, false);
}
export function simPlayoffs(lg) {
  while (lg.phase === 'playoffs') playoffDay(lg, false);
}

// Commit a game the live view just finished. `live` is what playNext returned;
// its `gr`/`se` still point into lg because the page never clones the league
// between starting and finishing a live game.
export function finishLive(lg, live, g) {
  if (live.kind === 'reg') {
    applyResult(lg, live.gr, g);
    recordUser(lg, g, `Day ${lg.day + 1}`);
    endDay(lg);
  } else {
    applySeries(lg, live.se, g);
    recordUser(lg, g, playoffLabel(lg, live.se));
    finishPlayoffDay(lg);
  }
}

export function wasEliminated(lg) {
  return !!lg.po && lg.po.rounds.some((r) => r.some((se) => inSeries(lg, se) && se.w && se.w !== lg.user));
}

// Next season: everyone ages a year and drifts — young players improve,
// veterans decline. Trades, the draft and free agency live in gm.js, which
// calls this at the end of its offseason.
// ---------------------------------------------------------------------------
// Offseason development
// ---------------------------------------------------------------------------
// Expected change per offseason, in rating points, by the age a player turns.
// Built from research/league-evolution finding 10: era-adjusted, within-player
// change over 984 consecutive-season pairs. Production rises about 10% a year
// before 24, holds flat to about 31 and falls 3-4% a year from 32; distance
// skated fades first while top speed barely moves; nothing else was measured,
// so defence, physical, faceoffs and goaltending follow the usual shape with
// smaller steps. At this scale 1% of production is about 0.3 rating points.
//
// Rows are [upper age bound, change]; the first row whose bound is >= age wins.
const AGE_CURVES = {
  // Held through 32 (good players were ageing out too early), then about a
  // point a year to 35 and faster after.
  sht: [[21, 2.5], [23, 2.5], [25, 0.5], [32, 0], [35, -1], [37, -1.8], [99, -2.5]],
  ply: [[21, 2.5], [23, 2.5], [25, 0.5], [32, 0], [35, -0.9], [37, -1.6], [99, -2.5]],
  skt: [[21, 1.5], [23, 1.2], [25, 0.5], [31, 0], [34, -0.8], [36, -1.5], [99, -2.2]],
  dfn: [[21, 2], [23, 1.5], [27, 0.5], [32, 0], [35, -0.6], [99, -1.2]],
  phy: [[23, 0.8], [32, 0], [35, -0.5], [99, -1]],
  fo: [[23, 1.5], [27, 0.7], [31, 0.2], [99, 0]],
  // Hockey sense: a late bloomer. It keeps growing into the late 20s and holds
  // into the early 30s, long after skating starts to fade.
  iq: [[21, 2.2], [25, 1.8], [28, 1.0], [31, 0.4], [34, 0], [36, -0.6], [99, -1.2]],
  gk: [[24, 1], [28, 0.5], [33, 0], [35, -0.5], [37, -0.9], [99, -1.2]],
};
const curve = (key, age) => AGE_CURVES[key].find(([upTo]) => age <= upTo)[1];

// Individual variation around the curve: roughly normal, wider for young
// players, whose development is the least predictable part of a career.
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;

// Scoring attributes keep their elite ceilings; defencemen keep the lower one
// explained in ratings.js (D_OFF_MIN). Everything else tops out at 99.
const attrCap = (p, key) => ((key === 'sht' || key === 'ply') ? (p.pos === 'D' ? 92 : 103) : 99);

// Young players carry a hidden true ceiling, `ceil`, on the OVR scale (see
// potential.js; saves from before it use `pot`). Until 25 they close about a
// fifth of the gap to it each year on top of the normal curve, so a 66 with an
// 88 ceiling is an NHL regular by 21 or 22 and near it by 23. Once there, the
// usual young-player growth mostly stops: the ceiling is a ceiling, give or take.
const ceilingOf = (p) => p.ceil ?? p.pot;
const potBoost = (p, age) => (ceilingOf(p) && age <= 25 ? Math.max(0, ceilingOf(p) - (p.ovr ?? playerOvr(p))) * 0.22 : 0);
const atCeiling = (p, age) => ceilingOf(p) && age <= 25 && (p.ovr ?? playerOvr(p)) >= ceilingOf(p);
const growth = (key, age, ceil) => { const c = curve(key, age); return ceil && c > 0 ? c * 0.3 : c; };

// `cm` is the club's staff effects (staff.js): a development coach speeds
// young players and slows veterans' decline; a goalie coach helps goalies.
// Boom-or-bust prospects (gm.js makeDraft, `p.raw`): Elite upside, long odds.
// Their fate isn't fixed on draft day: each summer through 22 they may break
// through, and whether they do depends on the club developing them, its
// development staff and facilities (`cm.devY`, which includes the academy
// for players in the minors) and how well its scouts understand him
// (`cm.scoutDev`). A breakthrough raises the hidden ceiling to the upside; no
// breakthrough by 23 and he is what he was.
export const RAW_LAST_AGE = 22;
export function breakthroughChance(p, cm = null) {
  return clamp(0.06 + (cm?.devY ?? 0) * 0.12 + (cm?.scoutDev ?? 0) * 0.3, 0.02, 0.4);
}

export function developPlayer(p, cm = null) {
  const age = p.age ?? 27;
  if (p.raw && !p.raw.done) {
    if (age <= RAW_LAST_AGE) {
      if (R() < breakthroughChance(p, cm)) { p.raw.done = 'boom'; p.raw.age = age; p.ceil = Math.max(p.ceil ?? 0, p.raw.hi); }
    } else p.raw.done = 'bust';
  }
  const sd = age <= 23 ? 2.2 : 1.3;
  // Work ethic (a draft prospect's hidden trait, gm.js makeClass) nudges every
  // year of development through 23.
  const boost = potBoost(p, age) + (cm && age <= 25 ? cm.devY : 0) + (p.tr && age <= 23 ? p.tr.eth * 0.2 : 0);
  const ceil = atCeiling(p, age);
  const vet = cm && age >= 30 ? 1 - cm.devV : 1;
  const adj = (x) => (x < 0 ? x * vet : x);
  if (p.pos === 'G') {
    // gk runs on a narrower scale (69-89) than skater ratings, so steps are
    // about half size.
    p.gk = Math.round(clamp(p.gk + adj(growth('gk', age, ceil)) + boost * 0.53 + (cm?.gkDev ?? 0) + noise(sd * 0.5), 55, 99));
  } else if (p.at) {
    if (p.at.iq == null) p.at.iq = estimateIq(p);
    const before = { sht: p.at.sht, ply: p.at.ply };
    for (const k of ATTR_KEYS) {
      p.at[k] = Math.round(clamp(p.at[k] + adj(growth(k, age, ceil)) + boost + noise(sd), 40, attrCap(p, k)));
    }
    // OFF (shot generation, power-play picks) moves with the scoring attributes;
    // DEF is the defence attribute.
    const dOff = (p.at.sht - before.sht + (p.at.ply - before.ply)) / 2;
    p.off = Math.round(clamp(p.off + dOff, 40, p.pos === 'D' ? 92 : 103));
    p.def = p.at.dfn;
  } else {
    // A career from before attributes: move OFF and DEF on the same curves.
    p.off = Math.round(clamp(p.off + curve('sht', age) + noise(sd), 40, p.pos === 'D' ? 92 : 103));
    p.def = Math.round(clamp(p.def + curve('dfn', age) + noise(sd), 40, 99));
  }
  p.ovr = playerOvr(p);
}

export function newSeason(lg) {
  for (const ab in lg.teams) {
    const t = lg.teams[ab];
    for (const id of [...t.fwd, ...t.def, ...t.g, ...t.res]) {
      const p = lg.players[id];
      // Keep the season just finished for the player's career history, with
      // the overall he played it at.
      if (p.s.gp || p.ps.gp) {
        (p.hist ??= []).push({ season: lg.season, t: p.t, ovr: p.ovr ?? playerOvr(p), s: p.s, ps: p.ps });
      }
      if (p.age != null) p.age++;
      developPlayer(p, t.cm);
      p.s = p.pos === 'G' ? blankG() : blankSk();
      p.ps = p.pos === 'G' ? blankG() : blankSk();
    }
    if (ab !== lg.user) autoLines(lg, ab);
    lg.rec[ab] = blankRec();
  }
  lg.season++;
  lg.day = 0; lg.phase = 'regular'; lg.po = null; lg.lastUser = null;
  buildSchedule(lg);
}

export const seasonLabelOf = (y) => `${y}–${String((y + 1) % 100).padStart(2, '0')}`;
export const svp = (s) => (s.sa ? ((s.sa - s.ga) / s.sa).toFixed(3).replace(/^0/, '') : '–');
export const gaa = (s) => (s.gp ? (s.ga / s.gp).toFixed(2) : '–');
