// ---------------------------------------------------------------------------
// Player evaluation: current ability, potential and likelihood.
//
//   Current ability  how good a player is now, as a tier of his OVR.
//   Potential        the scouts' projection of his realistic ceiling (`pot`).
//   Likelihood       how likely he is to reach it (`lik`, 0-1).
//
// Behind those sits a hidden true ceiling (`ceil`), drawn once per career
// from the likelihood: reach it and he meets or beats his projection, miss it
// and he tops out some way short. Development (engine.developPlayer) moves
// toward `ceil`; every summer the scouts revise `pot` and `lik` toward the
// truth (rescout), so a bust shows itself over a few seasons, not overnight.
//
// Projections for real players blend draft pedigree with how good the player
// already is for his age: pedigree dominates at 18, performance by 23. Pure
// and shared: the league route uses it server-side, gm.js and the UI in the
// browser.
// ---------------------------------------------------------------------------

import { playerOvr, clamp, SCALE } from './engine.js';

const R = Math.random;
const rnd = (a, b) => a + R() * (b - a);
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;

// Tier cut-offs on the forward OVR scale, set from the league's spread at
// build time: Elite is about the top 10 forwards, Star the top 50, Impact the
// top 170, NHL Regular the rest of a dressed lineup. Defencemen and goalies
// rate lower on the same scale (their best are 91 and 96 against 95), so
// their cut-offs shift down.
const CUTS = [
  ['Generational', 98],
  ['Franchise', 95],
  ['Elite', 92],
  ['Star', 88],
  ['Impact', 83],
  ['NHL Regular', 76],
  ['Depth', -Infinity],
];
// Rating scale 2 (engine.js useScale): the top of the league reads the same
// (top-10 forward 91, top-50 87), but the average NHLer is now 81, so Impact
// starts a point higher and NHL Regular covers the middle of a lineup at 79.
const CUTS_2 = [
  ['Generational', 98],
  ['Franchise', 95],
  ['Elite', 92],
  ['Star', 88],
  ['Impact', 84],
  ['NHL Regular', 79],
  ['Depth', -Infinity],
];
const OFFSET = { D: -3, G: -2 };
// Old-scale overall -> scale 2, from the two scales' overall distributions on
// the same league (forwards; quantile matched). Used for projected ceilings.
const TO_SCALE_2 = [[40, 60], [62, 72], [65, 73], [70, 78], [77, 81], [83, 84], [87, 87], [100, 100]];
export function toScale2(v) {
  if (v == null) return v;
  for (let i = 1; i < TO_SCALE_2.length; i++) {
    const [x0, y0] = TO_SCALE_2[i - 1], [x1, y1] = TO_SCALE_2[i];
    if (v <= x1) return y0 + ((Math.max(v, x0) - x0) * (y1 - y0)) / (x1 - x0);
  }
  return v;
}
export const CURRENT_TIERS = ['Depth', 'NHL Regular', 'Impact', 'Star', 'Elite'];
export const POTENTIAL_TIERS = ['Depth', 'NHL Regular', 'Impact', 'Star', 'Elite', 'Franchise', 'Generational'];
export const LIKELIHOOD_TIERS = ['Unlikely', 'Possible', 'Likely', 'Very Likely', 'Near Certain'];

const group = (pos) => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F');
function tierFor(ovr, pos, allowed) {
  const off = OFFSET[group(pos)] ?? 0;
  const t = (SCALE === 2 ? CUTS_2 : CUTS).find(([name, cut]) => allowed.includes(name) && ovr >= cut + off);
  return t ? t[0] : 'Depth';
}
export const currentTier = (p) => tierFor(p.ovr ?? playerOvr(p), p.pos, CURRENT_TIERS);
export const potentialTier = (p) => (p.pot ? tierFor(p.pot, p.pos, POTENTIAL_TIERS) : null);
export function likelihoodTier(lik) {
  if (lik == null) return null;
  return lik < 0.25 ? 'Unlikely' : lik < 0.45 ? 'Possible' : lik < 0.65 ? 'Likely' : lik < 0.85 ? 'Very Likely' : 'Near Certain';
}
// Players still developing show a projection; after 25 they are what they are.
export const DEVELOPING_AGE = 25;
export const isDeveloping = (p) => !!p.pot && (p.age ?? 30) <= DEVELOPING_AGE;

// ---------------------------------------------------------------------------
// Draft pedigree
// ---------------------------------------------------------------------------

// Projected ceiling by overall pick (forward scale): a first overall pick
// projects as a franchise player, the end of the first round as an impact
// player, the third round as a regular.
export function pedigreePot(n) {
  const v = pedigreePot1(n);
  return SCALE === 2 && v != null ? Math.round(toScale2(v) * 2) / 2 : v;
}
function pedigreePot1(n) {
  if (!n) return null;
  if (n === 1) return 96;
  if (n === 2) return 94.5;
  if (n <= 5) return 93;
  if (n <= 10) return 91;
  if (n <= 20) return 88.5;
  if (n <= 32) return 86;
  if (n <= 64) return 82;
  if (n <= 96) return 79;
  return 77;
}
// What a pick is likely to be right now, for a player with no NHL record:
// a first overall pick is an NHL regular at 18, a third-rounder is years away.
export function pedigreeOvr(n, age = 18) {
  const base = n === 1 ? 76 : n <= 5 ? 73 : n <= 10 ? 71 : n <= 32 ? 68 : n <= 64 ? 64 : 62;
  return base + Math.max(0, (age ?? 18) - 18) * 1.5;
}
const pedigreeLik = (n) => (!n ? -0.1 : n <= 2 ? 0.3 : n <= 10 ? 0.15 : n <= 32 ? 0.05 : n <= 64 ? -0.05 : -0.1);

// Expected OVR still to come from the normal age curve, to 25.
function growthLeft(age) {
  let g = 0;
  for (let a = (age ?? 25) + 1; a <= DEVELOPING_AGE; a++) g += a <= 21 ? 2.3 : a <= 23 ? 2 : 0.5;
  return g;
}
const PEDIGREE_WEIGHT = { 18: 0.75, 19: 0.65, 20: 0.5, 21: 0.4, 22: 0.3, 23: 0.2, 24: 0.1 };

// The scouts' projection for a player 25 or under: { pot, lik }, or null for
// older players. `n` is his overall draft pick, if he was drafted.
export function project(p, n) {
  const age = p.age ?? 30;
  if (age > DEVELOPING_AGE) return null;
  const ovr = p.ovr ?? playerOvr(p);
  const off = OFFSET[group(p.pos)] ?? 0;
  const byPerformance = ovr + growthLeft(age);
  const ped = pedigreePot(n);
  const w = ped == null ? 0 : PEDIGREE_WEIGHT[Math.max(18, age)] ?? 0;
  const pot = Math.round(clamp(w * (ped + off) + (1 - w) * byPerformance, ovr + 1, 99));
  const lik = clamp(0.55 + pedigreeLik(n) + (age - 18) * 0.04 - (pot - ovr) * 0.012, 0.1, 0.95);
  return { pot, lik: Math.round(lik * 100) / 100 };
}

// Draw the hidden ceiling. Hit: at or a little above the projection. Miss:
// short of it by a share of the distance he still had to go, so a long shot
// who misses falls further than a near-finished player who misses.
export function drawCeiling(p) {
  const ovr = p.ovr ?? playerOvr(p);
  if (R() < p.lik) return Math.min(99, p.pot + Math.round(rnd(0, 2)));
  return Math.max(ovr, Math.round(p.pot - Math.max(2, (p.pot - ovr) * rnd(0.2, 0.55))));
}

// What a team expects him to become: the projection, discounted for the
// chance he misses it. Used by trade values and draft boards.
export function expectedCeiling(p) {
  if (!p.pot || p.lik == null) return p.pot ?? (p.ovr ?? playerOvr(p));
  const ovr = p.ovr ?? playerOvr(p);
  return p.lik * p.pot + (1 - p.lik) * (p.pot - Math.max(2, (p.pot - ovr) * 0.38));
}

// A prospect's draft value: expected ceiling on a common scale. Defencemen
// and goalies rate lower on the OVR scale (see OFFSET), so without this every
// board would rank them behind forwards of the same promise.
export const draftValue = (p) => expectedCeiling(p) - (OFFSET[group(p.pos)] ?? 0);

// Once a year, after development: the scouts move their likelihood toward
// the truth, faster as the player ages, and revise the projection when it's
// clearly wrong in either direction.
export function rescout(p) {
  if (!p.pot || p.ceil == null) return;
  const age = p.age ?? 30;
  const ovr = p.ovr ?? playerOvr(p);
  // A boom-or-bust prospect still in his window keeps his projection and his
  // long odds; the breakthrough (or the lack of one) settles it.
  if (p.raw && !p.raw.done) {
    p.lik = Math.round(clamp(p.lik + noise(0.03), 0.08, 0.3) * 100) / 100;
    return;
  }
  if (age > DEVELOPING_AGE) {
    p.pot = Math.max(ovr, Math.min(p.pot, p.ceil));
    p.lik = 1;
    return;
  }
  // Beating the projection: raise it partway toward what he's showing.
  if (ovr >= p.pot || p.ceil > p.pot + 1) {
    const toward = Math.max(ovr + 1, p.ceil);
    p.pot = Math.min(99, Math.round(p.pot + Math.max(0, toward - p.pot) * 0.6));
  }
  const truth = p.ceil >= p.pot - 1 ? 1 : 0;
  const speed = 0.2 + (age - 18) * 0.05;
  p.lik = clamp(p.lik + (truth - p.lik) * speed + noise(0.04), 0.05, 0.98);
  if (p.lik < 0.2) {
    // Scouts give up on the old projection and lower it.
    p.pot = Math.max(ovr + 1, Math.round(p.pot - (p.pot - p.ceil) * 0.6));
    p.lik = 0.5;
  }
  p.lik = Math.round(p.lik * 100) / 100;
}

// ---------------------------------------------------------------------------
// Attributes for a target OVR (draft prospects, and real prospects with no
// NHL record). A style is picked at random and the six attributes shifted so
// the overall comes out at the target.
// ---------------------------------------------------------------------------

const FWD_STYLES = [
  { sht: 5, ply: -2, skt: 1, dfn: -3, phy: -1 },
  { sht: -2, ply: 5, skt: 1, dfn: -2, phy: -2 },
  { sht: -1, ply: 0, skt: 0, dfn: 4, phy: 1 },
  { sht: 1, ply: -1, skt: -2, dfn: 0, phy: 6 },
  { sht: 0, ply: 1, skt: 6, dfn: -2, phy: -3 },
];
const DEF_STYLES = [
  { sht: 1, ply: 5, skt: 3, dfn: -3, phy: -2 },
  { sht: -3, ply: -2, skt: -1, dfn: 5, phy: 4 },
  { sht: -1, ply: 1, skt: 1, dfn: 2, phy: 0 },
];
const KEYS = ['sht', 'ply', 'skt', 'dfn', 'phy'];

// Returns { at, off, def, gk } for a skater or goalie rated `ovr`.
export function ratingsForOvr(pos, ovr) {
  if (pos === 'G') return { gk: Math.round(69 + ((ovr - 58) * 20) / 38), off: 0, def: 0 };
  const styles = pos === 'D' ? DEF_STYLES : FWD_STYLES;
  const style = styles[Math.floor(R() * styles.length)];
  const at = {};
  for (const k of KEYS) at[k] = ovr + style[k] + noise(2.5);
  // Hockey sense trails the tools a little in players this is used for
  // (mostly young ones) and catches up with experience.
  at.iq = ovr - 2 + noise(3);
  at.fo = pos === 'C' ? ovr + noise(4) : 77 + noise(2);
  for (let i = 0; i < 2; i++) {
    const d = ovr - playerOvr({ pos, at });
    for (const k of KEYS) at[k] += d;
    if (pos === 'C') at.fo += d;
  }
  for (const k of Object.keys(at)) at[k] = Math.round(clamp(at[k], 35, pos === 'D' && (k === 'sht' || k === 'ply') ? 92 : 99));
  return { at, off: Math.round((at.sht + at.ply) / 2), def: at.dfn, gk: 0 };
}
