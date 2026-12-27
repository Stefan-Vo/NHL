'use client';

// Trades: a two-sided trade builder. Each side is a column of asset cards
// (players with a salary-retention slider, and draft picks) with its own cap
// summary; "Add asset" opens a picker. Every asset shows its estimated trade
// value as the other club's GM sees it (gm.js assetValue). The negotiation bar
// (how he's leaning, propose, his replies and counters) sits above the
// builder, under the other GM (tendencies, relationship, patience); the talks
// so far are below it. Offers other GMs send the user sit at the top. The
// rules (values, GM tendencies, retention, caps) live in src/lib/sim/gm.js.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowsLeftRightIcon, XIcon, UserCircleIcon, EnvelopeSimpleIcon, PlusIcon, MedalIcon, MagnifyingGlassIcon,
} from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { btn, surface, eyebrow, Segmented, TeamLogo, avatarFor, posOf } from './ui';
import { Notice, ovrOf, runAction, TIER_COLOR } from './gmUi';
import { potentialTier, isDeveloping } from '@/lib/sim/potential';
import { shade } from './iso';
import { fmtDate } from '@/lib/sim/calendar';

export const emptyDeal = (b = null) => ({ b, give: { players: [], picks: [] }, get: { players: [], picks: [] }, retain: {} });
const MODE = { rebuild: 'Rebuilding', contend: 'Contending', middle: 'In the mix' };
const money = GM.fmtMoney;
const accentOf = (lg, ab) => lg.teams[ab]?.accent ?? '#3b82f6';

// Estimated trade value: a bar (full = the most valuable asset in the
// league) plus a tier word. A negative-value contract shows an empty bar.
function ValueTag({ v, className = '' }) {
  const tier = GM.valueTier(v);
  const fill = GM.valueFill(v);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`} title={`Estimated trade value: ${tier}, as their GM sees it`}>
      <span role="meter" aria-label="Estimated trade value" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill * 100)} aria-valuetext={tier} className="h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.1]">
        <span className="block h-full rounded-full bg-blue-500" style={{ width: `${fill * 100}%` }} />
      </span>
      <span className={`w-[52px] text-[10.5px] ${tier === 'Negative' ? 'text-rose-300' : 'text-white/60'}`}>{tier}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Asset cards
// ---------------------------------------------------------------------------

function Portrait({ p }) {
  const [failed, setFailed] = useState(false);
  if (p.head && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={p.head} alt="" onError={() => setFailed(true)} className="absolute inset-x-0 bottom-0 mx-auto h-[92%] w-auto object-contain object-bottom" />;
  }
  const [img] = avatarFor(p.id);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={img} alt="" className="absolute bottom-2 left-1/2 aspect-square h-[70%] w-auto -translate-x-1/2 rounded-full object-cover object-[50%_30%]" />
  );
}

function PlayerCard({ lg, p, owner, pct, value, onRetain, onRemove, onProfile, open }) {
  const accent = accentOf(lg, owner);
  const signed = p.con && p.con.yrs > 0;
  const status = GM.contractStatus(p) || 'Signed';
  const kept = signed ? p.con.cap * (pct / 100) : 0;
  const mine = owner === lg.user;
  const tier = isDeveloping(p) ? potentialTier(p) : null;
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#141821] shadow-[0_10px_30px_-18px_rgba(0,0,0,0.8)]">
      <div className="relative h-40" style={{ background: `linear-gradient(165deg, ${accent} 0%, ${shade(accent, -0.55)} 100%)` }}>
        <TeamLogo ab={owner} className="absolute -right-4 top-6 h-28 w-28 opacity-[0.12]" />
        <Portrait p={p} />
        <span className="absolute left-2.5 top-2.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-bold text-white">{p.pos}</span>
        <span className="absolute right-9 top-2.5 rounded-md bg-black/55 px-1.5 py-0.5 font-mono text-[12px] font-bold text-white">{ovrOf(p)}</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${p.n} from the trade`}
          className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-white/80 outline-none hover:bg-black/75 hover:text-white focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <XIcon size={12} weight="bold" />
        </button>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 pb-2 pt-8">
          <button type="button" onClick={() => onProfile(p.id)} className="block max-w-full truncate rounded text-left text-[14px] font-bold text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-400">
            {p.n}
          </button>
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-white/85">
            <span className="font-mono">{signed ? money(p.con.cap) : p.con ? 'Expiring' : 'Unsigned'}</span>
            <span>{signed ? `${status} · ${p.con.yrs} yr${p.con.yrs === 1 ? '' : 's'}` : status}</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11.5px] text-white/60">
          <span>{posOf(p)} · {E.handLabel(p)} · {p.age ?? '–'}</span>
          {tier && <span className={TIER_COLOR[tier]}>{tier} potential</span>}
        </div>
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-white/60">Est. value</span>
          <ValueTag v={value} />
        </div>
        {signed ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] text-white/70">Salary retained</span>
              <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${pct ? 'bg-amber-300 text-[#1a1406]' : 'bg-white/[0.08] text-white/70'}`}>{pct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max={GM.MAX_RETAIN}
              step="5"
              value={pct}
              disabled={!open}
              onChange={(e) => onRetain(Number(e.target.value))}
              aria-label={`Salary retained on ${p.n}`}
              className="h-1.5 w-full cursor-pointer accent-amber-300 disabled:cursor-not-allowed"
            />
            <p className="min-h-[15px] text-[11px] text-white/55">
              {pct ? `${mine ? 'You keep' : `${GM.clubPlace(lg, owner)} keeps`} paying ${money(kept)} a year` : mine ? 'Retain salary to make him easier to move' : 'Ask them to keep some of his salary'}
            </p>
          </>
        ) : (
          <p className="text-[11px] text-white/50">No contract to retain</p>
        )}
      </div>
    </article>
  );
}

function PickCard({ lg, pk, value, onRemove }) {
  const colour = pk.r === 1 ? accentOf(lg, pk.o) : pk.r === 2 ? '#a16207' : '#334155';
  const current = pk.y === lg.season + 1;
  return (
    <article className="relative flex min-h-[172px] flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border border-white/[0.1] px-3 py-4 text-center" style={{ background: `linear-gradient(165deg, ${colour} 0%, ${shade(colour, -0.55)} 100%)` }}>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove pick from the trade"
        className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-black/45 text-white/80 outline-none hover:bg-black/70 hover:text-white focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <XIcon size={12} weight="bold" />
      </button>
      <span className="grid h-14 w-14 place-items-center rounded-full bg-black/25">
        <MedalIcon size={30} weight="duotone" className="text-white" />
      </span>
      <div className="text-[20px] font-bold leading-none text-white">{pk.y}</div>
      <div className="text-[13px] font-semibold text-white/90">Round {pk.r}</div>
      <div className="flex items-center gap-1 text-[11.5px] text-white/75">
        <TeamLogo ab={pk.o} className="h-4 w-4" /> {pk.o}{current ? ` · proj. #${GM.projectedSlot(lg, pk)} in round` : ' · future'}
      </div>
      <div className="mt-1 flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 text-[11.5px]"><span className="text-white/60">Est. value</span><ValueTag v={value} /></div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Add-asset picker
// ---------------------------------------------------------------------------

function AssetPicker({ lg, ab, partner, deal, side, onAdd, onClose, onProfile }) {
  const [tab, setTab] = useState('roster');
  const [sort, setSort] = useState('ovr');
  const [q, setQ] = useState('');
  const t = lg.teams[ab];
  const P = lg.players;
  const inputRef = useRef(null);
  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const taken = new Set([...deal[side].players, ...deal[side].picks]);
  const query = q.trim().toLowerCase();
  // Valued by the partner's GM: what he'd get (your side) or give up (his).
  const incoming = side === 'give';
  const val = {};
  const valueOf = (kind, id) => (val[id] ??= GM.assetValue(lg, partner, kind, id, incoming));
  const players = (tab === 'roster' ? GM.rosterIds(t) : t.pros)
    .filter((id) => !taken.has(id) && (!query || P[id].n.toLowerCase().includes(query)))
    .sort((a, b) => (sort === 'value' ? valueOf('players', b) - valueOf('players', a) : 0) || ovrOf(P[b]) - ovrOf(P[a]) || P[a].n.localeCompare(P[b].n));
  const picks = GM.picksOf(lg, ab).filter((pk) => !taken.has(pk.id));
  return (
    <div className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-[#05070b]/75 p-3 backdrop-blur-sm sm:p-8" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Add assets from ${t.name}`} onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-2xl border border-white/[0.1] bg-[#10131a] shadow-2xl">
        <header className="flex flex-wrap items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <TeamLogo ab={ab} className="h-8 w-8" />
          <h2 className="text-[16px] font-semibold text-white">Add from {t.name}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-8 w-8 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
            <XIcon size={16} weight="bold" />
          </button>
        </header>
        <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
          <Segmented label="Asset type" value={tab} onChange={setTab} options={[['roster', `NHL roster (${GM.rosterIds(t).length})`], ['minors', `Minors (${t.pros.length})`], ['picks', `Picks (${GM.picksOf(lg, ab).length})`]]} />
          {tab !== 'picks' && <Segmented label="Sort by" value={sort} onChange={setSort} options={[['ovr', 'OVR'], ['value', 'Value']]} />}
          {tab !== 'picks' && (
            <label className="relative ml-auto">
              <span className="sr-only">Search players</span>
              <MagnifyingGlassIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/45" />
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="w-40 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-7 pr-3 text-[12.5px] text-white placeholder:text-white/40 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60" />
            </label>
          )}
        </div>
        <p className="px-5 pt-2 text-[11.5px] text-white/50">
          Est. value is how {GM.gmOf(lg, partner)?.n ?? `the ${lg.teams[partner].name}`} would rate each piece {incoming ? 'coming to his club' : 'leaving his club'}, before roster fit.
        </p>
        <ul className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-3 py-3">
          {tab === 'picks'
            ? picks.map((pk) => (
              <li key={pk.id}>
                <button type="button" onClick={() => onAdd('picks', pk.id)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] text-white/85 outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                  <TeamLogo ab={pk.o} className="h-6 w-6" />
                  <span className="flex-1">{GM.pickLabel(lg, pk)}</span>
                  <span className="font-mono text-[11.5px] text-white/55">{pk.y === lg.season + 1 ? `proj. #${GM.projectedSlot(lg, pk)}` : 'future'}</span>
                  <ValueTag v={valueOf('picks', pk.id)} className="shrink-0" />
                  <PlusIcon size={15} className="text-blue-300" />
                </button>
              </li>
            ))
            : players.map((id) => {
              const p = P[id];
              return (
                <li key={id} className="flex items-center gap-1">
                  <button type="button" onClick={() => onAdd('players', id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-blue-500/60">
                    <span className="w-7 text-right font-mono font-semibold text-white">{ovrOf(p)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-white">{p.n}</span>
                      <span className="block text-[11px] text-white/55">{p.pos} · {E.handLabel(p)} · {p.age ?? '–'}{isDeveloping(p) ? ` · ${potentialTier(p)} potential` : ''}</span>
                    </span>
                    <span className="text-right text-[11.5px] text-white/70">{p.con && p.con.yrs > 0 ? `${money(p.con.cap)} × ${p.con.yrs}` : p.con ? 'expiring' : 'unsigned'}</span>
                    <ValueTag v={valueOf('players', id)} className="shrink-0" />
                    <PlusIcon size={15} className="text-blue-300" />
                  </button>
                  <button type="button" onClick={() => onProfile(id)} className="rounded-md px-1.5 py-1 text-[11px] text-white/50 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">Info</button>
                </li>
              );
            })}
          {tab === 'picks' ? !picks.length && <li className="px-3 py-4 text-[12.5px] text-white/55">No picks left to add.</li> : !players.length && <li className="px-3 py-4 text-[12.5px] text-white/55">Nobody matches.</li>}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One side of the deal
// ---------------------------------------------------------------------------

function CapBox({ lg, deal, ab }) {
  const c = GM.capSummary(lg, deal, ab);
  const row = (label, value, tone) => (
    <div className="flex justify-between text-[12.5px]"><span className="text-white/70">{label}</span><span className={`font-mono ${tone}`}>{value}</span></div>
  );
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
      <h3 className="mb-2.5 text-[13.5px] font-semibold text-white">Cap summary</h3>
      <div className="flex flex-col gap-1.5">
        {row('Incoming cap hit', money(c.incoming), 'text-emerald-300')}
        {row('Outgoing cap hit', money(c.outgoing), 'text-rose-300')}
        {row('Salary retained', money(c.retained), 'text-amber-200')}
        <div className="my-1 border-t border-white/[0.08]" />
        {row('Net cap change', `${c.net > 0 ? '+' : ''}${money(c.net)}`, c.net > 0 ? 'text-rose-300' : 'text-emerald-300')}
        {row('Cap space after', money(c.space), c.space < 0 ? 'font-bold text-rose-300' : 'text-white')}
      </div>
    </div>
  );
}

function Side({ lg, ab, partner, deal, side, header, onAdd, onRemove, onRetain, onProfile, open }) {
  const P = lg.players;
  const list = deal[side];
  const pickObjs = list.picks.map((id) => lg.fo.picks.find((x) => x.id === id)).filter(Boolean);
  const retained = GM.retainedCount(lg, ab);
  // Each piece as the partner's GM sees it, and the side's total.
  const incoming = side === 'give';
  const values = Object.fromEntries([
    ...list.players.filter((id) => P[id]).map((id) => [id, GM.assetValue(lg, partner, 'players', id, incoming, deal.retain?.[id] ?? 0)]),
    ...pickObjs.map((pk) => [pk.id, GM.assetValue(lg, partner, 'picks', pk.id, incoming)]),
  ]);
  const total = Object.values(values).reduce((s, x) => s + x, 0);
  return (
    <section className="flex min-w-0 flex-col gap-4">
      {header}
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-[14px] font-semibold text-white">
          {side === 'give' ? 'You send' : 'You receive'}
          {Object.keys(values).length > 0 && <span className="flex items-center gap-1.5 text-[12px] font-normal text-white/60">est. <ValueTag v={total} /></span>}
        </h3>
        <button type="button" className={btn.small} disabled={!open} onClick={onAdd}><PlusIcon size={13} className="mr-1" /> Add asset</button>
      </div>
      {list.players.length || pickObjs.length ? (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {list.players.filter((id) => P[id]).map((id) => (
            <PlayerCard key={id} lg={lg} p={P[id]} owner={ab} pct={deal.retain?.[id] ?? 0} value={values[id]} onRetain={(v) => onRetain(id, v)} onRemove={() => onRemove('players', id)} onProfile={onProfile} open={open} />
          ))}
          {pickObjs.map((pk) => <PickCard key={pk.id} lg={lg} pk={pk} value={values[pk.id]} onRemove={() => onRemove('picks', pk.id)} />)}
        </div>
      ) : (
        <button type="button" disabled={!open} onClick={onAdd} className="flex min-h-[172px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 text-[13px] text-white/55 outline-none transition-colors hover:border-white/30 hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed">
          <PlusIcon size={22} />
          {side === 'give' ? 'Add players or picks to offer' : 'Add players or picks you want'}
        </button>
      )}
      <CapBox lg={lg} deal={deal} ab={ab} />
      <p className="text-[11.5px] text-white/50">Retained contracts: {retained}/{GM.MAX_RETAINED} · a club can keep up to {GM.MAX_RETAIN}% of a contract.</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Negotiation
// ---------------------------------------------------------------------------

function Verdict({ deal, v }) {
  const empty = !deal.give.players.length && !deal.give.picks.length && !deal.get.players.length && !deal.get.picks.length;
  if (empty) return <p className="text-[12.5px] text-white/55">Add assets to both sides to see how they&apos;re leaning.</p>;
  const pct = Math.max(4, Math.min(100, ((v.ratio ?? 0) / 1.25) * 100));
  const tone = v.ok ? 'bg-emerald-400' : v.ratio > 0.85 ? 'bg-amber-400' : 'bg-rose-400';
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-[11.5px] text-white/60"><span>How they&apos;re leaning</span><span>{v.ok ? 'Would accept' : v.ratio > 0.85 ? 'Close' : v.ratio > 0.72 ? 'Needs more' : 'Far apart'}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
        <div className={`h-full rounded-full ${tone} transition-[width] duration-300`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`mt-2 text-[13px] ${v.ok ? 'text-emerald-200' : 'text-white/80'}`} role="status">{v.reason}</p>
    </div>
  );
}

function Chips({ lg, list }) {
  const P = lg.players;
  const items = [
    ...list.players.map((id) => (P[id] ? `${P[id].n} (${ovrOf(P[id])})` : id)),
    ...list.picks.map((id) => { const pk = lg.fo.picks.find((x) => x.id === id); return pk ? GM.pickLabel(lg, pk) : id; }),
  ];
  if (!items.length) return <p className="text-[12.5px] text-white/50">Nothing</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((t) => <li key={t} className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[12px] text-white">{t}</li>)}
    </ul>
  );
}

// The GM across the table: his tendencies, how he feels about you, and how
// much patience he has left.
function GmCard({ lg, ab }) {
  const gm = GM.gmOf(lg, ab);
  if (!gm) return null;
  const closed = GM.talksClosed(lg, ab);
  const relPct = ((gm.rel + 20) / 40) * 100;
  const relTone = gm.rel >= 5 ? 'bg-emerald-400' : gm.rel > -5 ? 'bg-blue-500' : 'bg-rose-400';
  const maxPat = gm.traits.includes('difficult') ? 2 : gm.traits.includes('aggressive') ? 4 : 3;
  return (
    <div className="grid gap-4 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 items-start gap-3">
        <UserCircleIcon size={34} weight="fill" className="shrink-0 text-white/40" />
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-white">{gm.n}</div>
          <div className="text-[11.5px] text-white/55">General manager, {lg.teams[ab].name}</div>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {gm.traits.map((t) => (
              <li key={t} title={GM.GM_TRAITS[t].blurb} className="rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[11px] text-white/85">{GM.GM_TRAITS[t].label}</li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">{gm.traits.map((t) => GM.GM_TRAITS[t].blurb).join(' ')}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <div>
          <div className="flex justify-between text-[12px]"><span className="text-white/60">Relationship</span><span className="text-white">{GM.relLabel(gm.rel)}</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full rounded-full ${relTone}`} style={{ width: `${relPct}%` }} /></div>
          <div className="mt-1 text-[11px] text-white/50">{gm.deals ? `${gm.deals} trade${gm.deals === 1 ? '' : 's'} together` : 'No trades together yet'}{gm.traits.includes('loyal') ? ' · history counts double with him' : ''}</div>
        </div>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-white/60">Patience</span>
          {closed ? <span className="text-rose-200">Not taking your calls</span> : (
            <span className="flex gap-1" aria-label={`${gm.pat} of ${maxPat}`}>
              {Array.from({ length: maxPat }, (_, i) => <span key={i} className={`h-2 w-4 rounded-full ${i < gm.pat ? 'bg-amber-300' : 'bg-white/[0.1]'}`} />)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Talks({ lg, ab }) {
  const gm = GM.gmOf(lg, ab);
  if (!gm?.log.length) return null;
  return (
    <div>
      <div className={`${eyebrow} mb-2`}>Talks with {gm.n}</div>
      <ol className="flex flex-col gap-1.5">
        {gm.log.slice(0, 6).reverse().map((m, i) => (
          <li key={i} className={`max-w-[85%] rounded-xl px-3 py-1.5 text-[12.5px] ${m.who === 'gm' ? 'self-start bg-white/[0.06] text-white/90' : 'self-end bg-blue-500/15 text-blue-50'}`}>
            {m.who === 'gm' && <span className="mr-1.5 font-semibold text-white">{gm.n.split(' ').pop()}:</span>}
            {m.text}
            <span className="ml-2 text-[10.5px] text-white/40">{m.when}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Offers other GMs have sent the user.
function Inbox({ lg, act, onLoad, setMsg }) {
  const offers = lg.fo.offers ?? [];
  if (!offers.length) return null;
  const P = lg.players;
  const names = (side) => [...side.players.map((id) => (P[id] ? `${P[id].n} (${ovrOf(P[id])})` : id)), ...side.picks.map((id) => { const pk = lg.fo.picks.find((x) => x.id === id); return pk ? GM.pickLabel(lg, pk) : id; })].join(', ');
  return (
    <section className={`${surface} flex flex-col gap-3 border-amber-300/25`} aria-label="Trade offers">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white"><EnvelopeSimpleIcon size={18} className="text-amber-300" /> Offers from other GMs <span className="rounded-full bg-amber-300/15 px-2 text-[12px] text-amber-100">{offers.length}</span></h2>
      <ul className="flex flex-col gap-2">
        {offers.map((o) => {
          const gm = GM.gmOf(lg, o.from);
          return (
            <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
              <TeamLogo ab={o.from} className="h-8 w-8" />
              <div className="min-w-0 flex-1 text-[12.5px]">
                <div className="text-white"><span className="font-semibold">{gm?.n}</span> ({lg.teams[o.from].name}) wants {names(o.get)}</div>
                <div className="text-white/70">and offers {names(o.give)} · {o.left} day{o.left === 1 ? '' : 's'} left</div>
              </div>
              <div className="flex gap-1.5">
                <button type="button" className={btn.small} onClick={() => runAction(act, setMsg, (l) => GM.acceptOffer(l, o.id), `Deal done with the ${lg.teams[o.from].name}. New arrivals are in your reserves.`)}>Accept</button>
                <button type="button" className={btn.small} onClick={() => onLoad(o)}>Counter in builder</button>
                <button type="button" className={btn.small} onClick={() => act((l) => GM.declineOffer(l, o.id))}>Decline</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function TradeView({ lg, act, deal: draft, setDeal, onProfile }) {
  const [msg, setMsg] = useState(null);
  const [reply, setReply] = useState(null);
  const [picker, setPicker] = useState(null); // 'give' | 'get'
  const closePicker = useCallback(() => setPicker(null), []);
  const others = Object.keys(lg.teams).filter((ab) => ab !== lg.user).sort((a, b) => lg.teams[a].name.localeCompare(lg.teams[b].name));
  const b = draft.b && draft.b !== lg.user ? draft.b : others[0];
  const deal = { a: lg.user, retain: {}, ...draft, b };
  const v = GM.evaluateTrade(lg, deal);
  const tw = GM.tradeWindow(lg);
  const closed = GM.talksClosed(lg, b);
  const gm = GM.gmOf(lg, b);
  const empty = !deal.give.players.length && !deal.give.picks.length && !deal.get.players.length && !deal.get.picks.length;

  const update = (next) => { setDeal({ b, give: next.give, get: next.get, retain: next.retain ?? {} }); setMsg(null); };
  const add = (side, kind, id) => update({ ...deal, [side]: { ...deal[side], [kind]: [...deal[side][kind], id] } });
  const remove = (side, kind, id) => {
    const retain = { ...deal.retain };
    delete retain[id];
    update({ ...deal, retain, [side]: { ...deal[side], [kind]: deal[side][kind].filter((x) => x !== id) } });
  };
  const setRetain = (id, pct) => update({ ...deal, retain: { ...deal.retain, [id]: pct } });
  // A new partner keeps what you're offering (and its retention); what you
  // asked for belonged to the old one.
  const switchPartner = (next) => {
    const retain = Object.fromEntries(Object.entries(deal.retain ?? {}).filter(([id]) => deal.give.players.includes(id)));
    setDeal({ ...emptyDeal(next), give: deal.give, retain });
  };

  const send = (d) => {
    const r = act((l) => GM.negotiate(l, { ...d, a: l.user }));
    setReply(r);
    if (r.kind === 'accept') {
      setMsg({ kind: 'ok', text: `Done. The trade with the ${lg.teams[b].name} is official; new arrivals are in your reserves, so check your lines.` });
      setDeal(emptyDeal(b));
    } else setMsg(null);
  };
  const suggest = () => {
    const s = GM.suggestAdditions(lg, deal);
    if (s) {
      update({ ...deal, give: s.give, get: s.get });
      setMsg({ kind: 'ok', text: `Your staff think the ${lg.teams[b].name} would take this. Review it, then propose.` });
    } else setMsg({ kind: 'error', text: 'Nothing up to two more pieces from your side gets this done. Ask for less, offer a better player, or retain salary.' });
  };
  const loadOffer = (o) => {
    setDeal({ b: o.from, give: o.get, get: o.give, retain: {} });
    setReply(null);
    setMsg({ kind: 'ok', text: `${GM.gmOf(lg, o.from)?.n}'s offer is in the builder. Change it and propose your own version.` });
  };

  const teamHeader = (ab, right) => (
    <div className="flex flex-col gap-2">
      <div className={eyebrow}>{right ? 'Trade partner' : 'Your club'}</div>
      {right ? (
        <select
          aria-label="Trade partner"
          value={b}
          onChange={(e) => { switchPartner(e.target.value); setMsg(null); setReply(null); }}
          className="w-full rounded-xl border border-white/10 bg-[#171a21] px-3 py-2.5 text-[14px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          {others.map((x) => <option key={x} value={x}>{lg.teams[x].name}</option>)}
        </select>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#171a21] px-3 py-2.5 text-[14px] text-white">{lg.teams[ab].name}</div>
      )}
      <div className="text-[12px] text-white/60">
        {E.recStr(lg, ab)} · {MODE[GM.teamMode(lg, ab)]} · {money(GM.payroll(lg, ab).space)} cap space
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <Inbox lg={lg} act={act} onLoad={loadOffer} setMsg={setMsg} />

      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c0f15]">
        <header className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-b border-white/[0.07] px-5 py-4">
          <span className="flex items-center gap-2.5"><TeamLogo ab={lg.user} className="h-10 w-10" /><span className="text-[18px] font-bold text-white">{lg.teams[lg.user].name}</span></span>
          <ArrowsLeftRightIcon size={22} className="text-white/50" />
          <span className="flex items-center gap-2.5"><TeamLogo ab={b} className="h-10 w-10" /><span className="text-[18px] font-bold text-white">{lg.teams[b].name}</span></span>
          {lg.phase === 'regular' && tw.open && <span className="basis-full text-center text-[12px] text-white/55">Trade deadline {fmtDate(GM.tradeDeadlineDate(lg))}</span>}
        </header>

        <div className="flex flex-col gap-3 border-b border-white/[0.07] bg-white/[0.02] px-5 py-4" aria-label="Negotiation">
          <GmCard lg={lg} ab={b} />
          {!tw.open && <Notice msg={{ kind: 'error', text: tw.why }} />}
          {tw.open && <Verdict deal={deal} v={v} />}

          {reply && (
            <div className={`rounded-xl border px-3.5 py-3 ${reply.kind === 'accept' ? 'border-emerald-400/30 bg-emerald-400/[0.07]' : reply.kind === 'counter' ? 'border-amber-300/30 bg-amber-300/[0.07]' : 'border-rose-400/30 bg-rose-400/[0.07]'}`} role="status">
              <p className="text-[13.5px] text-white"><span className="font-semibold">{gm?.n}:</span> &ldquo;{reply.text}&rdquo;</p>
              {reply.counter && (
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div><div className={`${eyebrow} mb-1.5`}>Their counter: you send</div><Chips lg={lg} list={reply.counter.give} /></div>
                  <div><div className={`${eyebrow} mb-1.5`}>You receive</div><Chips lg={lg} list={reply.counter.get} /></div>
                  <div className="flex flex-wrap gap-2 md:col-span-2">
                    <button type="button" className={btn.primary} onClick={() => send(reply.counter)}>Accept counter</button>
                    <button type="button" className={btn.ghost} onClick={() => { update({ ...deal, ...reply.counter }); setReply(null); }}>Edit it in the builder</button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn.primary} disabled={!tw.open || closed || empty} onClick={() => send(deal)}>Propose trade</button>
            <button type="button" className={btn.ghost} disabled={!tw.open || (!deal.get.players.length && !deal.get.picks.length)} onClick={suggest}>What would it take?</button>
            <button type="button" className={btn.ghost} onClick={() => { setDeal(emptyDeal(b)); setMsg(null); setReply(null); }}>Clear</button>
          </div>
          <Notice msg={msg} onClose={() => setMsg(null)} />
        </div>

        <div className="grid gap-6 p-5 lg:grid-cols-2">
          <Side lg={lg} ab={lg.user} partner={b} deal={deal} side="give" header={teamHeader(lg.user, false)} onAdd={() => setPicker('give')} onRemove={(kind, id) => remove('give', kind, id)} onRetain={setRetain} onProfile={onProfile} open={tw.open} />
          <Side lg={lg} ab={b} partner={b} deal={deal} side="get" header={teamHeader(b, true)} onAdd={() => setPicker('get')} onRemove={(kind, id) => remove('get', kind, id)} onRetain={setRetain} onProfile={onProfile} open={tw.open} />
        </div>
      </section>

      <section className={`${surface} flex flex-col gap-4`} aria-label="Talks">
        <Talks lg={lg} ab={b} />
        <p className="text-[12px] leading-relaxed text-white/55">
          Every GM values players by overall, age, potential and contract, then his tendencies tilt that. Retaining salary makes a player
          cheaper for the club getting him, and costs the club keeping it. Lowball offers cost a GM&apos;s patience and some goodwill;
          completed trades build a relationship that makes the next deal easier.
        </p>
      </section>

      {picker && (
        <AssetPicker
          lg={lg}
          ab={picker === 'give' ? lg.user : b}
          partner={b}
          deal={deal}
          side={picker}
          onAdd={(kind, id) => add(picker, kind, id)}
          onClose={closePicker}
          onProfile={onProfile}
        />
      )}
    </div>
  );
}
