'use client';

// Pieces shared by the front-office views (roster, trades, free agency,
// draft, other clubs). Module scope on purpose; see CLAUDE.md.

import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { Headshot, posOf } from './ui';
import { currentTier, potentialTier, likelihoodTier, isDeveloping } from '@/lib/sim/potential';

export const POS_ORDER = { C: 0, L: 1, R: 2, D: 3, G: 4 };
export const byPosThenOvr = (P) => (a, b) =>
  (POS_ORDER[P[a].pos] ?? 9) - (POS_ORDER[P[b].pos] ?? 9) || ovrOf(P[b]) - ovrOf(P[a]);
export const ovrOf = (p) => p.ovr ?? E.playerOvr(p);

export const th = 'px-2 pb-2 text-left text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/55';
export const td = 'px-2 py-2 align-middle';
export const zebra = 'border-t border-white/[0.05] odd:bg-white/[0.015]';

export function Money({ v, className = '' }) {
  return <span className={`font-mono tabular-nums ${className}`}>{GM.fmtMoney(v)}</span>;
}

const STATUS_STYLE = {
  ELC: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  RFA: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  UFA: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
  Unsigned: 'border-white/15 bg-white/[0.05] text-white/70',
  FA: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  AHL: 'border-violet-400/30 bg-violet-400/10 text-violet-200',
};
export function StatusBadge({ p }) {
  const s = GM.contractStatus(p);
  if (!s) return null;
  return (
    <span className={`inline-flex rounded-md border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${STATUS_STYLE[s]}`}>
      {s}
    </span>
  );
}

// Tier colours: plain for depth and regulars, then cooler to warmer as the
// ceiling rises. Shared by current ability and potential.
export const TIER_COLOR = {
  Depth: 'text-white/60',
  'NHL Regular': 'text-white/85',
  Impact: 'text-sky-200',
  Star: 'text-blue-200',
  Elite: 'text-emerald-200',
  Franchise: 'text-amber-200',
  Generational: 'text-amber-300 font-semibold',
};
const LIK_SHORT = { Unlikely: 'unlikely', Possible: 'possible', Likely: 'likely', 'Very Likely': 'very likely', 'Near Certain': 'near certain' };

// Potential as the scouts see it: a tier and how likely he is to reach it.
// Players past 25 have no projection; they are what they are.
export function PotentialBadge({ p }) {
  if (!isDeveloping(p)) return <span className="text-white/40">–</span>;
  const tier = potentialTier(p);
  const lik = likelihoodTier(p.lik);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className={`font-medium ${TIER_COLOR[tier]}`}>{tier}</span>
      {lik && <span className="text-[11px] text-white/60">{LIK_SHORT[lik]}</span>}
    </span>
  );
}
export function PlayerCell({ p, onProfile, sub }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Headshot src={p.head} seed={p.id} className="h-8 w-8" />
      <span className="min-w-0">
        <button
          type="button"
          onClick={() => onProfile?.(p.id)}
          className="block max-w-full truncate rounded text-left text-[13px] font-medium text-white outline-none hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          {p.n}
        </button>
        <span className="block truncate text-[11px] text-white/55">
          {posOf(p)}{p.age != null ? ` · ${p.age}` : ''} · <span className={TIER_COLOR[currentTier(p)]}>{currentTier(p)}</span>{sub ? ` · ${sub}` : ''}
        </span>
      </span>
    </span>
  );
}

export function ContractCells({ lg, p }) {
  if (!p.con || p.con.yrs <= 0) {
    return (
      <>
        <td className={`${td} text-right text-white/45`}>–</td>
        <td className={`${td} text-white/45`}>{p.con ? 'Expiring' : '–'}</td>
      </>
    );
  }
  return (
    <>
      <td className={`${td} text-right text-white`}><Money v={p.con.cap} /></td>
      <td className={`${td} font-mono text-[12px] text-white/70`}>{E.seasonLabelOf(GM.contractEnds(lg, p))}</td>
    </>
  );
}

// Payroll against the cap, split into roster, buried and dead money.
export function CapBar({ pr, compact = false }) {
  const max = Math.max(pr.cap, pr.total) * 1.02;
  const w = (v) => `${Math.max(0, (v / max) * 100)}%`;
  const over = pr.total > pr.cap;
  return (
    <div>
      <div className={`flex flex-wrap items-baseline justify-between gap-x-2 ${compact ? 'text-[11.5px]' : 'text-[12.5px]'}`}>
        <span className="whitespace-nowrap text-white/65">
          <Money v={pr.total} className="text-white" /> {compact ? '/' : 'of'} <Money v={pr.cap} />
        </span>
        <span className={`whitespace-nowrap ${over ? 'font-semibold text-rose-300' : 'text-emerald-300'}`}>
          {over ? `${GM.fmtMoney(pr.total - pr.cap)} over` : `${GM.fmtMoney(pr.space)} ${compact ? 'free' : 'space'}`}
        </span>
      </div>
      <div className={`relative mt-1.5 flex overflow-hidden rounded-full bg-white/[0.07] ${compact ? 'h-1.5' : 'h-2'}`}>
        <span className={over ? 'bg-rose-400' : 'bg-blue-500'} style={{ width: w(pr.roster) }} />
        {pr.buried > 0 && <span className="bg-blue-300/60" style={{ width: w(pr.buried) }} />}
        {pr.dead > 0 && <span className="bg-white/40" style={{ width: w(pr.dead) }} />}
        <span aria-hidden="true" className="absolute inset-y-0 w-px bg-white/70" style={{ left: w(pr.cap) }} />
      </div>
    </div>
  );
}

export function TermSelect({ p, value, onChange, label }) {
  const max = GM.maxTerm(p);
  return (
    <select
      aria-label={label ?? `Contract length for ${p.n}`}
      value={Math.min(value, max)}
      onChange={(e) => onChange(Number(e.target.value))}
      className="rounded-lg border border-white/10 bg-[#171a21] px-2 py-1 text-[12px] text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((y) => (
        <option key={y} value={y}>{y} {y === 1 ? 'yr' : 'yrs'}</option>
      ))}
    </select>
  );
}

// One line of feedback after an action: an error in rose, a success in green.
export function Notice({ msg, onClose }) {
  if (!msg) return null;
  const bad = msg.kind === 'error';
  return (
    <div
      role={bad ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[13px] ${
        bad ? 'border-rose-400/30 bg-rose-400/[0.08] text-rose-100' : 'border-emerald-400/30 bg-emerald-400/[0.08] text-emerald-100'
      }`}
    >
      <span>{msg.text}</span>
      {onClose && (
        <button type="button" onClick={onClose} className="shrink-0 rounded text-[12px] text-white/60 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60">
          Dismiss
        </button>
      )}
    </div>
  );
}

// Run a GM action through act() and turn its result (null or an error
// string) into a notice.
export function runAction(act, setMsg, fn, success) {
  const err = act(fn);
  setMsg(err ? { kind: 'error', text: err } : success ? { kind: 'ok', text: success } : null);
  return !err;
}
