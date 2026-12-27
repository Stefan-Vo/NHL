// Calendar dates for a simulated season.
//
// The engine thinks in "days": buildSchedule packs every team's 82 games into
// roughly 91 slates, and a club plays on about 76 of them. Laid one-to-one onto
// a calendar that reads as a team playing almost every night, which no real
// schedule does. So the slates are spread evenly across the real NHL window,
// early October to mid-April (about 190 days), which puts consecutive slates
// about two calendar days apart: the rhythm of a real season.
//
// The engine still simulates by day index; nothing here changes what gets
// played or in what order. The one piece of state is lg.cal: engine.simToDate
// can stop the calendar on an off day between slates (see currentDate). Dates
// are built in UTC so a viewer's time zone can never shift a game onto the
// neighbouring day.

const START = { month: 9, day: 7 }; // 7 October of the season's first year
const END = { month: 3, day: 15 }; // 15 April of the following year
const DAY_MS = 86400000;

function seasonWindow(lg) {
  const start = Date.UTC(lg.season, START.month, START.day);
  const end = Date.UTC(lg.season + 1, END.month, END.day);
  return { start, span: Math.round((end - start) / DAY_MS) };
}

// Sim day index -> UTC Date.
export function dayDate(lg, d) {
  const { start, span } = seasonWindow(lg);
  const step = lg.nDays > 1 ? span / (lg.nDays - 1) : 0;
  return new Date(start + Math.round(d * step) * DAY_MS);
}

// "2026-10-07", the key calendars index games by.
export const dateKey = (date) => date.toISOString().slice(0, 10);

export const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS);

// Today on the calendar. Normally the date of the next slate to play, but
// engine.simToDate can leave it on an off day between slates (lg.cal, UTC
// ms). That only counts while it sits after the last slate played and no
// later than the next one, so any other sim moves the calendar on by itself.
export function currentDate(lg) {
  const d = Math.min(lg.day, Math.max(0, lg.nDays - 1));
  const next = dayDate(lg, d).getTime();
  const prev = lg.day > 0 ? dayDate(lg, lg.day - 1).getTime() : -Infinity;
  if (lg.phase === 'regular' && lg.cal != null && lg.cal > prev && lg.cal <= next) return new Date(lg.cal);
  return new Date(next);
}

// Whether slate `d` is on today's date.
export const isToday = (lg, d) => lg.phase === 'regular' && dateKey(dayDate(lg, d)) === dateKey(currentDate(lg));

// The slate on a date ("2026-10-07"), or -1 on a league-wide off day.
export function slateOn(lg, key) {
  for (let d = 0; d < lg.nDays; d++) if (dateKey(dayDate(lg, d)) === key) return d;
  return -1;
}

export const fmtDate = (date, opts = { month: 'short', day: 'numeric' }) =>
  date.toLocaleDateString(undefined, { timeZone: 'UTC', ...opts });

// The months the regular season touches, first to last, as { year, month }.
export function seasonMonths(lg) {
  const first = dayDate(lg, 0);
  const last = dayDate(lg, Math.max(0, lg.nDays - 1));
  const out = [];
  let y = first.getUTCFullYear();
  let m = first.getUTCMonth();
  while (y < last.getUTCFullYear() || (y === last.getUTCFullYear() && m <= last.getUTCMonth())) {
    out.push({ year: y, month: m });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return out;
}

// The user's regular-season games keyed by date, each with what the calendar
// needs to draw it: opponent, home or away, and the result once played.
export function userGamesByDate(lg) {
  const map = new Map();
  if (!lg.user) return map;
  for (const g of lg.games) {
    if (g.h !== lg.user && g.a !== lg.user) continue;
    const home = g.h === lg.user;
    const date = dayDate(lg, g.d);
    let result = null;
    if (g.p) {
      const us = home ? g.hs : g.as;
      const them = home ? g.as : g.hs;
      result = { kind: us > them ? 'W' : g.ot ? 'OTL' : 'L', us, them, ot: g.ot || null };
    }
    map.set(dateKey(date), { game: g, date, home, opp: home ? g.a : g.h, result });
  }
  return map;
}
