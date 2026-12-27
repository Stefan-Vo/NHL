// ---------------------------------------------------------------------------
// Hand edits to a saved roster's ratings (the roster editor, RosterEditor.js;
// saved by PATCH /api/sim/rosters). Pure, so the editor's live preview and
// the server's save give the same numbers.
//
// An overall is a weighted mix of the seven attributes (engine playerOvr), and
// games read the attributes, not the overall. So setting an overall shifts
// every attribute by the same amount until the overall lands on it, which
// keeps the player's style; setting attributes recomputes the overall. OFF
// (shot generation, on its own older scale) moves with the change in
// shooting and playmaking, as in engine.developPlayer, and DEF is the
// defence attribute. A goalie has one rating, gk.
//
// A player's ratings before his first edit are kept in p.orig, so the editor
// can show what changed and put him back; an edit that lands back on the
// original drops it.
// ---------------------------------------------------------------------------

import { playerOvr, ATTR_KEYS, useScale, clamp } from './engine.js';

export const EDIT_KEYS = ATTR_KEYS; // sht ply skt dfn iq phy fo
// Attributes run to 103: the very best get an elite tail past 99 (ratings.js;
// McDavid's playmaking is 101), which an edit mustn't trim.
const LO = 35, HI = 103;
const snap = (p) => ({ ovr: p.ovr, gk: p.gk, off: p.off, def: p.def, at: p.at ? { ...p.at } : null, pot: p.pot });
const remember = (p) => { p.orig ??= snap(p); };

function finish(p) {
  p.ovr = playerOvr(p);
  // A projection can't sit below what he already is.
  if (p.pot != null && p.pot < p.ovr) p.pot = p.ovr;
  const o = p.orig;
  if (o && o.gk === p.gk && o.off === p.off && o.def === p.def && EDIT_KEYS.every((k) => (o.at?.[k] ?? null) === (p.at?.[k] ?? null))) {
    p.pot = o.pot;
    delete p.orig;
  }
}

// Set any of a skater's attributes ({ sht: 88, ... }).
export function setAttributes(p, at) {
  if (p.pos === 'G' || !p.at) return;
  remember(p);
  const before = (p.at.sht + p.at.ply) / 2;
  for (const k of EDIT_KEYS) if (at[k] != null && Number.isFinite(+at[k])) p.at[k] = Math.round(clamp(+at[k], LO, HI));
  p.off = Math.round(clamp(p.off + (p.at.sht + p.at.ply) / 2 - before, LO, 103));
  p.def = p.at.dfn;
  finish(p);
}

// Set a goalie's rating.
export function setGk(p, gk) {
  if (p.pos !== 'G') return;
  remember(p);
  p.gk = Math.round(clamp(+gk, 40, 99));
  finish(p);
}

// Set an overall: a goalie's rating is searched for; a skater's attributes
// all move together (faceoffs only for centres, whose overall counts them).
export function setOverall(p, target) {
  target = Math.round(clamp(+target, 40, 99));
  // Back to where he started: exactly his original ratings.
  if (p.orig && p.orig.ovr === target) { revert(p); return; }
  if (p.pos === 'G') {
    let best = p.gk, gap = Infinity;
    for (let gk = 40; gk <= 99; gk++) {
      const d = Math.abs(playerOvr({ pos: 'G', gk }) - target);
      if (d < gap || (d === gap && Math.abs(gk - p.gk) < Math.abs(best - p.gk))) { best = gk; gap = d; }
    }
    setGk(p, best);
    return;
  }
  if (!p.at) return;
  const keys = EDIT_KEYS.filter((k) => k !== 'fo' || p.pos === 'C');
  for (let i = 0; i < 4; i++) {
    const d = target - playerOvr(p);
    if (!d) break;
    const at = {};
    for (const k of keys) at[k] = p.at[k] + d;
    setAttributes(p, at);
  }
}

// Put a player back as he was before any edit.
export function revert(p) {
  const o = p.orig;
  if (!o) return;
  Object.assign(p, { ovr: o.ovr, gk: o.gk, off: o.off, def: o.def, pot: o.pot });
  if (o.at) p.at = { ...o.at };
  delete p.orig;
}

// Every player in a roster body (NHL rosters and AHL affiliates), by id.
export function playersOf(body) {
  const out = new Map();
  for (const t of body.teams ?? []) for (const p of t.players ?? []) out.set(String(p.id), { p, team: t.slug, league: 'NHL' });
  for (const [ab, list] of Object.entries(body.ahl?.teams ?? {})) for (const p of list) out.set(String(p.id), { p, team: ab, league: 'AHL' });
  return out;
}

// Apply a batch from the editor: { [id]: { at } | { gk } | { revert: true } }.
// Each player is put back first and the final values applied, so a batch
// means the same thing however many times it's sent. Returns the ids changed
// and any not found.
export function applyEdits(body, edits) {
  useScale(body);
  const all = playersOf(body);
  const changed = [], missing = [];
  for (const [id, e] of Object.entries(edits ?? {})) {
    const hit = all.get(String(id));
    if (!hit) { missing.push(id); continue; }
    const { p } = hit;
    revert(p);
    if (e.gk != null) setGk(p, e.gk);
    else if (e.at) setAttributes(p, e.at);
    changed.push(id);
  }
  return { changed, missing };
}
