'use client';

// Draft Day: the draft as a live event, in a full-screen mode of its own (no
// franchise sidebar or site navigation; its own views, Trade Center modal and
// exit). A pick clock runs for each AI club
// (30 seconds in round one, 20 after, at the chosen speed), every pick gets an
// announcement card, and a ticker, live feed and big board of prospect cards
// update as it goes. The user can pause, speed up, make the current pick
// now, or sim straight to their next turn, so it never has to drag.
//
// The picking itself is gm.js (aiPickOne, userPick): team needs, hidden
// risers and red flags, and the odd club falling for a player make it
// unpredictable. This component only decides when to call it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { StarIcon, PlayIcon, PauseIcon, FastForwardIcon, SkipForwardIcon, ArrowsLeftRightIcon, MagnifyingGlassIcon, XIcon, SignOutIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { REGIONS, regionOf, knownRange, seenOvr } from '@/lib/sim/staff';
import { expectedCeiling, draftValue, currentTier, potentialTier, likelihoodTier } from '@/lib/sim/potential';
import { btn, surface, eyebrow, Segmented, TeamLogo, Headshot, posOf } from './ui';
import { Notice, TIER_COLOR, ovrOf } from './gmUi';
import TradeView, { emptyDeal } from './TradeView';

// Clock speed: how many clock seconds pass per real second, and how long an
// announcement stays up. Turbo skips the cards; the ticker and feed still move.
const SPEEDS = {
  live: { label: '30s clock', rate: 1, show: 3400 },
  fast: { label: 'Fast', rate: 6, show: 1600 },
  turbo: { label: 'Turbo', rate: 40, show: 0 },
};
const clockFor = (slot) => (slot.r === 1 ? 30 : 20);
const R = Math.random;
// A prospect as the user's scouts see him: their potential and likelihood
// read (gm.js makeDraft, staff.js scoutRead) instead of the consensus.
const scouted = (p) => (p.sv ? { ...p, pot: p.sv.pot, lik: p.sv.lik } : p);

const GROUPS = [['all', 'All'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const inGroup = (p, g) => g === 'all' || (g === 'G' ? p.pos === 'G' : g === 'D' ? p.pos === 'D' : p.pos !== 'G' && p.pos !== 'D');

const KIND_TAG = {
  steal: ['Steal', 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'],
  fell: ['Slide', 'border-sky-400/40 bg-sky-400/10 text-sky-200'],
  bigReach: ['Big reach', 'border-rose-400/40 bg-rose-400/10 text-rose-200'],
  reach: ['Reach', 'border-amber-400/40 bg-amber-400/10 text-amber-200'],
  need: ['Need', 'border-white/15 bg-white/[0.05] text-white/75'],
};
function KindTag({ kind }) {
  const t = KIND_TAG[kind];
  if (!t) return null;
  return <span className={`inline-flex rounded-md border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${t[1]}`}>{t[0]}</span>;
}

// ---------------------------------------------------------------------------
// Draft-day trades (trade up / trade down)
// ---------------------------------------------------------------------------

function dealSide(lg, side) {
  return [
    ...side.picks.map((id) => { const pk = lg.fo.picks.find((x) => x.id === id); return pk ? GM.livePickLabel(lg, pk) : id; }),
    ...side.players.map((id) => lg.players[id]?.n ?? id),
  ].join(', ');
}

// Remounted after every pick (key), because asks and offers go stale once
// the board changes.
function DraftTrades({ lg, act, setMsg, onOpenTrade }) {
  const live = GM.livePicks(lg);
  const mine = live.filter((x) => x.pk.ow === lg.user);
  const cutoff = mine[0]?.slot.n ?? Infinity;
  const theirs = live.filter((x) => x.pk.ow !== lg.user && x.slot.n < cutoff).slice(0, 48);
  const [upId, setUpId] = useState(theirs[0]?.pk.id ?? '');
  const [ask, setAsk] = useState(undefined);
  const [downId, setDownId] = useState(mine[0]?.pk.id ?? '');
  const [offers, setOffers] = useState(null);

  const accept = (deal) => {
    const err = act((l) => {
      const r = GM.evaluateTrade(l, deal);
      if (!r.ok) return r.reason;
      GM.executeTrade(l, deal);
      return null;
    });
    if (err) setMsg({ kind: 'error', text: err });
    else {
      setMsg({ kind: 'ok', text: `Trade done with the ${lg.teams[deal.b].name}: you gave ${dealSide(lg, deal.give)} for ${dealSide(lg, deal.get)}.` });
      setAsk(undefined);
      setOffers(null);
    }
  };
  const select = 'min-w-0 flex-1 rounded-lg border border-white/10 bg-[#171a21] px-2.5 py-1.5 text-[13px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-white">Trade up</h3>
          <p className="text-[12px] text-white/60">Pick a slot ahead of yours and see what its owner wants.</p>
        </div>
        {!theirs.length && <p className="text-[12.5px] text-white/60">Nothing ahead of your next pick to trade up to.</p>}
        {theirs.length > 0 && (
          <div className="flex gap-2">
            <select aria-label="Pick to trade for" value={upId} onChange={(e) => { setUpId(e.target.value); setAsk(undefined); }} className={select}>
              {theirs.map((x) => <option key={x.pk.id} value={x.pk.id}>#{x.slot.n} · {lg.teams[x.pk.ow].name}</option>)}
            </select>
            <button type="button" className={btn.ghost} disabled={!upId} onClick={() => setAsk(GM.tradeUpAsk(lg, upId))}>What would it take?</button>
          </div>
        )}
        {ask === null && <p className="text-[12.5px] text-rose-200">Nothing you have gets that pick. Try a later one.</p>}
        {ask && (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
            <p className="text-[12.5px] text-white/80">
              The {lg.teams[ask.b].name} want <span className="text-white">{dealSide(lg, ask.give)}</span> for <span className="text-white">{dealSide(lg, ask.get)}</span>.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" className={btn.primary} onClick={() => accept(ask)}>Make the trade</button>
              <button type="button" className={btn.ghost} onClick={() => onOpenTrade(ask)}>Adjust in Trades</button>
            </div>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-white">Trade down</h3>
          <p className="text-[12px] text-white/60">Shop one of your picks. Each club offers the most it would pay in picks.</p>
        </div>
        {mine.length ? (
          <div className="flex gap-2">
            <select aria-label="Your pick to shop" value={downId} onChange={(e) => { setDownId(e.target.value); setOffers(null); }} className={select}>
              {mine.map((x) => <option key={x.pk.id} value={x.pk.id}>#{x.slot.n} overall</option>)}
            </select>
            <button type="button" className={btn.ghost} onClick={() => setOffers(GM.draftOffers(lg, downId))}>Get offers</button>
          </div>
        ) : (
          <p className="text-[12.5px] text-white/60">You have no picks left in this draft.</p>
        )}
        {offers && !offers.length && <p className="text-[12.5px] text-white/60">No club wants to move up to that pick right now.</p>}
        {offers && offers.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {offers.map((o) => (
              <li key={o.b} className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-2 text-[12.5px]">
                <TeamLogo ab={o.b} className="h-6 w-6" />
                <span className="min-w-0 flex-1 text-white/85">{dealSide(lg, o.get)}</span>
                <button type="button" className={btn.small} onClick={() => accept(o)}>Accept</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Announcement: the reveal card for the pick just made
// ---------------------------------------------------------------------------

function Announcement({ lg, slot, onClose, reduce }) {
  const p = lg.players[slot.pid];
  if (!p) return null;
  const accent = lg.teams[slot.ow]?.accent ?? '#3b82f6';
  const v = scouted(p);
  const cur = currentTier(seenOvr(p, ovrOf(p)).as), pot = potentialTier(v), lik = likelihoodTier(v.lik);
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className="fixed left-1/2 top-24 z-50 w-[min(520px,92vw)] -translate-x-1/2"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss announcement"
        className="block w-full overflow-hidden rounded-2xl border border-white/[0.12] bg-[#10131a]/95 text-left shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] outline-none backdrop-blur focus-visible:ring-2 focus-visible:ring-blue-500/60"
      >
        <div className="h-1" style={{ backgroundColor: accent }} />
        <div className="flex items-center gap-2 px-5 pt-4 font-mono text-[12px] font-semibold uppercase tracking-[0.16em] text-white/70">
          Pick #{slot.n} <span className="text-white/35">—</span> {GM.clubPlace(lg, slot.ow)}
          <span className="ml-auto"><KindTag kind={slot.meta?.kind} /></span>
        </div>
        <div className="flex items-center gap-4 px-5 pb-4 pt-3">
          <motion.div initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.12, type: 'spring', stiffness: 300, damping: 20 }}>
            <Headshot src={p.head} seed={p.id} className="h-16 w-16" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xl font-semibold text-white">
              {p.n} <span className="text-white/55">— {p.pos}</span>
            </div>
            <div className="mt-0.5 text-[13px]">
              <span className={TIER_COLOR[cur]}>{cur}</span>
              <span className="text-white/45"> → </span>
              <span className={`font-semibold ${TIER_COLOR[pot]}`}>{pot}</span>
              <span className="text-white/60"> potential</span>
            </div>
            <div className="text-[12.5px] text-white/65">Likelihood: {lik}</div>
          </div>
          <TeamLogo ab={slot.ow} className="h-12 w-12" />
        </div>
        {slot.meta?.quote && (
          <div className="border-t border-white/[0.07] px-5 py-3 text-[13px] italic text-white/80">&ldquo;{slot.meta.quote}&rdquo;</div>
        )}
      </button>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Hero: who's on the clock, the pick clock, the controls
// ---------------------------------------------------------------------------

function ClockRing({ left, total, children }) {
  const r = 34, c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, left / total));
  const urgent = left <= 5;
  return (
    <div className="relative grid h-[84px] w-[84px] shrink-0 place-items-center">
      <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <circle
          cx="40" cy="40" r={r} fill="none" strokeWidth="4" strokeLinecap="round"
          stroke={urgent ? '#fb7185' : '#3b82f6'}
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 120ms linear' }}
        />
      </svg>
      {children}
    </div>
  );
}

function Hero({ lg, slot, clock, running, speed, setSpeed, onStart, onPause, onPickNow, onSimToMe, onSimRound, onAuto, onFinish }) {
  const d = lg.fo.draft;
  const mine = slot?.ow === lg.user;
  const accent = slot ? lg.teams[slot.ow]?.accent ?? '#3b82f6' : '#3b82f6';
  const lean = slot && !mine ? GM.draftLean(lg, slot.ow) : null;
  const myNeed = GM.draftLean(lg, lg.user);
  const myNext = d.order.filter((s, i) => i >= d.i && s.ow === lg.user).map((s) => s.n);
  const intro = !d.started && d.i === 0;

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-white/[0.08] p-5 sm:p-6"
      style={{ background: `radial-gradient(120% 140% at 0% 0%, ${accent}40 0%, transparent 55%), linear-gradient(180deg, #121622 0%, #0d1016 100%)` }}
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="min-w-0">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-blue-200/90">{d.y} NHL Draft · Draft Day</div>
          {slot ? (
            <div className="mt-3 flex items-center gap-4">
              <ClockRing left={mine || intro ? clock.total : clock.left} total={clock.total}>
                <TeamLogo ab={slot.ow} className="h-12 w-12" />
              </ClockRing>
              <div className="min-w-0">
                <div className="font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-white/70">
                  Round {slot.r} · Pick {slot.n}{slot.o !== slot.ow ? ` · via ${slot.o}` : ''}
                </div>
                <div className="truncate text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {intro ? `${GM.clubPlace(lg, slot.ow)} pick first` : mine ? "You're on the clock" : `${GM.clubPlace(lg, slot.ow)} on the clock`}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-white/70">
                  {!mine && !intro && <span className="font-mono tabular-nums text-white">0:{String(Math.max(0, Math.ceil(clock.left))).padStart(2, '0')}</span>}
                  {lean && <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[11.5px] text-white/85">{lean.text}</span>}
                  {mine && <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-2 py-0.5 text-[11.5px] text-blue-100">Your biggest need: {myNeed.key ? myNeed.text.replace('Looking for: ', '') : 'none, take the best player'}</span>}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3 text-2xl font-bold text-white sm:text-3xl">All {d.order.length} picks are in.</div>
          )}
        </div>

        <div className="ml-auto flex flex-col items-start gap-3 sm:items-end">
          {slot ? (
            <>
              <div className="flex flex-wrap gap-2">
                {intro ? (
                  <button type="button" className={btn.primary} onClick={onStart}><PlayIcon size={14} weight="fill" /> Start the draft</button>
                ) : running ? (
                  <button type="button" className={btn.ghost} onClick={onPause}><PauseIcon size={14} weight="fill" /> Pause</button>
                ) : (
                  <button type="button" className={btn.primary} onClick={onStart}><PlayIcon size={14} weight="fill" /> Resume</button>
                )}
                {!mine && <button type="button" className={btn.ghost} onClick={onPickNow}><SkipForwardIcon size={14} weight="fill" /> Pick now</button>}
                {!mine && myNext.length > 0 && <button type="button" className={btn.ghost} onClick={onSimToMe}><FastForwardIcon size={14} weight="fill" /> Sim to my pick</button>}
                {!mine && <button type="button" className={btn.ghost} onClick={onSimRound}>Sim round</button>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented label="Draft speed" value={speed} onChange={setSpeed} options={Object.entries(SPEEDS).map(([k, v]) => [k, v.label])} />
                <button type="button" className={btn.small} onClick={onAuto}>Auto-draft rest</button>
              </div>
            </>
          ) : (
            <button type="button" className={btn.primary} onClick={onFinish}>Continue to re-signing</button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-white/[0.07] pt-3 text-[12px] text-white/65">
        {d.lottery.length > 0 && <span>Lottery: {d.lottery.map((w, i) => `${GM.clubPlace(lg, w.ab)} won pick ${i + 1}${w.from !== w.to ? ` (from ${w.from})` : ''}`).join(' · ')}</span>}
        <span>Your picks: {myNext.length ? myNext.map((n) => `#${n}`).join(', ') : 'none left'}</span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Ticker: just picked, and up next
// ---------------------------------------------------------------------------

function Ticker({ lg, reduce }) {
  const d = lg.fo.draft;
  const P = lg.players;
  const done = d.order.slice(Math.max(0, d.i - 14), d.i).reverse();
  const next = d.order.slice(d.i + 1, d.i + 7);
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" aria-label="Draft ticker">
      <div className="min-w-0 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
        <div className={`${eyebrow} mb-2 px-1`}>Just picked</div>
        <ol className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <AnimatePresence initial={false}>
            {done.map((s) => (
              <motion.li
                key={s.n}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex shrink-0 items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] py-1.5 pl-2 pr-3"
              >
                <span className="font-mono text-[11px] text-white/55">#{s.n}</span>
                <TeamLogo ab={s.ow} className="h-5 w-5" />
                <span className="whitespace-nowrap text-[12.5px] text-white">{P[s.pid]?.n ?? '–'}</span>
                <span className="text-[11px] text-white/55">{P[s.pid]?.pos}</span>
                {(s.meta?.kind === 'steal' || s.meta?.kind === 'bigReach') && <KindTag kind={s.meta.kind} />}
              </motion.li>
            ))}
          </AnimatePresence>
          {!done.length && <li className="px-1 text-[12.5px] text-white/55">The first pick is coming up.</li>}
        </ol>
      </div>
      <div className="min-w-0 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
        <div className={`${eyebrow} mb-2 px-1`}>Up next</div>
        <ol className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {next.map((s) => (
            <li
              key={s.n}
              title={GM.draftLean(lg, s.ow).text}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl border py-1.5 pl-2 pr-2.5 ${s.ow === lg.user ? 'border-blue-400/50 bg-blue-500/15' : 'border-white/[0.07] bg-white/[0.03]'}`}
            >
              <span className="font-mono text-[11px] text-white/60">#{s.n}</span>
              <TeamLogo ab={s.ow} className="h-5 w-5" />
              <span className="text-[11px] text-white/70">{s.ow === lg.user ? 'You' : s.ow}</span>
            </li>
          ))}
          {!next.length && <li className="px-1 text-[12.5px] text-white/55">Last pick.</li>}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Big board: prospect cards
// ---------------------------------------------------------------------------

// His two best attributes as your staff knows them: ranges until he's known.
function topAttributes(p) {
  const show = (v, salt) => { const r = knownRange(p, v, salt); return r ? [r[0] + r[1], `${r[0]}–${r[1]}`] : [v * 2, v]; };
  if (!p.at) return p.pos === 'G' ? [['Goaltending', show(ovrOf(p), 'ovr')[1]]] : [];
  return E.ATTR_KEYS.filter((k) => k !== 'fo' || p.pos === 'C')
    .map((k) => [E.ATTR_LABELS[k], ...show(p.at[k], k)])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([label, , text]) => [label, text]);
}

function ProspectCard({ lg, p, rank, mine: myRank, taken, watched, canDraft, onDraft, onWatch, onProfile, reduce }) {
  const v = scouted(p);
  const cur = currentTier(seenOvr(p, ovrOf(p)).as), pot = potentialTier(v), lik = likelihoodTier(v.lik);
  return (
    <motion.article
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
      transition={{ duration: 0.22 }}
      className={`relative flex flex-col gap-3 rounded-2xl border p-4 transition-colors ${
        taken ? 'border-white/[0.05] bg-white/[0.01] opacity-55' : watched ? 'border-amber-300/40 bg-amber-300/[0.04]' : 'border-white/[0.08] bg-white/[0.03] hover:border-white/[0.16]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="relative">
          <Headshot src={p.head} seed={p.id} className="h-14 w-14" />
          <span className="absolute -bottom-1 -left-1 rounded-md bg-[#0d1016] px-1 font-mono text-[11px] font-bold text-white ring-1 ring-white/15">#{rank}</span>
        </div>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onProfile(p.id)} className="block max-w-full truncate rounded text-left text-[15px] font-semibold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
            {p.n}
          </button>
          <div className="text-[12px] text-white/60">{posOf(p)} · {p.age}{myRank && myRank !== rank ? ` · your #${myRank}` : ''}</div>
          {p.sv?.gem && !taken && <span className="mt-1 inline-flex rounded-md border border-emerald-300/40 bg-emerald-300/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-emerald-200">Scout&apos;s gem</span>}
          {GM.traitsKnown(p).flag && p.tr?.flag && !taken && <span className="ml-1 mt-1 inline-flex rounded-md border border-rose-400/40 bg-rose-400/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-rose-200" title="Off-ice concerns found in interviews or by your scouts">Red flag</span>}
          {p.sv?.raw && !taken && (
            <span
              className="ml-1 mt-1 inline-flex rounded-md border border-amber-300/40 bg-amber-300/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-200"
              title="Your scouts see Elite upside behind a modest consensus, with long odds. Strong development staff, facilities and scouting give him a better chance to break through."
            >
              Boom or bust
            </span>
          )}
          {p.club && <div className="truncate text-[11.5px] text-white/50" title={p.club}>{p.club}</div>}
          {/* Whose read this is: a scout covering the region, or the director alone. */}
          {!taken && p.sv && (
            <div className={`truncate text-[11px] ${p.sv.by ? 'text-emerald-200/80' : 'text-white/40'}`}>
              {p.sv.by ? `Scouted by ${lg.staff?.people[p.sv.by]?.n ?? 'your scout'} (${REGIONS[regionOf(p)]})` : `No scout in ${REGIONS[regionOf(p)]}: a rougher read`}
            </div>
          )}
        </div>
        {!taken && (
          <button
            type="button"
            onClick={() => onWatch(p.id)}
            aria-pressed={watched}
            aria-label={watched ? `Remove ${p.n} from your list` : `Add ${p.n} to your list`}
            className="grid h-8 w-8 place-items-center rounded-full text-white/50 outline-none transition-colors hover:bg-white/[0.06] hover:text-amber-200 focus-visible:ring-2 focus-visible:ring-blue-500/60"
          >
            <StarIcon size={17} weight={watched ? 'fill' : 'regular'} className={watched ? 'text-amber-300' : ''} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-white/[0.04] px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.08em] text-white/55">Now</div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[18px] font-bold text-white">{seenOvr(p, ovrOf(p)).text}</span>
            <span className={`truncate text-[11.5px] ${TIER_COLOR[cur]}`}>{cur}</span>
          </div>
        </div>
        <div className="rounded-xl bg-white/[0.04] px-2.5 py-2">
          <div className="text-[10px] uppercase tracking-[0.08em] text-white/55">Potential</div>
          <div className={`truncate text-[14px] font-semibold ${TIER_COLOR[pot]}`}>{pot}</div>
          <div className="truncate text-[11px] text-white/60">{lik}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-white/65">
        {topAttributes(p).map(([k, v]) => <span key={k}>{k} <span className="font-mono text-white">{v}</span></span>)}
      </div>

      {taken ? (
        <div className="mt-auto flex items-center gap-2 border-t border-white/[0.06] pt-2.5 text-[12px] text-white/70">
          <TeamLogo ab={taken.ow} className="h-5 w-5" /> Taken #{taken.n} by {GM.clubPlace(lg, taken.ow)}
        </div>
      ) : canDraft ? (
        <button type="button" className={`${btn.primary} mt-auto w-full`} onClick={() => onDraft(p.id)}>Draft {p.n.split(' ').pop()}</button>
      ) : null}
    </motion.article>
  );
}

function Board({ lg, mine, onDraft, onProfile, act, reduce }) {
  const d = lg.fo.draft;
  const P = lg.players;
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const [onlyList, setOnlyList] = useState(false);
  const [showTaken, setShowTaken] = useState(false);
  const [limit, setLimit] = useState(24);
  const [boardBy, setBoardBy] = useState('consensus');
  // The user's own board: every prospect by their scouts' read.
  const myRank = Object.fromEntries([...d.pool].sort((a, b) => draftValue(scouted(P[b])) - draftValue(scouted(P[a]))).map((id, i) => [id, i + 1]));
  const watch = d.watch ?? [];
  const takenBy = Object.fromEntries(d.order.filter((s) => s.pid).map((s) => [s.pid, s]));
  const ids = [...d.pool, ...(showTaken ? d.order.filter((s) => s.pid && P[s.pid]).map((s) => s.pid) : [])];
  const q = query.trim().toLowerCase();
  const list = ids
    .map((id) => P[id])
    .filter((p) => p && inGroup(p, group) && (!onlyList || watch.includes(p.id)) && (!q || p.n.toLowerCase().includes(q)))
    .sort((a, b) => (boardBy === 'mine' ? (myRank[a.id] ?? 999) - (myRank[b.id] ?? 999) : (d.rank?.[a.id] ?? 999) - (d.rank?.[b.id] ?? 999)));
  const onWatch = (id) => act((l) => GM.toggleWatch(l, id));
  const toggle = 'rounded-full border px-3 py-1.5 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60';

  return (
    <section className={surface} aria-label="Big board">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-[16px] font-semibold text-white">Big board <span className="text-[12.5px] font-normal text-white/55">· {d.pool.length} available</span></h2>
        <label className="relative">
          <span className="sr-only">Search prospects</span>
          <MagnifyingGlassIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/45" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-36 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-7 pr-3 text-[12.5px] text-white placeholder:text-white/40 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
          />
        </label>
        <Segmented label="Board" value={boardBy} onChange={setBoardBy} options={[['consensus', 'Consensus'], ['mine', 'Your scouts']]} />
        <Segmented label="Position" value={group} onChange={setGroup} options={GROUPS} />
        <button type="button" aria-pressed={onlyList} onClick={() => setOnlyList(!onlyList)} className={`${toggle} ${onlyList ? 'border-amber-300/50 bg-amber-300/10 text-amber-100' : 'border-white/10 text-white/65'}`}>
          My list ({watch.filter((id) => d.pool.includes(id)).length})
        </button>
        <button type="button" aria-pressed={showTaken} onClick={() => setShowTaken(!showTaken)} className={`${toggle} ${showTaken ? 'border-white/30 bg-white/[0.08] text-white' : 'border-white/10 text-white/65'}`}>
          Show taken
        </button>
      </header>
      <p className="-mt-1 mb-4 text-[12px] text-white/55">
        Potential and likelihood on each card are your scouts&apos; read, which is only as good as your director of scouting. The #
        badge is the consensus board; switch to Your scouts to rank by your own read. Star players to build a list; you&apos;ll get a
        heads-up when one is taken.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        <AnimatePresence initial={false} mode="popLayout">
          {list.slice(0, limit).map((p) => (
            <ProspectCard
              key={p.id}
              lg={lg}
              p={p}
              rank={d.rank?.[p.id] ?? '–'}
              mine={myRank[p.id]}
              taken={takenBy[p.id]}
              watched={watch.includes(p.id)}
              canDraft={mine && !takenBy[p.id]}
              onDraft={onDraft}
              onWatch={onWatch}
              onProfile={onProfile}
              reduce={reduce}
            />
          ))}
        </AnimatePresence>
      </div>
      {!list.length && <p className="py-6 text-center text-[13px] text-white/55">{onlyList ? 'Nobody on your list is left. Star prospects to add them.' : 'No prospects match.'}</p>}
      {list.length > limit && (
        <div className="mt-4 text-center">
          <button type="button" className={btn.ghost} onClick={() => setLimit(limit + 24)}>Show more ({list.length - limit} left)</button>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Live feed
// ---------------------------------------------------------------------------

function Feed({ lg, onProfile }) {
  const d = lg.fo.draft;
  const P = lg.players;
  const items = (d.feed ?? []).slice(-60).reverse();
  return (
    <section className={`${surface} flex max-h-[760px] flex-col`} aria-label="Live draft feed">
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-white">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400/70 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-400" />
        </span>
        Live feed
      </h2>
      <ol className="-mr-2 flex flex-col gap-2 overflow-y-auto pr-2">
        {items.map((f, i) => {
          if (f.type === 'trade') {
            return (
              <li key={`t${i}`} className="rounded-xl border border-blue-400/25 bg-blue-500/[0.06] px-3 py-2 text-[12.5px] text-blue-50">
                <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-300">Trade</span>
                {f.text}
              </li>
            );
          }
          const s = d.order.find((x) => x.n === f.n);
          const p = s && P[s.pid];
          if (!p) return null;
          return (
            <li key={`p${f.n}`} className={`rounded-xl px-3 py-2 ${s.ow === lg.user ? 'bg-blue-500/10 ring-1 ring-inset ring-blue-400/30' : 'bg-white/[0.03]'}`}>
              <div className="flex items-center gap-2">
                <span className="w-8 font-mono text-[11px] text-white/55">#{s.n}</span>
                <TeamLogo ab={s.ow} className="h-5 w-5" />
                <button type="button" onClick={() => onProfile(p.id)} className="min-w-0 flex-1 truncate rounded text-left text-[13px] font-medium text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
                  {p.n}
                </button>
                <span className="text-[11px] text-white/55">{p.pos}</span>
                <KindTag kind={s.meta?.kind} />
              </div>
              {s.meta?.quote && s.meta.kind !== 'bpa' && s.meta.kind !== 'user' && <p className="mt-1 pl-10 text-[11.5px] italic text-white/60">{s.meta.quote}</p>}
            </li>
          );
        })}
        {!items.length && <li className="text-[12.5px] text-white/55">Picks and trades will appear here as they happen.</li>}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Draft order: every pick, round by round
// ---------------------------------------------------------------------------

function DraftOrder({ lg, onProfile }) {
  const d = lg.fo.draft;
  const P = lg.players;
  const [round, setRound] = useState(GM.onTheClock(lg)?.r ?? 1);
  const rows = d.order.filter((s) => s.r === round);
  return (
    <section className={surface} aria-label="Draft order">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-white">Draft order</h2>
        <Segmented label="Round" value={round} onChange={setRound} options={Array.from({ length: GM.DRAFT_ROUNDS }, (_, i) => [i + 1, `Round ${i + 1}`])} />
      </header>
      <ol className="grid gap-1.5 md:grid-cols-2">
        {rows.map((s) => {
          const p = s.pid && P[s.pid];
          const now = d.order[d.i]?.n === s.n;
          return (
            <li
              key={s.n}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 ${now ? 'bg-blue-500/15 ring-1 ring-inset ring-blue-400/50' : s.ow === lg.user ? 'bg-blue-500/[0.06]' : 'bg-white/[0.03]'}`}
            >
              <span className="w-9 font-mono text-[12px] text-white/60">#{s.n}</span>
              <TeamLogo ab={s.ow} className="h-7 w-7" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-white">
                  {GM.clubPlace(lg, s.ow)}{s.ow === lg.user ? ' (you)' : ''}
                  {s.o !== s.ow && <span className="text-white/50"> · via {s.o}</span>}
                </span>
                {p ? (
                  <button type="button" onClick={() => onProfile(p.id)} className="block max-w-full truncate rounded text-left text-[12px] text-white/75 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
                    {p.n} · {p.pos} · {potentialTier(p)} potential
                  </button>
                ) : (
                  <span className="block truncate text-[12px] text-white/50">{now ? 'On the clock' : GM.draftLean(lg, s.ow).text}</span>
                )}
              </span>
              {s.meta && <KindTag kind={s.meta.kind} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------------
// My club: picks, needs and the prospects already in the system
// ---------------------------------------------------------------------------

function MyClub({ lg, onProfile }) {
  const d = lg.fo.draft;
  const P = lg.players;
  const t = lg.teams[lg.user];
  const picks = d.order.filter((s) => s.ow === lg.user);
  const needs = GM.teamNeeds(lg, lg.user);
  const system = t.pros.filter((id) => P[id] && !picks.some((s) => s.pid === id)).sort((a, b) => expectedCeiling(P[b]) - expectedCeiling(P[a])).slice(0, 12);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className={surface}>
        <h2 className="mb-3 text-[16px] font-semibold text-white">Your picks</h2>
        {picks.length ? (
          <ul className="flex flex-col gap-2">
            {picks.map((s) => {
              const p = s.pid && P[s.pid];
              return (
                <li key={s.n} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
                  <span className="w-10 font-mono text-[13px] font-semibold text-white">#{s.n}</span>
                  {p ? (
                    <>
                      <Headshot src={p.head} seed={p.id} className="h-9 w-9" />
                      <button type="button" onClick={() => onProfile(p.id)} className="min-w-0 flex-1 truncate rounded text-left text-[13.5px] font-medium text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
                        {p.n} <span className="text-white/55">· {p.pos}</span>
                      </button>
                      <span className={`text-[12px] font-semibold ${TIER_COLOR[potentialTier(p)]}`}>{potentialTier(p)}</span>
                    </>
                  ) : (
                    <span className="flex-1 text-[13px] text-white/60">Round {s.r}{s.o !== s.ow ? ` · from ${s.o}` : ''} · still to come</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[13px] text-white/60">You have no picks in this draft. Open the Trade Center to get back in.</p>
        )}
      </section>
      <section className={surface}>
        <h2 className="mb-3 text-[16px] font-semibold text-white">Organisational needs</h2>
        <ul className="flex flex-col gap-3">
          {needs.map((n) => (
            <li key={n.key}>
              <div className="flex justify-between text-[12.5px]">
                <span className="text-white/80">{n.label}</span>
                <span className="text-white/60">{n.need >= 0.5 ? 'Big need' : n.need >= 0.25 ? 'Some need' : 'Set'}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={`h-full rounded-full ${n.need >= 0.5 ? 'bg-rose-400' : n.need >= 0.25 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.max(4, n.need * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11.5px] text-white/55">Counts NHL regulars now and prospects by how likely they are to become one.</p>
        {system.length > 0 && (
          <>
            <h3 className="mb-2 mt-5 text-[13px] font-semibold text-white">Already in your system</h3>
            <ul className="flex flex-col gap-1.5">
              {system.map((id) => (
                <li key={id} className="flex items-center gap-2 text-[12.5px]">
                  <Headshot src={P[id].head} seed={id} className="h-6 w-6" />
                  <button type="button" onClick={() => onProfile(id)} className="min-w-0 flex-1 truncate rounded text-left text-white/85 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60">
                    {P[id].n} <span className="text-white/50">· {P[id].pos} · {P[id].age}</span>
                  </button>
                  {potentialTier(P[id]) && <span className={`text-[11.5px] ${TIER_COLOR[potentialTier(P[id])]}`}>{potentialTier(P[id])}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trade Center: the draft's trade modal. Quick trade up/down, or build any
// deal. The pick clock is paused while it's open.
// ---------------------------------------------------------------------------

function TradeCenter({ lg, act, onClose, onProfile }) {
  const [tab, setTab] = useState('quick');
  const [msg, setMsg] = useState(null);
  const [deal, setDeal] = useState(() => emptyDeal());
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const adjust = (d) => { setDeal({ b: d.b, give: d.give, get: d.get }); setTab('build'); setMsg(null); };
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-[#05070b]/80 p-3 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Trade Center"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl rounded-2xl border border-white/[0.1] bg-[#10131a] shadow-2xl"
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <ArrowsLeftRightIcon size={20} className="text-blue-400" />
          <h2 className="text-[17px] font-semibold text-white">Trade Center</h2>
          <span className="text-[12px] text-white/55">The draft clock is paused while you deal.</span>
          <div className="ml-auto flex items-center gap-2">
            <Segmented label="Trade type" value={tab} onChange={setTab} options={[['quick', 'Trade up / down'], ['build', 'Build a trade']]} />
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close Trade Center" className="grid h-8 w-8 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
              <XIcon size={16} weight="bold" />
            </button>
          </div>
        </header>
        <div className="flex flex-col gap-4 p-5">
          <Notice msg={msg} onClose={() => setMsg(null)} />
          {tab === 'quick' ? (
            <DraftTrades key={lg.fo.draft.i} lg={lg} act={act} setMsg={setMsg} onOpenTrade={adjust} />
          ) : (
            <TradeView lg={lg} act={act} deal={deal} setDeal={setDeal} onProfile={onProfile} />
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Draft Day: a full-screen mode of its own
// ---------------------------------------------------------------------------

const VIEWS = [['floor', 'Draft floor'], ['order', 'Draft order'], ['team', 'My club']];

export default function DraftDay({ lg, act, onProfile, onExit, onDone }) {
  const reduce = useReducedMotion();
  const d = lg.fo.draft;
  const slot = GM.onTheClock(lg);
  const mine = slot?.ow === lg.user;
  const [view, setView] = useState('floor');
  const [speed, setSpeed] = useState('live');
  const [running, setRunning] = useState(false);
  const [announce, setAnnounce] = useState(null); // slot number on the card
  const [tradesOpen, setTradesOpen] = useState(false);
  const [msg, setMsg] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [, setTick] = useState(0);
  const clock = useRef({ n: null, left: 30, total: 30, pickAt: 10 });
  const seenFeed = useRef(d.feed?.length ?? 0);
  const annTimer = useRef(null);

  // A fresh clock whenever a new pick comes up. The AI club answers somewhere
  // between a few seconds in and near the buzzer.
  if (slot && clock.current.n !== slot.n) {
    const total = clockFor(slot);
    clock.current = { n: slot.n, total, left: total, pickAt: total * (0.05 + R() * 0.65) };
  }

  // The mode owns the screen: the page behind it doesn't scroll.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const toast = (text) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const reveal = (n) => {
    clearTimeout(annTimer.current);
    const ms = SPEEDS[speed].show;
    if (!ms) { setAnnounce(null); return; }
    setAnnounce(n);
    annTimer.current = setTimeout(() => setAnnounce(null), ms);
  };
  useEffect(() => () => clearTimeout(annTimer.current), []);

  const aiPick = () => {
    const s = act((l) => GM.aiPickOne(l));
    if (s) reveal(s.n);
  };

  // The pick clock. Paused while an announcement is up, while the Trade
  // Center is open, while the user is on the clock, and whenever they pause.
  useEffect(() => {
    if (!running || !slot || mine || announce != null || tradesOpen) return undefined;
    const rate = SPEEDS[speed].rate;
    const id = setInterval(() => {
      const c = clock.current;
      c.left -= 0.1 * rate;
      if (c.left <= c.pickAt) {
        clearInterval(id);
        aiPick();
      } else setTick((t) => t + 1);
    }, 100);
    return () => clearInterval(id);
    // aiPick is recreated each render; the effect restarts on every pick anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, slot?.n, mine, announce, speed, tradesOpen]);

  // Notifications: a starred prospect taken by someone else, and the user
  // coming on the clock.
  const feedLen = d.feed?.length ?? 0;
  useEffect(() => {
    const fresh = (d.feed ?? []).slice(seenFeed.current);
    seenFeed.current = feedLen;
    for (const f of fresh) {
      if (f.type !== 'pick') continue;
      const s = d.order.find((x) => x.n === f.n);
      if (s && s.ow !== lg.user && d.watch?.includes(s.pid)) toast(`Your target ${lg.players[s.pid]?.n} went #${s.n} to ${GM.clubPlace(lg, s.ow)}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedLen]);
  const wasMine = useRef(mine);
  useEffect(() => {
    if (mine && !wasMine.current && d.started) toast(`You're on the clock with pick #${slot.n}.`);
    wasMine.current = mine;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, slot?.n]);

  const start = () => { act((l) => { l.fo.draft.started = true; }); setRunning(true); };
  const simToMe = () => { setAnnounce(null); act((l) => GM.advanceDraft(l)); setRunning(true); };
  const simRound = () => {
    setAnnounce(null);
    act((l) => {
      l.fo.draft.started = true;
      const r = GM.onTheClock(l)?.r;
      for (let s = GM.onTheClock(l); s && s.r === r && s.ow !== l.user; s = GM.onTheClock(l)) GM.aiPickOne(l);
    });
    setRunning(true);
  };
  const auto = () => { setAnnounce(null); act((l) => GM.autoDraftRest(l)); };
  const draft = (pid) => {
    const n = slot?.n;
    const err = act((l) => GM.userPick(l, pid));
    if (err) setMsg({ kind: 'error', text: err });
    else { setMsg(null); reveal(n); setRunning(true); }
  };
  const finish = () => { act((l) => GM.finishDraft(l)); onDone(); };
  const closeTrades = useCallback(() => setTradesOpen(false), []);
  const annSlot = announce != null ? d.order.find((s) => s.n === announce) : null;
  const t = lg.teams[lg.user];

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-[#080a0f] text-white">
      {/* Draft Day's own top bar: its views, the user's club, and the way out. */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#080a0f]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600 font-mono text-[11px] font-bold tracking-tight">{String(d.y).slice(2)}</span>
            <div className="leading-tight">
              <div className="text-[14px] font-bold tracking-tight text-white">NHL Draft {d.y}</div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/55">
                {slot ? `Round ${slot.r} · Pick ${slot.n} of ${d.order.length}` : 'Complete'}
              </div>
            </div>
          </div>
          <nav aria-label="Draft Day views" className="flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5">
            {VIEWS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-current={view === k ? 'page' : undefined}
                onClick={() => setView(k)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${view === k ? 'bg-white/[0.12] text-white' : 'text-white/60 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden items-center gap-2 text-[12.5px] text-white/70 sm:flex">
              <TeamLogo ab={lg.user} className="h-6 w-6" /> {t.name}
            </span>
            <button type="button" className={btn.primary} disabled={!slot} onClick={() => setTradesOpen(true)}>
              <ArrowsLeftRightIcon size={14} /> Trade Center
            </button>
            <button type="button" className={btn.ghost} onClick={onExit}>
              <SignOutIcon size={14} /> Exit to franchise
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-5 sm:px-6">
        <Hero
          lg={lg}
          slot={slot}
          clock={clock.current}
          running={running}
          speed={speed}
          setSpeed={setSpeed}
          onStart={start}
          onPause={() => setRunning(false)}
          onPickNow={aiPick}
          onSimToMe={simToMe}
          onSimRound={simRound}
          onAuto={auto}
          onFinish={finish}
        />

        <AnimatePresence>
          {mine && (
            <motion.div
              initial={reduce ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl border border-blue-400/40 bg-blue-500/[0.12] px-4 py-3 text-[13.5px] text-blue-50"
            >
              <span className="font-semibold">You&apos;re on the clock.</span> Pick from the board, open the Trade Center to move the pick, or let auto-draft choose. There&apos;s no time limit on your picks.
            </motion.div>
          )}
        </AnimatePresence>

        <Notice msg={msg} onClose={() => setMsg(null)} />

        <Ticker lg={lg} reduce={reduce} />

        {view === 'floor' && (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Board lg={lg} mine={mine} onDraft={draft} onProfile={onProfile} act={act} reduce={reduce} />
            <div className="xl:sticky xl:top-[76px]">
              <Feed lg={lg} onProfile={onProfile} />
            </div>
          </div>
        )}
        {view === 'order' && <DraftOrder lg={lg} onProfile={onProfile} />}
        {view === 'team' && <MyClub lg={lg} onProfile={onProfile} />}
      </main>

      <AnimatePresence>
        {annSlot && <Announcement key={annSlot.n} lg={lg} slot={annSlot} reduce={reduce} onClose={() => { clearTimeout(annTimer.current); setAnnounce(null); }} />}
      </AnimatePresence>

      {tradesOpen && <TradeCenter lg={lg} act={act} onClose={closeTrades} onProfile={onProfile} />}

      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[65] flex w-[min(440px,92vw)] -translate-x-1/2 flex-col gap-2">
        <AnimatePresence>
          {toasts.map((x) => (
            <motion.div
              key={x.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="status"
              className="rounded-xl border border-amber-300/30 bg-[#1b1a14]/95 px-4 py-2.5 text-[13px] text-amber-50 shadow-lg backdrop-blur"
            >
              {x.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
