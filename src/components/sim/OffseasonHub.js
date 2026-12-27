'use client';

// The offseason as its own full-screen mode, one event after another along a
// timeline (lib/sim/offseason.js EVENTS):
//
//   Season over       the champion, confetti, your season graded by the owner
//   Awards night      the trophies, one envelope at a time
//   Scouting Combine  fitness testing on the combine floor, then boardroom
//                     interviews where you pick the questions
//   Draft lottery     the show: picks revealed from 16 up to 1
//   Draft Day         DraftDay.js (Simulator switches to it)
//   Development camp  your young players at summer camp
//   Re-signing        OffseasonView.js Resign
//   Free agency       the frenzy: breaking signings, rumours, the market
//   Training camp     position battles and three preseason games
//
// Past events can be looked back on from the timeline; the current one has
// the button that moves the summer along.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  SignOutIcon, CheckIcon, ArrowRightIcon, TrophyIcon, CrownIcon, MicrophoneStageIcon, TimerIcon, BarbellIcon, HeartbeatIcon,
  ArrowFatLinesUpIcon, ChatsCircleIcon, CloverIcon, UsersThreeIcon, HandshakeIcon, MegaphoneIcon, HockeyIcon, CalendarCheckIcon,
  SparkleIcon, WarningIcon, EnvelopeSimpleOpenIcon, BroadcastIcon, PersonSimpleRunIcon, StarIcon, FastForwardIcon, PlayIcon,
} from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import * as ST from '@/lib/sim/staff';
import * as OFF from '@/lib/sim/offseason';
import { btn, TeamLogo, Headshot, posOf, Segmented } from './ui';
import { Notice, runAction, ovrOf, Money } from './gmUi';
import { Resign } from './OffseasonView';
import FreeAgentsView from './FreeAgentsView';

const EVENT_ICON = {
  announce: TrophyIcon, awards: MicrophoneStageIcon, combine: TimerIcon, lottery: CloverIcon, draft: HockeyIcon,
  camp: UsersThreeIcon, resign: HandshakeIcon, fa: MegaphoneIcon, tc: CalendarCheckIcon,
};
// Events that can be opened again once they're over (the rest were steps
// that are gone once taken).
const REVIEWABLE = new Set(['announce', 'awards', 'combine', 'lottery', 'camp']);
// Events staged edge to edge (their own backdrop fills the screen).
const STAGED = new Set(['announce', 'awards', 'lottery']);
const eyebrow = 'text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/50';
const card = 'rounded-2xl border border-white/[0.08] bg-white/[0.03]';
const tone = (k) => (k === 'good' ? 'text-emerald-300' : k === 'bad' ? 'text-rose-300' : 'text-white/80');
const toneChip = (k) => (k === 'good' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : k === 'bad' ? 'border-rose-400/30 bg-rose-400/10 text-rose-200' : 'border-white/15 bg-white/[0.05] text-white/75');

function Cta({ children, onClick, disabled, icon: Icon = ArrowRightIcon }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-5 py-2.5 text-[14px] font-semibold text-white shadow-[0_8px_30px_-8px_rgba(37,99,235,0.7)] outline-none transition hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400/70 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40">
      {children} <Icon size={16} weight="bold" />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

function Timeline({ cur, view, onView }) {
  const at = OFF.EVENTS.findIndex((e) => e.key === cur);
  return (
    <ol className="flex w-max items-center gap-1" aria-label="Offseason timeline">
      {OFF.EVENTS.map((e, i) => {
        const done = i < at, now = i === at, open = view === e.key;
        const Icon = EVENT_ICON[e.key];
        const can = now || (done && REVIEWABLE.has(e.key));
        return (
          <li key={e.key} className="flex items-center gap-1">
            <button
              type="button"
              disabled={!can}
              aria-current={now ? 'step' : undefined}
              onClick={() => onView(e.key)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                open ? 'bg-white/[0.12] text-white' : now ? 'text-blue-100 hover:bg-white/[0.06]' : done ? 'text-white/60 hover:bg-white/[0.06] disabled:hover:bg-transparent' : 'text-white/35'
              } disabled:cursor-default`}
            >
              <span className={`grid h-5 w-5 place-items-center rounded-full ${done ? 'bg-blue-600 text-white' : now ? 'bg-blue-500/20 text-blue-200 ring-1 ring-blue-400' : 'bg-white/[0.05] text-white/40'}`}>
                {done ? <CheckIcon size={11} weight="bold" /> : <Icon size={11} weight={now ? 'fill' : 'regular'} />}
              </span>
              <span className={now || open ? '' : 'hidden min-[1800px]:inline'}>{e.label}</span>
            </button>
            {i < OFF.EVENTS.length - 1 && <span aria-hidden="true" className={`h-px w-3 ${done ? 'bg-blue-500/60' : 'bg-white/10'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Season over
// ---------------------------------------------------------------------------

const CONFETTI = ['#f8d34a', '#ffffff', '#60a5fa', '#f87171', '#34d399', '#c4b5fd'];
function Confetti({ colors }) {
  const reduce = useReducedMotion();
  const bits = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    x: Math.random() * 100, d: 3.5 + Math.random() * 4, delay: Math.random() * 5, r: Math.random() * 720 - 360,
    w: 5 + Math.random() * 6, c: (colors ?? CONFETTI)[i % (colors ?? CONFETTI).length], sway: (Math.random() - 0.5) * 80,
  })), [colors]);
  if (reduce) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute top-0 block rounded-[1px]"
          style={{ left: `${b.x}%`, width: b.w, height: b.w * 0.45, backgroundColor: b.c }}
          initial={{ y: '-5vh', x: 0, rotate: 0 }}
          animate={{ y: '105vh', x: b.sway, rotate: b.r }}
          transition={{ duration: b.d, delay: b.delay, repeat: Infinity, ease: 'linear' }}
        />
      ))}
    </div>
  );
}

function SeasonOver({ lg, onNext, done }) {
  const champ = lg.po?.champ;
  const h = lg.history[0];
  const rv = useMemo(() => OFF.seasonReview(lg), [lg]);
  const mine = champ === lg.user;
  const t = champ ? lg.teams[champ] : null;
  const P = lg.players;
  const gradeTone = rv.grade.startsWith('A') ? 'from-amber-300 to-yellow-500 text-[#1a1203]' : rv.grade.startsWith('B') ? 'from-emerald-300 to-emerald-500 text-[#03170e]' : rv.grade.startsWith('C') ? 'from-sky-300 to-blue-500 text-[#04101f]' : 'from-rose-300 to-rose-500 text-[#1f0406]';
  return (
    <div className="relative -mx-4 -mt-4 min-h-[calc(100dvh-64px)] overflow-hidden px-4 pb-10 pt-8 sm:-mx-6 sm:px-6">
      <div aria-hidden="true" className="absolute inset-0" style={{ background: `radial-gradient(ellipse 70% 55% at 50% 18%, ${t?.accent ?? '#2563eb'}55, transparent 70%), radial-gradient(ellipse 50% 40% at 50% 100%, #1e3a8a33, transparent)` }} />
      <Confetti colors={t ? [t.accent, '#ffffff', '#f8d34a', t.accent, '#e5e7eb'] : null} />
      <div className="relative mx-auto flex max-w-5xl flex-col items-center text-center">
        {champ ? (
          <>
            <motion.div initial={{ scale: 0.4, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 14 }} className="relative">
              <div aria-hidden="true" className="absolute inset-0 -m-8 rounded-full bg-amber-300/20 blur-3xl" />
              <TeamLogo ab={champ} className="relative h-36 w-36 drop-shadow-[0_10px_40px_rgba(0,0,0,0.6)] sm:h-44 sm:w-44" />
            </motion.div>
            <div className="mt-5 flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.3em] text-amber-200">
              <TrophyIcon size={16} weight="fill" /> {E.seasonLabelOf(lg.season)} Stanley Cup champions <TrophyIcon size={16} weight="fill" />
            </div>
            <motion.h2 initial={{ y: 24, scale: 0.96 }} animate={{ y: 0, scale: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 140, damping: 16 }}
              className="mt-2 text-balance text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl">
              {mine ? `Your ${t.name} win the Cup` : `${t.name} win the Stanley Cup`}
            </motion.h2>
            {h && <p className="mt-3 text-[15px] text-white/70">Won the Final {h.res} over the {lg.teams[h.ru].name}</p>}
          </>
        ) : (
          <h2 className="text-4xl font-black tracking-tight text-white sm:text-6xl">The season is over</h2>
        )}

        <motion.section initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ delay: 0.35, type: 'spring', stiffness: 120, damping: 18 }}
          className={`${card} mt-10 grid w-full gap-6 bg-[#0b1119]/80 p-6 text-left backdrop-blur-md md:grid-cols-[auto_minmax(0,1fr)_minmax(0,260px)]`}>
          <div className="flex flex-col items-center gap-2">
            <div className={eyebrow}>Owner&apos;s grade</div>
            <div className={`grid h-28 w-28 place-items-center rounded-3xl bg-gradient-to-br text-6xl font-black ${gradeTone}`}>{rv.grade}</div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <TeamLogo ab={lg.user} className="h-7 w-7" />
              <span className="text-[17px] font-bold text-white">{lg.teams[lg.user].name} · {E.seasonLabelOf(lg.season)}</span>
            </div>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
              <div><dt className={eyebrow}>Record</dt><dd className="font-mono text-[15px] font-semibold text-white">{rv.rec} <span className="text-white/55">· {rv.pts} pts</span></dd></div>
              <div><dt className={eyebrow}>{rv.divName}</dt><dd className="text-[15px] font-semibold text-white">{ordinal(rv.divRank)}</dd></div>
              <div><dt className={eyebrow}>League</dt><dd className="text-[15px] font-semibold text-white">{ordinal(rv.leagueRank)} of {Object.keys(lg.teams).length}</dd></div>
              <div><dt className={eyebrow}>Playoffs</dt><dd className="text-[15px] font-semibold text-white">{rv.round < 0 ? 'Missed' : OFF.ROUND_OUT[rv.round]}</dd></div>
            </dl>
            <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-white/75">{rv.verdict}</p>
            <p className="mt-2 text-[13px] text-white/60">Next season&apos;s target: <span className="font-semibold text-amber-200">{rv.goal}</span></p>
          </div>
          <div>
            <div className={`${eyebrow} mb-2`}>Leading scorers</div>
            <ol className="flex flex-col gap-2">
              {rv.leaders.map((l, i) => (
                <li key={l.id} className="flex items-center gap-2.5">
                  <span className="w-3 font-mono text-[12px] text-white/45">{i + 1}</span>
                  <Headshot src={P[l.id]?.head} seed={l.id} className="h-8 w-8" />
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[13px] font-semibold text-white">{l.n}</span>
                    <span className="block font-mono text-[11.5px] text-white/55">{l.line}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </motion.section>

        <div className="mt-8 flex flex-col items-center gap-2">
          <Cta onClick={onNext} icon={MicrophoneStageIcon}>{done ? 'To awards night' : 'Begin the offseason: awards night'}</Cta>
          <p className="text-[12.5px] text-white/50">Awards, the Scouting Combine, the lottery and Draft Day come first.</p>
        </div>
      </div>
    </div>
  );
}
const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

// ---------------------------------------------------------------------------
// Awards night
// ---------------------------------------------------------------------------

function AwardsNight({ lg, onNext, done }) {
  const list = useMemo(() => OFF.awards(lg), [lg]);
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(() => (done ? list.map((_, k) => k) : []));
  const reduce = useReducedMotion();
  const P = lg.players;
  const aw = list[i];
  const revealed = open.includes(i);
  const all = open.length >= list.length;
  if (!aw) return <p className="py-20 text-center text-white/60">No awards to hand out this year.</p>;
  return (
    <div className="relative -mx-4 -mt-4 min-h-[calc(100dvh-64px)] overflow-hidden px-4 pb-10 pt-6 sm:-mx-6 sm:px-6">
      {/* The stage: curtains, spotlights, a floor glow. */}
      <div aria-hidden="true" className="absolute inset-0 bg-[#07050a]" />
      <div aria-hidden="true" className="absolute inset-y-0 left-0 w-[9%] bg-[repeating-linear-gradient(90deg,#3b0a14_0,#5c1020_14px,#2a060e_28px)] opacity-80" />
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-[9%] bg-[repeating-linear-gradient(90deg,#3b0a14_0,#5c1020_14px,#2a060e_28px)] opacity-80" />
      <div aria-hidden="true" className="absolute left-[18%] top-0 h-full w-[40%] origin-top -rotate-12 bg-[linear-gradient(180deg,rgba(255,236,179,0.13),transparent_75%)] [clip-path:polygon(45%_0,55%_0,100%_100%,0_100%)]" />
      <div aria-hidden="true" className="absolute right-[18%] top-0 h-full w-[40%] origin-top rotate-12 bg-[linear-gradient(180deg,rgba(255,236,179,0.13),transparent_75%)] [clip-path:polygon(45%_0,55%_0,100%_100%,0_100%)]" />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-[radial-gradient(ellipse_60%_80%_at_50%_100%,rgba(248,211,74,0.12),transparent)]" />

      <div className="relative mx-auto grid max-w-6xl gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Awards" className="order-2 lg:order-1">
          <div className={`${eyebrow} mb-2`}>Tonight&apos;s awards</div>
          <ol className="flex flex-wrap gap-1.5 lg:flex-col">
            {list.map((a, k) => {
              const w = open.includes(k) ? a.list[0] : null;
              return (
                <li key={a.key}>
                  <button type="button" onClick={() => setI(k)}
                    className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-amber-300/60 ${k === i ? 'bg-amber-300/[0.12] text-amber-50' : 'text-white/65 hover:bg-white/[0.05]'}`}>
                    <TrophyIcon size={15} weight={w ? 'fill' : 'regular'} className={w ? 'text-amber-300' : 'text-white/40'} />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate font-medium">{a.name}</span>
                      {w && <span className="block truncate text-[11px] text-white/50">{w.n}{w.t === lg.user ? ' ★' : ''}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="order-1 flex flex-col items-center text-center lg:order-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.35em] text-amber-200/80">NHL Awards · {E.seasonLabelOf(lg.season)}</div>
          <AnimatePresence mode="wait">
            <motion.div key={aw.key} initial={reduce ? false : { y: 20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={reduce ? undefined : { y: -12, scale: 0.98 }} transition={{ duration: 0.3 }} className="flex w-full flex-col items-center">
              <TrophyIcon size={64} weight="fill" className="mt-5 text-amber-300 drop-shadow-[0_0_30px_rgba(248,211,74,0.45)]" />
              <h2 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-5xl">{aw.name}</h2>
              <p className="mt-1 text-[14px] text-white/60">{aw.for}</p>
              <p className="mt-6 text-[13px] italic text-white/55">{revealed ? 'And the winner is…' : 'The finalists are…'}</p>
              <div className="mt-4 grid w-full max-w-3xl gap-3 sm:grid-cols-3">
                {aw.list.map((f, k) => {
                  const win = revealed && k === 0;
                  const p = P[f.id];
                  return (
                    <motion.div key={f.id} layout
                      animate={{ scale: win ? 1.06 : revealed ? 0.95 : 1 }}
                      className={`relative flex flex-col items-center gap-2 rounded-2xl border px-4 pb-4 pt-5 ${win ? 'border-amber-300/70 bg-amber-300/[0.1] shadow-[0_0_50px_-10px_rgba(248,211,74,0.55)]' : revealed ? 'border-white/[0.06] bg-white/[0.02] opacity-60' : 'border-white/10 bg-white/[0.04]'}`}>
                      {win && <span className="absolute -top-3 inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-[0.14em] text-[#1a1203]"><CrownIcon size={12} weight="fill" /> Winner</span>}
                      <Headshot src={p?.head} seed={f.id} className="h-20 w-20" />
                      <div className="leading-tight">
                        <div className="text-[15px] font-bold text-white">{f.n}</div>
                        <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[12px] text-white/60"><TeamLogo ab={f.t} className="h-4 w-4" />{lg.teams[f.t]?.name ?? f.t}</div>
                      </div>
                      <div className="font-mono text-[12px] text-white/75">{f.line}</div>
                      {f.t === lg.user && <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2 text-[10.5px] font-semibold text-blue-100">Your player</span>}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          </AnimatePresence>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {!revealed ? (
              <Cta icon={EnvelopeSimpleOpenIcon} onClick={() => setOpen((o) => [...o, i])}>Open the envelope</Cta>
            ) : i < list.length - 1 ? (
              <Cta onClick={() => setI(i + 1)}>Next award</Cta>
            ) : null}
            {!all && <button type="button" className={btn.ghost} onClick={() => setOpen(list.map((_, k) => k))}><FastForwardIcon size={14} /> Reveal them all</button>}
            {all && <Cta icon={TimerIcon} onClick={onNext}>{done ? 'To the Scouting Combine' : 'On to the Scouting Combine'}</Cta>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Scouting Combine
// ---------------------------------------------------------------------------

const STATION_ICON = { sprint: PersonSimpleRunIcon, bench: BarbellIcon, vo2: HeartbeatIcon, vert: ArrowFatLinesUpIcon };
const STATION_MOVE = {
  sprint: { x: [0, 10, 0, -10, 0] },
  bench: { y: [0, -8, 0] },
  vo2: { scale: [1, 1.18, 1, 1.1, 1] },
  vert: { y: [0, -14, 0] },
};
const fmt = (s, v) => (s.unit === 's' ? v.toFixed(2) : s.unit === 'reps' ? String(Math.round(v)) : v.toFixed(1));
const pctTone = (q) => (q >= 0.85 ? 'text-emerald-300 font-semibold' : q >= 0.6 ? 'text-emerald-100' : q <= 0.12 ? 'text-rose-300 font-semibold' : q <= 0.35 ? 'text-rose-100/80' : 'text-white/75');

function CombineFloor({ running, done }) {
  const reduce = useReducedMotion();
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {OFF.STATIONS.map((s, i) => {
        const Icon = STATION_ICON[s.key];
        return (
          <div key={s.key} className={`${card} relative overflow-hidden p-4`}>
            <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:18px_18px]" />
            <div className="relative flex items-start gap-3">
              <motion.span
                className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-blue-500/15 text-blue-200 ring-1 ring-blue-400/30"
                animate={reduce || (!running && done) ? undefined : STATION_MOVE[s.key]}
                transition={{ duration: running ? 0.6 : 1.8, repeat: Infinity, delay: i * 0.2, ease: 'easeInOut' }}
              >
                <Icon size={28} weight="duotone" />
              </motion.span>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">Station {i + 1}</div>
                <div className="text-[15px] font-bold text-white">{s.label}</div>
                <div className="text-[12px] leading-snug text-white/55">{s.blurb}</div>
              </div>
            </div>
            <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
              <motion.div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-400"
                initial={false}
                animate={{ width: done ? '100%' : running ? '100%' : '0%' }}
                transition={{ duration: running ? 1.6 + i * 0.25 : 0.2, ease: 'easeInOut' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CombineTesting({ lg, act, onProfile }) {
  const off = OFF.offState(lg);
  const res = off.combine;
  const [running, setRunning] = useState(false);
  const [sortBy, setSortBy] = useState('overall');
  const reduce = useReducedMotion();
  const P = lg.players;
  const cls = GM.nextClass(lg);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (reduce) { act((l) => OFF.runCombine(l)); return; }
    setRunning(true);
    timer.current = setTimeout(() => { act((l) => OFF.runCombine(l)); setRunning(false); }, 2300);
  };
  const avg = (id) => OFF.STATIONS.reduce((t, s) => t + res.pct[`${id}:${s.key}`], 0) / OFF.STATIONS.length;
  const rows = res ? res.ids.filter((id) => P[id]).slice().sort((a, b) => (sortBy === 'overall' ? avg(b) - avg(a) : res.pct[`${b}:${sortBy}`] - res.pct[`${a}:${sortBy}`])) : [];
  const rankOf = (id) => (cls?.rank ?? lg.fo.draft?.rank ?? {})[id];
  const person = (id, sub) => (
    <button type="button" onClick={() => onProfile(id)} className="flex min-w-0 items-center gap-2.5 rounded-lg text-left outline-none hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-blue-500/60">
      <Headshot src={P[id]?.head} seed={id} className="h-9 w-9" />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[13px] font-semibold text-white">{P[id]?.n}</span>
        <span className="block truncate text-[11.5px] text-white/55">{posOf(P[id])} · #{rankOf(id) ?? '–'} on the board{sub ? ` · ${sub}` : ''}</span>
      </span>
    </button>
  );
  return (
    <div className="flex flex-col gap-5">
      <CombineFloor running={running} done={!!res} />
      {!res ? (
        <div className={`${card} flex flex-col items-center gap-3 px-6 py-10 text-center`}>
          <div className="text-[20px] font-bold text-white">{running ? 'Testing under way…' : 'The combine floor is set'}</div>
          <p className="max-w-xl text-[13.5px] leading-relaxed text-white/65">
            The top 80 skaters go through four stations. Numbers won&apos;t make a player, but they sharpen what your scouts know about everyone who
            attends, and poor conditioning is often the first sign of a work-ethic problem.
          </p>
          <Cta icon={PlayIcon} disabled={running || !cls} onClick={start}>{running ? 'Testing…' : 'Run fitness testing'}</Cta>
        </div>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <section className={`${card} p-4`}>
              <div className={`${eyebrow} mb-3 flex items-center gap-1.5 text-emerald-200/80`}><SparkleIcon size={13} weight="fill" /> Standouts</div>
              <ul className="flex flex-col gap-2">{res.stars.map((id) => <li key={id}>{person(id, `top ${Math.max(1, Math.round((1 - avg(id)) * 100))}%`)}</li>)}</ul>
            </section>
            <section className={`${card} p-4`}>
              <div className={`${eyebrow} mb-3 flex items-center gap-1.5 text-rose-200/80`}><WarningIcon size={13} weight="fill" /> Disappointing testing</div>
              <ul className="flex flex-col gap-2">{res.flops.map((id) => <li key={id}>{person(id)}</li>)}</ul>
            </section>
            <section className={`${card} p-4`}>
              <div className={`${eyebrow} mb-1 flex items-center gap-1.5 text-amber-200/80`}><HeartbeatIcon size={13} weight="fill" /> Conditioning concerns</div>
              <p className="mb-3 text-[12px] text-white/50">Bottom of the VO2 test. Worth asking about his training in an interview.</p>
              <ul className="flex flex-col gap-2">{res.conditioning.length ? res.conditioning.map((id) => <li key={id}>{person(id, `${fmt(OFF.STATIONS[2], res.results[id].vo2)} VO2`)}</li>) : <li className="text-[12.5px] text-white/55">Nobody tested badly.</li>}</ul>
            </section>
          </div>
          <section className={`${card} p-4`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className={eyebrow}>Results · {res.ids.length} prospects</div>
              <Segmented label="Sort by" value={sortBy} onChange={setSortBy} options={[['overall', 'Overall'], ...OFF.STATIONS.map((s) => [s.key, s.label])]} />
            </div>
            <div className="-mx-2 max-h-[460px] overflow-auto">
              <table className="w-full min-w-[640px] text-[12.5px]">
                <thead className="sticky top-0 bg-[#0a0f16]">
                  <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-white/50">
                    <th className="px-2 py-2 font-semibold">#</th>
                    <th className="px-2 py-2 font-semibold">Prospect</th>
                    {OFF.STATIONS.map((s) => <th key={s.key} className="px-2 py-2 text-right font-semibold">{s.label} <span className="normal-case tracking-normal text-white/35">({s.unit})</span></th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((id, k) => (
                    <tr key={id} className="border-t border-white/[0.05] odd:bg-white/[0.015]">
                      <td className="px-2 py-1.5 font-mono text-white/45">{k + 1}</td>
                      <td className="px-2 py-1.5">
                        <button type="button" onClick={() => onProfile(id)} className="rounded text-left text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{P[id].n}</button>
                        <span className="ml-1.5 text-[11px] text-white/45">{posOf(P[id])} · #{rankOf(id) ?? '–'}</span>
                      </td>
                      {OFF.STATIONS.map((s) => <td key={s.key} className={`px-2 py-1.5 text-right font-mono ${pctTone(res.pct[`${id}:${s.key}`])}`}>{fmt(s, res.results[id][s.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

// The boardroom: your staff on one side of the table, the prospect at the
// far end. He walks in when you pick him.
function BoardroomScene({ lg, p }) {
  const reduce = useReducedMotion();
  const staff = ST.staffOf(lg, lg.user);
  const t = lg.teams[lg.user];
  const seats = [staff.sc, { n: 'You', role: 'gm' }, staff.hc].map((s, i) => ({ s, i }));
  return (
    <div className="relative h-[260px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#120d0a] sm:h-[300px]">
      {/* The wall: wood panels, the club logo, ceiling lights. */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[58%] bg-[repeating-linear-gradient(90deg,#2a1d14_0,#2a1d14_58px,#231810_58px,#231810_62px)]" />
      <div aria-hidden="true" className="absolute inset-x-0 top-[58%] h-[42%] bg-[linear-gradient(180deg,#1a1410,#0d0a08)]" />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 flex justify-around">
        {[0, 1, 2, 3].map((k) => <span key={k} className="h-24 w-24 rounded-full bg-amber-100/10 blur-2xl" />)}
      </div>
      <div className="absolute left-1/2 top-[10%] -translate-x-1/2 opacity-80">
        <div className="rounded-xl border border-white/10 bg-black/30 p-3 shadow-[inset_0_0_20px_rgba(0,0,0,0.6)]"><TeamLogo ab={lg.user} className="h-14 w-14" /></div>
      </div>
      <div aria-hidden="true" className="absolute left-4 top-[12%] hidden h-[36%] w-[16%] rounded-md border-4 border-[#3a2a1c] bg-[linear-gradient(180deg,#0b1a33,#16294a)] sm:block">
        <div className="absolute inset-x-2 bottom-2 flex items-end gap-1">{[40, 70, 55, 90, 60, 75].map((h, k) => <span key={k} className="w-full bg-amber-200/20" style={{ height: `${h * 0.4}px` }} />)}</div>
      </div>
      <div aria-hidden="true" className="absolute right-4 top-[12%] hidden h-[36%] w-[16%] rounded-md border-4 border-[#3a2a1c] bg-[#1c2a1c] sm:block">
        <div className="absolute inset-2 rounded-sm border border-white/20" />
        <div className="absolute inset-y-2 left-1/2 w-px bg-rose-400/40" />
      </div>
      {/* The table, in perspective. */}
      <div aria-hidden="true" className="absolute bottom-[-6%] left-1/2 h-[52%] w-[88%] -translate-x-1/2 bg-[linear-gradient(180deg,#5a3a22,#3b2414)] shadow-[0_-4px_30px_rgba(0,0,0,0.5)] [clip-path:polygon(34%_0,66%_0,100%_100%,0_100%)]" />
      <div aria-hidden="true" className="absolute bottom-[40%] left-1/2 h-[4%] w-[30%] -translate-x-1/2 rounded-full bg-black/30 blur-md" />
      {/* Folders and water on the table. */}
      <div aria-hidden="true" className="absolute bottom-[14%] left-[31%] h-3 w-10 -skew-x-12 rounded-sm bg-white/70" />
      <div aria-hidden="true" className="absolute bottom-[18%] right-[33%] h-3 w-10 skew-x-12 rounded-sm bg-white/60" style={{ backgroundColor: `${t.accent}` }} />
      {/* The prospect, at the far end. */}
      <AnimatePresence mode="wait">
        {p && (
          <motion.div key={p.id}
            initial={reduce ? false : { x: 240, scale: 0.9 }} animate={{ x: 0, scale: 1 }} exit={reduce ? undefined : { x: -240, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 90, damping: 16 }}
            className="absolute bottom-[42%] left-1/2 flex -translate-x-1/2 flex-col items-center">
            <Headshot src={p.head} seed={p.id} className="h-16 w-16 ring-2 ring-white/20" />
            <span className="mt-1 h-3 w-20 rounded-t-lg bg-[#1f2937]" />
            <span className="-mt-px rounded bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{p.n}</span>
          </motion.div>
        )}
      </AnimatePresence>
      {!p && <div className="absolute bottom-[48%] left-1/2 -translate-x-1/2 rounded bg-black/50 px-2 py-0.5 text-[11.5px] text-white/60">Pick a prospect to call in</div>}
      {/* Your side of the table. */}
      <div className="absolute inset-x-0 bottom-2 flex justify-center gap-6 sm:gap-14">
        {seats.map(({ s, i }) => (
          <div key={i} className="flex flex-col items-center">
            {s?.role === 'gm'
              ? <span className="grid h-12 w-12 place-items-center rounded-full bg-blue-600/80 ring-2 ring-blue-300/40"><TeamLogo ab={lg.user} className="h-7 w-7" /></span>
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={ST.staffPhoto(s)} alt="" className="h-12 w-12 rounded-full bg-white/10 object-cover object-[50%_20%] ring-2 ring-black/40" />}
            <span className="mt-1 max-w-[110px] truncate rounded bg-black/60 px-1.5 text-[10.5px] text-white/80">{s?.role === 'gm' ? 'You (GM)' : s ? s.n : 'Vacant'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const TRAIT = {
  eth: (v) => ['Poor', 'Questionable', 'Average', 'Good', 'Excellent'][v + 2],
  coach: (v) => (v >= 1 ? 'Very coachable' : v >= 0 ? 'Coachable' : 'Hard to coach'),
  comp: (v) => (v >= 1 ? 'Fierce' : v >= 0 ? 'Steady' : 'Low'),
};
export function CharacterGrid({ p }) {
  const k = GM.traitsKnown(p);
  const tr = p.tr ?? {};
  const cell = (label, known, text, good) => (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">{label}</div>
      <div className={`mt-0.5 text-[13px] font-semibold ${!known ? 'text-white/35' : good === true ? 'text-emerald-300' : good === false ? 'text-rose-300' : 'text-white'}`}>{known ? text : 'Unknown'}</div>
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {cell('Work ethic', k.eth && tr.eth != null, TRAIT.eth(tr.eth ?? 0), tr.eth > 0 ? true : tr.eth < 0 ? false : null)}
      {cell('Off-ice', k.flag, tr.flag ? 'Red flag' : 'No concerns', !tr.flag)}
      {cell('Coachability', k.coach && tr.coach != null, TRAIT.coach(tr.coach ?? 0), tr.coach > 0 ? true : tr.coach < 0 ? false : null)}
      {cell('Compete', k.comp && tr.comp != null, TRAIT.comp(tr.comp ?? 0), tr.comp > 0 ? true : tr.comp < 0 ? false : null)}
      {cell('Weakness', !!k.weak, k.weak ? E.ATTR_LABELS[k.weak] : '', null)}
    </div>
  );
}

function Boardroom({ lg, act, onProfile }) {
  const cls = GM.nextClass(lg);
  const off = OFF.offState(lg);
  const P = lg.players;
  const open = GM.interviewOpen(lg);
  const rank = cls?.rank ?? lg.fo.draft?.rank ?? {};
  const pool = (cls?.pool ?? lg.fo.draft?.pool ?? []).filter((id) => P[id]).sort((a, b) => (rank[a] ?? 999) - (rank[b] ?? 999));
  const [filter, setFilter] = useState('top');
  const [sel, setSel] = useState(null);
  const [msg, setMsg] = useState(null);
  const standouts = new Set([...(off.combine?.stars ?? []), ...(off.combine?.conditioning ?? []), ...(off.combine?.flops ?? [])]);
  const list = pool.filter((id) => (filter === 'watch' ? (cls?.watch ?? []).includes(id) : filter === 'combine' ? standouts.has(id) : filter === 'asked' ? off.ivq[id]?.length : true)).slice(0, filter === 'top' ? 60 : 200);
  const used = cls?.iv?.length ?? 0;
  const left = GM.IV_SLOTS - used;
  const p = sel ? P[sel] : null;
  const asked = sel ? off.ivq[sel] ?? [] : [];
  const oldInterview = p?.iv && !asked.length;
  const ask = (qk) => {
    const r = act((l) => OFF.askQuestion(l, sel, qk));
    setMsg(r?.error ? { kind: 'error', text: r.error } : null);
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className={`${card} flex max-h-[720px] flex-col p-3`}>
        <div className="mb-2 flex items-center justify-between px-1">
          <div className={eyebrow}>Prospects</div>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${left > 0 ? 'bg-blue-500/15 text-blue-100' : 'bg-rose-500/15 text-rose-200'}`}>{left} of {GM.IV_SLOTS} interviews left</span>
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          {[['top', 'Top 60'], ['watch', 'Watch list'], ['combine', 'Combine notes'], ['asked', 'Interviewed']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full px-2.5 py-1 text-[11.5px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${filter === k ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white'}`}>{l}</button>
          ))}
        </div>
        <ul className="-mx-1 flex-1 overflow-y-auto">
          {list.map((id) => {
            const q = off.ivq[id]?.length ?? 0;
            return (
              <li key={id}>
                <button type="button" onClick={() => { setSel(id); setMsg(null); }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${sel === id ? 'bg-blue-500/15' : 'hover:bg-white/[0.04]'}`}>
                  <span className="w-6 text-right font-mono text-[11px] text-white/45">{rank[id] ?? '–'}</span>
                  <Headshot src={P[id].head} seed={id} className="h-8 w-8" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[12.5px] font-semibold text-white">{P[id].n}</span>
                    <span className="block truncate text-[11px] text-white/50">{posOf(P[id])} · {P[id].club ?? '–'}</span>
                  </span>
                  {q > 0 ? <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10.5px] font-semibold text-emerald-200">{q}/{OFF.MAX_QUESTIONS}</span>
                    : P[id].iv ? <CheckIcon size={13} className="text-emerald-300" /> : null}
                </button>
              </li>
            );
          })}
          {!list.length && <li className="px-2 py-6 text-center text-[12.5px] text-white/50">Nobody here yet.</li>}
        </ul>
      </aside>

      <div className="flex min-w-0 flex-col gap-3">
        <BoardroomScene lg={lg} p={p} />
        <Notice msg={msg} onClose={() => setMsg(null)} />
        {!p ? (
          <div className={`${card} p-5 text-[13px] leading-relaxed text-white/65`}>
            Each interview uses one of your {GM.IV_SLOTS} slots and allows up to {OFF.MAX_QUESTIONS} questions. Choose them well: each one
            probes a different part of his character (work ethic, off-ice issues, coachability, compete level) or asks him to name his weakness.
            What you learn shows on his scouting card and the big board.
          </div>
        ) : (
          <>
            <div className={`${card} flex flex-col gap-3 p-4`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <button type="button" onClick={() => onProfile(p.id)} className="rounded text-[16px] font-bold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{p.n}</button>
                <span className="text-[12px] text-white/55">{posOf(p)} · {p.age} · #{rank[p.id] ?? '–'} on the board · {ST.knowLabel(p.kn)}</span>
              </div>
              {/* The transcript. */}
              <div className="flex flex-col gap-2.5">
                {oldInterview && <p className="text-[12.5px] text-emerald-200/80">Interviewed earlier: work ethic and off-ice read below.</p>}
                <AnimatePresence initial={false}>
                  {asked.map((a) => {
                    const q = OFF.QUESTIONS.find((x) => x.key === a.q);
                    return (
                      <motion.div key={a.q} initial={{ y: 8, scale: 0.98 }} animate={{ y: 0, scale: 1 }} className="flex flex-col gap-1.5">
                        <div className="self-end rounded-2xl rounded-br-sm bg-blue-600/80 px-3.5 py-2 text-[13px] text-white sm:max-w-[75%]">{q.q}</div>
                        <div className="flex items-end gap-2 sm:max-w-[80%]">
                          <Headshot src={p.head} seed={p.id} className="h-7 w-7" />
                          <div className="rounded-2xl rounded-bl-sm bg-white/[0.07] px-3.5 py-2 text-[13px] leading-relaxed text-white/90">“{a.text}”</div>
                        </div>
                        <span className={`ml-9 inline-flex w-max items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${toneChip(a.read[1])}`}>Your read: {a.read[0]}</span>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
              {open && asked.length < OFF.MAX_QUESTIONS && (
                <div className="border-t border-white/[0.06] pt-3">
                  <div className={`${eyebrow} mb-2`}>{asked.length ? `Ask another (${OFF.MAX_QUESTIONS - asked.length} left)` : `Ask a question${p.iv ? '' : ' (uses an interview slot)'}`}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {OFF.QUESTIONS.filter((q) => !asked.some((a) => a.q === q.key)).map((q) => (
                      <button key={q.key} type="button" disabled={!p.iv && !asked.length && left <= 0} onClick={() => ask(q.key)}
                        className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-left text-[12.5px] text-white/85 outline-none transition hover:border-blue-400/40 hover:bg-blue-500/10 focus-visible:ring-2 focus-visible:ring-blue-500/60 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40">
                        <ChatsCircleIcon size={13} className="mr-1 inline text-blue-300" />{q.q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!open && <p className="text-[12.5px] text-white/50">The interview rooms have closed for this class.</p>}
            </div>
            <CharacterGrid p={p} />
          </>
        )}
      </div>
    </div>
  );
}

function Combine({ lg, act, onProfile, current }) {
  const [tab, setTab] = useState('floor');
  const [msg, setMsg] = useState(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-blue-200/80">NHL Scouting Combine · {lg.season + 1}</div>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">{tab === 'floor' ? 'Fitness testing' : 'The boardroom'}</h2>
        </div>
        <div className="flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5">
          {[['floor', 'Combine floor', TimerIcon], ['room', 'Interviews', ChatsCircleIcon]].map(([k, l, Icon]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${tab === k ? 'bg-white/[0.12] text-white' : 'text-white/60 hover:text-white'}`}>
              <Icon size={14} weight={tab === k ? 'fill' : 'regular'} />{l}
            </button>
          ))}
        </div>
      </div>
      {tab === 'floor' ? <CombineTesting lg={lg} act={act} onProfile={onProfile} /> : <Boardroom lg={lg} act={act} onProfile={onProfile} />}
      {current && (
        <div className="sticky bottom-3 z-10 mt-2">
          <Notice msg={msg} onClose={() => setMsg(null)} />
          <div className={`${card} flex flex-wrap items-center justify-between gap-3 bg-[#0b1119]/95 px-5 py-4 backdrop-blur-xl`}>
            <p className="max-w-2xl text-[12.5px] leading-relaxed text-white/65">
              Done at the combine? Next is the draft lottery. Starting the offseason takes a year off every contract, retires some veterans and
              draws the lottery. Interviews close when you go.
            </p>
            <Cta icon={CloverIcon} onClick={() => runAction(act, setMsg, (l) => { OFF.markSeen(l, 'combine'); GM.beginOffseason(l); return null; })}>To the draft lottery</Cta>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The draft lottery
// ---------------------------------------------------------------------------

function LotteryShow({ lg, act, done }) {
  const d = lg.fo.draft;
  const reduce = useReducedMotion();
  const pre = d?.lotPool ?? d?.order.slice(0, 16).map((x) => x.o) ?? [];
  const final = d ? d.order.slice(0, pre.length).map((x) => x.o) : [];
  const won = new Map((d?.lottery ?? []).map((l) => [l.ab, l]));
  const [shown, setShown] = useState(done ? final.length : 0);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!auto) return;
    if (shown >= final.length) { setAuto(false); return; }
    const id = setTimeout(() => setShown((s) => s + 1), shown >= final.length - 3 ? 1600 : 700);
    return () => clearTimeout(id);
  }, [auto, shown, final.length]);
  if (!d) return <p className="py-20 text-center text-white/60">The lottery has already been held.</p>;
  // Picks are revealed from the last lottery slot up to the first.
  const isShown = (n) => n >= final.length - shown; // n is the 0-based pick
  const all = shown >= final.length;
  const first = final[0];
  return (
    <div className="relative -mx-4 -mt-4 min-h-[calc(100dvh-64px)] overflow-hidden px-4 pb-10 pt-6 sm:-mx-6 sm:px-6">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,#1d4ed833,transparent),linear-gradient(180deg,#050b18,#03060c)]" />
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-full bg-[repeating-linear-gradient(115deg,transparent_0,transparent_80px,rgba(96,165,250,0.04)_80px,rgba(96,165,250,0.04)_82px)]" />
      <div className="relative mx-auto max-w-6xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.35em] text-blue-200/80"><BroadcastIcon size={14} weight="fill" className="text-rose-400" /> Live</div>
          <h2 className="mt-1 flex items-center gap-3 text-3xl font-black tracking-tight text-white sm:text-5xl"><CloverIcon size={40} weight="fill" className="text-emerald-400" /> {d.y} NHL Draft Lottery</h2>
          <p className="mt-2 text-[13.5px] text-white/60">Two draws. A winner can move up as many as ten spots.</p>
          <AnimatePresence>
            {all && first && (
              <motion.div initial={reduce ? false : { scale: 0.6, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 150, damping: 15 }}
                className="mt-5 flex items-center gap-4 rounded-3xl border border-emerald-400/40 bg-[#04120c]/90 px-6 py-3 text-left shadow-[0_0_80px_-20px_rgba(52,211,153,0.6)]">
                <TeamLogo ab={first} className="h-14 w-14" />
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-300">First overall pick</div>
                  <div className="text-2xl font-black text-white">{first === lg.user ? 'You win the lottery!' : `The ${lg.teams[first].name} win the lottery`}</div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <section className={`${card} p-4`}>
            <div className={`${eyebrow} mb-2`}>Before the draws · odds of #1</div>
            <ol className="flex flex-col">
              {pre.map((ab, k) => (
                <li key={ab} className={`flex items-center gap-2.5 rounded-lg px-2 py-1 text-[12.5px] ${ab === lg.user ? 'bg-blue-500/15 text-white' : 'text-white/75'}`}>
                  <span className="w-5 text-right font-mono text-white/45">{k + 1}</span>
                  <TeamLogo ab={ab} className="h-5 w-5" />
                  <span className="min-w-0 flex-1 truncate">{lg.teams[ab].name}</span>
                  <span className="font-mono text-white/60">{GM.LOTTERY[k] ?? 0}%</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="flex flex-col gap-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {final.map((ab, n) => {
                const vis = isShown(n);
                const w = won.get(ab);
                const up = w && w.to === n + 1;
                return (
                  <div key={n} className={`relative h-14 [perspective:800px] ${n < 2 ? 'sm:col-span-2 h-20' : ''}`}>
                    <motion.div
                      initial={false}
                      animate={{ rotateX: vis ? 0 : 180 }}
                      transition={reduce ? { duration: 0 } : { duration: 0.55, ease: 'easeOut' }}
                      className="absolute inset-0 [transform-style:preserve-3d]"
                    >
                      <div className={`absolute inset-0 flex items-center gap-3 rounded-xl border px-3 [backface-visibility:hidden] ${up ? 'border-emerald-400/60 bg-emerald-400/[0.1]' : ab === lg.user ? 'border-blue-400/50 bg-blue-500/15' : 'border-white/10 bg-white/[0.05]'}`}>
                        <span className={`font-mono font-black text-white ${n < 2 ? 'text-3xl' : 'text-lg'}`}>{n + 1}</span>
                        <TeamLogo ab={ab} className={n < 2 ? 'h-12 w-12' : 'h-8 w-8'} />
                        <span className={`min-w-0 flex-1 truncate font-bold text-white ${n < 2 ? 'text-[18px]' : 'text-[13.5px]'}`}>{lg.teams[ab].name}</span>
                        {up && <span className="shrink-0 rounded-full bg-emerald-400 px-2 py-0.5 text-[10.5px] font-black uppercase text-[#03170e]">{w.from === w.to ? 'Won a draw' : `▲ from #${w.from}`}</span>}
                        {!up && pre.indexOf(ab) !== n && <span className="shrink-0 text-[11px] text-rose-200/80">▼ from #{pre.indexOf(ab) + 1}</span>}
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[linear-gradient(135deg,#0f1e3a,#0a1428)] text-[13px] font-bold uppercase tracking-[0.2em] text-white/40 [backface-visibility:hidden] [transform:rotateX(180deg)]">
                        <CloverIcon size={16} /> Pick {n + 1}
                      </div>
                    </motion.div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {!all && (
                <>
                  <Cta icon={PlayIcon} onClick={() => setAuto(true)} disabled={auto}>{auto ? 'Revealing…' : shown ? 'Keep going' : 'Start the show'}</Cta>
                  <button type="button" className={btn.ghost} onClick={() => { setAuto(false); setShown((s) => s + 1); }}>Reveal next</button>
                  <button type="button" className={btn.ghost} onClick={() => { setAuto(false); setShown(final.length); }}><FastForwardIcon size={14} /> Skip to results</button>
                </>
              )}
              {all && !done && <Cta icon={HockeyIcon} onClick={() => act((l) => OFF.markSeen(l, 'lottery'))}>On to Draft Day</Cta>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Development camp
// ---------------------------------------------------------------------------

function DevCamp({ lg, act, onNext, onProfile, current }) {
  const off = OFF.offState(lg);
  const camp = off.camp;
  const P = lg.players;
  const reduce = useReducedMotion();
  const [running, setRunning] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const t = lg.teams[lg.user];
  const invitees = [...new Set([...t.pros, ...GM.rosterIds(t)])].filter((id) => P[id] && (P[id].age ?? 30) <= (P[id].pos === 'G' ? 23 : 22));
  const start = () => {
    if (reduce) { act((l) => OFF.runCamp(l)); return; }
    setRunning(true);
    timer.current = setTimeout(() => { act((l) => OFF.runCamp(l)); setRunning(false); }, 2000);
  };
  const groups = camp ? ['Stood out', 'Solid', 'Struggled'].map((g) => [g, camp.reports.filter((r) => r.grade === g)]) : [];
  const gradeTone = { 'Stood out': 'text-emerald-300', Solid: 'text-white/80', Struggled: 'text-rose-300' };
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-blue-200/80">{lg.teams[lg.user].name} · summer {lg.season + 1}</div>
        <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">Development camp</h2>
      </div>
      <div className="relative h-[220px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#dfe8ef] sm:h-[280px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/rinkPNG.png" alt="" className="absolute inset-0 h-full w-full object-contain" />
        {invitees.slice(0, 12).map((id, k) => (
          <motion.span key={id} className="absolute grid h-9 w-9 place-items-center" style={{ left: `${10 + ((k * 37) % 78)}%`, top: `${18 + ((k * 23) % 60)}%` }}
            animate={reduce ? undefined : running ? { x: [0, 60, -40, 20, 0], y: [0, -20, 25, -10, 0] } : { y: [0, -3, 0] }}
            transition={{ duration: running ? 1.4 : 2.4, repeat: Infinity, delay: k * 0.12 }}>
            <Headshot src={P[id].head} seed={id} className="h-9 w-9 ring-2" />
          </motion.span>
        ))}
        {!invitees.length && <div className="absolute inset-0 grid place-items-center text-[13px] text-white">No young players to invite this summer.</div>}
      </div>
      {!camp ? (
        <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-5`}>
          <p className="max-w-2xl text-[13.5px] leading-relaxed text-white/70">
            {invitees.length} of your young players ({invitees.map((id) => P[id].n.split(' ').slice(-1)[0]).slice(0, 6).join(', ')}{invitees.length > 6 ? '…' : ''}) report for a week of on-ice work.
            Players with room to grow and a good work ethic can stand out, and your development coaches help. The standouts pick up a point or two.
          </p>
          <Cta icon={PlayIcon} disabled={running || !current} onClick={start}>{running ? 'Camp in session…' : 'Open camp'}</Cta>
        </div>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            {groups.map(([g, rs]) => (
              <section key={g} className={`${card} p-4`}>
                <div className={`${eyebrow} mb-3 ${gradeTone[g]}`}>{g} · {rs.length}</div>
                <ul className="flex flex-col gap-3">
                  {rs.map((r) => (
                    <li key={r.id} className="flex items-start gap-2.5">
                      <Headshot src={P[r.id]?.head} seed={r.id} className="h-9 w-9" />
                      <div className="min-w-0 leading-snug">
                        <button type="button" onClick={() => onProfile(r.id)} className="rounded text-[13px] font-semibold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{P[r.id]?.n}</button>
                        <span className="ml-1.5 text-[11.5px] text-white/50">{posOf(P[r.id])} · {P[r.id]?.age} · {ovrOf(P[r.id])} OVR</span>
                        <p className="text-[12px] text-white/65">{r.note}</p>
                        {Object.keys(r.gain).length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">{Object.entries(r.gain).map(([k, v]) => <span key={k} className="rounded-full bg-emerald-400/15 px-1.5 text-[10.5px] font-semibold text-emerald-200">+{v} {k === 'gk' ? 'Goaltending' : E.ATTR_LABELS[k]}</span>)}</div>
                        )}
                      </div>
                    </li>
                  ))}
                  {!rs.length && <li className="text-[12.5px] text-white/45">Nobody.</li>}
                </ul>
              </section>
            ))}
          </div>
          {current && <div className="flex justify-end"><Cta icon={HandshakeIcon} onClick={onNext}>On to re-signing</Cta></div>}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Free agency frenzy
// ---------------------------------------------------------------------------

function Ticker({ items }) {
  const reduce = useReducedMotion();
  const text = items.length ? items : ['The market is open. Agents are working the phones.'];
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl border border-rose-500/30 bg-[#150608]">
      <span className="flex shrink-0 items-center gap-1.5 bg-rose-600 px-3 text-[11px] font-black uppercase tracking-[0.18em] text-white"><BroadcastIcon size={13} weight="fill" /> Breaking</span>
      <div className="relative min-w-0 flex-1 overflow-hidden py-2">
        <motion.div className="flex w-max gap-10 whitespace-nowrap pl-4 text-[13px] text-white/90"
          animate={reduce ? undefined : { x: ['0%', '-50%'] }} transition={{ duration: Math.max(18, text.length * 7), repeat: Infinity, ease: 'linear' }}>
          {[...text, ...text].map((x, i) => <span key={i}><span className="mr-2 text-rose-400">●</span>{x}</span>)}
        </motion.div>
      </div>
    </div>
  );
}

function FrenzyHeader({ lg, act, onCamp, onProfile }) {
  const day = lg.fo.faDay;
  const done = day > GM.FA_DAYS;
  const P = lg.players;
  const signings = lg.fo.log.filter((l) => l.type === 'sign' && l.when.includes('FA day'));
  const faCount = GM.freeAgents(lg).length;
  const rumours = useMemo(() => OFF.faRumours(lg, 6), [day, faCount]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-rose-300/90">Free agency frenzy</div>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">{done ? 'The market has settled' : `Day ${day} of ${GM.FA_DAYS}`}</h2>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {Array.from({ length: GM.FA_DAYS }, (_, k) => <span key={k} className={`h-1.5 w-10 rounded-full ${k + 1 < day ? 'bg-rose-500' : k + 1 === day ? 'bg-rose-400 animate-pulse motion-reduce:animate-none' : 'bg-white/10'}`} />)}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!done && <button type="button" className={btn.ghost} onClick={() => act((l) => GM.nextFreeAgencyDay(l))}><FastForwardIcon size={14} /> Next day</button>}
          <Cta icon={CalendarCheckIcon} onClick={onCamp}>To training camp</Cta>
        </div>
      </div>
      <Ticker items={signings.slice(0, 8).map((l) => l.text)} />
      <section className={`${card} p-4`}>
        <div className={`${eyebrow} mb-3 flex items-center gap-1.5`}><MegaphoneIcon size={13} weight="fill" className="text-amber-300" /> Rumour mill · top names still available</div>
        {rumours.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {rumours.map(({ id, ab }) => {
              const p = P[id];
              return (
                <li key={id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${ab === lg.user ? 'border-emerald-400/40 bg-emerald-400/[0.07]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
                  <Headshot src={p.head} seed={id} className="h-10 w-10" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <button type="button" onClick={() => onProfile(id)} className="block max-w-full truncate rounded text-left text-[13px] font-semibold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{p.n}</button>
                    <span className="text-[11.5px] text-white/55">{posOf(p)} · {p.age} · <span className="font-mono text-white/80">{ovrOf(p)}</span> OVR · asks <Money v={GM.askingPrice(lg, p, GM.preferredTerm(p), ab ?? lg.user)} /></span>
                  </div>
                  {ab ? (
                    <span className="flex shrink-0 flex-col items-center text-[10px] text-white/50" title={`Said to be leaning toward the ${lg.teams[ab].name}`}>
                      <TeamLogo ab={ab} className="h-7 w-7" />{ab === lg.user ? <span className="font-semibold text-emerald-300">You!</span> : 'leaning'}
                    </span>
                  ) : <span className="shrink-0 text-[10.5px] text-white/45">No front-runner</span>}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-[12.5px] text-white/55">The top of the market has signed.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Training camp
// ---------------------------------------------------------------------------

function TrainingCamp({ lg, act, onBack, onSeasonStart }) {
  const off = OFF.offState(lg);
  const tc = off.tc;
  const P = lg.players;
  const [msg, setMsg] = useState(null);
  const [running, setRunning] = useState(false);
  const reduce = useReducedMotion();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const battles = useMemo(() => (tc ? tc.results : OFF.campBattles(lg)), [lg, tc]);
  const blocker = GM.seasonBlocker(lg);
  const start = () => {
    if (reduce) { act((l) => OFF.runTrainingCamp(l)); return; }
    setRunning(true);
    timer.current = setTimeout(() => { act((l) => OFF.runTrainingCamp(l)); setRunning(false); }, 1800);
  };
  const face = (id, win) => (
    <div className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center ${tc && !win ? 'opacity-45' : ''}`}>
      <Headshot src={P[id]?.head} seed={id} className={`h-14 w-14 ${tc && win ? 'ring-2 ring-emerald-400' : ''}`} />
      <div className="w-full truncate text-[13px] font-semibold text-white">{P[id]?.n}</div>
      <div className="text-[11.5px] text-white/55">{posOf(P[id])} · <span className="font-mono text-white/80">{ovrOf(P[id])}</span></div>
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-blue-200/80">{E.seasonLabelOf(lg.season + 1)} · September</div>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">Training camp</h2>
        </div>
        {!tc && <button type="button" className={btn.ghost} onClick={onBack}>Back to free agency</button>}
      </div>
      <section className={`${card} p-4`}>
        <div className={`${eyebrow} mb-3`}>Position battles</div>
        {battles.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {battles.map((b, k) => (
              <motion.div key={k} animate={running && !reduce ? { x: [0, -3, 3, 0] } : undefined} transition={{ duration: 0.3, repeat: Infinity, delay: k * 0.1 }}
                className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/45">{b.g === 'F' ? 'Last forward spot' : 'Last defence spot'}</div>
                <div className="flex items-center gap-3">
                  {face(b.holder, tc ? b.winner === b.holder : true)}
                  <span className="shrink-0 text-[13px] font-black text-white/40">VS</span>
                  {face(b.challenger, tc ? b.winner === b.challenger : true)}
                </div>
                {tc && <p className={`mt-2 text-center text-[12px] ${b.winner === b.challenger ? 'text-emerald-200' : 'text-white/65'}`}>{b.note}</p>}
              </motion.div>
            ))}
          </div>
        ) : <p className="text-[12.5px] text-white/55">No real battles: your lineup is set, and nobody in the system is close enough to push for a spot.</p>}
      </section>
      {!tc ? (
        <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-5`}>
          <p className="max-w-2xl text-[13.5px] leading-relaxed text-white/70">
            A week of practices and scrimmages settles the battles (work ethic and youth help), then three preseason games. A challenger who
            wins takes the spot in your lineup; either way the winner comes out a little sharper.
          </p>
          <Cta icon={PlayIcon} disabled={running} onClick={start}>{running ? 'Camp under way…' : 'Open training camp'}</Cta>
        </div>
      ) : (
        <section className={`${card} p-4`}>
          <div className={`${eyebrow} mb-3`}>Preseason · nothing counts</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {tc.pre.map((g, k) => {
              const win = g.us > g.them;
              return (
                <div key={k} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
                  <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-black ${win ? 'bg-emerald-400 text-[#03170e]' : 'bg-rose-400 text-[#1f0406]'}`}>{win ? 'W' : 'L'}</span>
                  <span className="text-[12px] text-white/55">{g.home ? 'vs' : '@'}</span>
                  <TeamLogo ab={g.opp} className="h-6 w-6" />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-white">{lg.teams[g.opp].name}</span>
                  <span className="font-mono text-[13px] font-semibold text-white">{g.us}–{g.them}{g.ot ? ` ${g.ot}` : ''}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {blocker && <Notice msg={{ kind: 'error', text: `Before the season: ${blocker}` }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <div className="flex justify-end">
        <Cta icon={StarIcon} disabled={!tc && battles.length > 0} onClick={() => { if (runAction(act, setMsg, (l) => GM.startSeason(l))) onSeasonStart(); }}>
          Start the {E.seasonLabelOf(lg.season + 1)} season
        </Cta>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The mode
// ---------------------------------------------------------------------------

export default function OffseasonHub({ lg, act, onExit, onProfile, onSeasonStart }) {
  const reduce = useReducedMotion();
  const t = lg.teams[lg.user];
  const cur = OFF.currentEvent(lg);
  const [view, setView] = useState(null);
  // A new event starts: show it.
  useEffect(() => { setView(null); }, [cur]);
  const ev = view ?? cur;
  const seen = (k) => OFF.seen(lg, k);
  const mark = (k) => act((l) => OFF.markSeen(l, k));
  const exit = useCallback(() => {
    // Leaving the season-over screen counts as having seen it.
    if (cur === 'announce') act((l) => OFF.markSeen(l, 'announce'));
    onExit();
  }, [cur, act, onExit]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [role="dialog"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exit]);

  let body;
  if (!cur) body = <p className="py-20 text-center text-white/60">The offseason starts once the Cup has been won.</p>;
  else if (ev === 'announce') body = <SeasonOver lg={lg} done={seen('announce')} onNext={() => (seen('announce') ? setView('awards') : mark('announce'))} />;
  else if (ev === 'awards') body = <AwardsNight lg={lg} done={seen('awards')} onNext={() => (seen('awards') ? setView('combine') : mark('awards'))} />;
  else if (ev === 'combine') body = <Combine lg={lg} act={act} onProfile={onProfile} current={cur === 'combine'} />;
  else if (ev === 'lottery') body = <LotteryShow lg={lg} act={act} done={seen('lottery') || cur !== 'lottery'} />;
  else if (ev === 'camp') body = <DevCamp lg={lg} act={act} onProfile={onProfile} current={cur === 'camp'} onNext={() => mark('camp')} />;
  else if (ev === 'resign') body = <Resign lg={lg} act={act} onProfile={onProfile} />;
  else if (ev === 'fa') body = <FreeAgentsView lg={lg} act={act} onProfile={onProfile} header={<FrenzyHeader lg={lg} act={act} onProfile={onProfile} onCamp={() => mark('tc')} />} />;
  else if (ev === 'tc') body = <TrainingCamp lg={lg} act={act} onBack={() => act((l) => { delete OFF.offState(l).seen.tc; return null; })} onSeasonStart={onSeasonStart} />;
  else body = null;

  return (
    <motion.div
      initial={reduce ? false : { scale: 0.99 }}
      animate={{ scale: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#060a0e] text-white"
    >
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/[0.07] bg-[#060a0e]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: t.accent }} />
              <TeamLogo ab={lg.user} className="h-6 w-6" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-[14px] font-bold tracking-tight text-white">{lg.season + 1} Offseason</div>
              <div className="truncate font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/55">{t.name}</div>
            </div>
          </div>
          <nav className="order-3 -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:order-2 lg:mx-0 lg:w-auto lg:flex-1 lg:px-0">
            {cur && <Timeline cur={cur} view={ev} onView={(k) => setView(k === cur ? null : k)} />}
          </nav>
          <button type="button" className={`${btn.ghost} order-2 ml-auto lg:order-3 lg:ml-0`} onClick={exit} title="Back to the franchise (Esc)">
            <SignOutIcon size={14} /> <span className="hidden sm:inline">Exit to franchise</span><span className="sm:hidden">Exit</span>
          </button>
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-4 py-4 sm:px-6 ${STAGED.has(ev) ? '' : 'max-w-[1500px]'}`}>
        {view && view !== cur && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-[12.5px] text-white/65">
            Looking back at {OFF.EVENTS.find((e) => e.key === view)?.label.toLowerCase()}.
            <button type="button" className={btn.small} onClick={() => setView(null)}>Back to {OFF.EVENTS.find((e) => e.key === cur)?.label.toLowerCase()}</button>
          </div>
        )}
        {body}
      </main>
    </motion.div>
  );
}

// The banner every other page shows during the offseason: what's on now, and
// the way in.
export function OffseasonBanner({ lg, onOpen }) {
  const cur = OFF.currentEvent(lg);
  if (!cur) return null;
  const at = OFF.EVENTS.findIndex((e) => e.key === cur);
  const ev = OFF.EVENTS[at];
  const Icon = EVENT_ICON[cur];
  const lines = {
    announce: 'The season is over. See how it ended, then begin the offseason.',
    awards: 'The league hands out its trophies tonight.',
    combine: 'The top prospects are testing and sitting for interviews. Your scouts are in the room.',
    lottery: 'The draft lottery is about to be drawn.',
    draft: 'Draft Day is under way.',
    camp: 'Your young players report for development camp.',
    resign: 'Decide which of your expiring players to keep.',
    fa: `Free agency day ${Math.min(lg.fo.faDay ?? 1, GM.FA_DAYS)}: the market is moving.`,
    tc: 'Training camp opens: position battles and preseason.',
  };
  return (
    <button type="button" onClick={onOpen}
      className="group relative mb-5 flex w-full items-center gap-4 overflow-hidden rounded-2xl border border-blue-500/30 bg-[linear-gradient(110deg,rgba(37,99,235,0.18),rgba(37,99,235,0.04)_60%)] px-5 py-4 text-left outline-none transition hover:border-blue-400/50 focus-visible:ring-2 focus-visible:ring-blue-500/60">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow-[0_6px_24px_-6px_rgba(37,99,235,0.8)]"><Icon size={24} weight="fill" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-bold uppercase tracking-[0.2em] text-blue-200/80">{lg.season + 1} offseason · step {at + 1} of {OFF.EVENTS.length}</span>
        <span className="block text-[18px] font-bold text-white">{ev.label}</span>
        <span className="block truncate text-[13px] text-white/65">{lines[cur]}</span>
        <span className="mt-2 flex gap-1" aria-hidden="true">
          {OFF.EVENTS.map((e, i) => <span key={e.key} className={`h-1 w-6 rounded-full ${i < at ? 'bg-blue-500' : i === at ? 'bg-blue-300' : 'bg-white/10'}`} />)}
        </span>
      </span>
      <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white transition group-hover:bg-blue-500 sm:inline-flex">
        {cur === 'draft' ? 'Return to Draft Day' : 'Open the offseason'} <ArrowRightIcon size={14} weight="bold" />
      </span>
    </button>
  );
}
