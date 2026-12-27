// ---------------------------------------------------------------------------
// Campus building: the user's own changes to their grounds (the Team Campus,
// the boulevard and the Arena District), made in build mode on the Facilities
// map (FacilitiesView.js). Buildings can be moved anywhere on ground the club
// owns and recoloured; ground (road, crosswalk, sidewalk, plaza, parking,
// lawn, water) painted a tile at a time; decorations placed and turned; free
// custom buildings (a team store, a hotel...) placed, moved, turned and
// recoloured; and the original roads and trees bulldozed. Around the grounds
// on the sides away from the water is a parkland belt (BELT tiles wide), open
// to all of it. Expansion land the club hasn't bought is the only ground
// that's off limits.
// Cosmetic and free: nothing here reaches the sim.
//
// Edits are kept per layout, as t.fac.camp[layout]:
//   move:    { unit: [dx, dy] }  whole-tile offsets from campusPlan
//   ground:  { 'x,y': GROUND key }
//   objects: { 'x,y': decoration key, or 'key/turn' for one turned 1-3
//            quarter turns }
//   props:   { id: { k: PROPS key, x, y, rot, color } }  custom buildings,
//            x, y the tile at their back corner, rot quarter turns
//   colors:  { unit: COLORS key }  a building's colour
//   cut:     original trees ('t:3') and tiles of original road ('r:5,4')
//            cleared away
// Every change replaces the layout's edits object rather than changing it,
// so the map can tell when they've changed and undo is a list of old
// objects. Clubs without edits (every AI club) get campusPlan as it is, and
// older saves need nothing (edits from before props and colours lack them).
// ---------------------------------------------------------------------------

import * as F from './facilities.js';

// Original roads and trees on the base plan (facilities.js: the team campus,
// the boulevard, the arena district); mirrored with the layout. The first is
// the boulevard, a wide avenue with a planted median, from the campus down to
// the arena district and on out of town. Then the campus's own streets and
// its ring road, and the district's. Each parcel gets its own road once it's
// bought.
const ROADS = [
  [17.6, 11.4, 46, 12.6],
  [0, 3.9, 17.15, 4.4], [4.6, 0, 5.1, 15.15], [12.9, 0, 13.4, 15.15], [0, 11.7, 17.15, 12.1], [17.15, 0, 17.6, 20], [0, 15.15, 17.15, 15.6],
  [24.0, 0, 24.45, 11.4], [24.0, 12.6, 24.45, 20], [38.9, 0, 39.35, 11.4], [38.9, 12.6, 39.35, 20], [24.45, 15.15, 38.9, 15.6], [39.35, 15.15, 46, 15.6],
];
const LAND_ROADS = { east: [[39.35, 5.3, 46, 5.7]], south: [[6.1, 15.6, 6.5, 20]], corner: [] };
// The city's streets carried across the parkland to the roads they meet:
// west, north, then east.
const BELT_ROADS = [[-3, 3.9, 0, 4.4], [-3, 11.7, 0, 12.1], [4.6, -3, 5.1, 0], [12.9, -3, 13.4, 0], [24.0, -3, 24.45, 0], [38.9, -3, 39.35, 0], [46, 11.4, 49, 12.6], [46, 5.3, 49, 5.7]];
// The boulevard (its pieces, once bulldozed in places): drawn with its median,
// and where the traffic drives.
const BOULEVARD = 'r:b0';
export const isBoulevard = (id) => !!id?.startsWith(`${BOULEVARD}~`);
const TREES = [
  // Team Campus: the green where the arena used to be, and the front row.
  // None in the blocks either side of the green: the HQ and academy swap
  // between them by layout (facilities.js HQ_BLOCKS).
  [6.0, 5.3], [7.7, 6.4], [9.6, 5.1], [11.8, 6.0], [6.4, 10.2], [8.3, 10.9], [10.4, 9.9], [12.1, 10.9], [9.0, 8.1],
  [5.8, 14.6], [12.3, 13.0], [0.6, 12.6], [2.4, 14.4], [3.9, 12.9], [14.2, 13.0], [16.2, 14.4],
  // The boulevard: a double row of street trees through the green stretch
  // between the two areas, and woods either side.
  [18.4, 10.8], [19.7, 10.8], [21.0, 10.8], [22.3, 10.8], [23.5, 10.8],
  [18.4, 13.2], [19.7, 13.2], [21.0, 13.2], [22.3, 13.2], [23.5, 13.2],
  [18.6, 2.2], [20.4, 4.0], [22.6, 1.6], [19.2, 6.8], [21.8, 7.6], [23.2, 4.9], [18.8, 16.4], [20.9, 18.3], [22.9, 15.9], [19.9, 19.4],
  // Arena District: round the edges, leaving the forecourt clear.
  [25.0, 1.2], [26.9, 2.7], [25.4, 5.6], [27.0, 8.9], [29.8, 1.0], [33.4, 1.5], [36.9, 1.1], [36.5, 5.2], [37.9, 8.6],
  [25.6, 17.0], [28.4, 18.7], [31.9, 17.3], [35.1, 18.8], [37.8, 17.1],
  // On the expansion land: wild before it's bought, kept after.
  [42.0, 10.2], [44.7, 13.6], [40.4, 13.9], [45.4, 4.6], [43.2, 9.6],
  [5.4, 17.6], [13.3, 16.9], [15.8, 18.7], [12.9, 19.4], [0.5, 19.4], [7.4, 19.6],
  [39.9, 19.6], [45.7, 15.9],
  // In the parkland: north, west, east.
  [1.6, -1.7], [8.2, -2.1], [10.4, -0.9], [16.0, -1.6], [20.5, -2.3], [27.6, -1.2], [32.4, -2.2], [36.1, -0.9], [42.0, -1.8], [45.2, -2.4],
  [-1.4, 1.6], [-2.1, 7.6], [-0.9, 9.6], [-1.8, 16.4],
  [47.4, 2.6], [48.1, 9.0], [47.2, 14.7], [48.0, 18.2],
];
function mirror(layout) {
  const fx = layout === 1 || layout === 3, fy = layout === 2 || layout === 3;
  return {
    road: ([x1, y1, x2, y2]) => [fx ? F.PLAN_W - x2 : x1, fy ? F.PLAN_H - y2 : y1, fx ? F.PLAN_W - x1 : x2, fy ? F.PLAN_H - y1 : y2],
    pt: ([x, y]) => [fx ? F.PLAN_W - x : x, fy ? F.PLAN_H - y : y],
  };
}

// The parkland belt's width, in tiles.
export const BELT = 3;
// The ground that can be built on and decorated: the plan and the parkland
// around it on the base plan's north, west and east (mirrored with
// the layout, so it's always away from the water).
export function grounds(layout) {
  const fy = layout === 2 || layout === 3;
  return { x: -BELT, y: fy ? 0 : -BELT, w: F.PLAN_W + BELT * 2, d: F.PLAN_H + BELT };
}

// What can be painted and placed. Ground: `road` pieces join up with each
// other and the streets beside them (a crosswalk is road with stripes); `open`
// ground takes decorations on top; water takes nothing.
export const GROUND = {
  road: { label: 'Road', blurb: 'Joins up with other roads and the streets beside it.', road: true },
  crosswalk: { label: 'Crosswalk', blurb: 'Road with zebra stripes across it, for where people cross.', road: true },
  sidewalk: { label: 'Sidewalk', blurb: 'Concrete walkway. Decorations can go on top of it.', open: true },
  plaza: { label: 'Plaza', blurb: 'Paving. Decorations can go on top of it.', open: true },
  parking: { label: 'Parking lot', blurb: 'Asphalt with painted bays. Park cars on it.', open: true },
  lawn: { label: 'Lawn', blurb: 'Mown grass. Decorations can go on top of it.', open: true },
  water: { label: 'Water', blurb: 'A pond or canal. Nothing can stand in it.' },
};
export const GROUND_ORDER = ['road', 'crosswalk', 'sidewalk', 'plaza', 'parking', 'lawn', 'water'];
const isRoadTile = (g) => !!GROUND[g]?.road;
// Decorations. `turns`: how many ways it can face (1 for those that look the
// same from every side). `group` sorts the build bar.
export const DECOR = {
  tree: { label: 'Oak', group: 'trees' },
  pine: { label: 'Pine', group: 'trees' },
  birch: { label: 'Birch', group: 'trees' },
  maple: { label: 'Autumn maple', group: 'trees' },
  cherry: { label: 'Cherry blossom', group: 'trees' },
  palm: { label: 'Palm', group: 'trees' },
  hedge: { label: 'Hedge', group: 'garden', turns: 2 },
  flowers: { label: 'Flower bed', group: 'garden' },
  planter: { label: 'Club planter', group: 'garden' },
  fountain: { label: 'Fountain', group: 'garden' },
  pond: { label: 'Skating pond', group: 'garden' },
  bench: { label: 'Bench', group: 'street', turns: 4 },
  lamp: { label: 'Lamp post', group: 'street' },
  streetlight: { label: 'Street light', group: 'street', turns: 2 },
  busstop: { label: 'Bus stop', group: 'street', turns: 4 },
  car: { label: 'Parked car', group: 'street', turns: 2 },
  flag: { label: 'Club flag', group: 'club' },
  banner: { label: 'Club banner', group: 'club' },
  billboard: { label: 'Billboard', group: 'club', turns: 4 },
  statue: { label: 'Legend statue', group: 'club', turns: 4 },
};
export const DECOR_ORDER = Object.keys(DECOR);
// A decoration as stored ('car' or 'car/1') and back.
export const decorOf = (v) => { const [k, t] = String(v).split('/'); return { k, turn: Number(t) || 0 }; };
const decorValue = (k, turn) => { const n = (DECOR[k]?.turns ?? 1); const t = ((turn % n) + n) % n; return t ? `${k}/${t}` : k; };

// Custom buildings: free and cosmetic, placed anywhere on owned ground.
// w x d is the footprint unturned (a turn swaps them); `color` the default.
export const PROPS = {
  store: { label: 'Team store', w: 2, d: 2, color: 'club', blurb: 'Jerseys, sticks and souvenirs behind a wall of glass.' },
  bar: { label: 'Sports bar', w: 2, d: 2, color: 'brick', blurb: 'Big screens, a patio and a neon sign.' },
  cafe: { label: 'Café', w: 1, d: 1, color: 'sandstone', blurb: 'Coffee and a striped awning on a corner.' },
  hotel: { label: 'Hotel', w: 2, d: 3, color: 'slate', blurb: 'A tall hotel for visiting teams and fans.' },
  apartments: { label: 'Apartments', w: 3, d: 2, color: 'sandstone', blurb: 'A mid-rise with balconies and a roof garden.' },
  trucks: { label: 'Food trucks', w: 2, d: 1, color: 'club', blurb: 'A row of food trucks for game night.' },
  transit: { label: 'Transit station', w: 3, d: 1, color: 'slate', blurb: 'A covered platform for the train to the rink.' },
  scoreboard: { label: 'Big screen', w: 1, d: 1, color: 'charcoal', blurb: 'An outdoor screen for watch parties.' },
};
export const PROP_ORDER = Object.keys(PROPS);
export const propSize = (p) => (p.rot % 2 ? [PROPS[p.k].d, PROPS[p.k].w] : [PROPS[p.k].w, PROPS[p.k].d]);
export const propRect = (p) => { const [w, d] = propSize(p); return { x: p.x, y: p.y, w, d }; };

// Colours a building or custom building can be painted. `hex` null is the
// building's own materials; 'club' is the club's colour.
export const COLORS = {
  original: { label: 'Original', hex: null },
  club: { label: 'Club colour', hex: 'club' },
  brick: { label: 'Brick', hex: '#9a4a32' },
  sandstone: { label: 'Sandstone', hex: '#c8a774' },
  copper: { label: 'Copper', hex: '#b87333' },
  forest: { label: 'Forest', hex: '#2f6b3f' },
  navy: { label: 'Navy', hex: '#1e3a8a' },
  slate: { label: 'Slate', hex: '#4b5563' },
  charcoal: { label: 'Charcoal', hex: '#1f2937' },
  white: { label: 'White', hex: '#e5e7eb' },
};
export const COLOR_ORDER = Object.keys(COLORS);
// The hex a colour key paints with, for a club whose colour is `accent`.
export const colorHex = (key, accent) => { const h = COLORS[key]?.hex; return h === 'club' ? accent : h ?? null; };

// ---------------------------------------------------------------------------
// The campus as edited
// ---------------------------------------------------------------------------

const EMPTY = Object.freeze({ move: {}, ground: {}, objects: {}, props: {}, colors: {}, cut: [] });
// Edits from before custom buildings and colours lack those two.
export const editsOf = (f) => {
  const e = f.camp?.[f.layout];
  if (!e) return EMPTY;
  return e.props && e.colors ? e : { ...e, props: e.props ?? {}, colors: e.colors ?? {} };
};
export const hasEdits = (f) => {
  const e = editsOf(f);
  return Object.keys(e.move).length + Object.keys(e.ground).length + Object.keys(e.objects).length + Object.keys(e.props).length + Object.keys(e.colors).length + e.cut.length > 0;
};
function save(f, e) {
  const camp = { ...(f.camp ?? {}) };
  if (!e || e === EMPTY) delete camp[f.layout];
  else camp[f.layout] = e;
  f.camp = camp;
}

// Buildings move as units: Headquarters takes its wings with it.
export const unitOf = (k) => F.BUILDINGS[k].wing ?? k;
const UNIT_KEYS = Object.fromEntries(F.BUILDING_ORDER.filter((k) => !F.BUILDINGS[k].wing).map((k) => [k, k === 'hq' ? ['hq', ...F.BUILDINGS.hq.wings] : [k]]));
const shown = (f, u) => !F.LAND_OF[u] || !!f.land?.[F.LAND_OF[u]];

// campusPlan with buildings moved by whole tiles.
export function planOf(layout, move = {}) {
  const plan = F.campusPlan(layout);
  for (const [u, [dx, dy]] of Object.entries(move)) {
    for (const k of UNIT_KEYS[u] ?? []) {
      const r = plan[k];
      plan[k] = k === 'arena' ? { ...r, cx: r.cx + dx, cy: r.cy + dy } : { ...r, x: r.x + dx, y: r.y + dy };
    }
  }
  return plan;
}

// The academy's outdoor rink sits beside it, on the side toward the arena.
export function academyRink(plan, layout) {
  const ac = plan.academy;
  const y = layout === 2 || layout === 3 ? ac.y - 1.45 : ac.y + ac.d + 0.35;
  return { x: ac.x + 0.1, y, w: Math.min(2.4, ac.w), d: 1.1 };
}

const bbox = (rs) => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
};
// The ground a unit takes up: the arena's whole oval, Headquarters with every
// wing at full size, the academy with its rink.
function footprint(plan, u, layout) {
  if (u === 'arena') { const A = plan.arena; return { x: A.cx - A.a, y: A.cy - A.b, w: A.a * 2, d: A.b * 2 }; }
  const rs = UNIT_KEYS[u].map((k) => plan[k]);
  if (u === 'academy') rs.push(academyRink(plan, layout));
  return bbox(rs);
}

const rectOf = ([x1, y1, x2, y2]) => ({ x: x1, y: y1, w: x2 - x1, d: y2 - y1 });
const EPS = 0.01;
const overlap = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.d - EPS && b.y < a.y + a.d - EPS;
const within = (r, b) => r.x >= b.x - EPS && r.y >= b.y - EPS && r.x + r.w <= b.x + b.w + EPS && r.y + r.d <= b.y + b.d + EPS;
const tileKey = (x, y) => `${x},${y}`;
export const parseTile = (key) => key.split(',').map(Number);
function tilesIn(r) {
  const out = [];
  for (let x = Math.floor(r.x + EPS); x < Math.ceil(r.x + r.w - EPS); x++) for (let y = Math.floor(r.y + EPS); y < Math.ceil(r.y + r.d - EPS); y++) out.push(tileKey(x, y));
  return out;
}
// A decoration stands in the middle of its tile.
export const objectRect = (x, y) => ({ x: x + 0.2, y: y + 0.2, w: 0.6, d: 0.6 });

// The original roads still standing: the layout's own, and each owned
// parcel's, broken where tiles of them have been bulldozed. Pieces are
// <road id>~<n>.
function baseRoads(f, e) {
  const m = mirror(f.layout);
  const main = [
    ...ROADS.map((r, i) => ({ id: `r:b${i}`, r: m.road(r) })),
    ...BELT_ROADS.map((r, i) => ({ id: `r:g${i}`, r: m.road(r) })),
  ];
  const land = F.LAND_ORDER.filter((lk) => f.land?.[lk]).flatMap((lk) => LAND_ROADS[lk].map((r, i) => ({ id: `r:${lk}${i}`, r: m.road(r) })));
  const gone = new Set(e.cut.filter((c) => c.startsWith('r:')).map((c) => c.slice(2)));
  const out = [];
  for (const { id, r: [x1, y1, x2, y2] } of [...main, ...land]) {
    const horiz = x2 - x1 >= y2 - y1;
    const [lo, hi] = horiz ? [x1, x2] : [y1, y2];
    const [a0, a1] = horiz ? [y1, y2] : [x1, x2];
    const across = [];
    for (let t = Math.floor(a0 + EPS); t < Math.ceil(a1 - EPS); t++) across.push(t);
    const cut = (t) => across.some((u) => gone.has(horiz ? tileKey(t, u) : tileKey(u, t)));
    let a = lo, n = 0;
    const piece = (b) => { if (b - a > 0.15) out.push({ id: `${id}~${n++}`, r: horiz ? [a, y1, b, y2] : [x1, a, x2, b] }); };
    for (let t = Math.floor(lo + EPS); t < Math.ceil(hi - EPS); t++) {
      if (!cut(t)) continue;
      piece(Math.max(a, t));
      a = Math.max(a, t + 1);
    }
    piece(hi);
  }
  return out;
}

// Painted road, as rects to draw: a square in the middle of each tile, an
// arm to each road tile beside it, and an arm out to an original road that
// runs alongside, so they join up.
function roadPieces(ground, roads) {
  const out = [];
  const has = (x, y) => isRoadTile(ground[tileKey(x, y)]);
  const base = roads.map(({ r }) => rectOf(r));
  for (const [key, g] of Object.entries(ground)) {
    if (!isRoadTile(g)) continue;
    const [x, y] = parseTile(key);
    out.push({ x: x + 0.25, y: y + 0.25, w: 0.5, d: 0.5 });
    if (has(x + 1, y)) out.push({ x: x + 0.75, y: y + 0.25, w: 0.5, d: 0.5 });
    if (has(x, y + 1)) out.push({ x: x + 0.25, y: y + 0.75, w: 0.5, d: 0.5 });
    const reach = (strip, end, arm) => {
      const hits = base.filter((b) => overlap(b, strip));
      if (hits.length) out.push(arm(end(hits)));
    };
    if (!has(x + 1, y)) reach({ x: x + 0.75, y: y + 0.25, w: 0.85, d: 0.5 }, (hs) => Math.min(...hs.map((b) => b.x)), (e) => ({ x: x + 0.75, y: y + 0.25, w: Math.max(0, e - x - 0.75) + 0.05, d: 0.5 }));
    if (!has(x - 1, y)) reach({ x: x - 0.6, y: y + 0.25, w: 0.85, d: 0.5 }, (hs) => Math.max(...hs.map((b) => b.x + b.w)), (e) => ({ x: e - 0.05, y: y + 0.25, w: Math.max(0, x + 0.25 - e) + 0.05, d: 0.5 }));
    if (!has(x, y + 1)) reach({ x: x + 0.25, y: y + 0.75, w: 0.5, d: 0.85 }, (hs) => Math.min(...hs.map((b) => b.y)), (e) => ({ x: x + 0.25, y: y + 0.75, w: 0.5, d: Math.max(0, e - y - 0.75) + 0.05 }));
    if (!has(x, y - 1)) reach({ x: x + 0.25, y: y - 0.6, w: 0.5, d: 0.85 }, (hs) => Math.max(...hs.map((b) => b.y + b.d)), (e) => ({ x: x + 0.25, y: e - 0.05, w: 0.5, d: Math.max(0, y + 0.25 - e) + 0.05 }));
  }
  return out;
}

// Straight runs of painted road two tiles or longer, in the same [x1, y1, x2,
// y2] form as the original roads, for people and traffic to follow.
function roadRuns(ground) {
  const tiles = Object.keys(ground).filter((k) => isRoadTile(ground[k])).map(parseTile);
  const has = new Set(tiles.map(([x, y]) => tileKey(x, y)));
  const out = [];
  for (const [x, y] of tiles) {
    if (!has.has(tileKey(x - 1, y)) && has.has(tileKey(x + 1, y))) {
      let e = x;
      while (has.has(tileKey(e + 1, y))) e++;
      out.push([x + 0.25, y + 0.25, e + 0.75, y + 0.75]);
    }
    if (!has.has(tileKey(x, y - 1)) && has.has(tileKey(x, y + 1))) {
      let e = y;
      while (has.has(tileKey(x, e + 1))) e++;
      out.push([x + 0.25, y + 0.25, x + 0.75, e + 0.75]);
    }
  }
  return out;
}

// Everything the map needs to draw the campus as edited. `preview` moves one
// unit to an offset without saving it, for a building being dragged.
export function campusOf(f, preview = null) {
  const e = editsOf(f);
  const move = preview?.unit ? { ...e.move, [preview.unit]: [preview.dx, preview.dy] } : e.move;
  const plan = planOf(f.layout, move);
  const roads = baseRoads(f, e);
  const foot = {};
  for (const u of Object.keys(UNIT_KEYS)) if (shown(f, u)) foot[u] = footprint(plan, u, f.layout);
  // Original trees, less any cut down or standing in a building, on a road
  // or on a tile that's been built on.
  const m = mirror(f.layout);
  const cut = new Set(e.cut);
  const A = plan.arena;
  // Custom buildings, with their footprints; `preview` may be moving one.
  const props = Object.entries(e.props).map(([id, p]) => {
    const q = preview?.prop === id ? { ...p, x: preview.x, y: preview.y } : p;
    return { id, ...q, r: propRect(q) };
  });
  const blocked = ([x, y]) => {
    const pt = { x: x - 0.3, y: y - 0.3, w: 0.6, d: 0.6 };
    if (foot.arena && ((x - A.cx) / (A.a + 0.4)) ** 2 + ((y - A.cy) / (A.b + 0.4)) ** 2 < 1) return true;
    if (Object.entries(foot).some(([u, r]) => u !== 'arena' && overlap(pt, r))) return true;
    if (props.some((p) => overlap(pt, p.r))) return true;
    if (roads.some(({ r }) => overlap(pt, rectOf(r)))) return true;
    const key = tileKey(Math.floor(x), Math.floor(y));
    return !!(e.ground[key] || e.objects[key]);
  };
  const trees = TREES.map((t, i) => ({ id: `t:${i}`, pt: m.pt(t) })).filter((t) => !cut.has(t.id) && !blocked(t.pt));
  return {
    edits: e, plan, foot, roads, trees, props,
    roadPieces: roadPieces(e.ground, roads),
    runs: roadRuns(e.ground),
    rink: academyRink(plan, f.layout),
  };
}

// Why something can't go on `rect`, or null. `kind` is 'building', 'ground'
// or 'object'; `unit` is the building being moved, which doesn't block
// itself.
// `kind` is 'building', 'prop', 'ground' or 'object'; `self` the unit or
// custom building being moved, which doesn't block itself.
function problem(f, c, rect, kind, self = null) {
  if (!within(rect, grounds(f.layout))) return 'That would go off the edge of the grounds.';
  const lot = F.LAND_ORDER.find((lk) => !f.land?.[lk] && overlap(rect, c.plan[`land:${lk}`]));
  if (lot) return `The ${F.LAND[lot].label} isn't yours yet. Buy it first.`;
  const hit = Object.entries(c.foot).find(([u, r]) => u !== self && overlap(rect, r));
  if (hit) return `The ${F.BUILDINGS[hit[0]].label} is in the way.`;
  const ph = c.props.find((p) => p.id !== self && overlap(rect, p.r));
  if (ph) return `The ${PROPS[ph.k].label.toLowerCase()} is in the way.`;
  if (kind === 'object' || kind === 'prop') {
    const tiles = tilesIn(rect);
    if (c.roads.some(({ r }) => overlap(rect, rectOf(r))) || tiles.some((t) => isRoadTile(c.edits.ground[t]))) return 'That spot is on a road.';
    if (tiles.some((t) => c.edits.ground[t] === 'water')) return 'That spot is in the water.';
  }
  return null;
}
export const moveProblem = (f, c, unit) => problem(f, c, c.foot[unit], 'building', unit);
export function tileProblem(f, c, x, y, what) {
  if (GROUND[what]) return problem(f, c, { x, y, w: 1, d: 1 }, 'ground');
  return problem(f, c, objectRect(x, y), 'object');
}
export const propProblem = (f, c, p, self = null) => problem(f, c, propRect(p), 'prop', self);

// ---------------------------------------------------------------------------
// Changes (each returns an error message, or null)
// ---------------------------------------------------------------------------

// Move a building to an offset (whole tiles) from where the layout puts it.
// Roads, paving and decorations under its new spot are cleared away.
export function moveUnit(lg, ab, unit, dx, dy) {
  const f = lg.teams[ab].fac;
  if (!UNIT_KEYS[unit]) return 'Unknown building.';
  if (!shown(f, unit)) return `The ${F.LAND[F.LAND_OF[unit]].label} isn't yours yet.`;
  const e = editsOf(f);
  const c = campusOf(f, { unit, dx, dy });
  const why = moveProblem(f, c, unit);
  if (why) return why;
  const gone = new Set(tilesIn(c.foot[unit]));
  const keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !gone.has(k)));
  // Original road is cleared a tile at a time, where it runs under the
  // building.
  const fp = c.foot[unit];
  const roadsUnder = c.roads.map(({ r }) => rectOf(r)).filter((r) => overlap(r, fp)).flatMap((r) => {
    const x = Math.max(r.x, fp.x), y = Math.max(r.y, fp.y);
    return tilesIn({ x, y, w: Math.min(r.x + r.w, fp.x + fp.w) - x, d: Math.min(r.y + r.d, fp.y + fp.d) - y });
  });
  const move = { ...e.move };
  if (dx === 0 && dy === 0) delete move[unit];
  else move[unit] = [dx, dy];
  save(f, { ...e, move, ground: keep(e.ground), objects: keep(e.objects), cut: [...new Set([...e.cut, ...roadsUnder.map((k) => `r:${k}`)])] });
  return null;
}

// Paint road or plaza, or place a decoration, on each of `tiles` ([x, y]).
// Tiles where it can't go are skipped. Road clears a decoration off its
// tile; a decoration replaces another.
export function paint(lg, ab, tiles, what, turn = 0) {
  const f = lg.teams[ab].fac;
  if (!GROUND[what] && !DECOR[what]) return 'Unknown piece.';
  const e = editsOf(f);
  const c = campusOf(f);
  const ground = { ...e.ground }, objects = { ...e.objects };
  c.edits = { ...e, ground };
  let first = null, n = 0;
  for (const [x, y] of tiles) {
    const key = tileKey(x, y);
    const why = tileProblem(f, c, x, y, what);
    if (why) { first ??= why; continue; }
    if (GROUND[what]) {
      ground[key] = what;
      if (!GROUND[what].open) delete objects[key];
    } else objects[key] = decorValue(what, turn);
    n++;
  }
  if (!n) return first ?? 'Nothing to place there.';
  save(f, { ...e, ground, objects });
  return null;
}

// Clear what's at each point ({ x, y } on the plan): a decoration first, then
// the paving or road under it, then an original tree, then the tile of
// original road. A tile is cleared once per call, so a drag takes one layer
// off; with `all` (a box), everything at each point goes.
export function bulldoze(lg, ab, points, all = false) {
  const f = lg.teams[ab].fac;
  const e = editsOf(f);
  const c = campusOf(f);
  const ground = { ...e.ground }, objects = { ...e.objects }, props = { ...e.props }, cut = new Set(e.cut);
  const done = new Set();
  let n = 0;
  for (const { x, y } of points) {
    const key = tileKey(Math.floor(x), Math.floor(y));
    if (!all && done.has(key)) continue;
    const prop = c.props.find((p) => props[p.id] && x >= p.r.x && x < p.r.x + p.r.w && y >= p.r.y && y < p.r.y + p.r.d);
    if (prop) {
      delete props[prop.id];
      for (const t of tilesIn(prop.r)) done.add(t);
      n++;
      if (!all) continue;
    }
    if (objects[key] || ground[key]) {
      if (!objects[key] || all) delete ground[key];
      delete objects[key];
      done.add(key);
      n++;
      if (!all) continue;
    }
    const tree = c.trees.find((t) => !cut.has(t.id) && Math.hypot(t.pt[0] - x, t.pt[1] - y) < 0.5);
    if (tree) { cut.add(tree.id); n++; if (!all) continue; }
    const road = c.roads.find(({ r: [x1, y1, x2, y2] }) => x > x1 - 0.15 && x < x2 + 0.15 && y > y1 - 0.15 && y < y2 + 0.15);
    if (road && !cut.has(`r:${key}`)) { cut.add(`r:${key}`); done.add(key); n++; }
  }
  if (!n) return 'Nothing to clear there.';
  save(f, { ...e, ground, objects, props, cut: [...cut] });
  return null;
}

// ---------------------------------------------------------------------------
// Custom buildings, turning and colour
// ---------------------------------------------------------------------------

// Place a custom building with its back corner on tile (x, y). Decorations
// under it are cleared; ground stays (it stands on it).
export function placeProp(lg, ab, k, x, y, rot = 0, color = null) {
  const f = lg.teams[ab].fac;
  if (!PROPS[k]) return 'Unknown building.';
  const e = editsOf(f);
  const c = campusOf(f);
  const p = { k, x, y, rot: ((rot % 4) + 4) % 4, color: COLORS[color] ? color : PROPS[k].color };
  const why = propProblem(f, c, p);
  if (why) return why;
  const n = Math.max(0, ...Object.keys(e.props).map((id) => Number(id.slice(1)) || 0)) + 1;
  const gone = new Set(tilesIn(propRect(p)));
  const objects = Object.fromEntries(Object.entries(e.objects).filter(([t]) => !gone.has(t)));
  save(f, { ...e, objects, props: { ...e.props, [`p${n}`]: p } });
  return null;
}

// Move a custom building so its back corner is on tile (x, y).
export function moveProp(lg, ab, id, x, y) {
  const f = lg.teams[ab].fac;
  const e = editsOf(f);
  const p = e.props[id];
  if (!p) return 'That building is gone.';
  const q = { ...p, x, y };
  const why = propProblem(f, campusOf(f), q, id);
  if (why) return why;
  const gone = new Set(tilesIn(propRect(q)));
  const objects = Object.fromEntries(Object.entries(e.objects).filter(([t]) => !gone.has(t)));
  save(f, { ...e, objects, props: { ...e.props, [id]: q } });
  return null;
}

// Turn what's at a point a quarter turn: a custom building (about its back
// corner, if it still fits) or a decoration that faces a way.
export function turnAt(lg, ab, x, y) {
  const f = lg.teams[ab].fac;
  const e = editsOf(f);
  const c = campusOf(f);
  const prop = c.props.find((p) => x >= p.r.x && x < p.r.x + p.r.w && y >= p.r.y && y < p.r.y + p.r.d);
  if (prop) {
    const q = { ...e.props[prop.id], rot: (prop.rot + 1) % 4 };
    const why = propProblem(f, c, q, prop.id);
    if (why) return `It won't fit turned: ${why[0].toLowerCase()}${why.slice(1)}`;
    save(f, { ...e, props: { ...e.props, [prop.id]: q } });
    return null;
  }
  const key = tileKey(Math.floor(x), Math.floor(y));
  const v = e.objects[key];
  if (!v) return 'Nothing to turn there. Click a custom building or a decoration.';
  const { k, turn } = decorOf(v);
  if ((DECOR[k]?.turns ?? 1) < 2) return `The ${DECOR[k]?.label.toLowerCase() ?? 'decoration'} looks the same from every side.`;
  save(f, { ...e, objects: { ...e.objects, [key]: decorValue(k, turn + 1) } });
  return null;
}

// Paint a building (by unit: Headquarters takes its wings) or a custom
// building (`prop:<id>`). The Arena keeps its own trim (facilities.js).
export function setColor(lg, ab, target, color) {
  const f = lg.teams[ab].fac;
  if (!COLORS[color]) return 'Unknown colour.';
  const e = editsOf(f);
  if (target.startsWith('prop:')) {
    const id = target.slice(5);
    if (!e.props[id]) return 'That building is gone.';
    save(f, { ...e, props: { ...e.props, [id]: { ...e.props[id], color } } });
    return null;
  }
  const unit = unitOf(target);
  if (unit === 'arena') return "The Arena's colour is its trim: change it under Arena design on its page.";
  if (!UNIT_KEYS[unit]) return 'Unknown building.';
  const colors = { ...e.colors };
  if (color === 'original') delete colors[unit];
  else colors[unit] = color;
  save(f, { ...e, colors });
  return null;
}

// Put back a set of edits (undo, redo), or null for the layout as designed.
export function setEdits(lg, ab, edits) {
  save(lg.teams[ab].fac, edits);
  return null;
}
