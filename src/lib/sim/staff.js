// ---------------------------------------------------------------------------
// Coaches and scouts.
//
// Every club has four departments, each run by a head: a head coach
// (offence, defence, special teams, motivation), a head of player
// development, a goalie coach and a director of scouting (accuracy, eye).
// Ratings run 40-95 with 70 as league average, and an average staffer changes
// nothing: every effect is measured from 70, so the engine's calibration
// holds for a league of average staff.
//
// Under each coaching head sit support staff: one associate and two
// assistants, rated on the head's keys. They lift the department's effective
// rating a little (deptRating): an associate by 0.2 x (his rating - 70), each
// assistant by 0.1 x. A department of 90-rated support adds about 8 to its
// head's rating; an empty seat counts as a 62.
//
// Scouting is split by region instead: a Head of North American Scouting and
// a Head of European Scouting under the director. Each lifts the director's
// rating by 0.3 x only for prospects from his regions (and helps the amateur
// scouts there learn faster); the amateur scouts in his regions report to
// him.
//
// Effects, all small on purpose:
//   head coach    + up to ~2 rating points of offence and of defence in
//                 games, up to ~12% on special teams, and slower morale drops
//   development   young players grow up to ~0.6 points a year faster per
//                 attribute; veterans decline up to ~20% slower
//   goalie coach  up to ~1.6 points of goaltending in games and ~0.5 a year in
//                 development
//   scouting      how close your read on draft prospects is to the truth,
//                 and how often your scouts spot a late bloomer (gm.js)
//   AHL coach     runs the farm team (ahl.js), in Player development: his
//                 offence and defence move its games about as a head
//                 coach's do, and his development rating speeds up players
//                 in the minors (up to ~0.6 a year). He doesn't lift the
//                 department's own rating.
//
// gm.js turns a club's staff into plain numbers on the team (`t.cm`) that the
// engine reads, so the engine never needs to know about staff.
//
// Real head coaches (2026-27) start with their clubs; their ratings are
// estimates from their records. Everyone else is generated. Pure JS on the
// JSON league object, like the rest of the sim.
// ---------------------------------------------------------------------------

import { clamp } from './engine.js';
import { FIRST_NAMES, LAST_NAMES } from './names.js';
import { facilityMods, levelOf, SCOUT_SEATS } from './facilities.js';

const R = Math.random;
const rnd = (a, b) => a + R() * (b - a);
const ri = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (a) => a[Math.floor(R() * a.length)];
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;
const snap = (v) => Math.round(v * 20) / 20;

// $M a season, separate from the player cap. Was 7 before support staff,
// who cost a club about $1.4M.
export const STAFF_BUDGET = 8.5;
const POOL_PER_ROLE = 7;
const POOL_PER_SUPPORT = 5;

export const ROLES = {
  hc: { label: 'Head coach', keys: ['off', 'def', 'st', 'mot'] },
  am: { label: 'Amateur scout', keys: ['acc', 'eye'] },
  dev: { label: 'Head of player development', keys: ['dev'] },
  gc: { label: 'Goalie coach', keys: ['gk'] },
  sc: { label: 'Director of scouting', keys: ['acc', 'eye'] },
  // Support staff: `dept` is the head they work under, `tier` A (associate)
  // or B (assistant).
  hcA: { label: 'Associate coach', keys: ['off', 'def', 'st', 'mot'], dept: 'hc', tier: 'A' },
  hcB: { label: 'Assistant coach', keys: ['off', 'def', 'st', 'mot'], dept: 'hc', tier: 'B' },
  devA: { label: 'Associate development coach', keys: ['dev'], dept: 'dev', tier: 'A' },
  devB: { label: 'Assistant development coach', keys: ['dev'], dept: 'dev', tier: 'B' },
  gcA: { label: 'Associate goalie coach', keys: ['gk'], dept: 'gc', tier: 'A' },
  gcB: { label: 'Assistant goalie coach', keys: ['gk'], dept: 'gc', tier: 'B' },
  // The AHL affiliate's head coach, under player development (tier H).
  ahl: { label: 'AHL head coach', keys: ['off', 'def', 'dev'], dept: 'dev', tier: 'H' },
  // Regional scouting heads: `area` is a key of AREAS.
  scNA: { label: 'Head of North American Scouting', short: 'North America', keys: ['acc', 'eye'], dept: 'sc', tier: 'R', area: 'NA' },
  scEU: { label: 'Head of European Scouting', short: 'Europe', keys: ['acc', 'eye'], dept: 'sc', tier: 'R', area: 'EU' },
};
export const DEPTS = { hc: 'Coaching', dev: 'Player development', gc: 'Goaltending', sc: 'Scouting' };
// Seats and weight per support tier; an empty seat counts as SUPPORT_VACANT.
export const TIERS = {
  A: { label: 'Associate', plural: 'Associates', seats: 1, w: 0.2 },
  B: { label: 'Assistant', plural: 'Assistants', seats: 2, w: 0.1 },
  R: { label: 'Regional head', plural: 'Regional heads', seats: 1, w: 0.3 },
  // The farm team's coach: no lift on the department (w 0); his own effects
  // are cm.ahl.
  H: { label: 'AHL head coach', plural: 'AHL head coach', seats: 1, w: 0 },
};
export const SUPPORT_VACANT = 62;
export const supportRoles = (dept) => (dept === 'sc' ? ['scNA', 'scEU'] : dept === 'dev' ? ['devA', 'devB', 'ahl'] : [`${dept}A`, `${dept}B`]);
// The scouting regions each regional head runs (REGIONS, below).
export const AREAS = {
  NA: { label: 'North America', regions: ['whl', 'ohl', 'qmjhl', 'ushl', 'ncaa', 'ntdp', 'prep'], role: 'scNA' },
  EU: { label: 'Europe', regions: ['swe', 'fin', 'rus', 'eur'], role: 'scEU' },
};
export const areaOf = (reg) => (AREAS.EU.regions.includes(reg) ? 'EU' : 'NA');
export const RATING_LABELS = {
  off: 'Offence', def: 'Defence', st: 'Special teams', mot: 'Motivation',
  dev: 'Development', gk: 'Goaltending', acc: 'Accuracy', eye: 'Eye for talent',
};
export const ROLE_ORDER = ['hc', 'dev', 'gc', 'sc'];
export const SUPPORT_ORDER = ROLE_ORDER.flatMap(supportRoles);

// Head coaches for 2026-27. Ratings [offence, defence, special teams,
// motivation] are this sim's estimates from each coach's record, not a
// published measure.
const REAL_COACHES = {
  ANA: ['Joel Quenneville', 68, [84, 82, 80, 78]],
  BOS: ['Marco Sturm', 48, [72, 74, 72, 78]],
  BUF: ['Lindy Ruff', 66, [74, 76, 74, 74]],
  CGY: ['Ryan Huska', 51, [70, 78, 72, 74]],
  CAR: ["Rod Brind'Amour", 56, [80, 92, 84, 90]],
  CHI: ['Jeff Blashill', 53, [70, 74, 76, 72]],
  COL: ['Jared Bednar', 54, [90, 80, 82, 84]],
  CBJ: ['Rick Bowness', 71, [70, 82, 74, 74]],
  DAL: ['Glen Gulutzan', 55, [80, 76, 82, 76]],
  DET: ['Todd McLellan', 59, [78, 74, 76, 72]],
  EDM: ['Mike Babcock', 63, [74, 84, 76, 62]],
  FLA: ['Paul Maurice', 59, [82, 90, 82, 86]],
  LAK: ['Peter Laviolette', 62, [78, 86, 78, 80]],
  MIN: ['John Hynes', 51, [72, 82, 74, 76]],
  MTL: ['Martin St. Louis', 51, [82, 70, 76, 80]],
  NSH: ['Andrew Brunette', 53, [76, 68, 72, 70]],
  NJD: ['Sheldon Keefe', 46, [84, 74, 80, 72]],
  NYI: ['Peter DeBoer', 58, [80, 84, 80, 80]],
  NYR: ['Mike Sullivan', 58, [84, 82, 82, 82]],
  OTT: ['Travis Green', 55, [76, 76, 76, 76]],
  PHI: ['Rick Tocchet', 62, [78, 84, 78, 86]],
  PIT: ['Dan Muse', 44, [74, 70, 78, 72]],
  SJS: ['Ryan Warsofsky', 39, [72, 70, 70, 74]],
  SEA: ['Lane Lambert', 62, [70, 76, 72, 70]],
  STL: ['Jim Montgomery', 57, [84, 78, 84, 82]],
  TBL: ['Jon Cooper', 59, [88, 86, 90, 88]],
  TOR: ['Jim Hiller', 57, [72, 72, 74, 68]],
  UTA: ['André Tourigny', 52, [76, 74, 74, 78]],
  VAN: ['Manny Malhotra', 46, [68, 72, 72, 76]],
  VGK: ['Ryan Craig', 44, [70, 72, 70, 74]],
  WSH: ['Spencer Carbery', 44, [80, 78, 80, 84]],
  WPG: ['Scott Arniel', 64, [80, 80, 76, 76]],
};

// Photos of the real head coaches, in public/PlayerImages/coaches. Most come
// from the lead image of the coach's Wikipedia article (Wikimedia Commons,
// freely licensed); anyone without one, and every generated staffer, gets
// one of the eight default headshots in coaches/default/, picked by his id
// so he keeps the same one.
const COACH_PHOTOS = {
  'Jon Cooper': 'Jon_Cooper.jpg', 'Paul Maurice': 'Paul_Maurice.png', 'Ryan Warsofsky': 'Ryan_Warsofsky.jpg',
  'Joel Quenneville': 'Joel_Quenneville.jpg', 'Marco Sturm': 'Marco_Sturm.jpg', 'Lindy Ruff': 'Lindy_Ruff.jpg',
  'Ryan Huska': 'Ryan_Huska.jpg', "Rod Brind'Amour": 'Rod_BrindAmour.jpg', 'Jeff Blashill': 'Jeff_Blashill.jpg',
  'Rick Bowness': 'Rick_Bowness.jpg', 'Glen Gulutzan': 'Glen_Gulutzan.jpg', 'Todd McLellan': 'Todd_McLellan.jpg',
  'Mike Babcock': 'Mike_Babcock.jpg', 'Peter Laviolette': 'Peter_Laviolette.jpg', 'John Hynes': 'John_Hynes.jpg',
  'Andrew Brunette': 'Andrew_Brunette.jpg', 'Rick Tocchet': 'Rick_Tocchet.jpg', 'Jared Bednar': 'Jared_Bednar.jpg',
  'Martin St. Louis': 'Martin_St_Louis.jpg', 'Sheldon Keefe': 'Sheldon_Keefe.jpg', 'Mike Sullivan': 'Mike_Sullivan.jpg',
  'Travis Green': 'Travis_Green.jpg', 'Lane Lambert': 'Lane_Lambert.jpg', 'André Tourigny': 'Andre_Tourigny.jpg',
  'Manny Malhotra': 'Manny_Malhotra.jpg', 'Ryan Craig': 'Ryan_Craig.jpg', 'Spencer Carbery': 'Spencer_Carbery.jpg',
  'Scott Arniel': 'Scott_Arniel.jpg',
};
export const DEFAULT_STAFF_PHOTOS = Array.from({ length: 8 }, (_, i) => `/PlayerImages/coaches/default/${i + 1}.png`);
// The fallback when an image fails to load.
export const DEFAULT_STAFF_PHOTO = DEFAULT_STAFF_PHOTOS[0];
export const defaultPhoto = (key) => DEFAULT_STAFF_PHOTOS[Math.floor(stableU(`default:${key}`) * DEFAULT_STAFF_PHOTOS.length)];
// Scouts (directors and amateur scouts) are generated people: each gets one
// of the illustrated scout portraits, the same one every time.
export const SCOUT_PHOTOS = Array.from({ length: 8 }, (_, i) => `/PlayerImages/scouts/scout-${i + 1}.png`);
export const staffPhoto = (p) => {
  if (p && COACH_PHOTOS[p.n]) return `/PlayerImages/coaches/${COACH_PHOTOS[p.n]}`;
  // Scouts: the director, his regional heads and the amateur scouts.
  if (p && (p.role === 'am' || p.role === 'sc' || ROLES[p.role]?.dept === 'sc')) return SCOUT_PHOTOS[Math.floor(stableU(`photo:${p.id}`) * SCOUT_PHOTOS.length)];
  return defaultPhoto(p?.id ?? p?.n ?? '');
};

const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
export const staffOvr = (p) => Math.round(avg(ROLES[p.role].keys.map((k) => p.r[k])));

// Salary by role and overall. Head coaches earn about $1M at 60, $1.6M at 70
// and $4.6M at 90; the other roles $0.3-0.9M.
// Associates earn about $0.15M at 70 and $0.45M at 90, assistants about
// half that.
export function staffSalary(role, ovr) {
  const tier = ROLES[role]?.tier;
  if (tier === 'R' || tier === 'H') return snap(clamp(0.15 + 0.0001 * Math.max(0, ovr - 50) ** 2.3, 0.15, 0.9));
  if (tier === 'A') return snap(clamp(0.1 + 0.00007 * Math.max(0, ovr - 50) ** 2.3, 0.1, 0.7));
  if (tier === 'B') return snap(clamp(0.05 + 0.00004 * Math.max(0, ovr - 50) ** 2.3, 0.05, 0.4));
  if (role === 'am') return snap(clamp(0.1 + 0.00006 * Math.max(0, ovr - 50) ** 2.3, 0.1, 0.55));
  const base = role === 'hc' ? 0.8 + 0.0008 * Math.max(0, ovr - 50) ** 2.3 : 0.25 + 0.00013 * Math.max(0, ovr - 50) ** 2.3;
  return snap(clamp(base, role === 'hc' ? 0.75 : 0.25, role === 'hc' ? 6.5 : 1.8));
}

let counter = 0;
function makeStaffer(lg, role, opts = {}) {
  const id = `s${lg.season}-${role}-${counter++}-${Math.floor(R() * 1e6)}`;
  const mean = opts.mean ?? 70;
  const r = {};
  for (const k of ROLES[role].keys) r[k] = Math.round(clamp(mean + noise(opts.sd ?? 7), 42, 94));
  const p = {
    id, role, r,
    n: opts.n ?? `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    age: opts.age ?? ri(role === 'hc' ? 40 : ROLES[role].tier ? 28 : 32, 64),
    t: null, yrs: 0, sal: 0, real: !!opts.n,
  };
  if (opts.r) Object.assign(p.r, opts.r);
  if (role === 'am') { p.reg = opts.reg ?? pickRegion(); p.home = p.reg; p.fam = 1; }
  p.ovr = staffOvr(p);
  p.sal = staffSalary(role, p.ovr);
  return p;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function ensureStaff(lg) {
  if (lg.staff) {
    if (!lg.staff.amv) ensureScouts(lg);
    if (lg.staff.amv < 2) splitRegions(lg);
    if (!lg.staff.supv) ensureSupport(lg);
    if (lg.staff.supv < 2) regionalScouting(lg);
    // Saves from before the AHL get a farm-team coach for every club.
    if (lg.staff.supv < 3) ensureSupport(lg);
    return;
  }
  lg.staff = { people: {}, pool: [] };
  const S = lg.staff.people;
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    t.staff = {};
    t.morale = 50;
    t.staffDead = 0;
    const real = REAL_COACHES[ab];
    const hc = real
      ? makeStaffer(lg, 'hc', { n: real[0], age: real[1], r: { off: real[2][0], def: real[2][1], st: real[2][2], mot: real[2][3] } })
      : makeStaffer(lg, 'hc');
    for (const p of [hc, makeStaffer(lg, 'dev'), makeStaffer(lg, 'gc'), makeStaffer(lg, 'sc')]) {
      p.t = ab;
      p.yrs = ri(1, 4);
      S[p.id] = p;
      t.staff[p.role] = p.id;
    }
    applyStaff(lg, ab);
  }
  refillPool(lg);
  ensureScouts(lg);
  ensureSupport(lg);
}

// Every club, the user's included, gets a full set of roughly average
// support staff, so nobody starts a season down on empty seats. Saves from
// before support staff get them the same way, once (lg.staff.supv).
function ensureSupport(lg) {
  const S = lg.staff.people;
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    for (const role of SUPPORT_ORDER) {
      t.staff[role] = (t.staff[role] ?? []).filter((id) => S[id]);
      while (t.staff[role].length < TIERS[ROLES[role].tier].seats) {
        const p = makeStaffer(lg, role, { mean: rnd(64, 76) });
        p.t = ab;
        p.yrs = ri(1, 3);
        S[p.id] = p;
        t.staff[role].push(p.id);
      }
    }
    applyStaff(lg, ab);
  }
  lg.staff.supv = 3;
  refillPool(lg);
}

// Saves with the first support staff: scouting's associate and assistants
// become the two regional heads (the best two, by overall), and anyone left
// over, or still on the market in those old roles, retires from the game.
function regionalScouting(lg) {
  const S = lg.staff.people;
  const old = (id) => S[id]?.role === 'scA' || S[id]?.role === 'scB';
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    const people = [...(t.staff.scA ?? []), ...(t.staff.scB ?? [])].map((id) => S[id]).filter(Boolean).sort((a, b) => b.ovr - a.ovr);
    delete t.staff.scA;
    delete t.staff.scB;
    for (const role of ['scNA', 'scEU']) {
      const p = people.shift();
      t.staff[role] = [];
      if (!p) continue;
      p.role = role;
      p.sal = staffSalary(role, p.ovr);
      t.staff[role].push(p.id);
    }
    for (const p of people) delete S[p.id];
  }
  lg.staff.pool = lg.staff.pool.filter((id) => !old(id));
  for (const id of Object.keys(S)) if (old(id)) delete S[id];
  lg.staff.supv = 2;
  ensureSupport(lg);
}

// Keep a market of available staff: a few in each role, spread from
// journeymen to the occasional star.
function refillPool(lg) {
  const S = lg.staff.people;
  for (const role of [...ROLE_ORDER, 'am', ...(lg.staff.supv ? SUPPORT_ORDER : [])]) {
    const have = lg.staff.pool.filter((id) => S[id]?.role === role).length;
    for (let i = have; i < (role === 'am' ? AM_POOL : ROLES[role].tier ? POOL_PER_SUPPORT : POOL_PER_ROLE); i++) {
      const p = makeStaffer(lg, role, { mean: pick([62, 66, 70, 72, 76, 80]) });
      S[p.id] = p;
      lg.staff.pool.push(p.id);
    }
  }
}

// ---------------------------------------------------------------------------
// What a club's staff does, as numbers the engine and gm.js read
// ---------------------------------------------------------------------------

export function staffOf(lg, ab) {
  const t = lg.teams[ab];
  const S = lg.staff?.people ?? {};
  return Object.fromEntries(ROLE_ORDER.map((r) => [r, S[t.staff?.[r]] ?? null]));
}
// A support role's staff at a club, in seat order.
export const supportOf = (lg, ab, role) => (lg.teams[ab]?.staff?.[role] ?? []).map((id) => lg.staff?.people[id]).filter(Boolean);
// What one support staffer adds to his department's rating on key k (for a
// regional head, on prospects from his regions).
export const supportShare = (p, k) => TIERS[ROLES[p.role].tier].w * (p.r[k] - 70);
// Share of a draft class a regional head's regions supply.
const areaShare = (area) => AREAS[area].regions.reduce((t, r) => t + (REGION_SHARE[r] ?? 0), 0);
// The support staff's total lift on a department's key k. A regional head
// counts fully for a prospect from his regions (`reg`), not at all for one
// from elsewhere, and by his regions' share of the class when no prospect is
// in view. A save from before support staff (no seats at all) is neutral.
export function supportLift(lg, ab, dept, k, reg = null) {
  let v = 0;
  for (const role of supportRoles(dept)) {
    if (!lg.teams[ab]?.staff?.[role]) continue;
    const R_ = ROLES[role];
    const T = TIERS[R_.tier];
    const weight = R_.area ? (reg ? (AREAS[R_.area].regions.includes(reg) ? 1 : 0) : areaShare(R_.area)) : 1;
    if (!weight) continue;
    const ps = supportOf(lg, ab, role);
    for (let i = 0; i < T.seats; i++) v += weight * (ps[i] ? supportShare(ps[i], k) : T.w * (SUPPORT_VACANT - 70));
  }
  return v;
}
// A department's effective rating on key k: its head (a vacant head counts as
// 55) plus his support staff; for scouting, on a prospect from region `reg`.
export function deptRating(lg, ab, dept, k, reg = null) {
  const head = lg.staff?.people[lg.teams[ab]?.staff?.[dept]];
  return (head?.r[k] ?? 55) + supportLift(lg, ab, dept, k, reg);
}

// Recompute t.cm, the club's staff effects. A vacant role counts as a
// replacement-level 55.
export function applyStaff(lg, ab) {
  const r = (dept, k) => deptRating(lg, ab, dept, k);
  // Facilities (facilities.js) add their share on top of the staff's.
  const f = facilityMods(lg, ab);
  lg.teams[ab].cm = {
    off: (r('hc', 'off') - 70) * 0.1,
    def: (r('hc', 'def') - 70) * 0.1 + f.def,
    st: (r('hc', 'st') - 70) * 0.006 + f.st,
    mot: clamp((r('hc', 'mot') - 70) * 0.015 + f.mot, -0.5, 0.5),
    devY: (r('dev', 'dev') - 70) * 0.03 + f.devY,
    devV: clamp((r('dev', 'dev') - 70) * 0.008 + f.devV, -0.35, 0.35),
    devPros: f.devPros,
    // How well the club's scouts understand its young players, for
    // boom-or-bust prospects (engine.breakthroughChance).
    scoutDev: scoutInsight(lg, ab),
    gk: (r('gc', 'gk') - 70) * 0.08 + f.gk,
    gkDev: (r('gc', 'gk') - 70) * 0.025 + f.gkDev,
    home: f.home,
    // The AHL coach, for the farm team's games and its players' development
    // (ahl.js, gm.js startSeason); an empty seat plays as a 62.
    ahl: (() => {
      const c = supportOf(lg, ab, 'ahl')[0];
      const v = (k) => (c ? c.r[k] : SUPPORT_VACANT) - 70;
      return { off: v('off') * 0.12, def: v('def') * 0.12, dev: v('dev') * 0.03 };
    })(),
  };
}

export function staffPayroll(lg, ab) {
  const t = lg.teams[ab];
  const s = staffOf(lg, ab);
  const scouts = (t.staff?.am ?? []).reduce((sum, id) => { const x = lg.staff.people[id]; return sum + (x && x.yrs > 0 ? x.sal : 0); }, 0);
  const support = SUPPORT_ORDER.reduce((sum, role) => sum + supportOf(lg, ab, role).reduce((a, x) => a + (x.yrs > 0 ? x.sal : 0), 0), 0);
  const total = ROLE_ORDER.reduce((sum, role) => sum + (s[role] && s[role].yrs > 0 ? s[role].sal : 0), 0) + support + scouts + (t.staffDead ?? 0);
  return { total, budget: STAFF_BUDGET, space: STAFF_BUDGET - total, dead: t.staffDead ?? 0 };
}

// ---------------------------------------------------------------------------
// Hiring, firing, extending
// ---------------------------------------------------------------------------

// Asking salary for a new deal: his market rate, a little more to leave a job.
export const askingSalary = (p) => snap(staffSalary(p.role, p.ovr) * (p.t ? 1.15 : 1));

// Fire: he goes to the market and this season's remaining salary stays on the
// books as dead money until the next season starts.
export function fireStaff(lg, id) {
  const p = lg.staff.people[id];
  const t = lg.teams[p.t];
  if (!t) return 'Not on a staff.';
  t.staffDead = (t.staffDead ?? 0) + (p.yrs > 0 ? p.sal : 0);
  if (p.role === 'am' || ROLES[p.role].tier) t.staff[p.role] = (t.staff[p.role] ?? []).filter((x) => x !== id);
  else t.staff[p.role] = null;
  p.t = null;
  p.yrs = 0;
  lg.staff.pool.push(id);
  applyStaff(lg, Object.keys(lg.teams).find((ab) => lg.teams[ab] === t));
  return null;
}

// Hire from the market into a role, replacing (and firing) whoever holds it.
export function hireStaff(lg, id, ab, yrs = 3) {
  const p = lg.staff.people[id];
  if (p.role === 'am') return hireScout(lg, id, ab, yrs);
  if (ROLES[p.role].tier) return hireSupport(lg, id, ab, yrs);
  if (!lg.staff.pool.includes(id)) return `${p.n} isn't available.`;
  const t = lg.teams[ab];
  const current = lg.staff.people[t.staff[p.role]];
  const salary = askingSalary(p);
  const pay = staffPayroll(lg, ab);
  // A replaced staffer's salary stays on the books this season as dead money,
  // so the new hire costs his full salary on top.
  const after = pay.total + salary;
  if (after > STAFF_BUDGET + 1e-9) {
    return `Over the staff budget: hiring ${p.n} at $${salary.toFixed(2)}M would put you at $${after.toFixed(2)}M of $${STAFF_BUDGET}M${current ? ` (${current.n}'s remaining salary stays on the books this season)` : ''}.`;
  }
  if (current) fireStaff(lg, current.id);
  lg.staff.pool = lg.staff.pool.filter((x) => x !== id);
  p.t = ab;
  p.sal = salary;
  p.yrs = yrs;
  t.staff[p.role] = id;
  applyStaff(lg, ab);
  return null;
}

// Support staff fill an empty seat under their department's head; with the
// seats full, someone has to be let go first.
export function hireSupport(lg, id, ab, yrs = 3) {
  const p = lg.staff.people[id];
  if (!lg.staff.pool.includes(id)) return `${p.n} isn't available.`;
  const role = ROLES[p.role];
  const t = lg.teams[ab];
  t.staff[p.role] ??= [];
  const seats = TIERS[role.tier].seats;
  if (t.staff[p.role].length >= seats) return `Your ${role.label.toLowerCase()} ${seats === 1 ? 'seat is' : 'seats are'} full. Let someone go first.`;
  const salary = askingSalary(p);
  const after = staffPayroll(lg, ab).total + salary;
  if (after > STAFF_BUDGET + 1e-9) return `Over the staff budget: hiring ${p.n} at $${salary.toFixed(2)}M would put you at $${after.toFixed(2)}M of $${STAFF_BUDGET}M.`;
  lg.staff.pool = lg.staff.pool.filter((x) => x !== id);
  p.t = ab;
  p.sal = salary;
  p.yrs = yrs;
  t.staff[p.role].push(id);
  applyStaff(lg, ab);
  return null;
}

// Swap a support staffer for someone from the market in one step. The one
// let go is paid out this season, as with any firing, so the budget has to
// hold the new salary on top.
export function replaceSupport(lg, oldId, id, ab, yrs = 3) {
  const old = lg.staff.people[oldId];
  const p = lg.staff.people[id];
  if (!old || old.t !== ab || old.role !== p?.role) return 'Pick someone for the same seat.';
  const salary = askingSalary(p);
  const after = staffPayroll(lg, ab).total + salary;
  if (after > STAFF_BUDGET + 1e-9) return `Over the staff budget: hiring ${p.n} at $${salary.toFixed(2)}M would put you at $${after.toFixed(2)}M of $${STAFF_BUDGET}M (${old.n}'s remaining salary stays on the books this season).`;
  fireStaff(lg, oldId);
  return hireSupport(lg, id, ab, yrs);
}

export function extendStaff(lg, id, yrs = 2) {
  const p = lg.staff.people[id];
  const salary = snap(staffSalary(p.role, p.ovr));
  const pay = staffPayroll(lg, p.t);
  if (pay.total - (p.yrs > 0 ? p.sal : 0) + salary > STAFF_BUDGET + 1e-9) return `Extending ${p.n} at $${salary.toFixed(2)}M would put you over the staff budget.`;
  p.sal = salary;
  p.yrs = Math.max(p.yrs, 0) + yrs;
  return null;
}

// ---------------------------------------------------------------------------
// Offseason
// ---------------------------------------------------------------------------

// Contracts lose a year; staff whose deals end leave AI clubs unless they're
// good and affordable; AI clubs fire head coaches after bad seasons; every
// vacancy is filled from the market. The user's expiring staff stay listed as
// expiring until the season starts (startSeasonStaff), so they can be extended.
export function staffOffseason(lg, pctByTeam) {
  if (!lg.staff) return [];
  const S = lg.staff.people;
  const news = [];
  for (const id of Object.keys(S)) {
    const p = S[id];
    if (p.t) p.yrs--;
    p.age++;
  }
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const t = lg.teams[ab];
    const pct = pctByTeam[ab] ?? 0.55;
    const hc = S[t.staff.hc];
    if (hc && (pct < 0.45 ? R() < 0.45 : pct < 0.5 ? R() < 0.18 : false)) {
      fireStaff(lg, hc.id);
      news.push({ ab, text: `${t.name} fire head coach ${hc.n}.` });
    }
    for (const role of ROLE_ORDER) {
      const p = S[t.staff[role]];
      if (p && p.yrs <= 0) {
        // Good staff usually re-sign; average ones often move on.
        if (R() < (p.ovr >= 78 ? 0.9 : p.ovr >= 70 ? 0.65 : 0.3)) { p.yrs = ri(2, 4); p.sal = staffSalary(role, p.ovr); }
        else {
          t.staff[role] = null; p.t = null; lg.staff.pool.push(p.id);
          if (role === 'hc') news.push({ ab, text: `${p.n} leaves ${t.name} as his contract ends.` });
        }
      }
    }
  }
  // Support staff: good ones usually re-sign with AI clubs.
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const t = lg.teams[ab];
    for (const role of SUPPORT_ORDER) {
      for (const id of [...(t.staff[role] ?? [])]) {
        const x = S[id];
        if (x && x.yrs <= 0) {
          if (R() < (x.ovr >= 74 ? 0.75 : 0.4)) { x.yrs = ri(2, 4); x.sal = staffSalary(role, x.ovr); }
          else { t.staff[role] = t.staff[role].filter((y) => y !== id); x.t = null; lg.staff.pool.push(id); }
        }
      }
    }
  }
  // Amateur scouts: expiring ones usually move on from AI clubs.
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const t = lg.teams[ab];
    for (const id of [...(t.staff.am ?? [])]) {
      const x = S[id];
      if (x && x.yrs <= 0) {
        if (R() < (x.ovr >= 72 ? 0.7 : 0.35)) { x.yrs = ri(2, 4); x.sal = staffSalary('am', x.ovr); }
        else { t.staff.am = t.staff.am.filter((y) => y !== id); x.t = null; lg.staff.pool.push(id); }
      }
    }
  }
  // Retirements from the market, then top it back up.
  lg.staff.pool = lg.staff.pool.filter((id) => {
    const p = S[id];
    if (p && p.age >= 70 && R() < 0.5) { delete S[id]; return false; }
    return !!p;
  });
  refillPool(lg);
  // AI vacancies: the best candidate they can afford, head coaches first.
  for (const role of ROLE_ORDER) {
    for (const ab of Object.keys(lg.teams)) {
      if (ab === lg.user || lg.teams[ab].staff[role]) continue;
      const options = lg.staff.pool.map((id) => S[id]).filter((p) => p.role === role).sort((a, b) => b.ovr - a.ovr);
      for (const p of options) {
        if (R() < 0.35) continue; // not everyone wants every job
        if (!hireStaff(lg, p.id, ab, ri(2, 4))) {
          if (role === 'hc') news.push({ ab, text: `${lg.teams[ab].name} hire ${p.n} as head coach.` });
          break;
        }
      }
      if (!lg.teams[ab].staff[role] && options[0]) hireStaff(lg, options[options.length - 1].id, ab, 2);
    }
  }
  // AI support vacancies: one of the better candidates they can afford.
  if (lg.staff.supv) {
    for (const role of SUPPORT_ORDER) {
      for (const ab of Object.keys(lg.teams)) {
        if (ab === lg.user) continue;
        let guard = 0;
        while ((lg.teams[ab].staff[role]?.length ?? 0) < TIERS[ROLES[role].tier].seats && guard++ < 4) {
          const options = lg.staff.pool.map((id) => S[id]).filter((p) => p.role === role).sort((a, b) => b.ovr - a.ovr);
          const x = options[Math.floor(R() * Math.min(3, options.length))];
          if (!x || hireSupport(lg, x.id, ab, ri(2, 4))) break;
        }
      }
      refillPool(lg);
    }
  }
  for (const ab of Object.keys(lg.teams)) if (ab !== lg.user) aiScouts(lg, ab);
  for (const ab of Object.keys(lg.teams)) applyStaff(lg, ab);
  return news;
}

// Start of a season: the user's staff whose deals ran out leave, dead money
// clears, morale resets to steady.
export function startSeasonStaff(lg) {
  if (!lg.staff) return;
  const S = lg.staff.people;
  const t = lg.teams[lg.user];
  if (t) {
    for (const role of ROLE_ORDER) {
      const p = S[t.staff[role]];
      if (p && p.yrs <= 0) { t.staff[role] = null; p.t = null; lg.staff.pool.push(p.id); }
    }
    for (const role of ['am', ...SUPPORT_ORDER]) {
      for (const id of [...(t.staff[role] ?? [])]) {
        const x = S[id];
        if (x && x.yrs <= 0) { t.staff[role] = t.staff[role].filter((y) => y !== id); x.t = null; lg.staff.pool.push(id); }
      }
    }
  }
  for (const ab of Object.keys(lg.teams)) {
    lg.teams[ab].staffDead = 0;
    lg.teams[ab].morale = 50;
    applyStaff(lg, ab);
  }
}

export function moraleLabel(m) {
  if (m == null) return null;
  return m >= 68 ? 'Flying high' : m >= 57 ? 'Confident' : m >= 44 ? 'Steady' : m >= 33 ? 'Frustrated' : 'Low';
}

// ---------------------------------------------------------------------------
// Scouting
// ---------------------------------------------------------------------------

// Amateur scouts work under the director of scouting, each covering one
// region. How many a club can carry depends on its Scouting Wing. Together
// they sharpen every read (more so under a good director), and a scout who
// covers a prospect's region gives a much closer look at him, and a better
// chance of spotting him as a late bloomer. Regions nobody covers get
// noisier reads.
// Canada and the US are scouted league by league (the three CHL leagues; the
// USHL, college, the national program and prep schools); Europe by country.
export const REGIONS = {
  whl: 'WHL', ohl: 'OHL', qmjhl: 'QMJHL', ushl: 'USHL', ncaa: 'NCAA', ntdp: 'US NTDP', prep: 'US prep & high school',
  swe: 'Sweden', fin: 'Finland', rus: 'Russia', eur: 'Central Europe',
};
// Short names for the map.
export const REGION_SHORT = { ...REGIONS, prep: 'Prep' };
export const REGION_ORDER = ['whl', 'ohl', 'qmjhl', 'ushl', 'ncaa', 'ntdp', 'prep', 'swe', 'fin', 'rus', 'eur'];
// Share of a draft class from each, roughly as in recent drafts.
const REGION_WEIGHTS = [['whl', 0.16], ['ohl', 0.17], ['qmjhl', 0.12], ['ushl', 0.07], ['ncaa', 0.06], ['ntdp', 0.06], ['prep', 0.03], ['swe', 0.1], ['fin', 0.07], ['rus', 0.1], ['eur', 0.06]];
export const REGION_SHARE = Object.fromEntries(REGION_WEIGHTS);

// Stable randomness keyed by text: the same prospect gets the same read error
// every time it's read, so reads settle toward the truth as knowledge grows
// instead of jumping around.
const hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
export const stableU = (key) => (hashStr(String(key)) % 1000003) / 1000003;
const stableN = (key) => (stableU(`${key}a`) + stableU(`${key}b`) + stableU(`${key}c`) - 1.5) / 0.5;

// Knowledge: how well the user's club knows a prospect in the class, 0-1
// (`p.kn`). It starts from the director and any scout on his region, grows
// through the season where scouts cover him (gm.js), and jumps at events and
// interviews. Reads, rating ranges and reports all follow it.
export function startKnowledge(lg, ab, p) {
  const cover = coverOf(lg, ab, p);
  return clamp(0.1 + (deptRating(lg, ab, 'sc', 'acc', regionOf(p)) - 50) / 250 + (cover ? 0.15 * famOf(cover) : 0), 0.05, 0.4);
}
// A day of scouting: where a scout covers a prospect's region, he learns
// more about him, faster for a better and more settled scout, and a little
// faster under a good regional head.
export function dayKnowledge(lg, ab, p) {
  const cover = coverOf(lg, ab, p);
  if (!cover) return 0.0008 + networkInsight(lg, ab) * 0.002;
  const head = supportOf(lg, ab, AREAS[areaOf(regionOf(p))].role)[0];
  return 0.0045 * famOf(cover) * (cover.r.acc / 75) * (1 + ((head?.r.acc ?? SUPPORT_VACANT) - 70) / 150);
}
// A rating as the user sees it on a prospect in the class: a range that
// narrows, and centres on the truth, as knowledge grows. Null when there's no
// fog (not a draft prospect).
export function knownRange(p, value, salt) {
  if (p.t !== 'DRAFT' || value == null) return null;
  const kn = p.kn ?? 0.25;
  const half = Math.round(2 + 11 * (1 - kn));
  const off = stableN(`${p.id}:${salt}`) * 2.5 * (1 - kn);
  return [Math.round(clamp(value + off - half, 30, 99)), Math.round(clamp(value + off + half, 30, 99))];
}
// A prospect's overall as the user sees it: the range text, and a stand-in
// (the middle of it) for picking his ability tier, so the tier doesn't give
// the true rating away.
export function seenOvr(p, ovr) {
  const r = knownRange(p, ovr, 'ovr');
  return r ? { text: `${r[0]}–${r[1]}`, as: { pos: p.pos, ovr: Math.round((r[0] + r[1]) / 2) } } : { text: String(ovr), as: p };
}
export const knowLabel = (kn) => (kn == null ? 'Unknown' : kn >= 0.8 ? 'Well known' : kn >= 0.55 ? 'Solid book' : kn >= 0.3 ? 'Some viewings' : 'Barely seen');
export const REGION_LEAGUES = {
  whl: 'Western Canada and the US Pacific Northwest', ohl: 'Ontario', qmjhl: 'Quebec and the Maritimes',
  ushl: 'The Midwest junior league', ncaa: 'College hockey', ntdp: 'USA Hockey\'s national program (U17, U18)', prep: 'Minnesota high schools and the prep schools',
  swe: 'J20 Nationell · SHL', fin: 'U20 SM-sarja · Liiga', rus: 'MHL · KHL', eur: 'Czechia · Slovakia · Switzerland · Germany · Austria',
};
// Saves from before the split: where an old region's scouts go.
const OLD_REGION = { chl: ['whl', 'ohl', 'qmjhl'], usa: ['ushl', 'ncaa', 'ntdp'] };

// Familiarity: how well a scout knows the region he's working. A scout sent
// somewhere new starts at 30% and builds up over about three weeks of the
// season (tickScouts); outside his home region he tops out at 85%. Coverage
// counts for as much as he knows the region.
export const famOf = (x) => x?.fam ?? 1;
export const famCap = (x) => (x.reg === (x.home ?? x.reg) ? 1 : 0.85);
export function sendScout(lg, id, reg) {
  const x = lg.staff.people[id];
  if (!x || x.role !== 'am' || !x.t) return 'Not one of your scouts.';
  if (!REGIONS[reg]) return 'Unknown region.';
  if (x.reg === reg) return `${x.n} is already scouting ${REGIONS[reg]}.`;
  x.home ??= x.reg;
  x.reg = reg;
  // Back home he finds his feet quicker.
  x.fam = reg === x.home ? 0.6 : 0.3;
  return null;
}
export function tickScouts(lg, days = 1) {
  for (const x of Object.values(lg.staff?.people ?? {})) {
    if (x.role !== 'am' || !x.t || famOf(x) >= famCap(x)) continue;
    x.fam = Math.min(famCap(x), famOf(x) + 0.035 * days);
  }
}
export function pickRegion() {
  let r = R();
  for (const [k, w] of REGION_WEIGHTS) { if ((r -= w) < 0) return k; }
  return 'ohl';
}
// A prospect's region: set on generated prospects, read from a real one's club.
export function regionOf(p) {
  // A stored region from before the Canada/US split falls through to the club.
  if (p.reg && REGIONS[p.reg]) return p.reg;
  const c = p.club ?? '';
  if (/\(WHL\)/.test(c)) return 'whl';
  if (/\(OHL\)/.test(c)) return 'ohl';
  if (/QMJHL/.test(c)) return 'qmjhl';
  if (/USHL/.test(c)) return 'ushl';
  if (/NCAA/.test(c)) return 'ncaa';
  if (/USNTDP|NTDP/.test(c)) return 'ntdp';
  if (/High School|Prep/.test(c)) return 'prep';
  if (/Sweden|SHL|J20/.test(c)) return 'swe';
  if (/Finland|Liiga|U20 \(Fin/.test(c)) return 'fin';
  if (/MHL|KHL|VHL|Russia/.test(c)) return 'rus';
  if (/Czech|Slovak|NL\)|DEL|Switzerland|Germany|Austria|Swiss/.test(c)) return 'eur';
  return OLD_REGION[p.reg]?.[0] ?? 'ohl';
}

const AM_POOL = 16;
// Seats for amateur scouts come from the Scouting Wing (facilities.js).
export const scoutSeats = (lg, ab) => SCOUT_SEATS[Math.max(0, Math.min(5, levelOf(lg, ab, 'scouting') ?? 0))];
export const scoutsOf = (lg, ab) => (lg.teams[ab]?.staff?.am ?? []).map((id) => lg.staff?.people[id]).filter(Boolean);

export function hireScout(lg, id, ab, yrs = 3) {
  const p = lg.staff.people[id];
  if (!lg.staff.pool.includes(id)) return `${p.n} isn't available.`;
  const t = lg.teams[ab];
  t.staff.am ??= [];
  const seats = scoutSeats(lg, ab);
  if (t.staff.am.length >= seats) return `Your scouting staff is full (${seats}). Upgrade the Scouting Wing for more seats, or let a scout go.`;
  const salary = askingSalary(p);
  const after = staffPayroll(lg, ab).total + salary;
  if (after > STAFF_BUDGET + 1e-9) return `Over the staff budget: hiring ${p.n} at $${salary.toFixed(2)}M would put you at $${after.toFixed(2)}M of $${STAFF_BUDGET}M.`;
  lg.staff.pool = lg.staff.pool.filter((x) => x !== id);
  p.t = ab;
  p.sal = salary;
  p.yrs = yrs;
  t.staff.am.push(id);
  return null;
}

// An AI club fills its seats with whoever fits, a few regions at a time.
function aiScouts(lg, ab) {
  const t = lg.teams[ab];
  t.staff.am ??= [];
  const S = lg.staff.people;
  const want = Math.max(1, Math.round(scoutSeats(lg, ab) * rnd(0.5, 1)));
  let guard = 0;
  while (t.staff.am.length < want && guard++ < 10) {
    const have = new Set(scoutsOf(lg, ab).map((x) => x.reg));
    const options = lg.staff.pool.map((id) => S[id]).filter((x) => x?.role === 'am').sort((a, b) => (have.has(a.reg) - have.has(b.reg)) || b.ovr - a.ovr);
    const pickOne = options[Math.floor(R() * Math.min(3, options.length))];
    if (!pickOne) { refillPool(lg); continue; }
    if (hireScout(lg, pickOne.id, ab, ri(2, 4))) break;
  }
}

// Saves from before amateur scouts: every club gets a start on a network.
// Canadian junior and US scouts from before the split each take one of the
// new leagues (their home with them).
function splitRegions(lg) {
  lg.staff.amv = 2;
  for (const x of Object.values(lg.staff.people)) {
    if (x.role !== 'am') continue;
    if (OLD_REGION[x.home]) x.home = pick(OLD_REGION[x.home]);
    if (OLD_REGION[x.reg]) x.reg = x.home && REGIONS[x.home] ? x.home : pick(OLD_REGION[x.reg]);
    x.home ??= x.reg;
  }
}

function ensureScouts(lg) {
  lg.staff.amv = 2;
  for (const ab of Object.keys(lg.teams)) lg.teams[ab].staff.am ??= [];
  // The user first, and the market refilled before each club, so nobody
  // finds it picked clean.
  const order = Object.keys(lg.teams).sort((x, y) => (y === lg.user) - (x === lg.user));
  for (const ab of order) {
    refillPool(lg);
    if (ab === lg.user) {
      // The user starts with one scout in the biggest region, to show how it works.
      const first = lg.staff.pool.map((id) => lg.staff.people[id]).find((x) => x?.role === 'am' && x.reg === 'ohl');
      if (first) hireScout(lg, first.id, ab, 2);
    } else aiScouts(lg, ab);
  }
  refillPool(lg);
}

// The network's lift on every read: each scout above a replacement 50 adds a
// little, scaled by how well the director runs them.
export function networkInsight(lg, ab) {
  const lead = 0.6 + (deptRating(lg, ab, 'sc', 'acc') - 45) / 100;
  return scoutsOf(lg, ab).reduce((t, x) => t + Math.max(0, x.r.acc - 45) / 100 * 0.07, 0) * lead;
}
// The scout covering a prospect's region, if any (the best one).
export function coverOf(lg, ab, p) {
  const reg = regionOf(p);
  return scoutsOf(lg, ab).filter((x) => x.reg === reg).sort((a, b) => b.ovr * famOf(b) - a.ovr * famOf(a))[0] ?? null;
}

// How a club's scouts read a prospect. Better accuracy means less noise and
// a partial look at the truth (the hidden ceiling) behind the consensus
// projection; poor scouts can badly over- or underrate someone.
export function scoutRead(lg, ab, p) {
  const acc = deptRating(lg, ab, 'sc', 'acc', regionOf(p));
  const cover = coverOf(lg, ab, p);
  const fam = cover ? famOf(cover) : 0;
  const kn = p.kn ?? 0;
  const key = `${ab}:${p.id}`;
  const insight = clamp(scoutInsight(lg, ab) + (cover ? (0.08 + (cover.r.acc - 50) / 250) * fam : 0) + kn * 0.3, 0, 0.85);
  const sd = (95 - acc) * 0.15 * (cover ? 1.1 - 0.55 * fam : scoutsOf(lg, ab).length ? 1.1 : 1.2) * (1 - kn * 0.6);
  const ceil = p.ceil ?? p.pot;
  const pot = Math.round(clamp(p.pot + (ceil - p.pot) * insight + stableN(`${key}:pot`) * sd, 50, 99));
  const truth = ceil >= p.pot - 1 ? 1 : 0;
  const lik = Math.round(clamp(p.lik + (truth - p.lik) * insight + stableN(`${key}:lik`) * (95 - acc) * 0.004 * (1 - kn * 0.6), 0.05, 0.97) * 100) / 100;
  // A boom-or-bust prospect: the consensus sees a long shot; scouts who look
  // closely (sharp reads, and above all a scout in his region) see the Elite
  // upside and the long odds that come with it.
  if (p.raw) {
    const sees = clamp(0.08 + insight * 0.9 + (cover ? 0.3 * fam : 0), 0, 0.9);
    if (stableU(`${key}:raw`) < sees) {
      return { pot: Math.round(clamp(p.raw.hi + stableN(`${key}:rawpot`) * 1.2, p.pot + 4, 99)), lik: Math.round(clamp(0.16 + stableN(`${key}:rawlik`) * 0.04, 0.08, 0.28) * 100) / 100, by: cover?.id ?? null, raw: true };
    }
  }
  return { pot, lik, by: cover?.id ?? null };
}
// Chance a club's scouts spot a late bloomer the consensus board has too low;
// with a prospect, a scout covering his region helps.
export function gemChance(lg, ab, p = null) {
  const net = scoutsOf(lg, ab).reduce((t, x) => t + Math.max(0, x.r.eye - 50) / 100 * 0.04, 0);
  const cover = p ? coverOf(lg, ab, p) : null;
  const local = cover ? (0.1 + Math.max(0, cover.r.eye - 50) / 200) * famOf(cover) : 0;
  return clamp((deptRating(lg, ab, 'sc', 'eye', p ? regionOf(p) : null) - 45) / 60 + (lg.teams[ab] ? facilityMods(lg, ab).gem : 0) + net + local, 0.05, 0.9);
}
export const scoutInsight = (lg, ab) => clamp(((lg.teams[ab] ? deptRating(lg, ab, 'sc', 'acc') : 55) - 45) / 100 + (lg.teams[ab] ? facilityMods(lg, ab).scout : 0) + (lg.teams[ab] ? networkInsight(lg, ab) : 0), 0, 0.65);
