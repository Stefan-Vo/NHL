'use client';

// Trade Deadline Day (midseason.js): a live day from 8:00 AM to the 3:00 PM
// cutoff. The clock runs in 15-minute blocks; AI clubs make deals, insiders
// float rumours, and other GMs call with offers, all in one feed. The desk
// beside it shows where the user's club stands. The clock only runs while
// this page is open, so a trip to the trade builder pauses the day.

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { BellIcon, ChatCircleDotsIcon, PhoneIcon, LightningIcon, ArrowsLeftRightIcon, PlayIcon, PauseIcon, FastForwardIcon, SkipForwardIcon, CheckCircleIcon } from '@phosphor-icons/react';
import * as GM from '@/lib/sim/gm';
import * as MID from '@/lib/sim/midseason';
import { dayDate, fmtDate } from '@/lib/sim/calendar';
import { btn, surface, eyebrow, Segmented, TeamLogo } from './ui';
import { Notice, runAction, CapBar } from './gmUi';

const SPEEDS = { slow: ['Slow', 2600], normal: ['Normal', 1300], fast: ['Fast', 450] };
const NEED = { F: 'Top-six forward', D: 'Top-four defenceman', G: 'Starting goalie' };
const MODE = { contend: 'Contending', middle: 'In the mix', rebuild: 'Rebuilding' };

function ClockFace({ tick, closed }) {
  const r = 46, c = 2 * Math.PI * r;
  const frac = Math.min(1, tick / MID.TICKS);
  const late = !closed && tick >= MID.TICKS - 4;
  return (
    <div className="relative grid h-[112px] w-[112px] shrink-0 place-items-center">
      <svg viewBox="0 0 104 104" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="52" cy="52" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="5" />
        <circle
          cx="52" cy="52" r={r} fill="none" strokeWidth="5" strokeLinecap="round"
          stroke={closed ? '#64748b' : late ? '#fb7185' : '#3b82f6'}
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 300ms ease-out' }}
        />
      </svg>
      <div className="text-center">
        <div className="font-mono text-[19px] font-bold tabular-nums leading-none text-white">{MID.clockLabel(tick).replace(/ (AM|PM)/, '')}</div>
        <div className="mt-1 text-[10.5px] font-semibold text-white/50">{MID.clockLabel(tick).slice(-2)} ET</div>
      </div>
    </div>
  );
}

function Hero({ lg, dl, running, speed, setSpeed, onStart, onPause, onFinalHour, onSimAll, onDone }) {
  const date = fmtDate(dayDate(lg, lg.fo.deadline), { weekday: 'long', month: 'long', day: 'numeric' });
  const trades = dl.feed.filter((x) => x.k === 'trade');
  const mine = trades.filter((x) => x.mine).length;
  const accent = lg.teams[lg.user].accent ?? '#3b82f6';
  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-white/[0.08] p-5 sm:p-6"
      style={{ background: `radial-gradient(120% 140% at 0% 0%, ${accent}38 0%, transparent 55%), linear-gradient(180deg, #121622 0%, #0d1016 100%)` }}
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="flex min-w-0 items-center gap-5">
          <ClockFace tick={dl.tick} closed={dl.closed} />
          <div className="min-w-0">
            <p className="text-[12.5px] text-white/55">{date}</p>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {dl.closed ? 'The deadline has passed' : !dl.started ? 'Trade Deadline Day' : `${MID.timeLeft(dl.tick)} to the deadline`}
            </h1>
            <p className="mt-1 max-w-[52ch] text-[13px] leading-relaxed text-white/65">
              {dl.closed
                ? `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'} on the day${mine ? `, ${mine} of them yours` : ''}. Rosters are set for the stretch run.`
                : !dl.started
                  ? 'Every deal must be in by 3:00 PM. Offers can arrive at any time, and the clock pauses while you work in the trade builder.'
                  : `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'} so far${mine ? `, ${mine} yours` : ''}.`}
            </p>
          </div>
        </div>
        <div className="ml-auto flex flex-col items-start gap-3 sm:items-end">
          {dl.closed ? (
            <button type="button" className={btn.primary} onClick={onDone}><CheckCircleIcon size={15} weight="fill" /> Back to the season</button>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {running
                  ? <button type="button" className={btn.ghost} onClick={onPause}><PauseIcon size={14} weight="fill" /> Pause</button>
                  : <button type="button" className={btn.primary} onClick={onStart}><PlayIcon size={14} weight="fill" /> {dl.started ? 'Resume' : 'Open the phones'}</button>}
                {dl.tick < MID.TICKS - 4 && <button type="button" className={btn.ghost} onClick={onFinalHour}><FastForwardIcon size={14} weight="fill" /> To the final hour</button>}
                <button type="button" className={btn.ghost} onClick={onSimAll}><SkipForwardIcon size={14} weight="fill" /> Sim to 3:00 PM</button>
              </div>
              <Segmented label="Clock speed" value={speed} onChange={setSpeed} options={Object.entries(SPEEDS).map(([k, [l]]) => [k, l])} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// A side of a trade: who arrives, best first.
function Assets({ list }) {
  return (
    <span className="text-[12.5px] text-white/85">
      {list.length ? list.map((x, i) => (
        <span key={`${x.n}-${i}`}>
          {i > 0 && ', '}
          {x.n}{x.ovr != null && <span className="font-mono text-white/50"> {x.ovr}</span>}
        </span>
      )) : 'future considerations'}
    </span>
  );
}

function FeedItem({ lg, item, act, setMsg, onOpenTrade }) {
  const time = <span className="w-[62px] shrink-0 pt-0.5 font-mono text-[11.5px] tabular-nums text-white/45">{MID.clockLabel(item.t)}</span>;
  if (item.k === 'trade') {
    return (
      <div className={`flex gap-3 rounded-xl px-3 py-3 ${item.mine ? 'bg-blue-500/[0.1] ring-1 ring-inset ring-blue-400/40' : item.big ? 'bg-amber-300/[0.06]' : 'bg-white/[0.03]'}`}>
        {time}
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold">
            <ArrowsLeftRightIcon size={13} className={item.big ? 'text-amber-300' : 'text-white/55'} />
            <span className={item.big ? 'text-amber-200' : 'text-white/60'}>{item.mine ? 'Your trade' : item.big ? 'Blockbuster' : 'Trade'}</span>
          </div>
          {[[item.a, item.toA], [item.b, item.toB]].map(([ab, list]) => (
            <div key={ab} className="flex items-start gap-2 py-0.5">
              <TeamLogo ab={ab} className="h-5 w-5" />
              <span className="min-w-0"><span className="text-[12.5px] font-medium text-white">{lg.teams[ab]?.name ?? ab}</span> <span className="text-[12px] text-white/45">get</span> <Assets list={list} /></span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (item.k === 'offer') {
    const o = (lg.fo.offers ?? []).find((x) => x.id === item.offerId);
    const P = lg.players;
    const names = (side) => [...side.players.map((id) => (P[id] ? `${P[id].n} (${P[id].ovr ?? ''})` : id)), ...side.picks.map((id) => { const pk = lg.fo.picks.find((x) => x.id === id); return pk ? GM.pickLabel(lg, pk) : id; })].join(', ');
    return (
      <div className={`flex gap-3 rounded-xl px-3 py-3 ${o ? 'bg-amber-300/[0.08] ring-1 ring-inset ring-amber-300/35' : 'bg-white/[0.03]'}`}>
        {time}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12.5px] text-white">
            <PhoneIcon size={14} weight="fill" className="text-amber-300" />
            <TeamLogo ab={item.from} className="h-5 w-5" />
            <span>{item.text}</span>
          </div>
          {o ? (
            <>
              <p className="mt-1.5 text-[12.5px] text-white/75">They want {names(o.get)} and offer {names(o.give)}.</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" className={btn.small} onClick={() => runAction(act, setMsg, (l) => GM.acceptOffer(l, o.id), `Deal done with the ${lg.teams[o.from].name}.`)}>Accept</button>
                <button type="button" className={btn.small} onClick={() => onOpenTrade({ b: o.from, give: o.get, get: o.give })}>Counter in builder</button>
                <button type="button" className={btn.small} onClick={() => act((l) => GM.declineOffer(l, o.id))}>Decline</button>
              </div>
            </>
          ) : (
            <p className="mt-1 text-[12px] text-white/45">Answered.</p>
          )}
        </div>
      </div>
    );
  }
  const Icon = item.k === 'bell' ? BellIcon : ChatCircleDotsIcon;
  return (
    <div className="flex gap-3 px-3 py-2.5">
      {time}
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <Icon size={15} weight={item.k === 'bell' ? 'fill' : 'regular'} className={`mt-0.5 shrink-0 ${item.k === 'bell' ? 'text-blue-300' : 'text-white/45'}`} />
        {item.teams?.[0] && <TeamLogo ab={item.teams[0]} className="h-5 w-5" />}
        <p className={`text-[12.5px] leading-relaxed ${item.k === 'bell' ? 'font-medium text-white' : 'text-white/75'}`}>
          {item.k === 'rumour' && <span className="mr-1.5 text-[11px] font-semibold text-white/45">Insider</span>}
          {item.text}
        </p>
      </div>
    </div>
  );
}

function Feed({ lg, dl, act, setMsg, onOpenTrade, filter, setFilter }) {
  const reduce = useReducedMotion();
  const items = dl.feed.filter((x) => filter === 'all' || (filter === 'trades' ? x.k === 'trade' : x.k === 'rumour'));
  return (
    <section className={`${surface} flex min-w-0 flex-col gap-3`} aria-label="Deadline feed">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-white">Around the league</h2>
        <Segmented label="Show" value={filter} onChange={setFilter} options={[['all', 'Everything'], ['trades', 'Trades'], ['rumours', 'Rumours']]} />
      </div>
      {items.length ? (
        <ol className="flex flex-col gap-1.5" aria-live="polite">
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <motion.li
                key={item.id}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              >
                <FeedItem lg={lg} item={item} act={act} setMsg={setMsg} onOpenTrade={onOpenTrade} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      ) : (
        <p className="py-10 text-center text-[13px] text-white/50">{dl.started ? 'Nothing here yet.' : 'Open the phones to start the day.'}</p>
      )}
    </section>
  );
}

function Desk({ lg, onTrades }) {
  const s = MID.deskSummary(lg);
  const offers = (lg.fo.offers ?? []).filter((o) => o.phase === 'regular').length;
  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
      <section className={`${surface} flex flex-col gap-3`}>
        <div className="flex items-center gap-3">
          <TeamLogo ab={lg.user} className="h-9 w-9" />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-white">Your desk</h2>
            <p className="text-[12px] text-white/55">{MODE[s.mode]}, {E_ord(s.place)} in the {s.conf}</p>
          </div>
        </div>
        <p className="text-[12.5px] leading-relaxed text-white/75">{s.advice}</p>
        <dl className="grid grid-cols-2 gap-3 text-[12px]">
          <div><dt className="text-white/45">Biggest need</dt><dd className="font-medium text-white">{NEED[s.need.g]}</dd></div>
          <div><dt className="text-white/45">Offers waiting</dt><dd className="font-medium text-white">{offers}</dd></div>
        </dl>
        <CapBar pr={s.pay} compact />
        <button type="button" className={btn.primary} onClick={onTrades}><ArrowsLeftRightIcon size={14} /> Open the trade builder</button>
      </section>
      <section className={surface}>
        <h2 className="text-[13px] font-semibold text-white">The playoff race</h2>
        <ol className="mt-2 flex flex-col">
          {s.race.map((r) => (
            <li key={r.ab} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] ${r.ab === lg.user ? 'bg-blue-500/[0.12]' : ''} ${r.place === 9 ? 'mt-1.5 border-t border-dashed border-white/15 pt-2.5' : ''}`}>
              <span className="w-5 text-right font-mono tabular-nums text-white/45">{r.place}</span>
              <TeamLogo ab={r.ab} className="h-5 w-5" />
              <span className="min-w-0 flex-1 truncate text-white/85">{lg.teams[r.ab].name}</span>
              <span className="font-mono tabular-nums text-white">{r.pts}</span>
              <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white/40">{r.gp} GP</span>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
const E_ord = (n) => ['1st', '2nd', '3rd'][n - 1] || `${n}th`;

export default function DeadlineDay({ lg, act, onOpenTrade, onTrades, onDone }) {
  const [msg, setMsg] = useState(null);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState('normal');
  const [filter, setFilter] = useState('all');
  // Read only: the state is created when the day starts (startDeadline).
  const today = MID.deadlinePending(lg) || MID.deadlineOver(lg);
  const dl = lg.fo.dl?.y === lg.season ? lg.fo.dl : { tick: 0, feed: [], started: false, closed: false };
  const offersSeen = useRef(new Set((lg.fo.offers ?? []).map((o) => o.id)));

  // The clock. One tick per interval while running; a new offer for the
  // user pauses it so it can't scroll past unanswered.
  useEffect(() => {
    if (!running || dl.closed) return undefined;
    const id = setInterval(() => {
      act((l) => MID.deadlineTick(l));
    }, SPEEDS[speed][1]);
    return () => clearInterval(id);
  }, [running, speed, dl.closed, act]);
  useEffect(() => {
    const fresh = (lg.fo.offers ?? []).filter((o) => !offersSeen.current.has(o.id));
    if (fresh.length && running) {
      setRunning(false);
      setMsg({ kind: 'ok', text: `${lg.teams[fresh[0].from].name} are on the line with an offer. The clock is paused.` });
    }
    for (const o of lg.fo.offers ?? []) offersSeen.current.add(o.id);
  });
  useEffect(() => { if (dl.closed) setRunning(false); }, [dl.closed]);

  if (!today) {
    return <p className="py-16 text-center text-[13px] text-white/55">There is no trade deadline today.</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <Hero
        lg={lg}
        dl={dl}
        running={running}
        speed={speed}
        setSpeed={setSpeed}
        onStart={() => { act((l) => MID.startDeadline(l)); setRunning(true); }}
        onPause={() => setRunning(false)}
        onFinalHour={() => { setRunning(false); act((l) => MID.simToFinalHour(l)); }}
        onSimAll={() => { setRunning(false); act((l) => MID.simDeadline(l)); }}
        onDone={onDone}
      />
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Feed lg={lg} dl={dl} act={act} setMsg={setMsg} onOpenTrade={onOpenTrade} filter={filter} setFilter={setFilter} />
        <Desk lg={lg} onTrades={onTrades} />
      </div>
      {!dl.closed && <p className="text-[11.5px] text-white/40">The clock pauses whenever you leave this page. Deals you make in the trade builder show up here.</p>}
    </div>
  );
}

// A strip shown on other pages while the day is live.
export function DeadlineBanner({ lg, onOpen }) {
  const dl = lg.fo.dl?.y === lg.season ? lg.fo.dl : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/[0.08] px-4 py-3 text-left outline-none transition-colors hover:bg-rose-500/[0.12] focus-visible:ring-2 focus-visible:ring-blue-500/60"
    >
      <LightningIcon size={18} weight="fill" className="shrink-0 text-rose-300" />
      <span className="min-w-0 flex-1 text-[13px] text-white">
        <span className="font-semibold">Trade Deadline Day</span>
        <span className="text-white/65">{dl?.started ? `, ${MID.clockLabel(dl.tick)} ET, ${MID.timeLeft(dl.tick)} to go. The clock is paused.` : '. The season waits until 3:00 PM.'}</span>
      </span>
      <span className={`${eyebrow} shrink-0 text-rose-200`}>Back to the day</span>
    </button>
  );
}
