'use client';

// Scouting: the amateur scouting network on a map. The six scouting regions
// (staff.js REGIONS) are drawn over North America and Europe; each shows how
// much of a draft class comes from there, whether you cover it, and your
// scouts working it. Selecting a region opens a panel to send scouts there and,
// when a class is out, see its prospects through your scouts' eyes. Below the
// map: your scouts, and amateur scouts for hire.
//
// The map is two insets with their own projections, North America on the
// left and Europe on the right, so the European regions get room to be
// clicked. The borders are real (Natural Earth), built once into
// lib/sim/data/scout-map.json.

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BinocularsIcon, AirplaneTiltIcon, MapPinIcon, XIcon, CursorClickIcon, BuildingsIcon } from '@phosphor-icons/react';
import * as ST from '@/lib/sim/staff';
import * as GM from '@/lib/sim/gm';
import { dayDate, fmtDate } from '@/lib/sim/calendar';
import { SCOUT_SEATS, MAX_LEVEL as F_MAX } from '@/lib/sim/facilities';
import MAP from '@/lib/sim/data/scout-map.json';
import { potentialTier } from '@/lib/sim/potential';
import { btn, surface, eyebrow, Panel, Headshot, posOf } from './ui';
import { Notice, runAction, TIER_COLOR } from './gmUi';
import { HiringMarket, StaffPhoto, RatingBar, money } from './StaffView';

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

// Real borders (Natural Earth, public domain), projected ahead of time into
// two insets: North America, and Europe with western Russia. A region is its
// countries together: Central Europe is Czechia, Slovakia, Switzerland,
// Germany and Austria. See lib/sim/data/scout-map.json.
const REGION_SHAPES = Object.fromEntries(ST.REGION_ORDER.map((r) => [r, MAP.shapes.filter((s) => s.region === r)]));
const CONTEXT = MAP.shapes.filter((s) => !s.region);

function ScoutMap({ lg, sel, onSel, counts }) {
  const [hover, setHover] = useState(null);
  const scouts = ST.scoutsOf(lg, lg.user);
  const inset = (key) => {
    const [[x0, y0], [x1, y1]] = MAP.insets[key];
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  };
  return (
    <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} className="block h-auto w-full" role="group" aria-label="Scouting map">
      <defs>
        <radialGradient id="sm-sea" cx="50%" cy="40%" r="75%">
          <stop offset="0%" stopColor="#0f1a2b" />
          <stop offset="100%" stopColor="#080c14" />
        </radialGradient>
        {['na', 'eu'].map((k) => <clipPath key={k} id={`sm-clip-${k}`}><rect {...inset(k)} rx="12" /></clipPath>)}
        {scouts.map((x) => <clipPath key={x.id} id={`sm-pin-${x.id}`}><circle r="13" /></clipPath>)}
      </defs>
      {['na', 'eu'].map((k) => (
        <rect key={k} {...inset(k)} rx="12" fill="url(#sm-sea)" stroke="rgba(255,255,255,0.06)" />
      ))}
      <text x={(MAP.insets.na[1][0] + MAP.insets.eu[0][0]) / 2} y={MAP.height / 2} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,0.2)" letterSpacing="4" transform={`rotate(-90 ${(MAP.insets.na[1][0] + MAP.insets.eu[0][0]) / 2} ${MAP.height / 2})`}>ATLANTIC</text>

      {['na', 'eu'].map((k) => (
        <g key={k} clipPath={`url(#sm-clip-${k})`}>
          {CONTEXT.filter((s) => s.inset === k).map((s) => <path key={s.id} d={s.d} fill="#151b27" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />)}
          {ST.REGION_ORDER.filter((r) => REGION_SHAPES[r][0]?.inset === k).map((r) => {
            const here = scouts.filter((x) => x.reg === r);
            const cover = here.length ? Math.max(...here.map((x) => ST.famOf(x))) : 0;
            const on = sel === r, hi = hover === r;
            const fill = cover ? `rgba(16,185,129,${0.2 + cover * 0.3 + (hi ? 0.08 : 0)})` : hi || on ? '#3a4868' : '#2c3854';
            return (
              <g
                key={r}
                role="button"
                tabIndex={0}
                aria-label={`${ST.REGIONS[r]}: ${here.length ? `${here.length} scout${here.length > 1 ? 's' : ''}` : 'no coverage'}`}
                aria-pressed={on}
                className="cursor-pointer outline-none"
                onClick={() => onSel(r)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSel(r); } }}
                onMouseEnter={() => setHover(r)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(r)}
                onBlur={() => setHover(null)}
              >
                {REGION_SHAPES[r].map((s) => (
                  <path
                    key={s.id}
                    d={s.d}
                    fill={fill}
                    stroke={on ? '#60a5fa' : cover ? 'rgba(52,211,153,0.75)' : 'rgba(147,197,253,0.4)'}
                    strokeWidth={on ? 1.8 : 0.9}
                    strokeLinejoin="round"
                    className="transition-[fill] duration-200"
                  >
                    <title>{s.name}</title>
                  </path>
                ))}
              </g>
            );
          })}
        </g>
      ))}

      {/* Labels and scout pins, on top and out of the way of clicks. */}
      {ST.REGION_ORDER.map((r) => {
        const a = MAP.anchors[r];
        const [ax, ay] = a.pin;
        const [lx, ly] = a.label;
        const here = scouts.filter((x) => x.reg === r);
        const n = counts?.[r];
        return (
          <g key={`l-${r}`} pointerEvents="none">
            <text x={lx} y={ly - 8} textAnchor={a.align} fontSize="13" fontWeight="700" fill={sel === r ? '#bfdbfe' : '#fff'} stroke="#0b1018" strokeWidth="3" paintOrder="stroke">{ST.REGION_SHORT[r]}</text>
            <text x={lx} y={ly + 6} textAnchor={a.align} fontSize="10.5" fill="rgba(255,255,255,0.7)" stroke="#0b1018" strokeWidth="3" paintOrder="stroke">
              {Math.round(ST.REGION_SHARE[r] * 100)}% of draftees{n != null ? ` · ${n} in class` : ''}
            </text>
            {here.map((x, i) => {
              const px = ax + (i - (here.length - 1) / 2) * 30, py = ay;
              const f = ST.famOf(x);
              return (
                <g key={x.id} transform={`translate(${px} ${py})`}>
                  <circle r="16" fill="#0b1018" />
                  <circle r="15" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
                  <circle r="15" fill="none" stroke={f >= 0.99 ? '#34d399' : '#fbbf24'} strokeWidth="2.5" strokeDasharray={`${(f * 94.2).toFixed(1)} 94.2`} transform="rotate(-90)" />
                  <image href={ST.staffPhoto(x)} x="-13" y="-13" width="26" height="26" clipPath={`url(#sm-pin-${x.id})`} preserveAspectRatio="xMidYMid slice" />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The selected region
// ---------------------------------------------------------------------------

const famLabel = (x) => (ST.famOf(x) >= 0.99 ? 'Knows the region' : `${Math.round(ST.famOf(x) * 100)}% familiar`);

function FamBar({ x }) {
  const f = ST.famOf(x);
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.08]"><span className={`block h-full rounded-full ${f >= 0.99 ? 'bg-emerald-400' : 'bg-amber-300'}`} style={{ width: `${f * 100}%` }} /></span>
      <span className="text-[11px] text-white/60">{famLabel(x)}</span>
    </span>
  );
}

function RegionPanel({ lg, act, setMsg, reg, cls, onProfile, onClose, className = '' }) {
  const scouts = ST.scoutsOf(lg, lg.user);
  const here = scouts.filter((x) => x.reg === reg);
  const away = scouts.filter((x) => x.reg !== reg);
  const prospects = cls.filter((p) => ST.regionOf(p) === reg).sort((a, b) => (b.sv?.pot ?? b.pot) - (a.sv?.pot ?? a.pot));
  const inSeason = lg.phase === 'regular' || lg.phase === 'playoffs';
  return (
    <section className={`flex flex-col gap-4 ${className}`} aria-label={`${ST.REGIONS[reg]} scouting`}>
      <div className="relative pr-10">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-0 top-0 grid h-8 w-8 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60"><XIcon size={16} weight="bold" /></button>
        <div className={eyebrow}>Region</div>
        <h2 className="text-xl font-semibold text-white">{ST.REGIONS[reg]}</h2>
        <div className="text-[12px] text-white/55">{ST.REGION_LEAGUES[reg]}</div>
        <div className="mt-1 text-[12.5px] text-white/70">About {Math.round(ST.REGION_SHARE[reg] * 100)}% of each draft class comes from here.</div>
      </div>

      <div>
        <div className={`${eyebrow} mb-2`}>Your scouts here</div>
        {here.length ? (
          <ul className="flex flex-col gap-2">
            {here.map((x) => (
              <li key={x.id} className="flex items-center gap-3">
                <StaffPhoto p={x} className="h-9 w-9" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] text-white">{x.n} <span className="text-white/50">· {x.ovr}</span></div>
                  <FamBar x={x} />
                </div>
                {(x.home ?? x.reg) !== reg && <span className="text-[10.5px] text-white/45">away from home</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-[12.5px] text-white/55">Nobody covers {ST.REGIONS[reg]}. Reads on its prospects will be rough.</p>}
      </div>

      {away.length > 0 && (
        <div>
          <div className={`${eyebrow} mb-2 flex items-center gap-1.5`}><AirplaneTiltIcon size={13} /> Send a scout here</div>
          <ul className="flex flex-col gap-1.5">
            {away.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2">
                <span className="min-w-0 text-[12.5px] text-white/85">
                  {x.n} <span className="text-white/50">· now in {ST.REGIONS[x.reg]}{(x.home ?? x.reg) === reg ? ' · home region' : ''}</span>
                </span>
                <button
                  type="button"
                  className={btn.small}
                  onClick={() => runAction(act, setMsg, (l) => ST.sendScout(l, x.id, reg), `${x.n} heads to ${ST.REGIONS[reg]}. He starts at ${(x.home ?? x.reg) === reg ? 60 : 30}% familiarity and builds up over the next few weeks of the season.`)}
                >
                  Send
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px] leading-relaxed text-white/45">
            A move starts him at 30% familiarity (60% back in his home region), building over about three weeks of games; away from home he tops out at 85%.
            {inSeason ? ' Reads on next summer\'s class are made when it\'s announced, so move scouts in time.' : ' Moves now count toward next year\'s class.'}
          </p>
        </div>
      )}

      <div>
        <div className={`${eyebrow} mb-2`}>Prospects in the class</div>
        {cls.length ? (
          prospects.length ? (
            <ul className="flex flex-col gap-1.5">
              {prospects.slice(0, 8).map((p) => {
                const tier = potentialTier({ pos: p.pos, pot: p.sv?.pot ?? p.pot });
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => onProfile?.(p.id)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-left outline-none hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                      <Headshot src={p.head} seed={p.id} className="h-7 w-7" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] text-white">{p.n} <span className="text-white/45">{posOf(p)}</span></span>
                        <span className="block truncate text-[10.5px] text-white/45">{p.club}</span>
                      </span>
                      {p.sv?.raw && <span className="text-[9.5px] font-semibold uppercase text-amber-200">Boom/bust</span>}
                      {p.sv?.gem && <span className="text-[9.5px] font-semibold uppercase text-emerald-200">Gem</span>}
                      <span className={`text-[11.5px] ${TIER_COLOR[tier] ?? 'text-white/70'}`}>{tier}</span>
                    </button>
                  </li>
                );
              })}
              {prospects.length > 8 && <li className="px-1.5 text-[11px] text-white/45">and {prospects.length - 8} more</li>}
            </ul>
          ) : <p className="text-[12.5px] text-white/55">Nobody from here in this class.</p>
        ) : (
          <p className="text-[12.5px] text-white/55">The next class is announced when the offseason begins. Where your scouts are, and how well they know it, then decides how clearly you see it.</p>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Your scouts
// ---------------------------------------------------------------------------

// The season's scouting calendar: events with a few scout slots each, where
// the scouts you send get a close look at every prospect there, and the Draft
// Combine's interviews at the end of the regular season.
function ScoutCalendar({ lg, act, setMsg }) {
  const cls = GM.nextClass(lg);
  if (!cls?.events) return null;
  const scouts = ST.scoutsOf(lg, lg.user);
  const now = lg.phase === 'regular' ? lg.day : lg.nDays;
  const ivOpen = GM.interviewOpen(lg);
  const ivUsed = cls.iv?.length ?? 0;
  return (
    <Panel title={`Scouting calendar · ${cls.y} class`} aside="Send scouts for a close look">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {GM.SCOUT_EVENTS.map((spec) => {
          const ev = cls.events.find((e) => e.key === spec.key);
          if (!ev) return null;
          const past = ev.done || now > ev.day;
          const sent = ev.sent.map((id) => lg.staff.people[id]).filter(Boolean);
          const days = ev.day - now;
          return (
            <div key={spec.key} className={`flex flex-col gap-2 rounded-xl border px-3 py-3 ${past ? 'border-white/[0.06] bg-white/[0.02]' : 'border-blue-400/25 bg-blue-500/[0.05]'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-white">{spec.name}</span>
                <span className="font-mono text-[11px] text-white/55">{fmtDate(dayDate(lg, ev.day))}</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-white/60">{spec.blurb} {ev.pool.length} prospects from the class.</p>
              {past ? (
                <p className={`text-[12px] ${sent.length ? 'text-emerald-200' : 'text-white/50'}`}>{sent.length ? `Watched by ${sent.map((x) => x.n).join(', ')}` : 'Nobody went; your staff watched on video'}</p>
              ) : (
                <>
                  <div className="text-[11.5px] text-white/55">{days <= 0 ? 'Today' : `In ${days} game day${days === 1 ? '' : 's'}`} · {sent.length} of {spec.slots} scouts going</div>
                  <div className="flex flex-wrap gap-1.5">
                    {scouts.map((x) => {
                      const on = ev.sent.includes(x.id);
                      return (
                        <button
                          key={x.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => { const err = act((l) => GM.sendToEvent(l, spec.key, x.id)); setMsg(err ? { kind: 'error', text: err } : null); }}
                          className={`rounded-full border px-2.5 py-1 text-[11.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-white/15 text-white/70 hover:bg-white/[0.06]'}`}
                        >
                          {x.n.split(' ').slice(-1)[0]}
                        </button>
                      );
                    })}
                    {!scouts.length && <span className="text-[11.5px] text-white/50">Hire amateur scouts to send.</span>}
                  </div>
                </>
              )}
            </div>
          );
        })}
        <div className={`flex flex-col gap-2 rounded-xl border px-3 py-3 ${ivOpen ? 'border-amber-300/30 bg-amber-300/[0.06]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-white">Draft Combine</span>
            <span className="font-mono text-[11px] text-white/55">After the season</span>
          </div>
          <p className="text-[11.5px] leading-relaxed text-white/60">Interviews reveal a prospect&apos;s work ethic and any off-ice red flags. {GM.IV_SLOTS} interviews a year.</p>
          <p className={`text-[12px] ${ivOpen ? 'text-amber-100' : 'text-white/50'}`}>
            {ivOpen ? `Open: ${GM.IV_SLOTS - ivUsed} of ${GM.IV_SLOTS} interviews left. Pick prospects on the Draft tab's class board.` : 'Opens when the regular season ends.'}
          </p>
        </div>
      </div>
    </Panel>
  );
}

// How to get more seats: the Scouting Wing of the Headquarters.
function SeatsNote({ lg, onNav }) {
  const wing = lg.teams[lg.user].fac?.lv?.scouting ?? 0;
  const seats = ST.scoutSeats(lg, lg.user);
  const max = wing >= F_MAX;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] px-4 py-3">
      <BuildingsIcon size={20} className="shrink-0 text-emerald-300" />
      <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-emerald-50/85">
        {max
          ? <>Your Scouting Wing is at its top level: <span className="font-semibold">{seats} amateur scouts</span>, the most any club can carry.</>
          : <>Want a bigger network? You can add amateur scouts by upgrading the <span className="font-semibold">Scouting Wing</span> of your Headquarters in Facilities. It&apos;s level {wing} now ({seats} {seats === 1 ? 'seat' : 'seats'}); level {wing + 1} gives {SCOUT_SEATS[wing + 1]}{wing + 1 < F_MAX ? <>, and level {F_MAX} gives {SCOUT_SEATS[F_MAX]}</> : ''}.</>}
      </p>
      {!max && onNav && <button type="button" className={btn.ghost} onClick={() => onNav('facilities')}>Open Facilities</button>}
    </div>
  );
}

function ScoutList({ lg, act, setMsg, onSel }) {
  const ab = lg.user;
  const scouts = ST.scoutsOf(lg, ab);
  const seats = ST.scoutSeats(lg, ab);
  const [confirm, setConfirm] = useState(null);
  return (
    <Panel title="Your amateur scouts" aside={`${scouts.length} of ${seats} seats`}>
      <ul className="flex flex-col gap-2">
        {scouts.map((p) => (
          <li key={p.id} className="grid items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_auto]">
            <div className="flex min-w-0 items-center gap-3">
              <StaffPhoto p={p} className="h-10 w-10" />
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium text-white">
                  {p.n}
                  <button type="button" onClick={() => onSel(p.reg)} className="ml-2 inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 text-[10.5px] font-normal text-white/75 outline-none hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                    <MapPinIcon size={10} weight="fill" />{ST.REGIONS[p.reg]}
                  </button>
                </div>
                <div className="text-[11.5px] text-white/55">Age {p.age} · {money(p.sal)} · {p.yrs > 0 ? `${p.yrs} ${p.yrs === 1 ? 'season' : 'seasons'} left` : 'contract expiring'} · home {ST.REGIONS[p.home ?? p.reg]}</div>
                <div className="mt-1"><FamBar x={p} /></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4">
              {ST.ROLES.am.keys.map((k) => <RatingBar key={k} label={ST.RATING_LABELS[k]} value={p.r[k]} />)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.yrs <= 1 && (
                <button type="button" className={btn.small} onClick={() => runAction(act, setMsg, (l) => ST.extendStaff(l, p.id, 2), `${p.n} extended two more seasons.`)}>Extend</button>
              )}
              {confirm === p.id ? (
                <>
                  <button type="button" className={btn.small} onClick={() => { runAction(act, setMsg, (l) => ST.fireStaff(l, p.id), `${p.n} let go.`); setConfirm(null); }}>Let go</button>
                  <button type="button" className={btn.small} onClick={() => setConfirm(null)}>Cancel</button>
                </>
              ) : (
                <button type="button" className={btn.small} onClick={() => setConfirm(p.id)}>Release</button>
              )}
            </div>
          </li>
        ))}
        {Array.from({ length: Math.max(0, seats - scouts.length) }, (_, i) => (
          <li key={`seat${i}`} className="rounded-xl border border-dashed border-white/[0.14] px-3 py-3 text-center text-[12.5px] text-white/55">
            Empty seat · hire an amateur scout below
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ScoutingView({ lg, act, onProfile, onNav }) {
  // No region open to start: the map gets the whole width. Clicking a region
  // opens its panel over the map; clicking it again (or the X) closes it.
  const [sel, setSel] = useState(null);
  const reduce = useReducedMotion();
  const pick = (r) => setSel((cur) => (cur === r ? null : r));
  const onLeft = sel && REGION_SHAPES[sel][0]?.inset === 'eu';
  const [msg, setMsg] = useState(null);
  const ab = lg.user;
  const scouts = ST.scoutsOf(lg, ab);
  const seats = ST.scoutSeats(lg, ab);
  const wing = lg.teams[ab].fac?.lv?.scouting ?? 0;
  const dir = ST.staffOf(lg, ab).sc;
  const covered = new Set(scouts.map((x) => x.reg));
  const share = [...covered].reduce((t, r) => t + ST.REGION_SHARE[r], 0);
  // The class: next summer's during the season, the announced one at the draft.
  const pool = lg.fo?.draft?.pool ?? GM.nextClass(lg)?.pool ?? [];
  const cls = pool.map((id) => lg.players[id]).filter(Boolean);
  const counts = cls.length ? Object.fromEntries(ST.REGION_ORDER.map((r) => [r, cls.filter((p) => ST.regionOf(p) === r).length])) : null;

  return (
    <div className="flex flex-col gap-5">
      <section className={`${surface} grid gap-5 md:grid-cols-3`}>
        <div className="flex items-center gap-3">
          {dir ? <StaffPhoto p={dir} className="h-12 w-12" /> : <BinocularsIcon size={28} className="text-white/50" />}
          <div>
            <div className={eyebrow}>Director of scouting</div>
            <div className="text-[15px] font-semibold text-white">{dir ? dir.n : 'Vacant'}</div>
            {dir && <div className="text-[12px] text-white/60">Accuracy {dir.r.acc} · Eye {dir.r.eye}</div>}
          </div>
        </div>
        <div>
          <div className={eyebrow}>Network</div>
          <div className="text-[15px] font-semibold text-white">{scouts.length} of {seats} amateur scouts</div>
          <div className="text-[12px] text-white/60">Scouting Wing level {wing}{wing < 5 ? ` · level ${wing + 1} seats ${SCOUT_SEATS[wing + 1]}` : ''}</div>
        </div>
        <div>
          <div className={eyebrow}>Coverage</div>
          <div className="text-[15px] font-semibold text-white">{covered.size} of {ST.REGION_ORDER.length} regions · {Math.round(share * 100)}% of draftees</div>
          <div className="text-[12px] text-white/60">Every read is about {Math.round(ST.networkInsight(lg, ab) * 100)}% sharper from the network.</div>
        </div>
      </section>

      <Notice msg={msg} onClose={() => setMsg(null)} />

      <div className="flex flex-col gap-5">
        <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#080c14]">
          <ScoutMap lg={lg} sel={sel} onSel={pick} counts={counts} />
          {!sel && (
            <span className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#0b1018]/85 px-3 py-1.5 text-[12px] text-white/75">
              <CursorClickIcon size={14} /> Click a region to scout it
            </span>
          )}
          {sel && (
            <motion.div
              key={sel}
              // Opens on the far side from the region, so it doesn't cover it.
              initial={reduce ? false : { x: onLeft ? -28 : 28 }}
              animate={{ x: 0 }}
              className={`absolute inset-y-3 ${onLeft ? 'left-3' : 'right-3'} hidden w-[380px] max-w-[46%] overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0d121b]/95 shadow-2xl backdrop-blur [scrollbar-width:thin] lg:block`}
            >
              <RegionPanel lg={lg} act={act} setMsg={setMsg} reg={sel} cls={cls} onProfile={onProfile} onClose={() => setSel(null)} className="p-5" />
            </motion.div>
          )}
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] px-4 py-2.5 text-[11.5px] text-white/55">
            <span>Click a region to see its scouts and prospects and send scouts there.</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" />Covered</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-emerald-400" />Knows the region</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-amber-300" />Still settling in</span>
          </p>
        </section>
        {/* Small screens: the panel goes under the map instead of over it. */}
        {sel && <RegionPanel lg={lg} act={act} setMsg={setMsg} reg={sel} cls={cls} onProfile={onProfile} onClose={() => setSel(null)} className={`${surface} lg:hidden`} />}
      </div>

      <ScoutCalendar lg={lg} act={act} setMsg={setMsg} />
      <SeatsNote lg={lg} onNav={onNav} />
      <ScoutList lg={lg} act={act} setMsg={setMsg} onSel={(r) => { setSel(r); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); }} />
      <HiringMarket lg={lg} act={act} setMsg={setMsg} roles={['am']} />
    </div>
  );
}
