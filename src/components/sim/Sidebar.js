'use client';

// The simulator's navigation. A sticky sidebar on large screens with the
// club's record and cap at the top; a scrolling row of pills on small ones.

import {
  HouseIcon, CalendarCheckIcon, CalendarBlankIcon, ListNumbersIcon, RankingIcon, TrophyIcon,
  UsersThreeIcon, IdentificationCardIcon, ArrowsLeftRightIcon, UserPlusIcon, ListStarIcon,
  NewspaperIcon, ShieldIcon, FlagIcon, ChalkboardTeacherIcon, PlantIcon, BuildingsIcon, BinocularsIcon, CaretDoubleLeftIcon, CaretDoubleRightIcon, LightningIcon,
} from '@phosphor-icons/react';
import * as MID from '@/lib/sim/midseason';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { TeamLogo } from './ui';
import { CapBar } from './gmUi';
import { moraleLabel } from '@/lib/sim/staff';
import { fmtDate } from '@/lib/sim/calendar';

export const OFFSEASON_TAB = 'offseason';
const NAV = [
  ['Season', [
    ['home', 'Home', HouseIcon],
    ['gameday', 'Game Day', CalendarCheckIcon],
    ['schedule', 'Schedule', CalendarBlankIcon],
    ['standings', 'Standings', ListNumbersIcon],
    ['leaders', 'League Stats', RankingIcon],
    ['playoffs', 'Playoffs', TrophyIcon],
  ]],
  ['My club', [
    ['lines', 'Lines', UsersThreeIcon],
    ['roster', 'Roster & cap', IdentificationCardIcon],
    ['ahl', 'Farm team', PlantIcon],
    ['staff', 'Coaches & scouts', ChalkboardTeacherIcon],
    ['scouting', 'Scouting', BinocularsIcon],
    ['facilities', 'Facilities', BuildingsIcon],
  ]],
  ['Front office', [
    ['trades', 'Trades', ArrowsLeftRightIcon],
    ['fa', 'Free agents', UserPlusIcon],
    ['draft', 'Draft', ListStarIcon],
    ['log', 'Transactions', NewspaperIcon],
  ]],
  ['League', [
    ['teams', 'Teams', ShieldIcon],
  ]],
];

export const showOffseason = (lg) => lg.phase === 'done' || GM.inOffseason(lg);
const STEP_LABEL = { done: 'Start the offseason', draft: 'Enter Draft Day', resign: 'Re-sign players', fa: 'Free agency' };

function Item({ k, label, Icon, active, onNav, badge, collapsed }) {
  return (
    <li>
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        title={collapsed ? label : undefined}
        onClick={() => onNav(k)}
        className={`relative flex w-full items-center rounded-lg py-[7px] text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
          collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
        } ${active ? 'bg-white/[0.07] font-medium text-white' : 'text-white/65 hover:bg-white/[0.04] hover:text-white'}`}
      >
        {active && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-blue-500" />}
        <Icon size={collapsed ? 19 : 17} weight={active ? 'fill' : 'regular'} className={active ? 'text-blue-400' : 'text-white/50'} />
        {!collapsed && label}
        {badge > 0 && (collapsed
          ? <span className="absolute right-2 top-1 h-2 w-2 rounded-full bg-amber-300" aria-label={`${badge} new`} />
          : <span className="ml-auto rounded-full bg-amber-300 px-1.5 text-[10.5px] font-bold text-[#1a1406]" aria-label={`${badge} new`}>{badge}</span>)}
      </button>
    </li>
  );
}

export default function Sidebar({ lg, tab, onNav, collapsed = false, onToggle }) {
  const t = lg.teams[lg.user];
  const offseason = showOffseason(lg);
  const deadline = lg.phase === 'regular' ? GM.tradeDeadlineDate(lg) : null;
  const pastDeadline = lg.phase === 'regular' && lg.day > lg.fo.deadline;
  const pills = [...(MID.deadlinePending(lg) ? [['deadline', 'Deadline Day', LightningIcon]] : []), ...(offseason ? [[OFFSEASON_TAB, 'Offseason', FlagIcon]] : []), ...NAV.flatMap(([, items]) => items)];
  return (
    <>
      {/* Small screens: one scrolling row. */}
      <nav aria-label="Simulator sections" className="-mx-4 mb-5 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden">
        <ul className="flex w-max gap-1.5">
          {pills.map(([k, label, Icon]) => (
            <li key={k}>
              <button
                type="button"
                aria-current={tab === k ? 'page' : undefined}
                onClick={() => onNav(k)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                  tab === k ? 'border-blue-500/60 bg-blue-500/15 text-white' : 'border-white/10 text-white/65'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* Large screens: a sticky sidebar, or a narrow icon rail when collapsed. */}
      {collapsed ? (
        <aside style={{ width: 56 }} className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] shrink-0 self-start overflow-y-auto pb-6 [scrollbar-width:none] lg:block">
          <div className="flex flex-col items-center gap-3">
            <button type="button" onClick={onToggle} aria-label="Expand sidebar" title="Expand sidebar" className="grid h-9 w-9 place-items-center rounded-lg text-white/60 outline-none transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
              <CaretDoubleRightIcon size={16} />
            </button>
            <span className="relative grid h-12 w-12 place-items-center rounded-xl border border-white/[0.06] bg-white/[0.02]" title={`${t.name} · ${E.recStr(lg, lg.user)}`}>
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] rounded-t-xl" style={{ backgroundColor: t.accent }} />
              <TeamLogo ab={lg.user} className="h-8 w-8" />
            </span>
            {offseason && (
              <button
                type="button"
                onClick={() => onNav(OFFSEASON_TAB)}
                aria-label={`Offseason: ${STEP_LABEL[lg.phase]}`}
                title={`Offseason: ${STEP_LABEL[lg.phase]}`}
                aria-current={tab === OFFSEASON_TAB ? 'page' : undefined}
                className={`grid h-10 w-10 place-items-center rounded-xl border outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${tab === OFFSEASON_TAB ? 'border-blue-500/60 bg-blue-500/15' : 'border-blue-500/30 bg-blue-500/[0.07] hover:bg-blue-500/[0.12]'}`}
              >
                <FlagIcon size={18} weight="fill" className="text-blue-400" />
              </button>
            )}
          </div>
          <nav aria-label="Simulator sections" className="mt-3 flex flex-col gap-2">
            {NAV.map(([group, items]) => (
              <ul key={group} className="flex flex-col gap-0.5 border-t border-white/[0.06] pt-2 first:border-0 first:pt-0">
                {items.map(([k, label, Icon]) => (
                  <Item key={k} k={k} label={label} Icon={Icon} active={tab === k} onNav={onNav} badge={k === 'trades' ? lg.fo?.offers?.length ?? 0 : 0} collapsed />
                ))}
              </ul>
            ))}
          </nav>
        </aside>
      ) : (
      <aside style={{ width: 232 }} className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] shrink-0 self-start overflow-y-auto pb-6 [scrollbar-width:thin] lg:block">
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={onToggle} aria-label="Collapse sidebar" title="Collapse sidebar" className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] text-white/55 outline-none transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
            <CaretDoubleLeftIcon size={14} /> Collapse
          </button>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: t.accent }} />
          <div className="flex items-center gap-3">
            <TeamLogo ab={lg.user} className="h-10 w-10" />
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-white">{t.name}</div>
              <div className="font-mono text-[11.5px] text-white/60">{E.recStr(lg, lg.user)} · {E.pts(lg.rec[lg.user])} pts</div>
            </div>
          </div>
          <div className="mt-3.5">
            <CapBar pr={GM.payroll(lg, lg.user)} compact />
          </div>
          {t.morale != null && (
            <p className="mt-2.5 text-[11.5px] text-white/60">
              Morale: <span className={t.morale >= 57 ? 'text-emerald-300' : t.morale < 44 ? 'text-rose-300' : 'text-white/85'}>{moraleLabel(t.morale)}</span>
            </p>
          )}
          {deadline && (
            <p className="mt-2.5 text-[11.5px] text-white/55">
              {pastDeadline ? 'Trade deadline has passed' : `Trade deadline ${fmtDate(deadline)}`}
            </p>
          )}
        </div>

        {MID.deadlinePending(lg) && (
          <button
            type="button"
            onClick={() => onNav('deadline')}
            aria-current={tab === 'deadline' ? 'page' : undefined}
            className={`mt-3 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
              tab === 'deadline' ? 'border-rose-400/60 bg-rose-500/15' : 'border-rose-400/30 bg-rose-500/[0.07] hover:bg-rose-500/[0.12]'
            }`}
          >
            <LightningIcon size={20} weight="fill" className="shrink-0 text-rose-300" />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-white">Trade Deadline Day</span>
              <span className="block text-[11.5px] text-rose-100/80">{lg.fo.dl?.y === lg.season && lg.fo.dl.started ? `${MID.clockLabel(lg.fo.dl.tick)} ET, ${MID.timeLeft(lg.fo.dl.tick)} left` : 'Live today'}</span>
            </span>
          </button>
        )}

        {offseason && (
          <button
            type="button"
            onClick={() => onNav(OFFSEASON_TAB)}
            aria-current={tab === OFFSEASON_TAB ? 'page' : undefined}
            className={`mt-3 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
              tab === OFFSEASON_TAB ? 'border-blue-500/60 bg-blue-500/15' : 'border-blue-500/30 bg-blue-500/[0.07] hover:bg-blue-500/[0.12]'
            }`}
          >
            <FlagIcon size={20} weight="fill" className="shrink-0 text-blue-400" />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-white">Offseason</span>
              <span className="block text-[11.5px] text-blue-100/80">Next: {STEP_LABEL[lg.phase]}</span>
            </span>
          </button>
        )}

        <nav aria-label="Simulator sections" className="mt-4 flex flex-col gap-4">
          {NAV.map(([group, items]) => (
            <div key={group}>
              <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.13em] text-white/45">{group}</div>
              <ul className="flex flex-col gap-0.5">
                {items.map(([k, label, Icon]) => (
                  <Item key={k} k={k} label={label} Icon={Icon} active={tab === k} onNav={onNav} badge={k === 'trades' ? lg.fo?.offers?.length ?? 0 : 0} />
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      )}
    </>
  );
}
