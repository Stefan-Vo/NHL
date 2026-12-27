// ---------------------------------------------------------------------------
// Facilities: the club's campus. Buildings sit on plots, levels 0-5, where
// 0 is an empty plot. Every club has an Arena, a Practice Facility and a
// Headquarters; the rest vary by club at the start of a career, and some can
// only be built once the club has earned them (requirements below). Campus
// layouts differ too.
//
// Major buildings (Arena, Practice Facility) have rooms, each upgraded on its
// own up to the building's level. The Arena's Trophy Room shows the club's
// history: real Stanley Cups before the career, and everything won since.
//
// Headquarters is the hockey-operations building, with wings joined to it
// (Analytics, Scouting, Front Office). Each wing is a building of its own for
// levels and effects, but can't be built higher than the HQ it hangs off.
//
// Level 3 of a standard building is league average and changes nothing; an
// empty plot plays like level 1. Hall of Fame, Community Rink and rooms only
// add. Effects reach the sim through staff.js applyStaff (t.cm) and gm.js
// hooks (retirements, free-agent price, scouting, revenue).
// ---------------------------------------------------------------------------

import { clamp } from './engine.js';

const R = Math.random;
const ri = (a, b) => Math.floor(a + R() * (b - a + 1));

function signed(v, unit = '') {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? '±0' : `${r > 0 ? '+' : ''}${r}${unit}`;
}

// ---------------------------------------------------------------------------
// Club history: real Stanley Cups before any career starts (through 2026).
// ---------------------------------------------------------------------------

export const REAL_CUPS = {
  MTL: [1916, 1924, 1930, 1931, 1944, 1946, 1953, 1956, 1957, 1958, 1959, 1960, 1965, 1966, 1968, 1969, 1971, 1973, 1976, 1977, 1978, 1979, 1986, 1993],
  TOR: [1918, 1922, 1932, 1942, 1945, 1947, 1948, 1949, 1951, 1962, 1963, 1964, 1967],
  DET: [1936, 1937, 1943, 1950, 1952, 1954, 1955, 1997, 1998, 2002, 2008],
  BOS: [1929, 1939, 1941, 1970, 1972, 2011],
  CHI: [1934, 1938, 1961, 2010, 2013, 2015],
  EDM: [1984, 1985, 1987, 1988, 1990],
  PIT: [1991, 1992, 2009, 2016, 2017],
  NYR: [1928, 1933, 1940, 1994],
  NYI: [1980, 1981, 1982, 1983],
  NJD: [1995, 2000, 2003],
  COL: [1996, 2001, 2022],
  TBL: [2004, 2020, 2021],
  LAK: [2012, 2014],
  PHI: [1974, 1975],
  FLA: [2024, 2025],
  CAR: [2006, 2026],
  ANA: [2007], CGY: [1989], DAL: [1999], STL: [2019], WSH: [2018], VGK: [2023],
};

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

// Requirements to build a plot for the first time. Each returns
// { label, met }; all must be met.
const req = {
  level: (key, n) => (lg, ab) => ({ label: `${BUILDINGS[key].label} at level ${n}`, met: levelOf(lg, ab, key) >= n }),
  seasons: (n) => (lg, ab) => ({ label: `Complete ${n} season${n > 1 ? 's' : ''}`, met: (lg.teams[ab].fac.hist?.seasons ?? 0) >= n }),
  land: (key) => (lg, ab) => ({ label: `Own the ${LAND[key].label}`, met: !!lg.teams[ab].fac.land?.[key] }),
  legacy: () => (lg, ab) => {
    const h = lg.teams[ab].fac.hist ?? {};
    return { label: 'Win a Stanley Cup, or make the playoffs 3 times', met: (h.cups?.length ?? 0) >= 1 || (h.playoffs ?? 0) >= 3 };
  },
};

export const BUILDINGS = {
  arena: {
    label: 'Arena', short: 'Arena', major: true,
    blurb: 'Capacity, sightlines and atmosphere. A louder building is worth a little on home ice, and a bigger one sells more tickets. Its rooms can only be as good as the building around them.',
    cost: [30, 45, 65, 90], build: 0, days: 45,
    effect: (lv) => `Home-ice edge ${signed((lv - 3) * 0.4)} · tickets $${16 + lv * 4}M a season`,
    rooms: ['trophy', 'locker', 'gym', 'recovery', 'vip', 'store'],
  },
  practice: {
    label: 'Practice Facility', short: 'Practice', major: true,
    blurb: 'Ice time on demand and the coaches to use it. Young players develop faster.',
    cost: [10, 15, 22, 30], build: 0, days: 25,
    effect: (lv) => `Players 25 and under ${signed((lv - 3) * 0.15)} a year per attribute`,
    rooms: ['rink', 'skills', 'film', 'weights'],
  },
  hq: {
    label: 'Headquarters', short: 'HQ', core: true,
    blurb: "Hockey operations under one roof: the GM's office, the coaches' offices and the wings built onto it. A bigger headquarters has room for bigger wings.",
    cost: [8, 12, 18, 26], build: 0, days: 20,
    effect: (lv) => `Wings can be built up to level ${lv}`,
    wings: ['analytics', 'scouting', 'office'],
  },
  training: {
    label: 'Performance Center', short: 'Performance',
    blurb: 'Strength, conditioning and sports science. Veterans hold their level longer.',
    cost: [8, 12, 18, 26], build: 12, days: 20,
    effect: (lv) => `Veterans' decline ${signed(-(lv - 3) * 5, '%')}`,
  },
  medical: {
    label: 'Sports Medicine', short: 'Medical',
    blurb: 'Treatment, recovery and long-term care. Players stay healthier and play longer before retiring.',
    cost: [8, 12, 18, 26], build: 12, days: 20,
    effect: (lv) => `Retirement chance ${signed(-(lv - 3) * 8, '%')} for your veterans`,
  },
  analytics: {
    label: 'Analytics Wing', short: 'Analytics', wing: 'hq',
    blurb: 'Video room, tracking data and an analytics staff feeding the coaches. Sharper systems and special teams.',
    cost: [6, 10, 15, 22], build: 10, days: 15,
    effect: (lv) => `Special teams ${signed((lv - 3) * 1.5, '%')} · defence ${signed((lv - 3) * 0.2)}`,
    requires: [req.level('practice', 2)],
  },
  lounge: {
    label: "Players' Lounge", short: 'Lounge',
    blurb: 'Family room and player amenities. Keeps the room together and appeals to free agents.',
    cost: [5, 8, 12, 18], build: 8, days: 15,
    effect: (lv) => `Morale steadier after losses · free agents ask ${signed(-(lv - 3) * 1.5, '%')}`,
  },
  scouting: {
    label: 'Scouting Wing', short: 'Scouting', wing: 'hq',
    blurb: 'Video library, travel budget and a bigger amateur staff. Better reads on draft prospects.',
    cost: [6, 10, 15, 22], build: 10, days: 15,
    effect: (lv) => `Room for ${SCOUT_SEATS[lv]} amateur scouts · accuracy ${signed((lv - 3) * 4, '%')} · spots ${signed((lv - 3) * 6, '%')} more late bloomers`,
  },
  office: {
    label: 'Front Office Wing', short: 'Front Office', wing: 'hq',
    blurb: 'Business operations: ticket sales, sponsorships and partnerships, run from the front of the building.',
    cost: [5, 8, 12, 18], build: 8, days: 15,
    effect: (lv) => `Revenue $${lv * 1.5}M a season`,
  },
  academy: {
    label: 'Youth Academy', short: 'Academy',
    blurb: "The farm team's rink and development program. Prospects in the minors develop faster.",
    cost: [8, 12, 18, 26], build: 14, days: 25,
    effect: (lv) => `Minor leaguers ${signed((lv - 3) * 0.25)} a year per attribute`,
    requires: [req.level('practice', 3)],
  },
  fanzone: {
    label: 'Fan Plaza', short: 'Fan Plaza',
    blurb: 'Team store, restaurants and the outdoor plaza. More revenue for future projects.',
    cost: [6, 9, 14, 20], build: 10, days: 15,
    effect: (lv) => `Revenue $${lv * 3}M a season`,
    requires: [req.level('arena', 3)],
  },
  hall: {
    label: 'Hall of Fame', short: 'Hall of Fame', bonus: true,
    blurb: "A museum for the club's legends. Earned, not bought: it opens once the club has a history worth showing.",
    cost: [10, 14, 20, 28], build: 16, days: 25,
    effect: (lv) => (lv ? `Morale ${signed(lv * 0.05)} · free agents ask ${signed(-lv * 0.8, '%')} · revenue $${lv * 2}M a season` : 'Not built yet'),
    requires: [req.legacy()],
  },
  community: {
    label: 'Community Rink', short: 'Community', bonus: true,
    blurb: 'A public rink and youth program in the neighbourhood. Grows the fan base and feeds the pipeline.',
    cost: [5, 8, 12, 18], build: 8, days: 15,
    effect: (lv) => (lv ? `Revenue $${lv * 1.5}M a season · minor leaguers ${signed(lv * 0.05)} a year` : 'Not built yet'),
    requires: [req.seasons(2), req.level('fanzone', 1)],
  },
  // On expansion land (LAND below): bought first, then built.
  parking: {
    label: 'Parking Garage', short: 'Parking', bonus: true,
    blurb: 'A multi-level garage beside the rink. Every game night pays for it.',
    cost: [6, 9, 13, 18], build: 10, days: 15,
    effect: (lv) => (lv ? `Revenue $${lv * 2}M a season` : 'Not built yet'),
    requires: [req.land('east')],
  },
  residences: {
    label: 'Player Residences', short: 'Residences', bonus: true,
    blurb: 'Apartments for young players and new arrivals, a short walk from the rink. Players settle in faster.',
    cost: [8, 12, 17, 24], build: 14, days: 20,
    effect: (lv) => (lv ? `Free agents ask ${signed(-lv * 1, '%')} · morale ${signed(lv * 0.03)}` : 'Not built yet'),
    requires: [req.land('south')],
  },
  goalie: {
    label: 'Goalie Training Center', short: 'Goalie Ctr', bonus: true,
    blurb: 'A dedicated crease, shooting machines and video for the goaltenders.',
    cost: [7, 10, 15, 21], build: 12, days: 18,
    effect: (lv) => (lv ? `Goalies ${signed(lv * 0.12)} a year in development · ${signed(lv * 0.1)} in games` : 'Not built yet'),
    requires: [req.land('south')],
  },
  broadcast: {
    label: 'Broadcast Studio', short: 'Broadcast', bonus: true,
    blurb: "The club's own TV and streaming studio. Content, sponsors and a bigger audience.",
    cost: [8, 12, 17, 24], build: 12, days: 18,
    effect: (lv) => (lv ? `Revenue $${lv * 2.5}M a season` : 'Not built yet'),
    requires: [req.land('east')],
  },
  stadium: {
    label: 'Outdoor Stadium', short: 'Stadium', bonus: true,
    blurb: 'An open-air bowl for outdoor games and events. A draw for fans and a point of pride for the room.',
    cost: [15, 22, 32, 45], build: 25, days: 35,
    effect: (lv) => (lv ? `Revenue $${lv * 3}M a season · home-ice edge ${signed(lv * 0.1)} · morale ${signed(lv * 0.03)}` : 'Not built yet'),
    requires: [req.land('corner')],
  },
};
// Amateur scout seats (staff.js) by Scouting Wing level, 0 = not built.
export const SCOUT_SEATS = [1, 2, 3, 4, 5, 7];

export const BUILDING_ORDER = ['arena', 'practice', 'hq', 'analytics', 'scouting', 'office', 'training', 'medical', 'lounge', 'academy','fanzone', 'hall', 'community', 'parking', 'residences', 'goalie', 'broadcast', 'stadium'];

// Expansion land: parcels beyond the original grounds, bought once, which
// open new building plots. Regions are on the base plan (mirrored with it).
// South Field is the team campus's; the other two are the arena district's.
export const LAND = {
  east: {
    label: 'East Lot', cost: 20, region: { x: 39.35, y: 0, w: 6.65, d: 15.15 },
    blurb: 'Room in the arena district for a parking garage and a broadcast studio.', holds: ['parking', 'broadcast'],
    requires: [req.seasons(1)],
  },
  south: {
    label: 'South Field', cost: 30, region: { x: 0, y: 15.6, w: 17.6, d: 4.4 },
    blurb: 'Space on the team campus for a goalie training center and player residences.', holds: ['goalie', 'residences'],
    requires: [req.level('practice', 3)],
  },
  corner: {
    label: 'Riverside Corner', cost: 45, region: { x: 39.35, y: 15.6, w: 6.65, d: 4.4 },
    blurb: 'A waterfront site at the end of the arena district, big enough for an outdoor stadium.', holds: ['stadium'],
    requires: [req.seasons(2), req.level('fanzone', 2)],
  },
};
export const LAND_ORDER = ['east', 'south', 'corner'];
// Which parcel a building sits on, if any.
export const LAND_OF = Object.fromEntries(Object.entries(LAND).flatMap(([k, L]) => L.holds.map((b) => [b, k])));
export const landRequirements = (lg, ab, key) => LAND[key].requires.map((f) => f(lg, ab));
export const ownsLand = (lg, ab, key) => !!lg.teams[ab]?.fac?.land?.[key];

// Buy a parcel: immediate, paid from club funds.
export function buyLand(lg, ab, key) {
  const f = lg.teams[ab].fac;
  const L = LAND[key];
  if (f.land?.[key]) return `You already own the ${L.label}.`;
  const missing = landRequirements(lg, ab, key).filter((r) => !r.met);
  if (missing.length) return `Not available yet: ${missing.map((r) => r.label).join('; ')}.`;
  if (f.funds < L.cost - 1e-9) return `Not enough club funds: the ${L.label} costs $${L.cost}M and you have $${f.funds.toFixed(1)}M.`;
  f.funds = Math.round((f.funds - L.cost) * 10) / 10;
  (f.land ??= {})[key] = true;
  return null;
}
export const MAX_LEVEL = 5;
const OFFSEASON_DAYS = 30;

// Rooms inside major buildings. Each level adds its effect; a room can't be
// better than its building. Costs are per level.
export const ROOMS = {
  trophy: { label: 'Trophy Room', blurb: "Banners, trophies and retired numbers: the club's history on display. A bigger room shows more of it, and legacy draws players.", cost: 3, days: 8, effect: (lv) => `Free agents ask ${signed(-lv * 0.5, '%')} · morale ${signed(lv * 0.01)}` },
  locker: { label: 'Locker Room', blurb: 'Where the team is a team. A better room keeps morale up through slumps.', cost: 3, days: 8, effect: (lv) => `Morale after losses ${signed(lv * 0.04)}` },
  gym: { label: 'Training Facilities', blurb: "The arena's game-day gym and warm-up space.", cost: 3, days: 8, effect: (lv) => `Veterans' decline ${signed(-lv * 2, '%')}` },
  recovery: { label: 'Medical & Recovery', blurb: 'Treatment rooms, cold tubs and a recovery staff at the rink.', cost: 3, days: 8, effect: (lv) => `Retirement chance ${signed(-lv * 3, '%')}` },
  vip: { label: 'VIP Areas', blurb: 'Suites, clubs and premium seating.', cost: 4, days: 10, effect: (lv) => `Revenue $${lv * 1.5}M a season` },
  store: { label: 'Team Store', blurb: 'Jerseys, gear and the flagship shop.', cost: 2, days: 6, effect: (lv) => `Revenue $${lv * 1}M a season` },
  rink: { label: 'Main Rink', blurb: 'The practice sheet itself: ice quality, boards and space for full-speed drills.', cost: 3, days: 8, effect: (lv) => `Players 25 and under ${signed(lv * 0.04)} a year` },
  skills: { label: 'Skills Room', blurb: 'Shooting lanes, stickhandling pads and synthetic ice.', cost: 3, days: 8, effect: (lv) => `Players 25 and under ${signed(lv * 0.03)} a year` },
  film: { label: 'Film Room', blurb: 'Where the coaches teach systems and special teams.', cost: 2, days: 6, effect: (lv) => `Special teams ${signed(lv * 0.4, '%')}` },
  weights: { label: 'Weight Room', blurb: 'Strength work between practices.', cost: 2, days: 6, effect: (lv) => `Veterans' decline ${signed(-lv * 1.5, '%')}` },
};
export const roomCost = (room, lv) => ROOMS[room].cost * (lv + 1);

// ---------------------------------------------------------------------------
// Campus layouts: one base plan, mirrored into four variants so clubs'
// campuses differ. Grid is 46 x 20 in two areas joined by a boulevard:
//   Team Campus    x 0-17.6   hockey operations: HQ and its wings, the
//                             practice rink, training, medical, the lounge
//                             and the academy, round a campus green; South
//                             Field below it.
//   the boulevard  x 17.6-24  a tree-lined avenue out of the campus, down
//                             the road to
//   Arena District x 24-46    the Arena on its forecourt, the Fan Plaza, the
//                             Hall of Fame and the Community Rink; the East
//                             Lot and Riverside Corner beyond.
// Room between buildings is left for roads (campus.js).
// ---------------------------------------------------------------------------

const BASE_PLAN = {
  // Team Campus. Headquarters (hq, analytics, scouting, office) and the
  // academy are placed by campusPlan: see HQ_BLOCKS below.
  practice: { x: 0.8, y: 0.8, w: 3.6, d: 2.3 },
  training: { x: 6.2, y: 0.8, w: 2.4, d: 2.0 },
  medical: { x: 10.4, y: 0.8, w: 2.2, d: 2.0 },
  lounge: { x: 14.4, y: 0.9, w: 2.4, d: 2.2 },
  goalie: { x: 1.4, y: 16.6, w: 3.2, d: 2.6 },
  residences: { x: 8.0, y: 16.3, w: 3.2, d: 3.4 },
  // Arena District.
  arena: { cx: 31.6, cy: 6.7, a: 3.3, b: 2.7 },
  fanzone: { x: 25.4, y: 13.0, w: 4.2, d: 1.8 },
  hall: { x: 30.6, y: 13.1, w: 2.6, d: 1.6 },
  community: { x: 35.0, y: 12.8, w: 2.8, d: 2.2 },
  parking: { x: 40.6, y: 1.0, w: 4.4, d: 3.0 },
  broadcast: { x: 40.8, y: 6.4, w: 3.6, d: 2.6 },
  stadium: { x: 40.2, y: 16.0, w: 5.2, d: 3.6 },
};
export const PLAN_W = 46, PLAN_H = 20;

// The two areas, on the base plan (mirrored with it, see areasOf).
export const AREAS = {
  campus: { label: 'Team Campus', region: { x: 0, y: 0, w: 17.6, d: 20 } },
  district: { label: 'Arena District', region: { x: 24, y: 0, w: 22, d: 20 } },
};
export const AREA_ORDER = ['campus', 'district'];
export function areasOf(variant = 0) {
  const fx = variant === 1 || variant === 3, fy = variant === 2 || variant === 3;
  return Object.fromEntries(AREA_ORDER.map((k) => {
    const r = AREAS[k].region;
    return [k, { ...AREAS[k], region: { ...r, x: fx ? PLAN_W - r.x - r.w : r.x, y: fy ? PLAN_H - r.y - r.d : r.y } }];
  }));
}

// The two campus blocks either side of the campus green. Headquarters goes in
// whichever one ends up on the campus's west in a layout, so its Front Office
// wing (on the HQ's east side) faces the green and the camera (the map looks
// from the south-east); the academy takes the other. Each wing's plot touches
// the HQ on one edge and is the most it can grow to; the map grows it out
// from that edge as it levels up.
const HQ_BLOCKS = { west: { x: 0.2, y: 4.5, w: 4.3, d: 7.1 }, east: { x: 13.5, y: 4.5, w: 3.6, d: 7.1 } };
function hqCluster(b) {
  const core = { w: 2.3, d: 2.9 };
  const office = { w: 1.25, d: 2.1 };
  core.x = b.x + b.w - office.w - core.w;
  core.y = b.y + (b.d - core.d) / 2;
  const wingW = core.w - 0.2;
  return {
    hq: core,
    office: { ...office, x: core.x + core.w, y: core.y + (core.d - office.d) / 2 },
    analytics: { x: core.x + 0.1, y: b.y + 0.1, w: wingW, d: core.y - b.y - 0.1 },
    scouting: { x: core.x + 0.1, y: core.y + core.d, w: wingW, d: b.y + b.d - 0.1 - (core.y + core.d) },
  };
}
export function campusPlan(variant = 0) {
  const fx = variant === 1 || variant === 3, fy = variant === 2 || variant === 3;
  const flip = (r) => ({ ...r, x: fx ? PLAN_W - r.x - r.w : r.x, y: fy ? PLAN_H - r.y - r.d : r.y });
  const out = {};
  for (const [k, r] of Object.entries(BASE_PLAN)) {
    if (k === 'arena') out[k] = { ...r, cx: fx ? PLAN_W - r.cx : r.cx, cy: fy ? PLAN_H - r.cy : r.cy };
    else out[k] = flip(r);
  }
  // Expansion parcels, keyed land:<key>.
  for (const [k, L] of Object.entries(LAND)) out[`land:${k}`] = flip(L.region);
  // Headquarters on the campus's west, the academy on its east (HQ_BLOCKS).
  const west = flip(HQ_BLOCKS.west), east = flip(HQ_BLOCKS.east);
  const hqBlock = fx ? east : west, acBlock = fx ? west : east;
  Object.assign(out, hqCluster(hqBlock));
  // The academy's outdoor rink sits on the side toward the boulevard, so
  // leave room there.
  out.academy = { x: acBlock.x + (acBlock.w - 2.4) / 2, y: fy ? acBlock.y + acBlock.d - 0.9 - 2.4 : acBlock.y + 0.9, w: 2.4, d: 2.4 };
  return out;
}

// ---------------------------------------------------------------------------
// Setup and upgrade of old saves
// ---------------------------------------------------------------------------

const blankHist = (ab) => ({ seasons: 0, playoffs: 0, cups: [], finals: [], presidents: [], divisions: [], retired: [], real: REAL_CUPS[ab] ?? [] });

function startRooms(buildingLv, rooms) {
  const out = {};
  for (const r of rooms) out[r] = Math.min(buildingLv, r === 'trophy' ? ri(1, 2) : ri(0, 2));
  return out;
}

// Clubs start with an Arena, a Practice Facility and a Headquarters; the
// other standard buildings are each there about 60% of the time, at levels
// 1-3 (wings no higher than the HQ); bonus buildings always start as plots.
// Returns whether anything was added.
export function ensureFacilities(lg) {
  let changed = false;
  for (const ab of Object.keys(lg.teams)) {
    const t = lg.teams[ab];
    if (!t.fac) {
      const lv = {};
      for (const k of BUILDING_ORDER) {
        if (k === 'arena' || k === 'practice' || k === 'hq') lv[k] = ri(2, 4);
        else if (BUILDINGS[k].bonus) lv[k] = 0;
        else lv[k] = R() < 0.6 ? ri(1, 3) : 0;
        if (BUILDINGS[k].wing) lv[k] = Math.min(lv[k], lv.hq);
      }
      t.fac = { v: 5, lv, funds: 30, build: null, layout: ri(0, 3), rooms: {}, hist: blankHist(ab), land: {} };
      t.fac.rooms.arena = startRooms(lv.arena, BUILDINGS.arena.rooms);
      t.fac.rooms.practice = startRooms(lv.practice, BUILDINGS.practice.rooms);
      changed = true;
      continue;
    }
    if (t.fac.v === 2) {
      // A campus from before expansion land: new plots empty, no land owned.
      for (const k of BUILDING_ORDER) t.fac.lv[k] ??= 0;
      t.fac.land ??= {};
      t.fac.v = 3;
      changed = true;
    } else if (t.fac.v !== 3 && t.fac.v !== 4) {
      // A campus from before plots and rooms keeps its levels and gains the rest.
      const f = t.fac;
      f.v = 3;
      f.land ??= {};
      f.layout ??= ri(0, 3);
      for (const k of BUILDING_ORDER) f.lv[k] ??= 0;
      f.rooms ??= {};
      f.rooms.arena ??= startRooms(f.lv.arena, BUILDINGS.arena.rooms);
      f.rooms.practice ??= startRooms(f.lv.practice, BUILDINGS.practice.rooms);
      f.hist ??= blankHist(ab);
      if (f.build && !('room' in f.build)) f.build.room = null;
      changed = true;
    }
    if (t.fac.v === 3) {
      // A campus from before Headquarters: the standalone Video & Analytics
      // and Scouting buildings become wings at the same levels, on an HQ big
      // enough to hold them (and whatever is under construction). The Front
      // Office wing starts as an empty plot.
      const f = t.fac;
      const next = (k) => (f.lv[k] ?? 0) + (f.build && !f.build.room && f.build.key === k ? 1 : 0);
      f.lv.hq = Math.min(MAX_LEVEL, Math.max(ri(2, 3), next('analytics'), next('scouting')));
      for (const k of BUILDING_ORDER) f.lv[k] ??= 0;
      f.v = 4;
      changed = true;
    }
    if (t.fac.v === 4) {
      // A campus from before the arena district: the map is redrawn, so
      // build-mode changes made on the old plan go (they'd land in the wrong
      // places), and Lakeside, which has no two-area version, becomes the
      // original layout. Two bonus buildings changed parcels; a club that
      // already built one keeps it, with the parcel it now stands on.
      const f = t.fac;
      delete f.camp;
      if (!(f.layout >= 0 && f.layout <= 3)) f.layout = 0;
      f.land ??= {};
      for (const [lk, L] of Object.entries(LAND)) {
        if (L.holds.some((k) => (f.lv[k] ?? 0) > 0 || (f.build && !f.build.room && f.build.key === k))) f.land[lk] = true;
      }
      f.v = 5;
      changed = true;
    }
    // Every club gets an arena design; the user can change theirs.
    if (!t.fac.arenaStyle) {
      t.fac.arenaStyle = defaultArenaStyle(ab);
      t.fac.arenaTrim ??= 'team';
      changed = true;
    }
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Arena design: cosmetic. The shape of the building (on the campus map and on
// Game Day) and its trim colour. The grander shapes need a bigger arena.
// ---------------------------------------------------------------------------

export const ARENA_STYLES = {
  bowl: { label: 'Bowl', blurb: 'The classic oval: tiers of glass wrapped in a club-colour band.', minLv: 1 },
  barn: { label: 'Old Barn', blurb: 'Red brick under a vaulted roof, like the rinks of the Original Six.', minLv: 1 },
  saddle: { label: 'Saddle', blurb: 'A swooping roof that rises at the ends and dips at the sides.', minLv: 2 },
  box: { label: 'Glass Box', blurb: 'A modern rounded box of glass with an LED ribbon around it.', minLv: 3 },
  crown: { label: 'Crown', blurb: 'A bowl ringed by tall fins lit in the trim colour.', minLv: 4 },
  dome: { label: 'Glass Dome', blurb: 'A glass dome over the ice, glowing from inside on game night.', minLv: 5 },
  showcase: { label: 'Showcase', blurb: 'A bronze-clad oval with a giant curved video screen across the front and a glowing canopy over the glass concourse.', minLv: 4 },
  waterfront: { label: 'Waterfront', blurb: 'A curved glass atrium under a sweeping white roof, a stone-banded bowl behind it and palms out front.', minLv: 3 },
};
export const ARENA_STYLE_ORDER = ['bowl', 'barn', 'saddle', 'box', 'waterfront', 'crown', 'showcase', 'dome'];
export const ARENA_TRIMS = {
  team: ['Club colour', null], gold: ['Gold', '#eab308'], silver: ['Silver', '#cbd5e1'],
  red: ['Red', '#dc2626'], white: ['White', '#f1f5f9'], ice: ['Ice blue', '#38bdf8'],
};
// A few clubs get a design that nods to their real building; the rest vary.
const STYLE_NODS = { TBL: 'waterfront', CGY: 'saddle', MTL: 'barn', BOS: 'barn', CHI: 'barn', NYR: 'crown', SEA: 'box', VGK: 'showcase', UTA: 'box', EDM: 'box', DET: 'crown' };
function defaultArenaStyle(ab) {
  if (STYLE_NODS[ab]) return STYLE_NODS[ab];
  const h = [...ab].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  return ['bowl', 'bowl', 'saddle', 'box', 'crown', 'barn'][Math.abs(h) % 6];
}
export const arenaDesign = (lg, ab) => ({ style: lg.teams[ab]?.fac?.arenaStyle ?? 'bowl', trim: lg.teams[ab]?.fac?.arenaTrim ?? 'team' });

export function setArenaDesign(lg, ab, style, trim) {
  const f = lg.teams[ab].fac;
  const S = ARENA_STYLES[style];
  if (!S || !ARENA_TRIMS[trim]) return 'Unknown design.';
  if ((f.lv.arena ?? 0) < S.minLv) return `The ${S.label} needs an Arena at level ${S.minLv}.`;
  f.arenaStyle = style;
  f.arenaTrim = trim;
  return null;
}

// ---------------------------------------------------------------------------
// Campus design: also cosmetic and free. A design for the Headquarters, the
// Practice Facility and the Fan Plaza (the first of each is the original
// look; some need the building at a level), a colour palette that tints every
// building but the Arena (which has its own trim), and the campus layout.
// ---------------------------------------------------------------------------

export const BUILDING_STYLES = {
  hq: {
    modern: { label: 'Modern', blurb: 'Slate and glass on a stone plinth, with a band in club colours.', minLv: 1 },
    heritage: { label: 'Heritage', blurb: 'Red brick with white trim, tall windows and a copper mansard roof.', minLv: 1 },
    tower: { label: 'Glass Tower', blurb: 'A glass tower stepping up from a podium, lit in club colours at the top.', minLv: 3 },
  },
  practice: {
    barn: { label: 'Rink Barn', blurb: 'Metal walls under a curved roof, like a community rink.', minLv: 1 },
    box: { label: 'Modern Box', blurb: 'A flat-roofed box of dark panels with a glass clerestory all round.', minLv: 2 },
    bubble: { label: 'Air Dome', blurb: 'A white air-supported dome over the ice, ribbed with cables.', minLv: 1 },
  },
  fanzone: {
    pavilion: { label: 'Pavilion', blurb: 'A pavilion with striped awnings and a big video screen.', minLv: 1 },
    market: { label: 'Market Street', blurb: 'A row of striped food and merch stalls along a promenade.', minLv: 2 },
    garden: { label: 'Beer Garden', blurb: 'Long tables under trees and strings of lights.', minLv: 1 },
  },
};
export const STYLED = Object.keys(BUILDING_STYLES);
export const buildingStyle = (lg, ab, k) => {
  const s = lg.teams[ab]?.fac?.styles?.[k];
  return BUILDING_STYLES[k]?.[s] ? s : Object.keys(BUILDING_STYLES[k] ?? {})[0] ?? null;
};
export function setBuildingStyle(lg, ab, k, style) {
  const f = lg.teams[ab].fac;
  const S = BUILDING_STYLES[k]?.[style];
  if (!S) return 'Unknown design.';
  if ((f.lv[k] ?? 0) < S.minLv) return `${S.label} needs the ${BUILDINGS[k].label} at level ${S.minLv}.`;
  f.styles = { ...(f.styles ?? {}), [k]: style };
  return null;
}

// `to` is the colour every building is mixed toward and `k` how far; `club`
// mixes toward the club's accent instead.
export const PALETTES = {
  classic: { label: 'Classic', blurb: 'Each building in its own materials.', to: null, k: 0 },
  club: { label: 'Club colours', blurb: 'Every building washed in the club colour.', to: 'club', k: 0.24 },
  heritage: { label: 'Heritage', blurb: 'Warm brick and sandstone tones.', to: '#9a5b3f', k: 0.3 },
  midnight: { label: 'Midnight', blurb: 'Dark and sleek, so the lights stand out.', to: '#0b1222', k: 0.38 },
  arctic: { label: 'Arctic', blurb: 'Pale, icy whites and greys.', to: '#e2e8f0', k: 0.34 },
};
export const PALETTE_ORDER = ['classic', 'club', 'heritage', 'midnight', 'arctic'];
export const paletteOf = (lg, ab) => (PALETTES[lg.teams[ab]?.fac?.palette] ? lg.teams[ab].fac.palette : 'classic');
export function setPalette(lg, ab, key) {
  if (!PALETTES[key]) return 'Unknown palette.';
  lg.teams[ab].fac.palette = key;
  return null;
}

// The four campus layouts (campusPlan), the base plan mirrored each way.
export const LAYOUTS = [
  { label: 'Original', blurb: 'The team campus upstream, the arena district down the boulevard toward the water.' },
  { label: 'Mirrored', blurb: 'The arena district first, the team campus at the far end of the boulevard.' },
  { label: 'Flipped', blurb: 'The original, turned so the river runs along the far side.' },
  { label: 'Turned around', blurb: 'Mirrored and flipped: the arena district first, the river behind.' },
];
export function setLayout(lg, ab, v) {
  if (!LAYOUTS[v]) return 'Unknown layout.';
  lg.teams[ab].fac.layout = v;
  return null;
}

// The surroundings the campus sits in (CampusScenery.js). Cosmetic and free.
export const SETTINGS = {
  river: { label: 'Riverside', blurb: 'City blocks along a river, a small bridge and boats going by.' },
  bridge: { label: 'Harbour bridge', blurb: 'A wide harbour crossed by a great red suspension bridge, with the skyline behind.' },
  lake: { label: 'Lakefront', blurb: 'A big lake with a sandy shore, sailboats, and a pier out to a lighthouse.' },
  mountains: { label: 'Mountain town', blurb: 'A low town among the pines, with snow-capped peaks rising behind the campus.' },
};
export const SETTING_ORDER = ['river', 'bridge', 'lake', 'mountains'];
export const settingOf = (lg, ab) => (SETTINGS[lg.teams[ab]?.fac?.setting] ? lg.teams[ab].fac.setting : 'river');
export function setSetting(lg, ab, key) {
  if (!SETTINGS[key]) return 'Unknown setting.';
  lg.teams[ab].fac.setting = key;
  return null;
}

export const levelOf = (lg, ab, key) => lg.teams[ab]?.fac?.lv[key] ?? 3;
const roomLv = (lg, ab, b, r) => lg.teams[ab]?.fac?.rooms?.[b]?.[r] ?? 0;

// Cost of the next step for a building: first construction on an empty plot,
// or the next level.
export function upgradeCost(key, lv) {
  if (lv >= MAX_LEVEL) return null;
  if (lv === 0) return BUILDINGS[key].build;
  return BUILDINGS[key].cost[lv - 1];
}

// What's needed before a plot can be built on, each { label, met }.
export function requirements(lg, ab, key) {
  return (BUILDINGS[key].requires ?? []).map((f) => f(lg, ab));
}
export const unlocked = (lg, ab, key) => requirements(lg, ab, key).every((r) => r.met);

// The highest level a building can reach: a wing can't outgrow its HQ.
export const levelCap = (lg, ab, key) => (BUILDINGS[key].wing ? Math.min(MAX_LEVEL, levelOf(lg, ab, BUILDINGS[key].wing)) : MAX_LEVEL);

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

// The facility part of a club's effects, merged into t.cm by staff.js.
export function facilityMods(lg, ab) {
  // A standard building's effect moves from level 3; an empty plot counts as 1.
  const L = (k) => Math.max(1, levelOf(lg, ab, k)) - 3;
  const B = (k) => levelOf(lg, ab, k);
  const A = (r) => roomLv(lg, ab, 'arena', r);
  const Pr = (r) => roomLv(lg, ab, 'practice', r);
  return {
    home: L('arena') * 0.4 + B('stadium') * 0.1,
    devY: L('practice') * 0.15 + Pr('rink') * 0.04 + Pr('skills') * 0.03,
    devV: L('training') * 0.05 + A('gym') * 0.02 + Pr('weights') * 0.015,
    devPros: L('academy') * 0.25 + B('community') * 0.05,
    st: L('analytics') * 0.015 + Pr('film') * 0.004,
    def: L('analytics') * 0.2,
    mot: L('lounge') * 0.08 + A('locker') * 0.04 + A('trophy') * 0.01 + B('hall') * 0.05 + B('residences') * 0.03 + B('stadium') * 0.03,
    gkDev: B('goalie') * 0.12,
    gk: B('goalie') * 0.1,
    retire: 1 - L('medical') * 0.08 - A('recovery') * 0.03,
    fa: 1 - L('lounge') * 0.015 - A('trophy') * 0.005 - B('hall') * 0.008 - B('residences') * 0.01,
    scout: L('scouting') * 0.04,
    gem: L('scouting') * 0.06,
  };
}

// Revenue banked at the end of a season.
export function seasonRevenue(lg, ab, pct, poRounds) {
  const B = (k) => levelOf(lg, ab, k);
  const A = (r) => roomLv(lg, ab, 'arena', r);
  const v = 16 + B('arena') * 4 + B('fanzone') * 3 + B('office') * 1.5 +B('hall') * 2 + B('community') * 1.5 + A('vip') * 1.5 + A('store') + B('parking') * 2 + B('broadcast') * 2.5 + B('stadium') * 3 + (pct - 0.5) * 20 + poRounds * 3;
  return Math.round(v * 10) / 10;
}

// ---------------------------------------------------------------------------
// Building and rooms
// ---------------------------------------------------------------------------

function busy(f) {
  if (!f.build) return null;
  const what = f.build.room ? `${ROOMS[f.build.room].label} (${BUILDINGS[f.build.key].label})` : BUILDINGS[f.build.key].label;
  return `${what} is already under construction. One project at a time.`;
}

export function startUpgrade(lg, ab, key) {
  const f = lg.teams[ab].fac;
  const lv = f.lv[key];
  const b = BUILDINGS[key];
  if (busy(f)) return busy(f);
  if (lv >= MAX_LEVEL) return `${b.label} is already at the top level.`;
  if (lv >= levelCap(lg, ab, key)) return `The ${b.label} can't outgrow the ${BUILDINGS[b.wing].label}: upgrade the ${BUILDINGS[b.wing].label} first (level ${f.lv[b.wing]}).`;
  if (lv === 0 && !unlocked(lg, ab, key)) return `Not unlocked yet: ${requirements(lg, ab, key).filter((r) => !r.met).map((r) => r.label).join('; ')}.`;
  const cost = upgradeCost(key, lv);
  if (f.funds < cost - 1e-9) return `Not enough club funds: this costs $${cost}M and you have $${f.funds.toFixed(1)}M.`;
  f.funds = Math.round((f.funds - cost) * 10) / 10;
  const days = lv === 0 ? Math.round(b.days * 1.2) : b.days;
  f.build = { key, room: null, left: days, total: days };
  return null;
}

export function startRoomUpgrade(lg, ab, key, room) {
  const f = lg.teams[ab].fac;
  const lv = f.rooms[key]?.[room] ?? 0;
  if (busy(f)) return busy(f);
  if (lv >= f.lv[key]) return `The ${ROOMS[room].label} can't outgrow the ${BUILDINGS[key].label}: upgrade the building first (level ${f.lv[key]}).`;
  const cost = roomCost(room, lv);
  if (f.funds < cost - 1e-9) return `Not enough club funds: this costs $${cost}M and you have $${f.funds.toFixed(1)}M.`;
  f.funds = Math.round((f.funds - cost) * 10) / 10;
  f.build = { key, room, left: ROOMS[room].days, total: ROOMS[room].days };
  return null;
}

// Advance construction by `days`; returns the projects finished.
export function tickFacilities(lg, days = 1) {
  const done = [];
  for (const ab of Object.keys(lg.teams)) {
    const f = lg.teams[ab].fac;
    if (!f?.build) continue;
    f.build.left -= days;
    if (f.build.left > 0) continue;
    const { key, room } = f.build;
    if (room) {
      f.rooms[key][room] = (f.rooms[key][room] ?? 0) + 1;
      done.push({ ab, key, room, lv: f.rooms[key][room] });
    } else {
      f.lv[key] = Math.min(MAX_LEVEL, f.lv[key] + 1);
      done.push({ ab, key, room: null, lv: f.lv[key] });
    }
    f.build = null;
  }
  return done;
}
export const tickOffseason = (lg) => tickFacilities(lg, OFFSEASON_DAYS);

// AI clubs: now and then start the cheapest worthwhile project they can
// afford, filling empty plots first.
export function aiFacilities(lg) {
  for (const ab of Object.keys(lg.teams)) {
    if (ab === lg.user) continue;
    const f = lg.teams[ab].fac;
    // Clubs with money to spare buy land now and then.
    const land = LAND_ORDER.find((k) => !f.land?.[k] && f.funds >= LAND[k].cost + 15 && landRequirements(lg, ab, k).every((r) => r.met));
    if (land && R() < 0.25) buyLand(lg, ab, land);
    if (f.build || R() < 0.35) continue;
    const k = bestProject(lg, ab);
    if (k) startUpgrade(lg, ab, k);
  }
}

// The project a club would start next with the funds it has, or null: the
// lowest level first, but a Headquarters holding a wing back jumps the queue.
// Also what the user's Assistant GM picks (assistant.js).
export function bestProject(lg, ab) {
  const f = lg.teams[ab].fac;
  if (!f || f.build) return null;
  const held = BUILDINGS.hq.wings.some((w) => f.lv[w] > 0 && f.lv[w] >= f.lv.hq);
  const rank = (k) => (k === 'hq' && held ? f.lv.hq - 1.5 : f.lv[k]);
  const options = BUILDING_ORDER
    .filter((k) => f.lv[k] < levelCap(lg, ab, k) && (f.lv[k] > 0 || unlocked(lg, ab, k)) && upgradeCost(k, f.lv[k]) <= f.funds)
    .sort((a, b) => rank(a) - rank(b) || upgradeCost(a, f.lv[a]) - upgradeCost(b, f.lv[b]));
  return options[0] ?? null;
}

export const clampFunds = (v) => clamp(v, 0, 500);

// ---------------------------------------------------------------------------
// History, recorded at the end of each season (gm.js beginOffseason)
// ---------------------------------------------------------------------------

// `year` is the year the season ends (2027 for 2026-27).
export function recordSeason(lg, year, divisionOf) {
  const po = lg.po;
  const teams = Object.keys(lg.teams);
  const pts = (ab) => lg.rec[ab].w * 2 + lg.rec[ab].otl;
  const best = teams.slice().sort((a, b) => pts(b) - pts(a))[0];
  const divTop = {};
  for (const ab of teams) {
    const dv = divisionOf(ab);
    if (!divTop[dv] || pts(ab) > pts(divTop[dv])) divTop[dv] = ab;
  }
  const final = po?.rounds?.[3]?.[0];
  for (const ab of teams) {
    const h = lg.teams[ab].fac.hist;
    h.seasons++;
    if (po?.rounds?.[0]?.some((se) => se.hi === ab || se.lo === ab)) h.playoffs++;
    if (po?.champ === ab) h.cups.push(year);
    if (final && (final.hi === ab || final.lo === ab)) h.finals.push(year);
    if (best === ab) h.presidents.push(year);
    if (Object.values(divTop).includes(ab)) h.divisions.push(year);
  }
}

// A retiring star who spent years with the club gets his number retired.
export function maybeRetireNumber(lg, ab, p, year) {
  const h = lg.teams[ab]?.fac?.hist;
  if (!h || !p.hist) return false;
  const withClub = p.hist.filter((s) => s.t === ab);
  const peak = Math.max(0, ...withClub.map((s) => s.ovr ?? 0));
  if (withClub.length >= 4 && peak >= 86 && !h.retired.some((x) => x.n === p.n)) {
    h.retired.push({ no: p.no ?? null, n: p.n, year, seasons: withClub.length });
    return true;
  }
  return false;
}
