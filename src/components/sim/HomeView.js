'use client';

// Simulator home screen: where the season is, and who is coming up.
//
//   results ribbon  one tick per game across the season, coloured by result,
//                   so the whole season reads at once; click to jump there
//   month view      the selected month as a real calendar, opponent on each date
//   game detail     the selected date: a preview if it's still to play, the
//                   final if it's done
//   next game       the matchup card, with the way to Game Day and the sim buttons
//   GM desk         what needs the user's attention, each linking to its page;
//                   the Assistant GM (assistant.js) takes on what it can
//   up next         the next five opponents, with their record and strength
//   standings, form and leaders   the division race, how the team is playing,
//                   and who is carrying it
//
// Dates come from src/lib/sim/calendar.js, which spreads the engine's ~91 game
// days across a real October-April window. Every component is at module scope:
// one defined inside a render body remounts on every update (see CLAUDE.md).

import { useEffect, useRef, useState } from 'react';
import { XIcon, ListBulletsIcon, CaretLeftIcon, CaretRightIcon, ArrowsLeftRightIcon, WarningIcon, ClockIcon, FileTextIcon, HammerIcon, CoinsIcon, CheckCircleIcon, LightningIcon, FastForwardIcon, BinocularsIcon, SignatureIcon, CalendarStarIcon, SparkleIcon, HouseIcon, AirplaneTiltIcon } from '@phosphor-icons/react';
import * as A from '@/lib/sim/assistant';
import { StaffPhoto } from './StaffView';
import BoxScoreModal from './BoxScore';
import * as E from '@/lib/sim/engine';
import * as G from '@/lib/sim/gm';
import GmOffice from './GmOffice';
import { BUILDINGS } from '@/lib/sim/facilities';
import { dayDate, dateKey, fmtDate, seasonMonths, userGamesByDate, currentDate, addDays, slateOn } from '@/lib/sim/calendar';
import { btn, surface, eyebrow, Panel, TeamLogo, TeamTag, ResultPill, Headshot } from './ui';
import { Matchup, StandingsTable } from './views';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const monthName = (year, month, style = 'long') =>
  new Date(Date.UTC(year, month, 1)).toLocaleDateString(undefined, { timeZone: 'UTC', month: style, year: 'numeric' });

const shortMonth = (year, month) =>
  new Date(Date.UTC(year, month, 1)).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' });

// Result colours match ResultPill, so a mark on the map and a pill in a list
// mean the same thing.
const RESULT_BG = {
  W: 'bg-emerald-500/80',
  L: 'bg-red-500/70',
  OTL: 'bg-amber-500/80',
};

// Days of a month as calendar cells, padded at the front so the 1st sits under
// its weekday. Built in UTC to match calendar.js.
function monthCells(year, month) {
  const lead = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(Date.UTC(year, month, d)));
  return cells;
}

const sameMonth = (a, b) => a && b && a.year === b.year && a.month === b.month;

// ---------------------------------------------------------------------------
// Results ribbon
// ---------------------------------------------------------------------------

// Every game of the season as one thin tick, grouped by month. Ticks are
// mouse targets; the month names are the keyboard targets, so the ribbon is
// seven tab stops rather than 82.
function ResultsRibbon({ sorted, months, nextKey, selectedKey, month, onSelectDate, onSelectMonth }) {
  const groups = months
    .map((m) => ({ ...m, games: sorted.filter((e) => e.date.getUTCFullYear() === m.year && e.date.getUTCMonth() === m.month) }))
    .filter((g) => g.games.length);
  return (
    <div className="flex gap-1.5" aria-label="Season results by game">
      {groups.map((g) => {
        const played = g.games.filter((e) => e.result);
        const w = played.filter((e) => e.result.kind === 'W').length;
        const otl = played.filter((e) => e.result.kind === 'OTL').length;
        const rec = played.length ? `${w}-${played.length - w - otl}-${otl}` : `${g.games.length} games`;
        const active = sameMonth(g, month);
        return (
          <div key={`${g.year}-${g.month}`} className="flex min-w-0 flex-col gap-1" style={{ flex: g.games.length }}>
            <div className="flex h-7 items-stretch gap-[2px]">
              {g.games.map((e) => {
                const key = dateKey(e.date);
                const cls = e.result ? RESULT_BG[e.result.kind] : key === nextKey ? 'bg-blue-500' : 'bg-white/[0.07]';
                const tip = `${fmtDate(e.date)} ${e.home ? 'vs' : '@'} ${e.opp}${e.result ? ` · ${e.result.kind} ${e.result.us}-${e.result.them}` : key === nextKey ? ' · next game' : ''}`;
                return (
                  <button
                    key={key}
                    type="button"
                    tabIndex={-1}
                    title={tip}
                    aria-label={tip}
                    onClick={() => onSelectDate(key)}
                    className={`min-w-0 flex-1 rounded-[2px] transition-transform hover:scale-y-110 ${cls} ${key === selectedKey ? 'ring-2 ring-white/80' : ''} ${e.home ? '' : 'opacity-80'}`}
                  />
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onSelectMonth(g)}
              aria-pressed={active}
              aria-label={`${monthName(g.year, g.month)}: ${rec}`}
              className={`flex min-w-0 items-baseline gap-1.5 rounded px-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${active ? 'text-white' : 'text-white/55 hover:text-white/80'}`}
            >
              <span className={`truncate text-[11px] ${active ? 'font-semibold' : ''}`}>{shortMonth(g.year, g.month)}</span>
              <span className="hidden truncate font-mono text-[10px] text-white/45 md:inline">{played.length ? rec : ''}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Month calendar
// ---------------------------------------------------------------------------

// The trade deadline: a rose border round the day, a faint rose fill and a
// bolt by the date (midseason.js runs the day itself). The border is an
// outline, not a ring, so it shows alongside the Today, Next and selected
// rings rather than replacing them.
const DEADLINE_CELL = 'outline outline-2 outline-offset-1 outline-rose-400';
const DeadlineBolt = () => <LightningIcon size={11} weight="fill" className="shrink-0 text-rose-300" aria-hidden="true" />;

const TodayBadge = () => <span className="hidden rounded-full bg-emerald-500 px-1.5 text-[9px] font-semibold uppercase tracking-wide text-[#04130b] sm:inline">Today</span>;

// Home and road games look different at a glance: a home game is filled in
// the club's colour with a house; a road game is an empty dashed box with a
// plane.
function DayCell({ date, entry, isNext, isToday, isSelected, onSelect, teams, isDeadline, accent }) {
  const day = date.getUTCDate();
  const dl = isDeadline ? ', trade deadline' : '';

  if (!entry) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={isSelected}
        aria-label={`${fmtDate(date)}: off day${dl}${isToday ? ', today' : ''}`}
        className={`relative flex min-h-[56px] flex-col rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-blue-500/60 sm:min-h-[84px] xl:min-h-[66px] ${isDeadline ? `${DEADLINE_CELL} bg-rose-500/[0.12]` : 'outline-none'} ${isSelected ? 'ring-2 ring-inset ring-white/45' : isToday ? 'ring-1 ring-inset ring-emerald-400/60' : ''}`}
      >
        <span className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span className={`font-mono text-[11px] ${isToday ? 'text-emerald-200' : 'text-white/50'}`}>{day}</span>
            {isDeadline && <DeadlineBolt />}
          </span>
          {isToday && <TodayBadge />}
        </span>
        {isDeadline && <span className="mt-auto hidden text-center text-[10.5px] font-semibold leading-tight text-rose-200 sm:block">Trade deadline</span>}
      </button>
    );
  }

  const { opp, home, result } = entry;
  // Exactly one ring per cell. Two ring colour classes on one element are
  // resolved by stylesheet order, not class order, so the blue next-game ring
  // could otherwise lose to the road outline.
  const ringClass = isNext
    ? 'ring-2 ring-inset ring-blue-500'
    : isSelected
      ? 'ring-2 ring-inset ring-white/45'
      : '';
  // Home: the club's colour as a fill. Road: a dashed border, no fill.
  const fill = home ? { background: `linear-gradient(180deg, ${accent}55 0%, ${accent}2e 100%)` } : undefined;
  const oppName = teams[opp]?.name ?? opp;
  const where = home ? 'vs' : '@';
  const label = result
    ? `${fmtDate(date)}${dl}: ${where} ${oppName}, ${result.kind === 'W' ? 'won' : result.kind === 'OTL' ? 'lost in overtime' : 'lost'} ${result.us}-${result.them}`
    : `${fmtDate(date)}${dl}: ${where} ${oppName}${isNext ? ', next game' : ''}`;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-pressed={isSelected}
      style={fill}
      className={`group relative flex min-h-[56px] flex-col rounded-lg p-1.5 text-left transition-[filter,background-color] focus-visible:ring-2 focus-visible:ring-blue-500/60 sm:min-h-[84px] xl:min-h-[66px] ${
        home ? 'border border-white/10 hover:brightness-125' : 'border border-dashed border-white/30 hover:bg-white/[0.06]'
      } ${isDeadline ? DEADLINE_CELL : 'outline-none'} ${ringClass}`}
    >
      <span className="flex items-center justify-between">
        <span className="flex items-center gap-1">
          <span className={`font-mono text-[11px] ${home ? 'text-white/80' : 'text-white/55'}`}>{day}</span>
          {isDeadline && <DeadlineBolt />}
        </span>
        {isToday ? <TodayBadge /> : isNext ? (
          <span className="hidden rounded-full bg-blue-600 px-1.5 text-[9px] font-semibold uppercase tracking-wide text-white sm:inline">
            Next
          </span>
        ) : home ? (
          <HouseIcon size={12} weight="fill" className="text-white/70" aria-hidden="true" />
        ) : (
          <AirplaneTiltIcon size={12} className="text-white/45" aria-hidden="true" />
        )}
      </span>
      <span className="mt-auto flex flex-col items-center gap-1">
        <TeamLogo ab={opp} className="h-6 w-6 sm:h-7 sm:w-7" />
        <span className={`hidden font-mono text-[10.5px] sm:block ${home ? 'font-semibold text-white/90' : 'text-white/60'}`}>
          {where} {opp}
        </span>
      </span>
      {result && (
        <>
          {/* Mobile: a colour bar. Desktop: the score. */}
          <span className={`absolute inset-x-1.5 bottom-1 h-[3px] rounded-full sm:hidden ${RESULT_BG[result.kind]}`} />
          <span className="mt-1 hidden items-center justify-center gap-1 sm:flex">
            <span className={`h-1.5 w-1.5 rounded-full ${RESULT_BG[result.kind]}`} />
            <span className="font-mono text-[10.5px] text-white/75">
              {result.us}-{result.them}
              {result.ot ? ` ${result.ot}` : ''}
            </span>
          </span>
        </>
      )}
    </button>
  );
}

// Clicking a future date opens this beside it: sim the calendar there (or
// through that day's game). Closes on Escape, a click elsewhere, or a sim.
function SimPopover({ lg, dayKey, entry, run, onClose, align }) {
  const ref = useRef(null);
  useEffect(() => {
    // The date cell itself toggles the popup, so a press there is not "outside".
    const onDown = (e) => { if (ref.current && !ref.current.parentElement.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('button[data-primary]')?.focus();
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [onClose]);
  const date = new Date(`${dayKey}T00:00:00Z`);
  const cur = currentDate(lg);
  const days = Math.round((date - cur) / DAY_MS);
  const pastEnd = date > dayDate(lg, lg.nDays - 1);
  const short = fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
  const game = entry && !entry.result;
  // Your games the sim would play on the way (quick-simmed).
  const onTheWay = lg.games.filter((g) => !g.p && (g.h === lg.user || g.a === lg.user) && dayDate(lg, g.d) < date).length;
  const go = (what, arg) => { run(what, arg); onClose(); };
  const side = align === 'left' ? 'left-0' : align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2';
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Sim to ${short}`}
      className={`absolute top-full z-30 mt-1.5 w-64 rounded-xl border border-white/15 bg-[#111723] p-3 text-left shadow-[0_12px_32px_-8px_rgba(0,0,0,0.8)] ${side}`}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-white">{fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <div className="text-[11.5px] text-white/55">{days} {days === 1 ? 'day' : 'days'} ahead{game ? ` · ${entry.home ? 'vs' : '@'} ${entry.opp}` : ''}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-white/50 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
          <XIcon size={12} weight="bold" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        {pastEnd ? (
          <button type="button" data-primary className={`${btn.primary} w-full`} onClick={() => go('simSeason')}>
            <FastForwardIcon size={14} weight="fill" /> Sim the rest of the season
          </button>
        ) : (
          <>
            <button type="button" data-primary className={`${btn.primary} w-full`} onClick={() => go('simTo', date.getTime())}>
              <FastForwardIcon size={14} weight="fill" /> Sim to this date
            </button>
            {game && (
              <button type="button" className={`${btn.ghost} w-full`} onClick={() => go('simTo', addDays(date, 1).getTime())}>
                Sim through this game
              </button>
            )}
          </>
        )}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-white/50">
        {onTheWay ? `${onTheWay} of your games on the way will be quick-simmed.` : 'None of your games on the way.'}
        {game && !pastEnd ? ' Sim to it and you arrive on game day, ready to play it live.' : ''}
      </p>
    </div>
  );
}

function MonthCalendar({ lg, year, month, games, nextKey, todayKey, selectedKey, onSelectDate, onPrev, onNext, canPrev, canNext, run, onBox }) {
  const cells = monthCells(year, month);
  const [pop, setPop] = useState(null);
  const firstKey = dateKey(dayDate(lg, 0));
  // Only a date still to come, in the regular season, can be simmed to.
  const canSim = (key) => lg.phase === 'regular' && todayKey && key > todayKey && key >= firstKey;
  const deadlineKey = lg.fo?.deadline != null ? dateKey(G.tradeDeadlineDate(lg)) : null;
  return (
    <section className={surface}>
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-white">{monthName(year, month)}</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={!canPrev}
            aria-label="Previous month"
            className="grid h-8 w-8 place-items-center rounded-full text-white/65 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-default disabled:opacity-30"
          >
            <CaretLeftIcon size={15} weight="bold" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canNext}
            aria-label="Next month"
            className="grid h-8 w-8 place-items-center rounded-full text-white/65 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-default disabled:opacity-30"
          >
            <CaretRightIcon size={15} weight="bold" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1 text-center text-[10px] font-semibold uppercase tracking-[0.08em] text-white/55">
            <span className="sm:hidden">{w[0]}</span>
            <span className="hidden sm:inline">{w}</span>
          </span>
        ))}
        {cells.map((c, i) => {
          if (!c) return <span key={`pad-${i}`} />;
          const key = dateKey(c);
          const col = c.getUTCDay();
          return (
            <div key={key} className="relative grid">
              <DayCell
                date={c}
                entry={games.get(key)}
                isNext={key === nextKey}
                isToday={key === todayKey}
                isSelected={key === selectedKey}
                isDeadline={key === deadlineKey}
                onSelect={() => { onSelectDate(key); if (games.get(key)?.result) onBox?.(key); setPop(canSim(key) && pop !== key ? key : null); }}
                teams={lg.teams}
                accent={lg.teams[lg.user]?.accent ?? '#3b82f6'}
              />
              {pop === key && run && (
                <SimPopover lg={lg} dayKey={key} entry={games.get(key)} run={run} onClose={() => setPop(null)} align={col <= 1 ? 'left' : col >= 5 ? 'right' : 'center'} />
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[11.5px] text-white/45">Click a game you&apos;ve played for its box score, or a day ahead to sim the calendar there.</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-white/55">
        <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-3.5 place-items-center rounded-[3px] border border-white/10" style={{ background: `${lg.teams[lg.user]?.accent ?? '#3b82f6'}55` }}><HouseIcon size={8} weight="fill" className="text-white/80" /></span>Home</span>
        <span className="flex items-center gap-1.5"><span className="grid h-3.5 w-3.5 place-items-center rounded-[3px] border border-dashed border-white/40"><AirplaneTiltIcon size={8} className="text-white/60" /></span>Road</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-[3px] ring-2 ring-inset ring-blue-500" />Next game</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-[3px] ring-1 ring-inset ring-emerald-400/60" />Today</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-[3px] bg-rose-500/[0.12] outline outline-2 outline-rose-400" />Trade deadline</span>
        <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${RESULT_BG.W}`} />Win</span>
        <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${RESULT_BG.L}`} />Loss</span>
        <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${RESULT_BG.OTL}`} />OT loss</span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The selected day: the user's game (or an off day) and the league's slate.
// Simming to a date is the calendar's popup (SimPopover).
// ---------------------------------------------------------------------------

function FinalScore({ lg, g }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <TeamLogo ab={g.a} className="h-10 w-10" />
        <span className="truncate text-[14px] font-semibold text-white">{lg.teams[g.a].name}</span>
        <span className="font-mono text-[11.5px] text-white/50">{g.asog} shots</span>
      </div>
      <div className="text-center">
        <div className="font-mono text-3xl font-semibold text-white">
          {g.as}
          <span className="mx-2 text-white/30">-</span>
          {g.hs}
        </div>
        <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/50">
          Final{g.ot ? ` / ${g.ot}` : ''}
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-end gap-1.5 text-right">
        <TeamLogo ab={g.h} className="h-10 w-10" />
        <span className="truncate text-[14px] font-semibold text-white">{lg.teams[g.h].name}</span>
        <span className="font-mono text-[11.5px] text-white/50">{g.hsog} shots</span>
      </div>
    </div>
  );
}

// Every game on the slate, compact: scores once played.
function LeagueSlate({ lg, games }) {
  const shown = games.slice(0, 12);
  return (
    <div>
      <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-white/45">Around the league · {games.length} {games.length === 1 ? 'game' : 'games'}</div>
      <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((g, i) => {
          const mine = g.h === lg.user || g.a === lg.user;
          return (
            <li key={i} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] ${mine ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-500/30' : 'bg-white/[0.03]'}`}>
              <TeamLogo ab={g.a} className="h-5 w-5" />
              <span className="w-9 font-mono text-white/75">{g.a}</span>
              <span className="flex-1 text-center font-mono text-white">{g.p ? `${g.as}–${g.hs}${g.ot ? ` ${g.ot}` : ''}` : '@'}</span>
              <span className="w-9 text-right font-mono text-white/75">{g.h}</span>
              <TeamLogo ab={g.h} className="h-5 w-5" />
            </li>
          );
        })}
      </ul>
      {games.length > shown.length && <p className="mt-1.5 text-[11.5px] text-white/45">and {games.length - shown.length} more</p>}
    </div>
  );
}

function DayPanel({ lg, dayKey, entry, onBox, className = '' }) {
  if (!dayKey) return null;
  const date = new Date(`${dayKey}T00:00:00Z`);
  const cur = currentDate(lg);
  const curKey = dateKey(cur);
  const regular = lg.phase === 'regular';
  const first = dayDate(lg, 0), last = dayDate(lg, lg.nDays - 1);
  const slate = slateOn(lg, dayKey);
  const league = slate >= 0 ? lg.games.filter((g) => g.d === slate) : [];
  const today = regular && dayKey === curKey;
  const pastEnd = date > last;
  const when = fmtDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
  const tag = today ? ['Today', 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'] : entry ? (entry.result ? null : ['Game day', 'border-blue-400/40 bg-blue-500/15 text-blue-100']) : date < first ? ['Preseason', 'border-white/10 bg-white/[0.04] text-white/60'] : pastEnd ? ['After the season', 'border-white/10 bg-white/[0.04] text-white/60'] : ['Off day', 'border-white/10 bg-white/[0.04] text-white/60'];

  return (
    <Panel className={className} title={when} aside={entry?.result ? <ResultPill kind={entry.result.kind} /> : tag && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tag[1]}`}>{tag[0]}</span>}>
      <div className="flex flex-col gap-4">
        {entry ? (
          entry.result
            ? (
              <div className="flex flex-col gap-3">
                <FinalScore lg={lg} g={entry.game} />
                {onBox && (
                  <button type="button" className={`${btn.ghost} self-center`} onClick={() => onBox(dayKey)}>
                    <ListBulletsIcon size={15} /> Box score
                  </button>
                )}
              </div>
            )
            : <Matchup lg={lg} away={entry.game.a} home={entry.game.h} label={`${entry.home ? 'Home' : 'Road'} game`} />
        ) : (
          <p className="text-[13px] text-white/60">
            {date < first ? 'The regular season hasn’t started yet.' : pastEnd ? 'The regular season is over by now.' : `No game for the ${lg.teams[lg.user].name} today.${slate < 0 ? ' Nobody in the league plays.' : ''}`}
          </p>
        )}
        {league.length > 0 && <LeagueSlate lg={lg} games={league} />}

      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Up next
// ---------------------------------------------------------------------------

function UpNext({ lg, upcoming, selectedKey, onSelect }) {
  const mine = E.teamRatings(lg, lg.user).ovr;
  return (
    <Panel title="Up next" aside={upcoming.length ? `Your OVR ${mine}` : null}>
      {upcoming.length === 0 ? (
        <p className="text-[13px] text-white/55">No regular-season games left.</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {upcoming.map((u) => {
            const key = dateKey(u.date);
            const ovr = E.teamRatings(lg, u.opp).ovr;
            const diff = ovr - mine;
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => onSelect(key)}
                  aria-pressed={selectedKey === key}
                  className={`grid w-full grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                    selectedKey === key ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="font-mono text-[11.5px] text-white/60">{fmtDate(u.date)}</span>
                  <span className="flex min-w-0 items-center gap-2 text-[13px] text-white">
                    <span className="w-4 shrink-0 text-[11px] text-white/50">{u.home ? 'vs' : '@'}</span>
                    <TeamTag ab={u.opp} name={lg.teams[u.opp].name} />
                  </span>
                  <span className="text-right">
                    <span className="block font-mono text-[11.5px] text-white/65">{E.recStr(lg, u.opp)}</span>
                    <span
                      className={`block font-mono text-[10.5px] ${
                        diff >= 3 ? 'text-amber-300/90' : diff <= -3 ? 'text-emerald-300/90' : 'text-white/50'
                      }`}
                      title="Opponent overall rating against yours"
                    >
                      OVR {ovr}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// GM desk: what needs attention
// ---------------------------------------------------------------------------

const DAY_MS = 86400000;

function deskItems(lg) {
  const ab = lg.user;
  const t = lg.teams[ab];
  const P = lg.players;
  const items = [];
  const tasks = A.assistantTasks(lg);
  const offers = lg.fo?.offers?.length ?? 0;
  if (offers) items.push({ tone: 'amber', Icon: ArrowsLeftRightIcon, text: `${offers} trade ${offers === 1 ? 'offer' : 'offers'} waiting for a reply`, tab: 'trades' });
  const problem = E.lineupProblem(lg, ab);
  if (problem) items.push({ tone: 'red', Icon: WarningIcon, text: problem, tab: 'lines' });
  const pay = G.payroll(lg, ab);
  if (pay.space < 0) items.push({ tone: 'red', Icon: CoinsIcon, text: `Over the cap by ${G.fmtMoney(-pay.space)}`, tab: 'roster', task: 'cap' });
  if (tasks.resign) items.push({ tone: 'amber', Icon: SignatureIcon, text: `${G.expiringOf(lg, ab).length} expiring contracts to decide on`, tab: 'roster', task: 'resign' });
  if (lg.phase === 'regular' && lg.fo && lg.day <= lg.fo.deadline) {
    const days = Math.round((G.tradeDeadlineDate(lg) - currentDate(lg)) / DAY_MS);
    if (days <= 21) items.push({ tone: days <= 7 ? 'amber' : 'blue', Icon: ClockIcon, text: days <= 0 ? 'Trade Deadline Day is today' : `Trade deadline in ${days} ${days === 1 ? 'day' : 'days'} (${fmtDate(G.tradeDeadlineDate(lg))})`, tab: days <= 0 && lg.day === lg.fo.deadline ? 'deadline' : 'trades' });
  }
  const expiring = G.rosterIds(t).filter((id) => P[id]?.con && P[id].con.yrs === 1);
  if (expiring.length) {
    const best = expiring.map((id) => P[id]).sort((a, b) => E.playerOvr(b) - E.playerOvr(a))[0];
    items.push({ tone: 'blue', Icon: FileTextIcon, text: `${expiring.length} ${expiring.length === 1 ? 'contract expires' : 'contracts expire'} this summer, including ${best.n}`, tab: 'roster' });
  }
  const f = t.fac;
  if (f?.build) {
    const what = f.build.room ? 'A room upgrade' : `The ${f.lv[f.build.key] ? '' : 'new '}${BUILDINGS[f.build.key]?.label ?? 'project'}`;
    items.push({ tone: 'blue', Icon: HammerIcon, text: `${what} finishes in ${Math.max(1, Math.ceil(f.build.left))} days`, tab: 'facilities' });
  } else if (f && f.funds >= 10) {
    items.push({ tone: 'blue', Icon: HammerIcon, text: `$${f.funds.toFixed(1)}M in club funds and nothing under construction`, tab: 'facilities', task: 'build' });
  }
  if (tasks.scouts) items.push({ tone: 'blue', Icon: BinocularsIcon, text: 'Empty seats on your amateur scouting staff', tab: 'scouting', task: 'scouts' });
  if (tasks.events) items.push({ tone: 'blue', Icon: CalendarStarIcon, text: 'Scouting events with open seats', tab: 'scouting', task: 'events' });
  // The assistant's pitch, where it has one to make.
  return items.map((it) => ({ ...it, pitch: it.task ? tasks[it.task] ?? null : null }));
}

const TONE = { red: 'text-red-300', amber: 'text-amber-300', blue: 'text-blue-300' };

// The desk has the Assistant GM (assistant.js) at the top: it offers to take
// the jobs it can, one at a time (Delegate) or all together, and reports what
// it did until the next day.
const delegateBtn = 'shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11.5px] font-medium text-emerald-200 outline-none transition-colors hover:bg-emerald-500/20 focus-visible:ring-2 focus-visible:ring-emerald-400/60 active:scale-[0.97]';

function GmDesk({ lg, act, onNav }) {
  const items = deskItems(lg);
  const asst = A.assistantOf(lg);
  const report = A.assistantReport(lg);
  const open = items.filter((it) => it.pitch);
  return (
    <Panel title="GM desk" aside={items.length ? `${items.length} to look at` : null}>
      <div className="mb-3 flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
        <StaffPhoto p={null} className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-white">{asst.n}</span>
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">Assistant GM</span>
          </div>
          {report ? (
            <ul className="mt-1.5 flex flex-col gap-1">
              {report.map((line) => (
                <li key={line} className="flex gap-1.5 text-[12.5px] leading-snug text-white/80">
                  <CheckCircleIcon size={14} weight="fill" className="mt-0.5 shrink-0 text-emerald-300" /> {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 text-[12.5px] leading-snug text-white/65">
              {open.length ? `I can take ${open.length === 1 ? 'one' : open.length} of these off your hands. Just say the word.` : 'Nothing I can take off your plate right now. I’ll flag it when there is.'}
            </p>
          )}
          {act && open.length > 1 && (
            <button type="button" className={`${delegateBtn} mt-2 inline-flex items-center gap-1.5`} onClick={() => act((l) => A.delegateAll(l))}>
              <SparkleIcon size={13} weight="fill" /> Handle all {open.length}
            </button>
          )}
        </div>
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-[13px] text-white/60"><CheckCircleIcon size={16} className="text-emerald-300" /> Nothing needs your attention.</p>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {items.map(({ tone, Icon, text, tab, task, pitch }) => (
            <li key={text} className="flex items-center gap-2 rounded-lg pr-2 transition-colors hover:bg-white/[0.04]">
              <button
                type="button"
                onClick={() => onNav?.(tab)}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left text-[13px] text-white/85 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
              >
                <Icon size={16} weight="bold" className={`shrink-0 ${TONE[tone]}`} />
                <span className="min-w-0 flex-1">
                  {text}
                  {pitch && <span className="mt-0.5 block text-[11.5px] leading-snug text-white/50">{asst.n.split(' ')[0]}: {pitch}</span>}
                </span>
                <CaretRightIcon size={13} className="shrink-0 text-white/30 transition-colors group-hover:text-white/70" />
              </button>
              {act && pitch && (
                <button type="button" className={delegateBtn} onClick={() => act((l) => A.delegate(l, task))} title={pitch}>
                  Delegate
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Next game: the matchup as a card, with the way to Game Day
// ---------------------------------------------------------------------------

// A team's last `n` results, oldest first.
function nextUp(lg) {
  if (lg.phase === 'regular') {
    let d = lg.day;
    while (d < lg.nDays && !E.userGameOn(lg, d)) d++;
    const g = d < lg.nDays ? E.userGameOn(lg, d) : null;
    if (!g) return { none: 'Regular season complete.' };
    const days = Math.round((dayDate(lg, d) - currentDate(lg)) / DAY_MS);
    const left = lg.games.filter((x) => !x.p && (x.h === lg.user || x.a === lg.user)).length;
    return {
      home: g.h, away: g.a, today: days === 0,
      when: days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : `In ${days} days`,
      label: `${fmtDate(dayDate(lg, d), { weekday: 'long', month: 'short', day: 'numeric' })} · ${left} games left`,
    };
  }
  if (lg.phase !== 'playoffs') return null;
  const round = lg.po.rounds[lg.po.round - 1];
  const se = round.find((x) => E.inSeries(lg, x));
  if (!se || se.w) {
    return { none: se && se.w === lg.user ? 'You won your series. Waiting on the rest of the round.' : E.wasEliminated(lg) ? 'Your season is over. Sim the rest of the playoffs to see who lifts the Cup.' : 'You missed the playoffs this season.' };
  }
  const [h, a] = E.seriesHomeAway(se);
  const lead = se.hw === se.lw ? `Series tied ${se.hw}–${se.lw}` : `${se.hw > se.lw ? se.hi : se.lo} lead ${Math.max(se.hw, se.lw)}–${Math.min(se.hw, se.lw)}`;
  return { home: h, away: a, today: true, when: 'Tonight', label: `${E.ROUND_NAMES[lg.po.round - 1]} · Game ${se.hw + se.lw + 1} · ${lead}` };
}

// ---------------------------------------------------------------------------
// Standings, form, leaders
// ---------------------------------------------------------------------------

function StandingsSnapshot({ lg, onNav }) {
  const t = lg.teams[lg.user];
  const div = E.sortTeams(lg, E.teamsWhere(lg, (x) => x.div === t.div));
  const conf = E.sortTeams(lg, E.teamsWhere(lg, (x) => x.conf === t.conf));
  const place = conf.indexOf(lg.user) + 1;
  // Points against the playoff line: 8th place if we're out, 9th if we're in.
  const other = conf[place <= 8 ? 8 : 7];
  const gap = other ? E.pts(lg.rec[lg.user]) - E.pts(lg.rec[other]) : 0;
  const line = place <= 8
    ? gap > 0 ? `${gap} pts clear of 9th` : 'Level with 9th'
    : gap < 0 ? `${-gap} pts back of 8th` : 'Level with 8th';
  return (
    <Panel title={`${t.div} Division`} aside={<button type="button" onClick={() => onNav?.('standings')} className="rounded text-[11.5px] text-white/55 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">Full standings</button>}>
      <div className="mb-3 flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="text-white/75">{E.ord(place)} in the {t.conf}</span>
        <span className={place <= 8 ? 'text-emerald-300' : 'text-amber-300'}>{line}</span>
      </div>
      <StandingsTable lg={lg} list={div} />
    </Panel>
  );
}

function TeamForm({ lg, sorted }) {
  const r = lg.rec[lg.user];
  const gp = E.gpOf(r);
  const played = sorted.filter((e) => e.result);
  const last10 = played.slice(-10);
  const tally = (list) => {
    const w = list.filter((e) => e.result.kind === 'W').length, otl = list.filter((e) => e.result.kind === 'OTL').length;
    return `${w}-${list.length - w - otl}-${otl}`;
  };
  // League rank for a team stat, 1 = best.
  const teams = Object.keys(lg.teams);
  const rankOf = (f, high = true) => {
    const v = f(lg.rec[lg.user]);
    return 1 + teams.filter((x) => (high ? f(lg.rec[x]) > v : f(lg.rec[x]) < v)).length;
  };
  const per = (x) => (E.gpOf(x) ? x.gf / E.gpOf(x) : 0);
  const perA = (x) => (E.gpOf(x) ? x.ga / E.gpOf(x) : 0);
  const pp = (x) => (x.ppo ? x.ppg / x.ppo : 0);
  const pk = (x) => (x.pkt ? 1 - x.pkga / x.pkt : 0);
  const stats = [
    ['Goals for / game', gp ? per(r).toFixed(2) : '–', rankOf(per)],
    ['Goals against / game', gp ? perA(r).toFixed(2) : '–', rankOf(perA, false)],
    ['Power play', r.ppo ? `${(pp(r) * 100).toFixed(1)}%` : '–', rankOf(pp)],
    ['Penalty kill', r.pkt ? `${(pk(r) * 100).toFixed(1)}%` : '–', rankOf(pk)],
  ];
  const strk = r.strk ? r.strk.replace(/^O/, 'OT') : '–';
  return (
    <Panel title="Form">
      {gp === 0 ? (
        <p className="text-[13px] text-white/55">No games played yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/[0.04] px-2 py-2"><div className="font-mono text-[15px] font-semibold text-white">{tally(last10)}</div><div className="text-[10.5px] text-white/55">Last {last10.length}</div></div>
            <div className="rounded-xl bg-white/[0.04] px-2 py-2"><div className="font-mono text-[15px] font-semibold text-white">{strk}</div><div className="text-[10.5px] text-white/55">Streak</div></div>
            <div className="rounded-xl bg-white/[0.04] px-2 py-2"><div className={`font-mono text-[15px] font-semibold ${r.gf - r.ga > 0 ? 'text-emerald-300' : r.gf - r.ga < 0 ? 'text-red-300' : 'text-white'}`}>{r.gf - r.ga > 0 ? '+' : ''}{r.gf - r.ga}</div><div className="text-[10.5px] text-white/55">Goal diff</div></div>
          </div>
          <div className="flex gap-1" aria-label={`Last ${last10.length} results`}>
            {last10.map((e) => <span key={dateKey(e.date)} title={`${fmtDate(e.date)} ${e.home ? 'vs' : '@'} ${e.opp} · ${e.result.us}-${e.result.them}`} className={`h-2 flex-1 rounded-full ${RESULT_BG[e.result.kind]}`} />)}
          </div>
          <dl className="flex flex-col">
            {stats.map(([label, v, rank]) => (
              <div key={label} className="flex items-baseline justify-between gap-2 border-t border-white/[0.05] py-1.5 text-[12.5px] first:border-0">
                <dt className="text-white/65">{label}</dt>
                <dd className="flex items-baseline gap-2"><span className="font-mono text-white">{v}</span><span className={`w-9 text-right font-mono text-[11px] ${rank <= 8 ? 'text-emerald-300/90' : rank >= 25 ? 'text-red-300/80' : 'text-white/45'}`}>{E.ord(rank)}</span></dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Panel>
  );
}

function TeamLeaders({ lg, onProfile }) {
  const t = lg.teams[lg.user];
  const P = lg.players;
  const skaters = [...t.fwd, ...t.def, ...(t.res ?? [])].map((id) => P[id]).filter((p) => p && p.pos !== 'G');
  const goalie = P[t.g[t.starter || 0]];
  const ptsOf = (p) => p.s.g + p.s.a;
  const any = skaters.some((p) => p.s.gp);
  const top = skaters.slice().sort((a, b) => ptsOf(b) - ptsOf(a) || b.s.g - a.s.g || E.playerOvr(b) - E.playerOvr(a)).slice(0, 4);
  const row = (p, line, value) => (
    <li key={p.id}>
      <button type="button" onClick={() => onProfile?.(p.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-blue-500/60">
        <Headshot src={p.head} seed={p.id} className="h-9 w-9" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">{p.n}</span>
          <span className="block font-mono text-[11px] text-white/55">{line}</span>
        </span>
        <span className="font-mono text-[15px] font-semibold text-white">{value}</span>
      </button>
    </li>
  );
  return (
    <Panel title="Team leaders" aside={any ? 'Points' : 'Overall'}>
      <ul className="-mx-2 flex flex-col">
        {top.map((p) => (any ? row(p, `${p.pos} · ${p.s.g} G · ${p.s.a} A · ${p.s.gp} GP`, ptsOf(p)) : row(p, `${p.pos} · OVR`, E.playerOvr(p))))}
        {goalie && (
          <>
            <li aria-hidden="true" className="mx-2 my-1 border-t border-white/[0.06]" />
            {row(goalie, goalie.s.gp ? `G · ${goalie.s.w ?? 0} W · ${E.gaa(goalie.s)} GAA` : 'G · starter', goalie.s.gp ? E.svp(goalie.s) : E.playerOvr(goalie))}
          </>
        )}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

export function HomeView({ lg, run, act, onNav, onProfile }) {
  const t = lg.teams[lg.user];
  const rec = lg.rec[lg.user];

  // Recomputed every render on purpose. The league object is mutated in place
  // (see Simulator.js), so its identity never changes and a memo keyed on it
  // could show a finished game as still to play. It is 82 date lookups.
  const games = userGamesByDate(lg);
  const months = seasonMonths(lg);

  const sorted = [...games.values()].sort((a, b) => a.date - b.date);
  const upcomingAll = sorted.filter((e) => !e.result);
  const next = upcomingAll[0] ?? null;
  const nextKey = next ? dateKey(next.date) : null;
  const todayKey = lg.phase === 'regular' && lg.day < lg.nDays ? dateKey(currentDate(lg)) : null;
  const played = sorted.length - upcomingAll.length;

  // Month and selection follow the next game until the user picks something,
  // so simming a week moves the calendar along by itself.
  const [pickedMonth, setPickedMonth] = useState(null);
  const [pickedKey, setPickedKey] = useState(null);
  // The date whose box score is open.
  const [boxKey, setBoxKey] = useState(null);
  const boxGame = boxKey ? games.get(boxKey) : null;

  const focus = next ?? sorted.at(-1) ?? null;
  const focusMonth = focus ? { year: focus.date.getUTCFullYear(), month: focus.date.getUTCMonth() } : months[0];
  const month = pickedMonth ?? focusMonth;
  const monthIdx = Math.max(0, months.findIndex((m) => sameMonth(m, month)));
  const selectedKey = pickedKey ?? (focus ? dateKey(focus.date) : null);

  const selectDate = (key) => {
    setPickedKey(key);
    const d = new Date(`${key}T00:00:00Z`);
    setPickedMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className={`${surface} relative flex flex-wrap items-center gap-x-8 gap-y-3 overflow-hidden`}>
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: t.accent }} />
        <div className="flex min-w-0 items-center gap-4">
          <TeamLogo ab={lg.user} className="h-12 w-12" />
          <div className="min-w-0">
            <div className={eyebrow}>{E.seasonLabelOf(lg.season)} schedule</div>
            <div className="truncate text-xl font-semibold text-white">{t.name}</div>
            <div className="font-mono text-[12.5px] text-white/60">
              {E.recStr(lg, lg.user)} · {E.pts(rec)} pts
            </div>
          </div>
        </div>
        <div className="ml-auto text-right text-[11.5px] text-white/60">
          <div><span className="font-mono text-white/80">{played}</span> of {sorted.length} played</div>
          <div>{next ? `Next: ${fmtDate(next.date)}` : 'Regular season done'}</div>
        </div>
        <div className="w-full">
          <ResultsRibbon
            sorted={sorted}
            months={months}
            nextKey={nextKey}
            selectedKey={selectedKey}
            month={month}
            onSelectDate={selectDate}
            onSelectMonth={(m) => setPickedMonth({ year: m.year, month: m.month })}
          />
        </div>
      </div>

      {/* Two columns on wide displays, stretched to the same height so
          neither ends early: the office (GmOffice.js, whose TV has the next
          game and the sim buttons) with the GM's desk and what's up next under
          it; the calendar with the selected day under it. The last card in
          each column fills it. */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <GmOffice lg={lg} onNav={onNav} run={run} ng={nextUp(lg)} act={act} />
          <GmDesk lg={lg} act={act} onNav={onNav} />
          <div className="flex flex-1 flex-col [&>*]:flex-1">
            <UpNext lg={lg} upcoming={upcomingAll.slice(0, 5)} selectedKey={selectedKey} onSelect={selectDate} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <MonthCalendar
            lg={lg}
            year={month.year}
            month={month.month}
            games={games}
            nextKey={nextKey}
            todayKey={todayKey}
            selectedKey={selectedKey}
            onSelectDate={selectDate}
            onPrev={() => setPickedMonth(months[monthIdx - 1])}
            onNext={() => setPickedMonth(months[monthIdx + 1])}
            canPrev={monthIdx > 0}
            canNext={monthIdx < months.length - 1}
            run={run}
            onBox={setBoxKey}
          />
          <DayPanel lg={lg} dayKey={selectedKey} entry={selectedKey ? games.get(selectedKey) : null} onBox={setBoxKey} className="flex-1" />
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <StandingsSnapshot lg={lg} onNav={onNav} />
        <TeamForm lg={lg} sorted={sorted} />
        <TeamLeaders lg={lg} onProfile={onProfile} />
      </div>
      {boxGame?.result && <BoxScoreModal lg={lg} gr={boxGame.game} onClose={() => setBoxKey(null)} onProfile={onProfile} />}
    </div>
  );
}
