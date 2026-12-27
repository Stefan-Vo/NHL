// Ratings editor: set a player's overall by hand, for trying things out, and
// put it back later.
//
// An overall is worked out from ratings (engine.playerOvr), and the engine
// plays on the ratings, not the number, so an edit moves them: every skater
// attribute and his OFF/DEF shift by the same amount until the overall lands
// on the target; a goalie's GK is set to match. The first edit keeps a copy
// of the real ratings on the player (`p.edit`), and every later edit starts
// from that copy, so pushing a player up and back down never drifts. Reset
// restores the copy exactly (development since the edit is lost with it).
// Pure functions over lg; the UI calls them through act().

import * as E from './engine.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const MIN_OVR = 40;
export const MAX_OVR = 99;

const snapshot = (p) => ({ at: p.at ? { ...p.at } : null, off: p.off, def: p.def, gk: p.gk, ovr: p.ovr ?? E.playerOvr(p), pot: p.pot });

export const isEdited = (p) => !!p?.edit;
export const realOvr = (p) => (p?.edit ? p.edit.ovr : p?.ovr ?? (p ? E.playerOvr(p) : null));
export const editedPlayers = (lg) => Object.values(lg.players).filter((p) => p.edit);

// Ratings shifted by d from the real ones.
function shifted(base, d) {
  const at = base.at ? Object.fromEntries(Object.entries(base.at).map(([k, v]) => [k, clamp(Math.round(v + d), 30, 99)])) : null;
  return { at, off: base.off != null ? clamp(Math.round(base.off + d), 30, 99) : base.off, def: base.def != null ? clamp(Math.round(base.def + d), 30, 99) : base.def };
}

export function setOverall(lg, id, target) {
  const p = lg.players[id];
  if (!p) return 'No such player.';
  const want = Math.round(clamp(Number(target), MIN_OVR, MAX_OVR));
  if (!Number.isFinite(want)) return 'Enter an overall from 40 to 99.';
  const base = p.edit ?? snapshot(p);
  if (want === base.ovr) return resetPlayer(lg, id);
  p.edit = base;

  if (p.pos === 'G') {
    // The goalie overall is a straight line in GK; search half-points for
    // the closest match.
    let best = base.gk, bestErr = Infinity;
    for (let gk = 40; gk <= 99; gk += 0.5) {
      const err = Math.abs(E.playerOvr({ pos: 'G', gk }) - want);
      if (err < bestErr) { best = gk; bestErr = err; }
      if (!err) break;
    }
    p.gk = best;
  } else {
    // The smallest shift that lands on the target (or as near as the 30-99
    // limits allow).
    let bestD = 0, bestErr = Infinity;
    for (let d = -60; d <= 60; d++) {
      const err = Math.abs(E.playerOvr({ pos: p.pos, ...shifted(base, d) }) - want);
      if (err < bestErr || (err === bestErr && Math.abs(d) < Math.abs(bestD))) { bestD = d; bestErr = err; }
    }
    Object.assign(p, shifted(base, bestD));
  }
  p.ovr = E.playerOvr(p);
  // His ceiling can't sit below what he is now.
  if (base.pot != null) p.pot = Math.max(base.pot, p.ovr);
  return null;
}

export function resetPlayer(lg, id) {
  const p = lg.players[id];
  if (!p?.edit) return null;
  const b = p.edit;
  if (b.at) p.at = { ...b.at };
  p.off = b.off;
  p.def = b.def;
  if (b.gk != null) p.gk = b.gk;
  p.pot = b.pot;
  delete p.edit;
  p.ovr = E.playerOvr(p);
  return null;
}

export function resetAll(lg) {
  for (const p of editedPlayers(lg)) resetPlayer(lg, p.id);
  return null;
}
