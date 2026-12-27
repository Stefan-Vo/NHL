// Scouting reports on draft prospects: what kind of player he is, what he
// does well and badly, and who in the NHL he plays like. Written from the
// ratings as the user's club knows them (staff.js knownRange): a prospect the
// scouts barely know gets a vague report and a shaky comparison, one they
// know well a sharp one. Pure; the UI renders it.

import { playerOvr, iqOf } from './engine.js';
import { knownRange, knowLabel, stableU, coverOf, staffOf } from './staff.js';

const SKATER_KEYS = ['sht', 'ply', 'skt', 'dfn', 'iq', 'phy'];
const STRENGTH = {
  sht: ['A heavy, accurate release', 'Scores from distance', 'Finds soft spots and finishes'],
  ply: ['Sees the ice two plays ahead', 'A creative, patient passer', 'Makes everyone around him better'],
  skt: ['Explosive first three strides', 'Effortless edgework and agility', 'Wins races to loose pucks'],
  dfn: ['Reads plays early and closes gaps', 'Responsible in his own end', 'An active, disruptive stick'],
  phy: ['Wins battles along the boards', 'Plays with an edge', 'Hard to move in front of the net'],
  iq: ['Reads the play a step ahead', 'Always in the right spot', 'Smart, simple decisions with the puck'],
  fo: ['Strong on the draw'],
};
const WEAKNESS = {
  sht: 'The shot needs work',
  ply: 'Vision is only ordinary',
  skt: 'Skating is a question mark',
  dfn: 'Defensive details need work',
  phy: 'Gets pushed off pucks',
  iq: 'Decision-making needs polish',
  fo: 'Struggles at the dot',
};
const GOALIE_LINES = ['Tracks pucks through traffic', 'Calm and square to the shooter', 'Athletic, with quick pushes post to post', 'Controls his rebounds'];
const GOALIE_WEAK = ['Rebound control is a work in progress', 'Can get caught deep in his net', 'Needs to calm his game down'];

const group = (p) => (p.pos === 'G' ? 'G' : p.pos === 'D' ? 'D' : 'F');
// Ratings as the club knows them: the middle of each range.
function estimate(p) {
  const out = {};
  for (const k of [...SKATER_KEYS, 'fo']) {
    const v = k === 'iq' ? iqOf(p) : p.at?.[k];
    const r = knownRange(p, v, k);
    out[k] = r ? (r[0] + r[1]) / 2 : v;
  }
  return out;
}

function archetype(p, e) {
  if (group(p) === 'G') return 'Goaltender';
  const top = SKATER_KEYS.slice().sort((a, b) => e[b] - e[a]);
  const [a, b] = top;
  if (group(p) === 'D') {
    if (a === 'ply' || a === 'sht' || (a === 'skt' && (b === 'ply' || b === 'sht'))) return 'Puck-moving defenceman';
    if (a === 'dfn' || a === 'phy') return b === 'phy' || b === 'dfn' ? 'Shutdown defenceman' : 'Two-way defenceman';
    return 'Two-way defenceman';
  }
  if ((a === 'sht' && b === 'ply') || (a === 'ply' && b === 'sht')) return 'Dual-threat scorer';
  if (a === 'sht') return b === 'phy' ? 'Power forward' : 'Sniper';
  if (a === 'ply') return 'Playmaker';
  if (a === 'skt') return 'Speedster';
  if (a === 'phy') return b === 'sht' ? 'Power forward' : 'Grinder';
  return 'Two-way forward';
}

// Who he plays like: the NHL regulars (23 and over, OVR 80+) of his position
// whose attribute profile is closest to his, shape not level.
function comparables(lg, p, e) {
  if (group(p) === 'G' || !p.at) return [];
  const shape = (at) => { const m = SKATER_KEYS.reduce((s, k) => s + at[k], 0) / SKATER_KEYS.length; return SKATER_KEYS.map((k) => at[k] - m); };
  const me = shape(e);
  const pool = Object.values(lg.players).filter((x) => x.at && lg.teams[x.t] && (x.age ?? 30) >= 23 && group(x) === group(p) && (x.ovr ?? playerOvr(x)) >= 80);
  return pool
    .map((x) => ({ x, d: shape(x.at).reduce((s, v, i) => s + (v - me[i]) ** 2, 0) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map(({ x }) => ({ id: x.id, n: x.n, t: x.t }));
}

export function scoutingReport(lg, p, ab = lg.user) {
  const kn = p.kn ?? 0.25;
  const e = estimate(p);
  const ovr = p.pos === 'G' ? null : SKATER_KEYS.reduce((s, k) => s + e[k], 0) / SKATER_KEYS.length;
  const pick = (list, salt) => list[Math.floor(stableU(`${p.id}:${salt}`) * list.length)];
  let strengths = [], weaknesses = [];
  if (p.pos === 'G') {
    strengths = [pick(GOALIE_LINES, 'g1')];
    if (kn >= 0.4) strengths.push(pick(GOALIE_LINES.filter((x) => x !== strengths[0]), 'g2'));
    weaknesses = [pick(GOALIE_WEAK, 'gw')];
  } else {
    const keys = [...SKATER_KEYS, ...(p.pos === 'C' ? ['fo'] : [])];
    const byGap = keys.map((k) => [k, e[k] - ovr]).sort((a, b) => b[1] - a[1]);
    strengths = byGap.filter(([, g]) => g >= 2).slice(0, kn >= 0.45 ? 3 : 2).map(([k]) => pick(STRENGTH[k], `s${k}`));
    weaknesses = byGap.slice().reverse().filter(([, g]) => g <= -2).slice(0, kn >= 0.45 ? 2 : 1).map(([k]) => WEAKNESS[k]);
    if (!strengths.length) strengths = ['A well-rounded game without one standout tool'];
  }
  const cover = coverOf(lg, ab, p);
  const author = cover?.n ?? staffOf(lg, ab).sc?.n ?? 'Your scouting staff';
  return {
    author,
    confidence: knowLabel(kn),
    kn,
    archetype: archetype(p, e),
    strengths,
    weaknesses,
    // Too few viewings for an honest comparison.
    comps: kn >= 0.25 ? comparables(lg, p, e) : [],
    thin: kn < 0.3,
  };
}
