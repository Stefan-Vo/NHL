// The Assistant GM: a helper on the user's staff who takes routine jobs off
// the GM desk when asked. No rating and no salary; the calls are the ones the
// AI clubs make. Each job has a plan (pure, for the desk's preview) and a run
// that carries it out with the same functions the user's own buttons use, so
// every rule (cap, budget, seats, one project at a time) still applies.
//
//   cap      over the cap: send spare players (not in the lineup) to the
//            minors, biggest savings first
//   resign   the re-signing window: re-sign the expiring players the lineup
//            needs (and young prospects) at their asking price and preferred
//            term, keeping 2% of the cap free; players set on free agency and
//            those who wouldn't dress are left to the user
//   build    idle club funds: start the project an AI club would
//   scouts   empty amateur scout seats: hire the best scouts the staff budget
//            allows, uncovered regions first
//   events   scouting events with open seats: send the best scouts not going

import { payroll, rosterIds, dressedFrom, expiringOf, askingPrice, preferredTerm, playerValue, resign, sendDown, BURY, nextClass, sendToEvent, SCOUT_EVENTS, capLimit } from './gm.js';
import { scoutsOf, scoutSeats, hireScout, staffPayroll, askingSalary, STAFF_BUDGET, REGIONS, REGION_SHARE, stableU, defaultPhoto } from './staff.js';
import { bestProject, upgradeCost, startUpgrade, BUILDINGS } from './facilities.js';
import { FIRST_NAMES, LAST_NAMES } from './names.js';

const money = (v) => `$${v.toFixed(v >= 10 ? 1 : 2).replace(/\.?0+$/, '')}M`;
const hit = (p) => (p?.con && p.con.yrs > 0 ? p.con.cap : 0);
const listOf = (names) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// Same name for the same club every time.
export function assistantOf(lg) {
  const ab = lg.user;
  const n = `${FIRST_NAMES[Math.floor(stableU(`asst:${ab}:f`) * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(stableU(`asst:${ab}:l`) * LAST_NAMES.length)]}`;
  return { n, photo: defaultPhoto(`asst:${ab}`) };
}

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

function capPlan(lg, ab) {
  const pay = payroll(lg, ab);
  if (pay.space >= 0) return null;
  const t = lg.teams[ab];
  const P = lg.players;
  const ids = rosterIds(t);
  const dressed = dressedFrom(P, ids);
  const save = (p) => Math.min(hit(p), BURY);
  const spares = ids.filter((id) => !dressed.has(id) && hit(P[id]) > 0).sort((a, b) => save(P[b]) - save(P[a]));
  let need = -pay.space;
  const moves = [];
  for (const id of spares) {
    if (need <= 1e-9) break;
    moves.push(id);
    need -= save(P[id]);
  }
  return { moves, saved: -pay.space - Math.max(0, need), short: Math.max(0, need) };
}

function resignPlan(lg, ab) {
  if (lg.phase !== 'resign') return null;
  const t = lg.teams[ab];
  const P = lg.players;
  const exp = expiringOf(lg, ab).sort((a, b) => playerValue(lg, P[b]) - playerValue(lg, P[a]));
  if (!exp.length) return null;
  const keepers = rosterIds(t).filter((id) => !exp.includes(id));
  let total = payroll(lg, ab).total;
  const sign = [], walk = [], unwanted = [], broke = [];
  for (const id of exp) {
    const p = P[id];
    if (p.walk) { walk.push(id); continue; }
    const wanted = dressedFrom(P, [...keepers, id]).has(id) || (p.age ?? 27) <= 23;
    if (!wanted) { unwanted.push(id); continue; }
    const term = preferredTerm(p);
    const price = askingPrice(lg, p, term, ab);
    if (total + price > capLimit(lg) * 0.98) { broke.push(id); continue; }
    sign.push({ id, term, price });
    total += price;
    keepers.push(id);
  }
  return { sign, walk, unwanted, broke };
}

function buildPlan(lg, ab) {
  const f = lg.teams[ab].fac;
  if (!f || f.build) return null;
  const k = bestProject(lg, ab);
  return k ? { key: k, lv: f.lv[k], cost: upgradeCost(k, f.lv[k]) } : null;
}

function scoutPlan(lg, ab) {
  if (!lg.staff) return null;
  const S = lg.staff.people;
  const open = scoutSeats(lg, ab) - scoutsOf(lg, ab).length;
  if (open <= 0) return null;
  const covered = new Set(scoutsOf(lg, ab).map((x) => x.reg));
  let budget = STAFF_BUDGET - staffPayroll(lg, ab).total;
  const pool = lg.staff.pool.map((id) => S[id]).filter((x) => x?.role === 'am');
  const hires = [];
  for (let i = 0; i < open; i++) {
    const options = pool
      .filter((x) => !hires.includes(x.id) && askingSalary(x) <= budget + 1e-9)
      .sort((a, b) => (covered.has(a.reg) - covered.has(b.reg)) || (REGION_SHARE[b.reg] ?? 0) - (REGION_SHARE[a.reg] ?? 0) || b.ovr - a.ovr);
    const x = options[0];
    if (!x) break;
    hires.push(x.id);
    covered.add(x.reg);
    budget -= askingSalary(x);
  }
  return { open, hires };
}

function eventPlan(lg, ab) {
  const cls = nextClass(lg);
  if (!cls?.events || lg.phase !== 'regular') return null;
  const scouts = scoutsOf(lg, ab).slice().sort((a, b) => b.ovr - a.ovr);
  if (!scouts.length) return null;
  const sends = [];
  for (const ev of cls.events) {
    if (ev.done || lg.day >= ev.day) continue;
    const spec = SCOUT_EVENTS.find((e) => e.key === ev.key);
    const free = spec.slots - ev.sent.length;
    const ids = scouts.filter((x) => !ev.sent.includes(x.id)).slice(0, Math.max(0, free)).map((x) => x.id);
    if (ids.length) sends.push({ key: ev.key, name: spec.name, ids, days: ev.day - lg.day });
  }
  return sends.length ? sends : null;
}

// ---------------------------------------------------------------------------
// The desk: what the assistant offers to take on, as { key, text } lines in
// the assistant's words.
// ---------------------------------------------------------------------------

export function assistantTasks(lg) {
  const ab = lg.user;
  const P = lg.players;
  const out = {};
  const cap = capPlan(lg, ab);
  if (cap?.moves.length) out.cap = cap.short > 0
    ? `I can send ${cap.moves.length} spare${cap.moves.length === 1 ? '' : 's'} down to save ${money(cap.saved)}, but we'd still be ${money(cap.short)} over.`
    : `I can get us under by sending ${listOf(cap.moves.map((id) => P[id].n))} to the minors.`;
  const rs = resignPlan(lg, ab);
  if (rs?.sign.length) out.resign = `I can re-sign ${rs.sign.length} of our expiring players at their asking price, ${money(rs.sign.reduce((s, x) => s + x.price, 0))} in all.`;
  const b = buildPlan(lg, ab);
  if (b) out.build = `I'd start on the ${BUILDINGS[b.key].label}${b.lv ? ` (level ${b.lv + 1})` : ''} for $${b.cost}M.`;
  const sc = scoutPlan(lg, ab);
  if (sc?.hires.length) out.scouts = `We have ${sc.open} empty scout seat${sc.open === 1 ? '' : 's'}. I can fill ${sc.hires.length === sc.open ? (sc.open === 1 ? 'it' : 'them') : sc.hires.length} within the staff budget.`;
  const ev = eventPlan(lg, ab);
  if (ev) out.events = `${ev[0].name} in ${ev[0].days} game day${ev[0].days === 1 ? '' : 's'}: I can fill our open seats${ev.length > 1 ? ` there and at ${ev.length - 1} more event${ev.length > 2 ? 's' : ''}` : ''}.`;
  return out;
}

// ---------------------------------------------------------------------------
// Doing the work. Each returns report lines; `delegate` stores them on
// lg.fo.asst for the desk.
// ---------------------------------------------------------------------------

const RUN = {
  cap(lg, ab) {
    const plan = capPlan(lg, ab);
    if (!plan?.moves.length) return ['We are already under the cap.'];
    const done = plan.moves.filter((id) => !sendDown(lg, id));
    const lines = [`Sent ${listOf(done.map((id) => lg.players[id].n))} to the minors.`];
    const space = payroll(lg, ab).space;
    lines.push(space >= 0 ? `We're ${money(space)} under the cap now.` : `We're still ${money(-space)} over. That one needs a trade or a buyout from you.`);
    return lines;
  },
  resign(lg, ab) {
    const plan = resignPlan(lg, ab);
    if (!plan) return ['Nobody left to re-sign.'];
    const P = lg.players;
    const lines = [];
    const signed = plan.sign.filter(({ id, term }) => !resign(lg, id, term));
    if (signed.length) lines.push(`Re-signed ${listOf(signed.map(({ id, term, price }) => `${P[id].n} (${term} yr, ${money(price)})`))}.`);
    const left = [...plan.walk, ...plan.broke, ...plan.unwanted];
    if (plan.walk.length) lines.push(`${listOf(plan.walk.map((id) => P[id].n))} want${plan.walk.length === 1 ? 's' : ''} to test free agency. You could still try to negotiate.`);
    if (plan.broke.length) lines.push(`No room for ${listOf(plan.broke.map((id) => P[id].n))} at their price. Your call.`);
    if (plan.unwanted.length) lines.push(`Left ${plan.unwanted.length} depth player${plan.unwanted.length === 1 ? '' : 's'} unsigned.`);
    if (!signed.length && !left.length) lines.push('Nothing to do.');
    return lines;
  },
  build(lg, ab) {
    const plan = buildPlan(lg, ab);
    if (!plan) return ['Nothing we can afford to build right now.'];
    const err = startUpgrade(lg, ab, plan.key);
    return [err ?? `Broke ground on the ${BUILDINGS[plan.key].label}${plan.lv ? ` (to level ${plan.lv + 1})` : ''} for $${plan.cost}M.`];
  },
  scouts(lg, ab) {
    const plan = scoutPlan(lg, ab);
    if (!plan?.hires.length) return ['No scouts we can afford right now.'];
    const S = lg.staff.people;
    const hired = plan.hires.filter((id) => !hireScout(lg, id, ab));
    return [`Hired ${listOf(hired.map((id) => `${S[id].n} (${REGIONS[S[id].reg]})`))}.`];
  },
  events(lg, ab) {
    const plan = eventPlan(lg, ab);
    if (!plan) return ['Every event seat is already filled.'];
    const S = lg.staff.people;
    return plan.map((e) => {
      const sent = e.ids.filter((id) => !sendToEvent(lg, e.key, id));
      return `${listOf(sent.map((id) => S[id].n))} will be at the ${e.name}.`;
    });
  },
};

export const TASK_ORDER = ['cap', 'resign', 'scouts', 'events', 'build'];

export function delegate(lg, key) {
  if (!RUN[key]) return 'Unknown task.';
  const lines = RUN[key](lg, lg.user);
  record(lg, lines);
  return null;
}

// Everything on the list, in order: money matters before spending it.
export function delegateAll(lg) {
  const open = assistantTasks(lg);
  const lines = TASK_ORDER.filter((k) => open[k]).flatMap((k) => RUN[k](lg, lg.user));
  record(lg, lines.length ? lines : ['Nothing for me to handle right now.']);
  return null;
}

function record(lg, lines) {
  lg.fo.asst = { season: lg.season, phase: lg.phase, day: lg.day, lines };
}

// The latest report, while it's still today's news.
export function assistantReport(lg) {
  const a = lg.fo?.asst;
  return a && a.season === lg.season && a.phase === lg.phase && a.day === lg.day ? a.lines : null;
}
