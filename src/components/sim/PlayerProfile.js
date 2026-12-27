'use client';

// A player's page inside the simulator: overall, the six attributes, this
// season's simulated stats, his simulated career and his real NHL line.
// Opened from the player cards on the Lines page and the Leaders lists.

import { useEffect, useRef, useState } from 'react';
import { affiliateOf, ahlHistRow } from '@/lib/sim/ahl';
import { XIcon, PencilSimpleIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { currentTier, potentialTier, likelihoodTier, isDeveloping } from '@/lib/sim/potential';
import { TIER_COLOR } from './gmUi';
import * as ST from '@/lib/sim/staff';
import { scoutingReport } from '@/lib/sim/reports';
import * as ED from '@/lib/sim/editor';
import { eyebrow, TeamLogo, Headshot, realLine, posOf } from './ui';

// Attribute bars run from 40 to the elite ceiling, so a 103 fills the bar and
// a replacement-level 58 sits a quarter of the way along.
const BAR_MIN = 40;
const BAR_MAX = 103;

// `range` ([lo, hi]) is a draft prospect's rating as your staff knows it:
// a band instead of a bar, narrower the better you know him.
function AttrBar({ label, value, note, range }) {
  const at = (v) => Math.max(2, Math.min(100, ((v - BAR_MIN) / (BAR_MAX - BAR_MIN)) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] text-white/75">
          {label}
          {note && <span className="ml-1 text-white/50">*</span>}
        </span>
        <span className="font-mono text-[14px] font-semibold text-white">{range ? `${range[0]}–${range[1]}` : value}</span>
      </div>
      <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        {range
          ? <div className="absolute inset-y-0 rounded-full bg-blue-400/60" style={{ left: `${at(range[0])}%`, width: `${Math.max(2, at(range[1]) - at(range[0]))}%` }} />
          : <div className="h-full rounded-full bg-blue-500" style={{ width: `${at(value)}%` }} />}
      </div>
    </div>
  );
}

// A draft prospect through your scouts' eyes: the written report, character
// where it's known, and how well you know him.
function ProspectReport({ lg, p }) {
  if (p.t !== 'DRAFT') return null;
  const r = scoutingReport(lg, p);
  const known = GM.traitsKnown(p);
  const eth = p.tr ? ['Poor', 'Questionable', 'Average', 'Good', 'Excellent'][p.tr.eth + 2] : null;
  return (
    <section>
      <div className={`${eyebrow} mb-2 flex flex-wrap items-center gap-2`}>
        Scout&apos;s report <span className="normal-case tracking-normal text-white/60">· {r.author} · {r.confidence}</span>
      </div>
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[12.5px] leading-relaxed text-white/80">
        <div className="text-[14px] font-semibold text-white">{r.archetype}</div>
        {r.thin && <p className="mt-1 text-white/55">Only a few viewings so far, so treat this as a first impression.</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-[10.5px] uppercase tracking-[0.08em] text-emerald-300/80">Strengths</div>
            <ul className="mt-1 list-disc pl-4">{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div>
            <div className="text-[10.5px] uppercase tracking-[0.08em] text-rose-300/80">Concerns</div>
            <ul className="mt-1 list-disc pl-4">{r.weaknesses.length ? r.weaknesses.map((x) => <li key={x}>{x}</li>) : <li>Nothing that stands out</li>}</ul>
          </div>
        </div>
        <div className="mt-2 text-white/75">
          <span className="text-white/55">Plays like: </span>
          {r.comps.length ? r.comps.map((c, i) => <span key={c.id}>{i ? ', ' : ''}<span className="text-white">{c.n}</span> <span className="text-white/45">({c.t})</span></span>) : <span className="text-white/50">not enough viewings for a comparison</span>}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
          <span><span className="text-white/55">Work ethic: </span>{known.eth && eth ? <span className={p.tr.eth > 0 ? 'text-emerald-300' : p.tr.eth < 0 ? 'text-rose-300' : 'text-white'}>{eth}</span> : <span className="text-white/45">unknown</span>}</span>
          <span><span className="text-white/55">Off-ice: </span>{known.flag ? (p.tr?.flag ? <span className="font-semibold text-rose-300">Red flag</span> : <span className="text-emerald-300">No concerns</span>) : <span className="text-white/45">unknown</span>}</span>
          {known.coach && p.tr?.coach != null && <span><span className="text-white/55">Coachability: </span><span className={p.tr.coach > 0 ? 'text-emerald-300' : p.tr.coach < 0 ? 'text-rose-300' : 'text-white'}>{p.tr.coach >= 1 ? 'Very coachable' : p.tr.coach >= 0 ? 'Coachable' : 'Hard to coach'}</span></span>}
          {known.comp && p.tr?.comp != null && <span><span className="text-white/55">Compete: </span><span className={p.tr.comp > 0 ? 'text-emerald-300' : p.tr.comp < 0 ? 'text-rose-300' : 'text-white'}>{p.tr.comp >= 1 ? 'Fierce' : p.tr.comp >= 0 ? 'Steady' : 'Low'}</span></span>}
          {known.weak && <span><span className="text-white/55">Named weakness: </span>{E.ATTR_LABELS[known.weak]}</span>}
          {!p.iv && !p.ivq && <span className="text-white/45">An interview at the Draft Combine would tell you more.</span>}
        </div>
      </div>
    </section>
  );
}

// Contract, status, potential and draft details, where the league has them.
function FrontOffice({ lg, p }) {
  if (!lg.fo) return null;
  const items = [];
  if (p.t === 'DRAFT') items.push(['Status', `${lg.fo.draft?.y ?? lg.season + 1} draft prospect`]);
  if (p.club) items.push(['Amateur club', p.club]);
  else if (p.t === 'FA') items.push(['Status', `Free agent${lg.teams[p.lastT] ? ` (last with ${lg.teams[p.lastT].name})` : ''}`]);
  else if (lg.teams[p.t]?.pros.includes(p.id)) items.push(['Status', 'In the minors']);
  if (p.con && p.con.yrs > 0) {
    items.push(['Contract', `${GM.fmtMoney(p.con.cap)} a season through ${E.seasonLabelOf(GM.contractEnds(lg, p))}${p.con.elc ? ' (entry level)' : ''}`]);
  } else if (p.con) items.push(['Contract', `Expiring (${GM.isRfa(p) ? 'restricted' : 'unrestricted'} free agent)`]);
  else if (p.dr && p.t !== 'DRAFT' && p.t !== 'FA') items.push(['Contract', 'Unsigned draft pick; signs an entry-level deal when called up']);
  if (p.dr?.n) items.push(['Drafted', `${p.dr.y}, round ${p.dr.r}, #${p.dr.n} overall by ${lg.teams[p.dr.t]?.name ?? p.dr.t}`]);
  if (!items.length) return null;
  return (
    <section>
      <div className={`${eyebrow} mb-2`}>Contract & status</div>
      <dl className="grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-[110px_minmax(0,1fr)]">
        {items.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-white/55">{k}</dt>
            <dd className="text-white">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// The three-part evaluation: where he is, where the scouts think he's
// heading, and how sure they are.
// A boom-or-bust prospect your scouts flagged (gm.js makeDraft, `p.raw`):
// Elite upside, long odds. On the draft board it says what that means; once
// he's yours it shows his yearly chance to break through at your club, which
// your development staff, facilities and scouting decide.
function BoomOrBust({ lg, p, scouted }) {
  if (!p.raw || !p.sv?.raw) return null;
  const box = 'mt-2 rounded-xl border px-3 py-2.5 text-[12px] leading-relaxed';
  if (scouted) {
    return (
      <div className={`${box} border-amber-300/30 bg-amber-300/[0.06] text-amber-100`}>
        <span className="font-semibold">Boom or bust.</span> Your scouts see Elite upside the consensus board has missed, with long odds.
        Through age {E.RAW_LAST_AGE} he can break through; a strong development staff, good facilities and sharp scouting give him a
        much better chance.
      </div>
    );
  }
  if (p.t !== lg.user) return null;
  if (p.raw.done === 'boom') {
    return <div className={`${box} border-emerald-300/30 bg-emerald-300/[0.06] text-emerald-100`}><span className="font-semibold">Broke through</span> at {p.raw.age}: the long shot paid off.</div>;
  }
  if (p.raw.done === 'bust') {
    return <div className={`${box} border-white/10 bg-white/[0.03] text-white/65`}><span className="font-semibold">The upside never came.</span> He tops out short of it.</div>;
  }
  const t = lg.teams[lg.user];
  const minors = t.pros?.includes(p.id);
  const cm = t.cm ? { ...t.cm, devY: t.cm.devY + (minors ? t.cm.devPros ?? 0 : 0) } : null;
  const chance = Math.round(E.breakthroughChance(p, cm) * 100);
  const left = Math.max(0, E.RAW_LAST_AGE - (p.age ?? 18) + 1);
  return (
    <div className={`${box} border-amber-300/30 bg-amber-300/[0.06] text-amber-100`}>
      <span className="font-semibold">Boom or bust.</span> Elite upside, long odds. {left > 0
        ? <>About <span className="font-mono">{chance}%</span> a year to break through with your club{minors ? ' (in the minors, the Academy helps)' : ''}, with {left} {left === 1 ? 'summer' : 'summers'} left. A better development coach, Practice Facility and scouting raise it.</>
        : <>His window has closed.</>}
    </div>
  );
}

function ScoutingReport({ lg, p }) {
  const ovr = p.ovr ?? E.playerOvr(p);
  const seen = ST.seenOvr(p, ovr);
  const cur = currentTier(seen.as);
  const dev = isDeveloping(p);
  // During the draft, a prospect shows your scouts' read (the same one his
  // Draft Day card shows), with the consensus alongside when they differ.
  const scouted = p.sv && (p.t === 'DRAFT' || lg.fo?.draft) ? { ...p, pot: p.sv.pot, lik: p.sv.lik } : null;
  const v = scouted ?? p;
  const pot = dev ? potentialTier(v) : null;
  const lik = dev ? likelihoodTier(v.lik) : null;
  const consensus = scouted && dev ? { pot: potentialTier(p), lik: likelihoodTier(p.lik) } : null;
  const differs = consensus && (consensus.pot !== pot || consensus.lik !== lik);
  const cell = 'rounded-xl bg-white/[0.04] px-3 py-2.5';
  const label = 'text-[10.5px] uppercase tracking-[0.08em] text-white/55';
  return (
    <section>
      <div className={`${eyebrow} mb-2 flex items-center gap-2`}>
        Scouting report{scouted && <span className="normal-case tracking-normal text-white/60">· your scouts&apos; read</span>}
        {p.sv?.gem && scouted && <span className="rounded-md border border-emerald-300/40 bg-emerald-300/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-emerald-200">Scout&apos;s gem</span>}
        {p.sv?.raw && <span className="rounded-md border border-amber-300/40 bg-amber-300/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-200">Boom or bust</span>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className={cell}>
          <div className={label}>Current ability</div>
          <div className={`mt-0.5 text-[14px] font-semibold ${TIER_COLOR[cur]}`}>{cur}</div>
          <div className="text-[11.5px] text-white/55">{seen.text} OVR</div>
        </div>
        <div className={cell}>
          <div className={label}>Potential</div>
          <div className={`mt-0.5 text-[14px] font-semibold ${pot ? TIER_COLOR[pot] : 'text-white/60'}`}>{pot ?? 'Fully developed'}</div>
          <div className="text-[11.5px] text-white/55">{pot ? `ceiling ~${v.pot} OVR` : 'Past 25'}</div>
        </div>
        <div className={cell}>
          <div className={label}>Likelihood</div>
          <div className="mt-0.5 text-[14px] font-semibold text-white">{lik ?? '–'}</div>
          <div className="text-[11.5px] text-white/55">{lik ? `${Math.round(v.lik * 100)}% to reach it` : ''}</div>
        </div>
      </div>
      {differs && <p className="mt-2 text-[11.5px] text-white/60">Consensus board: {consensus.pot} potential, {consensus.lik.toLowerCase()}.</p>}
      <BoomOrBust lg={lg} p={p} scouted={!!scouted} />
      {dev && <p className="mt-2 text-[11.5px] text-white/50">{scouted ? "Your read is only as good as your director of scouting." : 'Scouts revise this every summer as he develops.'}</p>}
    </section>
  );
}

function StatTile({ label, value }) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2">
      <div className="font-mono text-[16px] font-semibold text-white">{value}</div>
      <div className="text-[10.5px] uppercase tracking-[0.08em] text-white/55">{label}</div>
    </div>
  );
}

const svp = (s) => (s.sa ? ((s.sa - s.ga) / s.sa).toFixed(3).replace(/^0/, '') : '-');
const gaa = (s) => (s.gp ? (s.ga / s.gp).toFixed(2) : '-');

// Past AHL seasons (ahl.js p.ahh), newest first.
function AhlCareer({ lg, p }) {
  const rows = p.ahh.map((r) => ahlHistRow(p, r)).reverse();
  const goalie = p.pos === 'G';
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold text-white">AHL career</h3>
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-[10.5px] uppercase tracking-[0.08em] text-white/50">
            <th className="pb-1 text-left font-semibold">Season</th>
            <th className="pb-1 text-left font-semibold">Team</th>
            {(goalie ? ['GP', 'W', 'L', 'OTL', 'SV%'] : ['GP', 'G', 'A', 'P', 'PIM']).map((c) => <th key={c} className="pb-1 text-right font-semibold">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.season} className="border-t border-white/[0.05]">
              <td className="py-1 font-mono text-white/70">{E.seasonLabelOf(r.season)}</td>
              <td className="py-1 text-white/80">{lg.teams[r.t] ? affiliateOf(lg, r.t).name : r.t}</td>
              {(goalie ? [r.gp, r.w, r.l, r.otl, r.sa ? ((r.sa - r.ga) / r.sa).toFixed(3).replace(/^0/, '') : '–'] : [r.gp, r.g, r.a, r.g + r.a, r.pim]).map((v, i) => <td key={i} className="py-1 text-right font-mono text-white/80">{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function SeasonStats({ p, s, title }) {
  const tiles = p.pos === 'G'
    ? [['GP', s.gp], ['W', s.w], ['L', s.l], ['OTL', s.otl], ['SV%', svp(s)], ['GAA', gaa(s)], ['SO', s.so]]
    : [['GP', s.gp], ['G', s.g], ['A', s.a], ['P', s.g + s.a], ['SOG', s.sog], ['HIT', s.hit], ['BLK', s.blk], ['PIM', s.pim]];
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold text-white">{title}</h3>
      <div className={`grid gap-2 ${tiles.length > 7 ? 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-9' : 'grid-cols-3 sm:grid-cols-7'}`}>
        {tiles.map(([l, v]) => (
          <StatTile key={l} label={l} value={v ?? 0} />
        ))}
      </div>
    </section>
  );
}

function CareerTable({ lg, p }) {
  const rows = [...(p.hist ?? []), { season: lg.season, t: p.t, ovr: p.ovr ?? E.playerOvr(p), s: p.s, current: true }].filter(
    (r) => r.s.gp > 0 || r.current
  );
  const isG = p.pos === 'G';
  const th = 'px-2 pb-1.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/55';
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold text-white">Simulated career</h3>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr>
              <th className={th}>Season</th>
              <th className={th}>Team</th>
              <th className={`${th} text-right`}>OVR</th>
              <th className={`${th} text-right`}>GP</th>
              {isG ? (
                <>
                  <th className={`${th} text-right`}>W</th>
                  <th className={`${th} text-right`}>SV%</th>
                  <th className={`${th} text-right`}>GAA</th>
                </>
              ) : (
                <>
                  <th className={`${th} text-right`}>G</th>
                  <th className={`${th} text-right`}>A</th>
                  <th className={`${th} text-right`}>P</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.season} className="border-t border-white/[0.05]">
                <td className="px-2 py-1.5 font-mono text-white/75">
                  {E.seasonLabelOf(r.season)}
                  {r.current && <span className="ml-1.5 text-[10px] text-blue-300">now</span>}
                </td>
                <td className="px-2 py-1.5">
                  <span className="flex items-center gap-1.5 text-white/75">
                    <TeamLogo ab={r.t} className="h-4 w-4" />
                    {r.t}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right font-mono text-white">{r.ovr}</td>
                <td className="px-2 py-1.5 text-right font-mono text-white/75">{r.s.gp}</td>
                {isG ? (
                  <>
                    <td className="px-2 py-1.5 text-right font-mono text-white/75">{r.s.w}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-white/75">{svp(r.s)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-white/75">{gaa(r.s)}</td>
                  </>
                ) : (
                  <>
                    <td className="px-2 py-1.5 text-right font-mono text-white/75">{r.s.g}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-white/75">{r.s.a}</td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-white">{r.s.g + r.s.a}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// Set a player's overall by hand (editor.js). The slider applies on release;
// the step buttons and the number box apply at once. Edits stay until reset.
function OvrEditor({ lg, p, act }) {
  const cur = p.ovr ?? E.playerOvr(p);
  const real = ED.realOvr(p);
  const min = p.pos === 'G' ? 45 : ED.MIN_OVR;
  const [val, setVal] = useState(cur);
  useEffect(() => { setVal(cur); }, [p.id, cur]);
  const apply = (v) => act((l) => ED.setOverall(l, p.id, Math.max(min, Math.min(ED.MAX_OVR, Math.round(v)))));
  const others = ED.editedPlayers(lg).length;
  const step = (d) => apply(cur + d);
  const stepBtn = 'rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[12px] text-white/75 outline-none transition-colors hover:bg-white/[0.09] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:opacity-30';
  return (
    <section className="rounded-xl border border-amber-300/25 bg-amber-300/[0.05] p-4" aria-label="Edit overall">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[13.5px] font-semibold text-white">Edit overall</h3>
        <span className="text-[12px] text-white/55">Real overall <span className="font-mono text-white/85">{real}</span></span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          type="range"
          min={min}
          max={ED.MAX_OVR}
          value={val}
          onChange={(e) => setVal(Number(e.target.value))}
          onPointerUp={() => apply(val)}
          onKeyUp={() => apply(val)}
          aria-label="Overall"
          className="min-w-[10rem] flex-1 accent-amber-300"
        />
        <input
          type="number"
          min={min}
          max={ED.MAX_OVR}
          value={val}
          onChange={(e) => setVal(Number(e.target.value))}
          onBlur={() => apply(val)}
          onKeyDown={(e) => { if (e.key === 'Enter') apply(val); }}
          aria-label="Overall value"
          className="w-16 rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-center font-mono text-[14px] text-white outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
        />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {[-5, -1, 1, 5].map((d) => (
          <button key={d} type="button" className={stepBtn} disabled={cur + d < min || cur + d > ED.MAX_OVR} onClick={() => step(d)}>{d > 0 ? `+${d}` : d}</button>
        ))}
        {ED.isEdited(p) && (
          <button type="button" className={`${stepBtn} ml-auto inline-flex items-center gap-1.5 font-sans`} onClick={() => act((l) => ED.resetPlayer(l, p.id))}>
            <ArrowCounterClockwiseIcon size={13} /> Reset to {real}
          </button>
        )}
      </div>
      <p className="mt-3 text-[11.5px] leading-relaxed text-white/55">
        Every rating moves by the same amount, so he plays at this level in games, trades and the lineup. Edits stay until you reset them; resetting also undoes any development since.
        {others > 0 && (
          <>
            {' '}{others} {others === 1 ? 'player is' : 'players are'} edited.{' '}
            <button type="button" className="font-medium text-amber-200 underline-offset-2 hover:underline" onClick={() => act((l) => ED.resetAll(l))}>Reset all</button>
          </>
        )}
      </p>
    </section>
  );
}

export default function PlayerProfile({ lg, id, onClose, act }) {
  const [editing, setEditing] = useState(false);
  const closeRef = useRef(null);
  const p = id ? lg.players[id] : null;

  // Escape closes; focus lands on the close button so the keyboard starts
  // inside the dialog.
  useEffect(() => {
    if (!p) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p, onClose]);

  if (!p) return null;
  const team = lg.teams[p.t];
  const ovr = p.ovr ?? E.playerOvr(p);
  const isG = p.pos === 'G';
  const played = (s) => s && s.gp > 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-[#070b12]/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${p.n} profile`}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/[0.08] bg-[#12141a] p-5 shadow-2xl sm:rounded-2xl sm:p-6"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close profile"
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-white/60 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          <XIcon size={16} weight="bold" />
        </button>

        <header className="flex items-center gap-4 pr-8">
          <Headshot src={p.head} seed={p.id} className="h-16 w-16" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold text-white">{p.n}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-white/65">
              {p.no != null && <span className="font-mono">#{p.no}</span>}
              <span>{posOf(p)}</span>
              <span title={E.handOf(p) === 'L' ? 'Left-handed' : 'Right-handed'}>{E.handLabel(p)}</span>
              {p.age != null && <span>Age {p.age}</span>}
              {!team && p.t === 'FA' && <span>Free agent</span>}
              {team && (
                <span className="flex items-center gap-1.5">
                  <TeamLogo ab={p.t} className="h-4 w-4" />
                  {team.name}
                </span>
              )}
            </div>
          </div>
          <div className={`shrink-0 rounded-xl border px-3 py-2 text-center ${ED.isEdited(p) ? 'border-amber-300/50 bg-amber-300/10' : 'border-blue-500/40 bg-blue-500/10'}`}>
            {(() => {
              const r = ED.isEdited(p) ? null : ST.knownRange(p, ovr, 'ovr');
              return <div className="font-mono text-2xl font-bold leading-none text-white">{r ? `${r[0]}–${r[1]}` : ovr}</div>;
            })()}
            <div className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${ED.isEdited(p) ? 'text-amber-200' : 'text-blue-200'}`}>{ED.isEdited(p) ? `Edited, real ${ED.realOvr(p)}` : 'OVR'}</div>
          </div>
        </header>
        {act && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-expanded={editing}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-white/60 outline-none transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60"
            >
              <PencilSimpleIcon size={13} /> {editing ? 'Done editing' : 'Edit overall'}
            </button>
          </div>
        )}
        {act && editing && <div className="mt-2"><OvrEditor lg={lg} p={p} act={act} /></div>}

        <div className="mt-6 flex flex-col gap-6">
          <section>
            <div className={`${eyebrow} mb-3 flex flex-wrap items-center gap-2`}>
              Ratings
              {p.t === 'DRAFT' && (
                <span className="flex items-center gap-2 normal-case tracking-normal text-white/60">
                  · as your staff knows him: {ST.knowLabel(p.kn)}
                  <span className="inline-block h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]"><span className="block h-full rounded-full bg-emerald-400" style={{ width: `${Math.round((p.kn ?? 0) * 100)}%` }} /></span>
                </span>
              )}
            </div>
            {isG ? (
              <div className="flex flex-col gap-3">
                <AttrBar label="Goaltending" value={ovr} range={ST.knownRange(p, ovr, 'ovr')} />
                <p className="text-[12px] leading-relaxed text-white/55">
                  Goalies are rated from save percentage over the last two seasons, so the only thing that separates
                  them in the sim is how many goals they allow.
                </p>
              </div>
            ) : p.at ? (
              <>
                <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  {E.ATTR_KEYS.filter((k) => k !== 'fo' || p.pos === 'C').map((k) => (
                    <AttrBar key={k} label={E.ATTR_LABELS[k]} value={p.at[k]} note={k === 'skt' && p.sktEst} range={ST.knownRange(p, p.at[k], k)} />
                  ))}
                </div>
                {p.sktEst && (
                  <p className="mt-3 text-[11.5px] text-white/55">
                    * No NHL Edge tracking data for this player, so skating is an estimate.
                  </p>
                )}
              </>
            ) : (
              <p className="text-[13px] text-white/60">
                This career started before player attributes existed. Start a new career to see full ratings.
                Offence {p.off}, defence {p.def}.
              </p>
            )}
          </section>

          <ScoutingReport lg={lg} p={p} />
          <ProspectReport lg={lg} p={p} />
          <FrontOffice lg={lg} p={p} />

          {p.t !== 'DRAFT' && (p.s.gp > 0 || !p.ah?.gp) && <SeasonStats p={p} s={p.s} title={`${E.seasonLabelOf(lg.season)} regular season`} />}
          {p.ah?.gp > 0 && lg.teams[p.t] && <SeasonStats p={p} s={p.ah} title={`${E.seasonLabelOf(lg.season)} · ${affiliateOf(lg, p.t).name} (AHL)`} />}
          {(p.ahh?.length ?? 0) > 0 && <AhlCareer lg={lg} p={p} />}
          {played(p.ps) && <SeasonStats p={p} s={p.ps} title={`${E.seasonLabelOf(lg.season)} playoffs`} />}
          {(p.hist?.length ?? 0) > 0 && <CareerTable lg={lg} p={p} />}

          {(p.real || !p.ar) && (
            <section>
              <div className={`${eyebrow} mb-1.5`}>Real NHL</div>
              <p className="font-mono text-[12.5px] text-white/70">{realLine(p)}</p>
            </section>
          )}
          {/* Real AHL players (assembleAhl.js): their actual 2025-26 AHL season. */}
          {p.ar && (
            <section>
              <div className={`${eyebrow} mb-1.5`}>Real AHL, last season</div>
              <p className="font-mono text-[12.5px] text-white/70">
                {p.pos === 'G' ? `${p.ar.gp} GP · ${p.ar.svp != null ? p.ar.svp.toFixed(3).replace(/^0/, '') : '–'} SV%` : `${p.ar.gp} GP · ${p.ar.g} G · ${p.ar.a} A · ${p.ar.p} P`}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
