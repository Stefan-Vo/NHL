'use client';

// Contract talks with one player: a free agent, or one of the user's own in
// the re-signing window. The left side is the pitch (how much he wants to
// play here and why, his patience, the conversation with his camp); the right
// side builds the offer (term, salary, a live read of how he'll take it). The
// rules live in src/lib/sim/gm.js (negotiateContract and friends).

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { XIcon, StarIcon, CheckCircleIcon, ChatCircleDotsIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import * as GM from '@/lib/sim/gm';
import { btn, eyebrow, Headshot, TeamLogo } from './ui';
import { Money, ovrOf } from './gmUi';

const STEP = 0.025;
const snap = (v) => Math.round(v / STEP) * STEP;

const moodOf = (score) =>
  score >= 70 ? ['Keen to sign here', 'text-emerald-300', 'bg-emerald-400']
    : score >= 50 ? ['Open to it', 'text-blue-200', 'bg-blue-400']
      : score >= 30 ? ['Lukewarm', 'text-amber-200', 'bg-amber-400']
        : ['Not interested', 'text-rose-300', 'bg-rose-400'];

const TONE = {
  emerald: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200',
  amber: 'border-amber-400/40 bg-amber-400/10 text-amber-100',
  rose: 'border-rose-400/40 bg-rose-400/10 text-rose-200',
};

const REPLY_TONE = { accept: 'text-emerald-200', counter: 'text-amber-100', reject: 'text-white/80', insult: 'text-rose-200', closed: 'text-rose-200' };

function Interest({ interest }) {
  const [label, text, bar] = moodOf(interest.score);
  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className={eyebrow}>Interest in your club</div>
          <div className={`text-[15px] font-semibold ${text}`}>{label}</div>
        </div>
        <div className="font-mono text-3xl font-semibold text-white">{interest.score}</div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${interest.score}%` }} />
      </div>
      <ul className="mt-3 flex flex-col gap-1">
        {interest.factors.map((f) => (
          <li key={f.label} className="flex items-baseline justify-between gap-3 text-[12.5px]" title={f.note}>
            <span className="min-w-0 truncate text-white/75">{f.label}</span>
            <span className={`font-mono ${f.v > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{f.v > 0 ? '+' : ''}{f.v}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11.5px] leading-relaxed text-white/50">
        Interest decides how far below his ask he&apos;ll go. Winning, a recent Cup, better facilities (Lounge, Trophy Room, Hall of Fame, Player Residences), a strong head coach and a real role all raise it.
      </p>
    </section>
  );
}

function Patience({ n, closed }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
      <span className="text-[12.5px] text-white/70">{closed ? 'Not taking your calls' : 'Patience'}</span>
      <span className="flex gap-1" aria-label={closed ? 'Talks closed' : `Patience ${n}`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${!closed && i < n ? (n <= 1 ? 'bg-rose-400' : n <= 2 ? 'bg-amber-400' : 'bg-blue-400') : 'bg-white/[0.1]'}`} />
        ))}
      </span>
    </div>
  );
}

function Conversation({ log, name }) {
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log.length]);
  if (!log.length) {
    return <p className="text-[12.5px] text-white/50">No offers yet. {name}&apos;s camp is waiting on your first number.</p>;
  }
  return (
    <ol className="flex max-h-48 flex-col gap-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
      {log.map((m, i) => (
        <li key={i} className="flex flex-col gap-1">
          <span className="self-end rounded-xl rounded-br-sm bg-blue-600/80 px-3 py-1.5 font-mono text-[12px] text-white">{m.you}</span>
          <span className={`self-start rounded-xl rounded-bl-sm bg-white/[0.06] px-3 py-1.5 text-[12.5px] ${REPLY_TONE[m.kind]}`}>
            {m.text}{m.counter ? <span className="ml-1 font-mono text-white"> {m.counter}</span> : null}
          </span>
        </li>
      ))}
      <li ref={end} aria-hidden="true" />
    </ol>
  );
}

export default function NegotiationModal({ lg, act, id, onClose, onProfile }) {
  const reduce = useReducedMotion();
  const p = lg.players[id];
  const st = GM.negotiationState(lg, id);
  const [yrs, setYrs] = useState(() => st.pref);
  const ask = GM.requiredPrice(lg, p, yrs);
  const [cap, setCap] = useState(() => snap(GM.requiredPrice(lg, p, st.pref) * 0.9));
  const [error, setError] = useState(null);
  const [signed, setSigned] = useState(null);
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pr = GM.payroll(lg, lg.user);
  const read = GM.offerRead(lg, id, cap, yrs);
  // The league's maximum salary: 20% of the cap.
  const hi = st.max;
  const lo = st.min;
  const counter = st.counter;
  const kind = st.mode === 'resign' ? (GM.isRfa(p) ? 'RFA' : 'UFA') : 'Free agent';

  const pickTerm = (y) => {
    // Keep the offer at the same share of his ask when the term changes.
    const share = cap / ask;
    setYrs(y);
    setCap(snap(Math.min(GM.requiredPrice(lg, p, y) * share, st.max)));
    setError(null);
  };
  const submit = (c = cap, y = yrs) => {
    setError(null);
    const out = act((l) => GM.negotiateContract(l, id, c, y));
    if (out?.error) setError(out.error);
    else if (out?.signed) setSigned({ cap: c, yrs: y, text: out.text });
    else if (out?.counter) setCap(snap(out.counter.cap));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`Contract talks with ${p.n}`}
        // Slide only, no fade: the dialog must never be left invisible.
        initial={reduce ? false : { y: 14 }}
        animate={{ y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[94dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-white/[0.1] bg-[#10131a] shadow-2xl sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <Headshot src={p.head} seed={p.id} className="h-12 w-12" />
          <div className="min-w-0 flex-1">
            <div className={eyebrow}>Contract talks · {kind}</div>
            <button type="button" onClick={() => onProfile?.(id)} className="truncate rounded text-left text-[17px] font-semibold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">{p.n}</button>
            <div className="font-mono text-[11.5px] text-white/55">
              {p.pos} · {p.age ?? '–'} yrs · OVR {ovrOf(p)}{p.con?.cap ? <> · was <Money v={p.con.cap} /></> : null}
            </div>
          </div>
          {p.lastT && lg.teams[p.lastT] && p.t === 'FA' && <span className="hidden items-center gap-1.5 text-[11.5px] text-white/55 sm:flex">Last: <TeamLogo ab={p.lastT} className="h-5 w-5" /></span>}
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
            <XIcon size={16} weight="bold" />
          </button>
        </header>

        {signed ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <motion.span initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
              <CheckCircleIcon size={56} weight="fill" className="text-emerald-400" />
            </motion.span>
            <h3 className="text-xl font-semibold text-white">{p.n} signs</h3>
            <p className="font-mono text-[14px] text-white/80"><Money v={signed.cap} /> × {signed.yrs} {signed.yrs === 1 ? 'year' : 'years'}</p>
            {signed.text && <p className="text-[13px] text-emerald-200">&ldquo;{signed.text}&rdquo;</p>}
            <p className="max-w-sm text-[12.5px] text-white/55">{st.mode === 'resign' ? 'He stays with the club.' : "He's in your reserves. Set him in your lines."}</p>
            <button type="button" className={`${btn.primary} mt-2`} onClick={onClose}>Done</button>
          </div>
        ) : (
          <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex flex-col gap-5">
              <Interest interest={st.interest} />
              <Patience n={st.patience} closed={st.closed} />
              <section>
                <div className={`${eyebrow} mb-2 flex items-center gap-1.5`}><ChatCircleDotsIcon size={13} /> His camp</div>
                <Conversation log={st.log} name={p.n.split(' ').at(-1)} />
              </section>
            </div>

            <div className="flex flex-col gap-5">
              <section>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className={eyebrow}>Term</span>
                  <span className="text-[11.5px] text-white/55">Wants {st.pref} {st.pref === 1 ? 'year' : 'years'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: st.maxTerm }, (_, i) => i + 1).map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => pickTerm(y)}
                      aria-pressed={yrs === y}
                      className={`relative flex h-10 min-w-[44px] items-center justify-center gap-1 rounded-lg border px-2.5 font-mono text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                        yrs === y ? 'border-blue-500 bg-blue-500/15 text-white' : 'border-white/[0.1] text-white/70 hover:border-white/25'
                      }`}
                    >
                      {y}y
                      {y === st.pref && <StarIcon size={11} weight="fill" className="text-amber-300" aria-label="his preference" />}
                    </button>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={eyebrow}>Your offer, per season</span>
                  <span className="text-[12px] text-white/55">His ask <Money v={ask} className="text-white" /></span>
                </div>
                <div className="mt-2 font-mono text-4xl font-semibold text-white"><Money v={cap} /></div>
                <input
                  type="range"
                  min={lo}
                  max={hi}
                  step={STEP}
                  value={cap}
                  onChange={(e) => { setCap(snap(Number(e.target.value))); setError(null); }}
                  aria-label="Salary per season"
                  className="mt-3 w-full accent-blue-500"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[[0.85, '−15%'], [0.9, '−10%'], [0.95, '−5%'], [1, 'Match ask']].map(([k, l]) => (
                    <button key={l} type="button" className={btn.small} onClick={() => { setCap(snap(ask * k)); setError(null); }}>{l}</button>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <span className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${TONE[read.tone]}`}>{read.label}</span>
                  <span className="text-[12px] text-white/60">
                    Cap space after <Money v={pr.space - cap} className={pr.space - cap < 0 ? 'text-rose-300' : 'text-white'} />
                  </span>
                </div>
                <p className="mt-2 text-[11.5px] text-white/45">{GM.fmtMoney(cap * yrs)} total. The read is an estimate; he may be a little firmer or softer than it shows.</p>
              </section>

              {counter && !st.closed && (
                <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] px-4 py-3">
                  <ArrowCounterClockwiseIcon size={18} className="text-amber-300" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] text-amber-100">His counter</div>
                    <div className="font-mono text-[15px] font-semibold text-white"><Money v={counter.cap} /> × {counter.yrs} {counter.yrs === 1 ? 'year' : 'years'}</div>
                  </div>
                  <button type="button" className={btn.primary} onClick={() => submit(counter.cap, counter.yrs)}>Accept counter</button>
                </section>
              )}

              {error && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/[0.07] px-3 py-2 text-[12.5px] text-rose-100">{error}</p>}

              <button
                type="button"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 text-[14px] font-semibold text-white outline-none transition-colors hover:bg-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={st.closed}
                onClick={() => submit()}
              >
                Make offer: <Money v={cap} /> × {yrs}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
