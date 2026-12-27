// Mid-season events. For now one: Trade Deadline Day.
//
// The deadline is a slate (gm.js lg.fo.deadline, the first on or after
// 6 March). Before that slate is played, every sim stops (engine stopHook)
// and the day happens as a live event: a clock from 8:00 AM to the 3:00 PM
// cutoff in 15-minute ticks. Each tick AI clubs chase deals (gm.tryAiTrade,
// busiest in the final hour), insiders float rumours about who is selling and
// who is buying, and other GMs call the user with offers (gm.aiOffer). Every
// completed trade, the user's included, lands in the feed through gm's trade
// hook. At 3:00 PM the window shuts (gm.tradeWindow), outstanding offers die,
// and the sim can carry on to the day's games.
//
// State lives in lg.fo.dl, one per season: { y, tick, closed, feed, n }.
// Pure functions over lg; the UI calls them through act(). Importing this
// module installs the hooks, so the tuning lab and calibration scripts (which
// don't) sim straight through.

import * as E from './engine.js';
import * as GM from './gm.js';

const R = Math.random;
const pick = (a) => a[Math.floor(R() * a.length)];
const ovrOf = (p) => p.ovr ?? E.playerOvr(p);

export const START_MIN = 8 * 60; // 8:00 AM
export const END_MIN = 15 * 60; // 3:00 PM
export const TICK_MIN = 15;
export const TICKS = (END_MIN - START_MIN) / TICK_MIN; // 28
const FINAL_HOUR = TICKS - 60 / TICK_MIN;
const FEED_MAX = 120;

// "11:45 AM" for a tick.
export function clockLabel(tick) {
  const m = START_MIN + tick * TICK_MIN;
  const h = Math.floor(m / 60), mm = m % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
// "3h 15m" to the cutoff.
export function timeLeft(tick) {
  const m = Math.max(0, END_MIN - (START_MIN + tick * TICK_MIN));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export function deadlineState(lg) {
  if (!lg.fo.dl || lg.fo.dl.y !== lg.season) lg.fo.dl = { y: lg.season, tick: 0, closed: false, started: false, feed: [], n: 0 };
  return lg.fo.dl;
}
const isDeadlineDay = (lg) => !!lg.user && !!lg.fo && lg.phase === 'regular' && lg.day === lg.fo.deadline;
// The event is waiting (or running): the sim stops for it.
export const deadlinePending = (lg) => isDeadlineDay(lg) && !(lg.fo.dl?.y === lg.season && lg.fo.dl.closed);
// The day is over but still today: the recap stays open until the games.
export const deadlineOver = (lg) => isDeadlineDay(lg) && lg.fo.dl?.y === lg.season && !!lg.fo.dl.closed;

function post(lg, item) {
  const dl = deadlineState(lg);
  dl.feed.unshift({ id: ++dl.n, t: dl.tick, ...item });
  if (dl.feed.length > FEED_MAX) dl.feed.length = FEED_MAX;
}

// Every trade made while the clock is running, whoever made it.
function onTrade(lg, deal) {
  if (!deadlinePending(lg) || !deadlineState(lg).started) return;
  const P = lg.players;
  const side = (players, picks) => [
    ...players.map((id) => ({ id, n: P[id]?.n ?? id, ovr: P[id] ? ovrOf(P[id]) : null, pos: P[id]?.pos ?? '' })),
    ...picks.map((id) => { const pk = lg.fo.picks.find((x) => x.id === id); return { pick: true, n: pk ? GM.pickLabel(lg, pk) : id }; }),
  ];
  // Who the feed calls the headline: the best player moving.
  const moving = [...deal.give.players, ...deal.get.players].map((id) => P[id]).filter(Boolean).sort((x, y) => ovrOf(y) - ovrOf(x));
  post(lg, {
    k: 'trade',
    a: deal.a, b: deal.b,
    // What each club receives.
    toA: side(deal.get.players, deal.get.picks),
    toB: side(deal.give.players, deal.give.picks),
    big: moving[0] ? ovrOf(moving[0]) >= 84 : false,
    mine: deal.a === lg.user || deal.b === lg.user,
  });
}

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

// Start the day: the opening bell and the morning's storylines.
export function startDeadline(lg) {
  const dl = deadlineState(lg);
  if (dl.started || !deadlinePending(lg)) return null;
  dl.started = true;
  const pct = GM.pctByTeam(lg);
  const ranked = Object.keys(lg.teams).sort((x, y) => pct[y] - pct[x]);
  const buyers = ranked.filter((ab) => GM.teamMode(lg, ab) === 'contend').length;
  const sellers = ranked.filter((ab) => GM.teamMode(lg, ab) === 'rebuild').length;
  post(lg, { k: 'bell', text: `The phones are open. ${buyers} clubs are buying, ${sellers} are selling, and everyone else is deciding which they are. Trades must be in by 3:00 PM.` });
  for (let i = 0; i < 2; i++) rumour(lg);
  return null;
}

// One 15-minute block: AI deals, a rumour or two, maybe a call for you.
export function deadlineTick(lg) {
  if (!deadlinePending(lg)) return null;
  const dl = deadlineState(lg);
  if (!dl.started) startDeadline(lg);
  dl.tick++;
  const frenzy = dl.tick > FINAL_HOUR;
  // About three AI attempts an hour, eight in the final hour; roughly two in
  // three come off, which lands a day near the real 15-20 trades.
  const tries = frenzy ? 2 : R() < 0.7 ? 1 : 0;
  for (let i = 0; i < tries; i++) GM.tryAiTrade(lg);
  if (R() < (frenzy ? 0.75 : 0.45)) rumour(lg);
  // Calls for the user: a little more often than in deadline week.
  if (R() < (frenzy ? 0.35 : 0.22)) {
    const o = GM.aiOffer(lg);
    if (o) post(lg, { k: 'offer', offerId: o.id, from: o.from, text: `${GM.gmOf(lg, o.from)?.n ?? 'A GM'} of the ${lg.teams[o.from].name} is on the line with an offer.` });
  }
  if (dl.tick === FINAL_HOUR) post(lg, { k: 'bell', text: 'One hour to go. Clubs with deals in the works start sending paperwork to the league.' });
  if (dl.tick >= TICKS) closeDeadline(lg);
  return null;
}

// Run the clock to a tick (TICKS: the cutoff), all at once.
export function simDeadline(lg, toTick = TICKS) {
  if (!deadlinePending(lg)) return null;
  const dl = deadlineState(lg);
  if (!dl.started) startDeadline(lg);
  while (deadlinePending(lg) && dl.tick < toTick) deadlineTick(lg);
  return null;
}
export const simToFinalHour = (lg) => simDeadline(lg, FINAL_HOUR);

function closeDeadline(lg) {
  const dl = deadlineState(lg);
  dl.closed = true;
  dl.tick = TICKS;
  lg.fo.offers = (lg.fo.offers ?? []).filter((o) => o.phase !== 'regular');
  const trades = dl.feed.filter((x) => x.k === 'trade').length;
  post(lg, { k: 'bell', text: `3:00 PM. The trade deadline has passed${trades ? ` after ${trades} ${trades === 1 ? 'trade' : 'trades'} today` : ' on a quiet day'}. Rosters are set for the stretch run.` });
  GM.log(lg, 'trade', `The trade deadline passed with ${trades} ${trades === 1 ? 'trade' : 'trades'} on the day.`, []);
}

// ---------------------------------------------------------------------------
// Rumours
// ---------------------------------------------------------------------------

const NEED = { F: 'a top-six forward', D: 'a top-four defenceman', G: 'a starting goalie' };

// Something an insider might say: a seller listening on a veteran, a buyer
// hunting for its biggest need, or a pending free agent drawing calls.
function rumour(lg) {
  const P = lg.players;
  const ai = Object.keys(lg.teams).filter((ab) => ab !== lg.user);
  const sellers = ai.filter((ab) => GM.teamMode(lg, ab) === 'rebuild');
  const buyers = ai.filter((ab) => GM.teamMode(lg, ab) === 'contend');
  const name = (ab) => lg.teams[ab].name;
  const roll = R();
  if (roll < 0.45 && sellers.length) {
    const ab = pick(sellers);
    const vets = GM.rosterIds(lg.teams[ab]).map((id) => P[id]).filter((p) => p && (p.age ?? 27) >= 27 && ovrOf(p) >= 79).sort((x, y) => ovrOf(y) - ovrOf(x)).slice(0, 4);
    if (!vets.length) return;
    const p = pick(vets);
    const expiring = p.con && p.con.yrs <= 1;
    const lines = [
      `The ${name(ab)} are taking calls on ${p.n}.`,
      `${p.n} (${ovrOf(p)}) could be on the move. The ${name(ab)} are listening.`,
      expiring ? `Pending free agent ${p.n} is drawing interest, and the ${name(ab)} won't re-sign him at his price.` : `Several contenders have checked in on ${p.n} of the ${name(ab)}.`,
    ];
    post(lg, { k: 'rumour', teams: [ab], pid: p.id, text: pick(lines) });
  } else if (roll < 0.85 && buyers.length) {
    const ab = pick(buyers);
    const spot = GM.weakestSpot(lg, ab);
    const space = GM.payroll(lg, ab).space;
    const lines = [
      `The ${name(ab)} are hunting for ${NEED[spot.g]} before 3:00 PM.`,
      `The ${name(ab)} want ${NEED[spot.g]} and have $${Math.max(0, space).toFixed(1)}M in cap space to work with.`,
      `Word is the ${name(ab)} are willing to move a first-round pick for ${NEED[spot.g]}.`,
    ];
    post(lg, { k: 'rumour', teams: [ab], text: pick(lines) });
  } else {
    // A quiet club or a cap crunch.
    const ab = pick(ai);
    const space = GM.payroll(lg, ab).space;
    post(lg, {
      k: 'rumour',
      teams: [ab],
      text: space < 1 ? `The ${name(ab)} are up against the cap and would need to send money back in any deal.` : `The ${name(ab)} say they're happy with their group. Don't expect much from them today.`,
    });
  }
}

// ---------------------------------------------------------------------------
// The user's position, for the desk beside the feed
// ---------------------------------------------------------------------------

// Where the user's club sits in its conference race, and what that suggests.
export function deskSummary(lg) {
  const ab = lg.user;
  const conf = lg.teams[ab].conf;
  const table = E.sortTeams(lg, E.teamsWhere(lg, (t) => t.conf === conf));
  const place = table.indexOf(ab) + 1;
  const pts = (x) => E.pts(lg.rec[x]);
  const eighth = table[7], ninth = table[8];
  const gap = place <= 8 ? pts(ab) - pts(ninth) : pts(eighth) - pts(ab);
  const mode = GM.teamMode(lg, ab);
  const advice = mode === 'contend'
    ? 'You are a contender. A rental for your weakest spot could matter in April.'
    : mode === 'rebuild'
      ? 'You are out of the race. Veterans on expiring deals are worth more to buyers today than to you.'
      : place <= 8
        ? `You hold a playoff spot by ${gap} ${gap === 1 ? 'point' : 'points'}. A modest add could protect it.`
        : `You are ${gap} ${gap === 1 ? 'point' : 'points'} out of a playoff spot. Buy, sell or stand pat.`;
  return { place, conf, mode, gap, advice, need: GM.weakestSpot(lg, ab), pay: GM.payroll(lg, ab), race: table.slice(Math.max(0, 5), 11).map((x) => ({ ab: x, pts: pts(x), gp: E.gpOf(lg.rec[x]), place: table.indexOf(x) + 1 })) };
}

// Install the hooks: the sim stops for the day, and trades feed it.
E.setStopHook(deadlinePending);
GM.setTradeHook(onTrade);
