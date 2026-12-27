'use client';

// Staff: the user's front office. A rail of the four departments on the left
// (with the staff budget and team morale under it) and the selected
// department on the right: its head, then the people who work under him (in
// scouting, the two regional heads and the amateur scouts in their areas).
// Hiring opens a panel from the right for the exact seat clicked.
//
// Shape rule for this screen: panels are rounded-2xl, photos rounded-xl,
// buttons fully round. Actions use the one accent (sky); the four muted
// department colours only mark which department someone belongs to.

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import * as ST from '@/lib/sim/staff';
import { XIcon, MapTrifoldIcon, PlusIcon, ArrowsClockwiseIcon } from '@phosphor-icons/react';
import { btn, surface, Panel, Segmented } from './ui';
import { Notice, runAction } from './gmUi';
import StaffVisual from './StaffRoom';

export const money = (v) => `$${(+v.toFixed(2)).toString()}M`;

const DEPT_TONE = {
  hc: { mark: 'bg-sky-300/80', text: 'text-sky-200/90', seg: 'bg-sky-300/70' },
  dev: { mark: 'bg-emerald-300/80', text: 'text-emerald-200/90', seg: 'bg-emerald-300/70' },
  gc: { mark: 'bg-amber-300/80', text: 'text-amber-200/90', seg: 'bg-amber-300/70' },
  sc: { mark: 'bg-violet-300/80', text: 'text-violet-200/90', seg: 'bg-violet-300/70' },
};
const deptOf = (role) => (role === 'am' ? 'sc' : ST.ROLES[role]?.dept ?? role);
const tierOf = (role) => ST.ROLES[role]?.tier ?? null;
const KEY_SHORT = { off: 'OFF', def: 'DEF', st: 'ST', mot: 'MOT', dev: 'DEV', gk: 'GK', acc: 'ACC', eye: 'EYE' };
const signed1 = (v) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1)}`;
const contract = (p) => (p.yrs > 0 ? `${money(p.sal)}, ${p.yrs} ${p.yrs === 1 ? 'yr' : 'yrs'}` : `${money(p.sal)}, expiring`);
// A rating's colour: the same bands as RatingBar.
const ratingTone = (v) => (v >= 80 ? 'text-emerald-300' : v >= 70 ? 'text-white' : v >= 60 ? 'text-amber-200' : 'text-rose-300');
const deltaTone = (v) => (v > 0.05 ? 'text-emerald-300' : v < -0.05 ? 'text-amber-300' : 'text-white/45');
const quiet = 'rounded-full px-2.5 py-1 text-[12px] font-medium text-white/60 outline-none transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400/60 active:scale-[0.98]';
const accentBtn = 'inline-flex items-center justify-center gap-1.5 rounded-full bg-sky-500 px-3.5 py-1.5 text-[12.5px] font-semibold text-sky-950 outline-none transition-colors hover:bg-sky-400 focus-visible:ring-2 focus-visible:ring-sky-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';

// A staffer's photo: the real coach's where we have one, the default otherwise
// (and if an image fails to load).
export function StaffPhoto({ p, className }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ST.staffPhoto(p)}
      alt=""
      loading="lazy"
      onError={(e) => { if (!ST.DEFAULT_STAFF_PHOTOS.some((d) => e.currentTarget.src.endsWith(d))) e.currentTarget.src = ST.DEFAULT_STAFF_PHOTO; }}
      className={`shrink-0 rounded-xl border border-white/10 bg-white/[0.04] object-cover object-[50%_20%] ${className}`}
    />
  );
}

// Used by the Scouting tab.
export function RatingBar({ label, value }) {
  const pct = Math.max(3, Math.min(100, ((value - 40) / 55) * 100));
  const tone = value >= 80 ? 'bg-emerald-400' : value >= 70 ? 'bg-blue-500' : value >= 60 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <div>
      <div className="flex justify-between text-[12px]">
        <span className="text-white/70">{label}</span>
        <span className="font-mono text-white">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// Ratings as a row of numbers: label above, value below, and optionally a
// signed change underneath (what support staff add, or a candidate against
// the incumbent).
function Ratings({ keys, value, delta, size = 'md' }) {
  const big = size === 'lg';
  return (
    <dl className={`grid gap-x-5 gap-y-2 ${keys.length > 2 ? 'grid-cols-4' : 'grid-cols-2'} ${big ? 'max-w-[22rem]' : ''}`}>
      {keys.map((k) => {
        const v = value(k);
        const d = delta ? delta(k) : null;
        return (
          <div key={k} className="min-w-0">
            <dt className="text-[10.5px] font-medium text-white/40" title={ST.RATING_LABELS[k]}>{big ? ST.RATING_LABELS[k] : KEY_SHORT[k]}</dt>
            <dd className={`font-mono tabular-nums font-semibold leading-tight ${big ? 'text-[24px]' : 'text-[15px]'} ${ratingTone(v)}`}>{Math.round(v)}</dd>
            {d != null && <dd className={`font-mono text-[11px] tabular-nums ${deltaTone(d)}`}>{signed1(d)}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

// "+0.8 OFF, +1.0 DEF": what one support staffer adds.
function Adds({ keys, value }) {
  return (
    <span className="font-mono text-[12px] tabular-nums">
      {keys.map((k, i) => {
        const v = value(k);
        return (
          <span key={k} className="whitespace-nowrap">
            {i > 0 && <span className="text-white/25">, </span>}
            <span className={deltaTone(v)}>{signed1(v)}</span> <span className="text-white/40">{KEY_SHORT[k]}</span>
          </span>
        );
      })}
    </span>
  );
}

// Plain-language effect of a department (head and staff together), from the
// same numbers the sim uses.
function effectText(lg, ab, dept) {
  const cm = lg.teams[ab].cm ?? {};
  const signed = (v, unit = '') => `${v >= 0 ? '+' : ''}${v.toFixed(1)}${unit}`;
  if (dept === 'hc') return `${signed(cm.off ?? 0)} offence and ${signed(cm.def ?? 0)} defence in games, special teams ${signed((cm.st ?? 0) * 100, '%')}. ${cm.mot > 0 ? 'Keeps the room steady after losses.' : cm.mot < 0 ? 'Losses hit the room harder.' : 'An average motivator.'}`;
  if (dept === 'dev') return `Young players grow ${signed(cm.devY ?? 0)} a year per attribute; veterans decline ${Math.abs(Math.round((cm.devV ?? 0) * 100))}% ${(cm.devV ?? 0) >= 0 ? 'slower' : 'faster'}.`;
  if (dept === 'gc') return `${signed(cm.gk ?? 0)} goaltending in games and ${signed(cm.gkDev ?? 0)} a year in development.`;
  const ins = ST.scoutInsight(lg, ab);
  return `Draft reads are ${ins > 0.25 ? 'sharp' : ins > 0.1 ? 'solid' : 'shaky'}, and your scouts spot about ${Math.round(ST.gemChance(lg, ab) * 100)}% of late bloomers.`;
}

// A department's strength: the average of its effective ratings (head plus
// staff), and how many of its seats are filled.
function deptSummary(lg, dept) {
  const keys = ST.ROLES[dept].keys;
  const strength = keys.reduce((t, k) => t + ST.deptRating(lg, lg.user, dept, k), 0) / keys.length;
  let have = ST.staffOf(lg, lg.user)[dept] ? 1 : 0, of = 1;
  for (const role of ST.supportRoles(dept)) {
    const seats = ST.TIERS[tierOf(role)].seats;
    of += seats;
    have += Math.min(seats, ST.supportOf(lg, lg.user, role).length);
  }
  return { strength: Math.round(strength), have, of };
}
// What a department costs this season (heads, staff and, for scouting, the
// amateur scouts).
function deptPayroll(lg, dept) {
  const live = (p) => (p && p.yrs > 0 ? p.sal : 0);
  let v = live(ST.staffOf(lg, lg.user)[dept]);
  for (const role of ST.supportRoles(dept)) v += ST.supportOf(lg, lg.user, role).reduce((t, p) => t + live(p), 0);
  if (dept === 'sc') v += ST.scoutsOf(lg, lg.user).reduce((t, p) => t + live(p), 0);
  return v;
}

// ---------------------------------------------------------------------------
// Rail: departments, budget, morale
// ---------------------------------------------------------------------------

function Rail({ lg, dept, setDept }) {
  const reduce = useReducedMotion();
  const pay = ST.staffPayroll(lg, lg.user);
  const morale = lg.teams[lg.user].morale ?? 50;
  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
      <nav aria-label="Departments" className={`${surface} p-2`}>
        <ul role="tablist" className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
          {ST.ROLE_ORDER.map((d) => {
            const head = ST.staffOf(lg, lg.user)[d];
            const s = deptSummary(lg, d);
            const active = d === dept;
            return (
              <li key={d}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDept(d)}
                  className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-sky-400/60"
                >
                  {active && (
                    <motion.span
                      layoutId={reduce ? undefined : 'staff-rail-active'}
                      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-white/[0.07]"
                      aria-hidden="true"
                    />
                  )}
                  <span className={`relative h-8 w-1 shrink-0 rounded-full ${DEPT_TONE[d].mark} ${active ? '' : 'opacity-40'}`} aria-hidden="true" />
                  <span className="relative min-w-0 flex-1">
                    <span className={`block text-[13.5px] font-semibold ${active ? 'text-white' : 'text-white/80'}`}>{ST.DEPTS[d]}</span>
                    <span className="block truncate text-[11.5px] text-white/45">{head ? head.n : 'Head vacant'}{s.have < s.of ? `, ${s.of - s.have} open` : ''}</span>
                  </span>
                  <span className="relative text-right">
                    <span className={`block font-mono text-[17px] font-semibold tabular-nums leading-none ${ratingTone(s.strength)}`}>{s.strength}</span>
                    <span className="text-[10px] text-white/35">rating</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <section className={`${surface} flex flex-col gap-4`}>
        <div>
          <h2 className="text-[13px] font-semibold text-white">Staff budget</h2>
          <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums text-white">
            {money(pay.total)} <span className="text-[13px] font-normal text-white/40">of {money(pay.budget)}</span>
          </p>
          {/* Spend by department, plus anything still owed to staff let go. */}
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label="Staff spending by department">
            {ST.ROLE_ORDER.map((d) => (
              <span key={d} className={`${DEPT_TONE[d].seg} h-full`} style={{ width: `${(deptPayroll(lg, d) / pay.budget) * 100}%` }} title={`${ST.DEPTS[d]}: ${money(deptPayroll(lg, d))}`} />
            ))}
            {pay.dead > 0 && <span className="h-full bg-rose-400/60" style={{ width: `${(pay.dead / pay.budget) * 100}%` }} title={`Owed to staff let go: ${money(pay.dead)}`} />}
          </div>
          <p className={`mt-1.5 text-[12px] ${pay.space < 0 ? 'text-rose-300' : 'text-white/55'}`}>
            {pay.space < 0 ? `${money(-pay.space)} over budget` : `${money(pay.space)} free`}{pay.dead > 0 ? `, ${money(pay.dead)} owed to staff let go` : ''}
          </p>
        </div>
        <div className="border-t border-white/[0.06] pt-4">
          <h2 className="text-[13px] font-semibold text-white">Team morale</h2>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[20px] font-semibold tabular-nums text-white">{Math.round(morale)}</span>
            <span className={`text-[13px] font-medium ${morale >= 57 ? 'text-emerald-300' : morale >= 44 ? 'text-white/70' : 'text-rose-300'}`}>{ST.moraleLabel(morale)}</span>
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-white/50">Wins lift it and losses sap it. A motivating coaching staff softens the slumps.</p>
        </div>
      </section>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// The department page
// ---------------------------------------------------------------------------

// Extend, replace and let go, for anyone on staff.
function Actions({ p, role, act, setMsg, onReplace, fireLabel = 'Let go' }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) {
    return (
      <span className="flex flex-wrap items-center justify-end gap-1">
        <span className="px-1 text-[12px] text-white/55">Salary stays on the books this season.</span>
        <button type="button" className={`${quiet} text-rose-200 hover:text-rose-100`} onClick={() => { runAction(act, setMsg, (l) => ST.fireStaff(l, p.id), `${p.n} let go.`); setConfirm(false); }}>{fireLabel}</button>
        <button type="button" className={quiet} onClick={() => setConfirm(false)}>Keep</button>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {p.yrs <= 1 && (
        <button type="button" className={`${quiet} text-sky-200`} onClick={() => runAction(act, setMsg, (l) => ST.extendStaff(l, p.id, 2), `${p.n} extended two more seasons.`)}>
          Extend 2 yrs, {money(ST.staffSalary(role, p.ovr))}
        </button>
      )}
      {onReplace && <button type="button" className={quiet} onClick={onReplace}>Replace</button>}
      <button type="button" className={quiet} onClick={() => setConfirm(true)}>{fireLabel}</button>
    </span>
  );
}

// The head: photo, name and overall on the left, his ratings (with what his
// staff add underneath each) on the right.
function Head({ lg, dept, p, act, setMsg, onHire }) {
  const role = ST.ROLES[dept];
  if (!p) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-white/15 px-5 py-6">
        <div>
          <h3 className="text-[16px] font-semibold text-white">No {role.label.toLowerCase()}</h3>
          <p className="mt-1 text-[12.5px] text-white/50">The department runs as if a below-average (55) head led it.</p>
        </div>
        <button type="button" className={accentBtn} onClick={() => onHire(dept, null)}><PlusIcon size={14} weight="bold" /> Hire</button>
      </div>
    );
  }
  const staffAdd = dept !== 'sc';
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="flex min-w-0 items-center gap-4">
        <StaffPhoto p={p} className="h-20 w-20 md:h-24 md:w-24" />
        <div className="min-w-0">
          <p className="text-[12.5px] text-white/50">{role.label}</p>
          <h3 className="truncate text-[22px] font-semibold tracking-tight text-white">{p.n}</h3>
          <p className="mt-0.5 text-[12.5px] text-white/50">Age {p.age}, {contract(p)}</p>
          <div className="-ml-2.5 mt-2">
            <Actions p={p} role={dept} act={act} setMsg={setMsg} onReplace={() => onHire(dept, null)} fireLabel="Fire" />
          </div>
        </div>
      </div>
      <div className="flex items-start gap-6">
        <div className="text-center">
          <div className={`font-mono text-[40px] font-semibold leading-none tabular-nums ${ratingTone(p.ovr)}`}>{p.ovr}</div>
          <div className="mt-1 text-[10.5px] font-medium text-white/40">Overall</div>
        </div>
        <Ratings keys={role.keys} value={(k) => p.r[k]} delta={staffAdd ? (k) => ST.supportLift(lg, lg.user, dept, k) : null} />
      </div>
    </div>
  );
}

// One support seat as a row: who, what he adds, his deal, actions. An empty
// seat is a row with a Hire button.
function SeatRow({ role, p, act, setMsg, onHire, scope }) {
  const R_ = ST.ROLES[role];
  if (!p) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <span>
          <span className="block text-[13.5px] font-medium text-white/70">{R_.label}</span>
          <span className="text-[12px] text-white/40">Open seat, counts as a {ST.SUPPORT_VACANT}</span>
        </span>
        <button type="button" className={accentBtn} onClick={() => onHire(role, null)}><PlusIcon size={13} weight="bold" /> Hire</button>
      </li>
    );
  }
  return (
    <li className="grid items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 items-center gap-3">
        <StaffPhoto p={p} className="h-10 w-10" />
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="truncate text-[14px] font-medium text-white">{p.n}</span>
            <span className={`font-mono text-[13px] font-semibold tabular-nums ${ratingTone(p.ovr)}`}>{p.ovr}</span>
          </div>
          <div className="truncate text-[12px] text-white/45">{R_.label}, {contract(p)}</div>
          <div className="mt-0.5">
            <Adds keys={R_.keys} value={(k) => ST.supportShare(p, k)} />
            {scope && <span className="ml-1.5 text-[11.5px] text-white/40">{scope}</span>}
          </div>
        </div>
      </div>
      <Actions p={p} role={role} act={act} setMsg={setMsg} onReplace={() => onHire(role, p.id)} />
    </li>
  );
}

// A coaching department's staff: the associate, then the assistants.
function CoachingStaff({ lg, dept, act, setMsg, onHire }) {
  const head = ST.staffOf(lg, lg.user)[dept];
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-white">Working under {head ? head.n.split(' ').slice(-1)[0] : 'the head'}</h3>
      <p className="mt-1 max-w-[65ch] text-[12.5px] leading-relaxed text-white/50">
        Each one moves the head&apos;s ratings a little: the associate by a fifth, each assistant by a tenth, of how far he sits above or below an average 70.
        {dept === 'dev' && ' The AHL head coach is different: he runs your farm team. His offence and defence win its games, and his development rating speeds up your players in the minors.'}
      </p>
      <ul className="mt-4 divide-y divide-white/[0.06] rounded-2xl bg-white/[0.025]">
        {ST.supportRoles(dept).flatMap((role) => {
          const seats = ST.TIERS[tierOf(role)].seats;
          const people = ST.supportOf(lg, lg.user, role);
          return Array.from({ length: seats }, (_, i) => people[i] ?? null).map((p, i) => (
            <SeatRow key={p?.id ?? `${role}-${i}`} role={role} p={p} act={act} setMsg={setMsg} onHire={onHire} />
          ));
        })}
      </ul>
    </div>
  );
}

// Scouting: North America and Europe side by side. Each has its regional
// head, the regions it covers (bright where an amateur scout is working) and
// those scouts.
function ScoutingStaff({ lg, act, setMsg, onHire, onNav }) {
  const scouts = ST.scoutsOf(lg, lg.user);
  const seats = ST.scoutSeats(lg, lg.user);
  const open = seats - scouts.length;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-white">Regional scouting</h3>
        {onNav && (
          <button type="button" onClick={() => onNav('scouting')} className={`${quiet} inline-flex items-center gap-1.5`}>
            <MapTrifoldIcon size={15} /> Open the scouting map
          </button>
        )}
      </div>
      <p className="mt-1 max-w-[65ch] text-[12.5px] leading-relaxed text-white/50">
        A regional head sharpens reads only on prospects from his area, and his amateur scouts learn faster under a good one. You have {scouts.length} of {seats} scout seats filled; the Scouting Wing sets how many.
      </p>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {Object.entries(ST.AREAS).map(([area, A]) => {
          const head = ST.supportOf(lg, lg.user, A.role)[0] ?? null;
          const mine = scouts.filter((x) => ST.areaOf(x.reg) === area);
          const covered = new Set(mine.map((x) => x.reg));
          const share = Math.round(A.regions.reduce((t, r) => t + ST.REGION_SHARE[r], 0) * 100);
          return (
            <section key={area} className="flex min-w-0 flex-col rounded-2xl bg-white/[0.025]">
              <header className="px-4 pt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h4 className="text-[14px] font-semibold text-white">{A.label}</h4>
                  <span className="text-[12px] text-white/45">{share}% of each draft class</span>
                </div>
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                  {A.regions.map((r) => (
                    <span key={r} className={covered.has(r) ? 'font-medium text-violet-200' : 'text-white/30'} title={covered.has(r) ? 'A scout is working here' : 'Nobody covers this region'}>{ST.REGION_SHORT[r]}</span>
                  ))}
                </p>
              </header>
              <ul className="mt-3 divide-y divide-white/[0.06] border-t border-white/[0.06]">
                <SeatRow role={A.role} p={head} act={act} setMsg={setMsg} onHire={onHire} scope={`on ${A.label} prospects`} />
                {mine.map((x) => (
                  <li key={x.id} className="grid items-center gap-x-4 gap-y-2 py-3 pl-8 pr-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="flex min-w-0 items-center gap-3">
                      <StaffPhoto p={x} className="h-9 w-9" />
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="truncate text-[13.5px] font-medium text-white">{x.n}</span>
                          <span className={`font-mono text-[12.5px] font-semibold tabular-nums ${ratingTone(x.ovr)}`}>{x.ovr}</span>
                        </div>
                        <div className="truncate text-[12px] text-white/45">
                          Amateur scout in {ST.REGIONS[x.reg]}{(x.home ?? x.reg) === x.reg ? ' (home)' : ''}, {ST.famOf(x) >= 0.99 ? 'knows the region' : `${Math.round(ST.famOf(x) * 100)}% settled`}
                        </div>
                        <div className="text-[11.5px] text-white/35">{contract(x)}</div>
                      </div>
                    </div>
                    <Actions p={x} role="am" act={act} setMsg={setMsg} />
                  </li>
                ))}
                <li className="py-2.5 pl-6 pr-4">
                  <button
                    type="button"
                    disabled={open <= 0}
                    title={open <= 0 ? 'Every scout seat is taken. Upgrade the Scouting Wing or let a scout go.' : undefined}
                    onClick={() => onHire('am', null, area)}
                    className={`${quiet} inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <PlusIcon size={13} /> {open > 0 ? 'Add an amateur scout' : 'No scout seats free'}
                  </button>
                </li>
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DepartmentPage({ lg, dept, act, setMsg, onHire, onNav }) {
  const reduce = useReducedMotion();
  return (
    <motion.section
      key={dept}
      role="tabpanel"
      aria-label={ST.DEPTS[dept]}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className={`${surface} flex min-w-0 flex-col gap-7`}
    >
      <header className="flex items-start gap-3">
        <span className={`mt-1.5 h-6 w-1 shrink-0 rounded-full ${DEPT_TONE[dept].mark}`} aria-hidden="true" />
        <div className="min-w-0">
          <h2 className="text-[22px] font-semibold tracking-tight text-white">{ST.DEPTS[dept]}</h2>
          <p className="mt-1 max-w-[70ch] text-[13px] leading-relaxed text-white/60">{effectText(lg, lg.user, dept)}</p>
        </div>
      </header>
      <Head lg={lg} dept={dept} p={ST.staffOf(lg, lg.user)[dept]} act={act} setMsg={setMsg} onHire={onHire} />
      <div className="border-t border-white/[0.06] pt-6">
        {dept === 'sc'
          ? <ScoutingStaff lg={lg} act={act} setMsg={setMsg} onHire={onHire} onNav={onNav} />
          : <CoachingStaff lg={lg} dept={dept} act={act} setMsg={setMsg} onHire={onHire} />}
      </div>
    </motion.section>
  );
}

// ---------------------------------------------------------------------------
// Hiring panel
// ---------------------------------------------------------------------------

// Candidates for one seat, in a panel from the right. `replaceId` is the
// person being replaced in a support seat (a head is always replaced);
// `area` narrows amateur scouts to one side of the Atlantic.
function HirePanel({ lg, act, setMsg, target, onClose }) {
  const { role, replaceId, area } = target;
  const reduce = useReducedMotion();
  const [sort, setSort] = useState('ovr');
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const S = lg.staff.people;
  const R_ = ST.ROLES[role];
  const tier = tierOf(role);
  const dept = deptOf(role);
  const current = tier || role === 'am' ? (replaceId ? S[replaceId] : null) : ST.staffOf(lg, lg.user)[role];
  const covered = new Set(ST.scoutsOf(lg, lg.user).map((x) => x.reg));
  let list = lg.staff.pool.map((id) => S[id]).filter((x) => x && x.role === role);
  if (role === 'am' && area) list = list.filter((x) => ST.AREAS[area].regions.includes(x.reg));
  list.sort((a, b) => (sort === 'price' ? ST.askingSalary(a) - ST.askingSalary(b) : b.ovr - a.ovr));
  // Scouts for regions nobody covers yet come first.
  if (role === 'am') list.sort((a, b) => covered.has(a.reg) - covered.has(b.reg));
  const pay = ST.staffPayroll(lg, lg.user);

  const hire = (x) => {
    const ok = runAction(
      act,
      setMsg,
      (l) => (replaceId && tier ? ST.replaceSupport(l, replaceId, x.id, l.user, 3) : ST.hireStaff(l, x.id, l.user, 3)),
      `${x.n} hired as ${role === 'am' ? 'an amateur scout' : R_.label.toLowerCase()} on a three-year deal.`,
    );
    if (ok) onClose();
  };
  const title = role === 'am' ? `Amateur scout${area ? `, ${ST.AREAS[area].label}` : ''}` : R_.label;
  const sub = role === 'am'
    ? 'Adds a seat to your scouting network. A scout knows his home region best.'
    : current
      ? `Replacing ${current.n} (${current.ovr}). His salary stays on the books this season.`
      : 'Fills an open seat.';
  // What a candidate brings to this seat, per key: a support hire's lift, or
  // a head's rating against the current head's.
  const diff = (x) => (k) => (tier ? ST.supportShare(x, k) : current ? x.r[k] - current.r[k] : null);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Hire ${title}`}>
      <motion.button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={reduce ? undefined : { opacity: 0 }}
        className="absolute inset-0 bg-black/55"
      />
      <motion.div
        initial={reduce ? false : { x: '100%' }}
        animate={{ x: 0 }}
        exit={reduce ? undefined : { x: '100%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 36 }}
        className="relative flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#0c1119] shadow-[0_0_60px_rgba(2,6,15,0.6)]"
      >
        <header className="flex items-start gap-3 px-6 pb-4 pt-6">
          <span className={`mt-1.5 h-6 w-1 shrink-0 rounded-full ${DEPT_TONE[dept].mark}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] text-white/45">{ST.DEPTS[dept]}</p>
            <h2 className="text-[20px] font-semibold tracking-tight text-white">Hire: {title}</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/55">{sub}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400/60">
            <XIcon size={18} />
          </button>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/[0.06] px-6 py-3">
          <span className="text-[12.5px] text-white/55">
            <span className="font-mono tabular-nums text-white">{money(Math.max(0, pay.space))}</span> of budget free
          </span>
          <Segmented label="Sort" value={sort} onChange={setSort} options={[['ovr', 'Best'], ['price', 'Cheapest']]} />
        </div>
        <ul className="flex-1 divide-y divide-white/[0.06] overflow-y-auto [scrollbar-width:thin]">
          {list.map((x) => {
            const d = role === 'am' ? null : diff(x);
            const hasDiff = d && d(R_.keys[0]) != null;
            return (
              <li key={x.id} className="flex flex-col gap-3 px-6 py-4">
                <div className="flex items-center gap-3">
                  <StaffPhoto p={x} className="h-11 w-11" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-[14.5px] font-medium text-white">{x.n}</span>
                      <span className={`font-mono text-[14px] font-semibold tabular-nums ${ratingTone(x.ovr)}`}>{x.ovr}</span>
                    </div>
                    <div className="text-[12px] text-white/45">
                      Age {x.age}, asks {money(ST.askingSalary(x))}
                      {role === 'am' && <span className={covered.has(x.reg) ? '' : 'text-violet-200'}>{`, ${ST.REGIONS[x.reg]}${covered.has(x.reg) ? '' : ' (not covered yet)'}`}</span>}
                    </div>
                  </div>
                  <button type="button" className={accentBtn} onClick={() => hire(x)}>Hire</button>
                </div>
                <div className="pl-14">
                  <Ratings keys={R_.keys} value={(k) => x.r[k]} delta={hasDiff ? d : null} />
                  {hasDiff && (
                    <p className="mt-1.5 text-[11.5px] text-white/40">
                      {tier ? `Change shows what he adds to the head${R_.area ? ` on ${ST.AREAS[R_.area].label} prospects` : ''}.` : `Change is against ${current.n}.`}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
          {!list.length && (
            <li className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <ArrowsClockwiseIcon size={22} className="text-white/30" />
              <p className="text-[13px] text-white/60">Nobody is available for this seat right now.</p>
              <p className="text-[12px] text-white/40">The market refreshes every offseason.</p>
            </li>
          )}
        </ul>
      </motion.div>
    </div>
  );
}

// The amateur scout market as a panel, for the Scouting tab.
export function HiringMarket({ lg, act, setMsg, roles }) {
  const role = roles[0];
  const S = lg.staff.people;
  const scoutCount = ST.scoutsOf(lg, lg.user).length;
  const seats = ST.scoutSeats(lg, lg.user);
  const covered = new Set(ST.scoutsOf(lg, lg.user).map((x) => x.reg));
  const market = lg.staff.pool.map((id) => S[id]).filter((x) => x && x.role === role).sort((a, b) => b.ovr - a.ovr);
  if (role === 'am') market.sort((a, b) => covered.has(a.reg) - covered.has(b.reg) || b.ovr - a.ovr);
  const full = role === 'am' && scoutCount >= seats;
  return (
    <Panel title={role === 'am' ? 'Amateur scouts for hire' : 'Hiring market'}>
      <p className="-mt-1 mb-4 text-[12.5px] text-white/60">
        {role === 'am'
          ? `Amateur scouts add a seat to your network rather than replacing anyone (${scoutCount} of ${seats} seats filled). A scout knows his home region best, and reports to the regional head of his area.`
          : `Hiring replaces your current ${ST.ROLES[role].label.toLowerCase()}.`}{' '}The market refreshes every offseason.
      </p>
      <ul className="flex flex-col gap-2">
        {market.map((x) => (
          <li key={x.id} className="grid items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto]">
            <div className="flex min-w-0 items-center gap-3">
              <StaffPhoto p={x} className="h-10 w-10" />
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium text-white">
                  {x.n}
                  {x.role === 'am' && <span className={`ml-2 rounded-full px-2 py-0.5 text-[10.5px] font-normal ${covered.has(x.reg) ? 'bg-white/[0.07] text-white/60' : 'bg-emerald-400/15 text-emerald-200'}`}>{ST.REGIONS[x.reg]}{covered.has(x.reg) ? '' : ', new region'}</span>}
                </div>
                <div className="text-[11.5px] text-white/55">Age {x.age}, asks {money(ST.askingSalary(x))}, <span className="font-mono text-white/80">{x.ovr} OVR</span></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
              {ST.ROLES[role].keys.map((k) => <RatingBar key={k} label={ST.RATING_LABELS[k]} value={x.r[k]} />)}
            </div>
            <button
              type="button"
              className={`${btn.small} disabled:cursor-not-allowed disabled:opacity-40`}
              disabled={full}
              title={full ? 'No empty seats: upgrade the Scouting Wing or release a scout.' : undefined}
              onClick={() => runAction(act, setMsg, (l) => ST.hireStaff(l, x.id, l.user, 3), `${x.n} hired on a three-year deal.`)}
            >
              Hire
            </button>
          </li>
        ))}
        {!market.length && <li className="text-[12.5px] text-white/55">Nobody available in this role right now.</li>}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// The tab
// ---------------------------------------------------------------------------

export default function StaffView({ lg, act, onNav }) {
  const [msg, setMsg] = useState(null);
  const [dept, setDept] = useState('hc');
  // The seat being hired for: { role, replaceId, area } or null.
  const [target, setTarget] = useState(null);
  const onHire = (role, replaceId = null, area = null) => setTarget({ role, replaceId, area });
  const closeHire = useCallback(() => setTarget(null), []);

  return (
    <div className="flex flex-col gap-4">
      <Notice msg={msg} onClose={() => setMsg(null)} />
      {/* The coaches' room or org chart, and staff strength (StaffRoom.js). */}
      <StaffVisual lg={lg} dept={dept} setDept={setDept} />
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <Rail lg={lg} dept={dept} setDept={setDept} />
        <DepartmentPage key={dept} lg={lg} dept={dept} act={act} setMsg={setMsg} onHire={onHire} onNav={onNav} />
      </div>
      <AnimatePresence>
        {target && <HirePanel key="hire" lg={lg} act={act} setMsg={setMsg} target={target} onClose={closeHire} />}
      </AnimatePresence>
    </div>
  );
}
