'use client';

// The offseason, one step at a time: Cup won -> draft -> re-sign your own
// players -> free agency -> next season. The steps themselves live in gm.js;
// this page shows where you are and the controls for the current step.

import { useState } from 'react';
import { CheckIcon } from '@phosphor-icons/react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { btn, surface, eyebrow, Panel, TeamLogo } from './ui';
import { th, td, zebra, Money, PlayerCell, Notice, runAction, ovrOf, CapBar } from './gmUi';
import DraftView from './DraftView';
import FreeAgentsView from './FreeAgentsView';
import NegotiationModal from './NegotiationModal';

const STEPS = [
  ['done', 'Season wrap-up'],
  ['draft', 'Draft'],
  ['resign', 'Re-sign'],
  ['fa', 'Free agency'],
];

function Stepper({ phase }) {
  const at = STEPS.findIndex(([k]) => k === phase);
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Offseason steps">
      {STEPS.map(([k, label], i) => {
        const done = i < at, now = i === at;
        return (
          <li key={k} className="flex items-center gap-2" aria-current={now ? 'step' : undefined}>
            <span
              className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold ${
                done ? 'bg-blue-600 text-white' : now ? 'border border-blue-400 bg-blue-500/15 text-blue-100' : 'border border-white/15 text-white/55'
              }`}
            >
              {done ? <CheckIcon size={12} weight="bold" /> : i + 1}
            </span>
            <span className={`text-[12.5px] ${now ? 'font-semibold text-white' : done ? 'text-white/70' : 'text-white/55'}`}>{label}</span>
            {i < STEPS.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-6 bg-white/15" />}
          </li>
        );
      })}
    </ol>
  );
}

function WrapUp({ lg, act }) {
  const c = lg.po?.champ;
  const h = lg.history[0];
  return (
    <section className={`${surface} flex flex-col gap-4`}>
      {c && (
        <div className="flex items-center gap-4">
          <TeamLogo ab={c} className="h-12 w-12" />
          <div>
            <div className={eyebrow}>{E.seasonLabelOf(lg.season)} champions</div>
            <div className="text-lg font-semibold text-white">{lg.teams[c].name}</div>
            {h && <div className="text-[12.5px] text-white/60">Final: {h.res} over {lg.teams[h.ru].name}</div>}
          </div>
        </div>
      )}
      <p className="max-w-2xl text-[13px] leading-relaxed text-white/70">
        Starting the offseason takes a year off every contract, retires some veterans and sets the draft order with a lottery. Then you
        draft, decide which of your expiring players to re-sign, and shop in free agency. Trades stay open throughout.
      </p>
      <div>
        <button type="button" className={btn.primary} onClick={() => act((l) => GM.beginOffseason(l))}>
          Start the offseason
        </button>
      </div>
    </section>
  );
}

export function Resign({ lg, act, onProfile }) {
  const [talking, setTalking] = useState(null);
  const [msg, setMsg] = useState(null);
  const P = lg.players;
  const exp = GM.expiringOf(lg, lg.user).sort((a, b) => ovrOf(P[b]) - ovrOf(P[a]));
  const retired = lg.fo.log.filter((l) => l.type === 'retire' && l.teams.includes(lg.user) && l.when.startsWith(`${lg.season + 1} offseason`));
  const pr = GM.payroll(lg, lg.user);
  return (
    <div className="flex flex-col gap-5">
      <section className={`${surface} grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]`}>
        <div>
          <div className={eyebrow}>Re-signing</div>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-white/70">
            These contracts are up. Re-sign who you want to keep; anyone you don&apos;t becomes a free agent. Restricted free
            agents (25 and under) come cheaper. Every deal is a negotiation: how far below his ask a player goes depends on how much he wants to stay. Some unrestricted ones want to test the market, more so if you missed the playoffs; they can still be talked round, at a price.
          </p>
          {retired.length > 0 && <p className="mt-2 text-[12.5px] text-white/60">Retired: {retired.map((r) => r.text.replace(/ retires.*/, '')).join(', ')}.</p>}
        </div>
        <div>
          <div className={`${eyebrow} mb-2`}>{E.seasonLabelOf(GM.capSeason(lg))} payroll</div>
          <CapBar pr={pr} />
        </div>
      </section>
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <Panel title="Expiring contracts" aside={`${exp.length} players`}>
        {exp.length ? (
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[680px] text-[12.5px]">
              <thead>
                <tr>
                  <th className={th}>Player</th>
                  <th className={`${th} text-right`}>OVR</th>
                  <th className={th}>Type</th>
                  <th className={`${th} text-right`}>Was</th>
                  <th className={th}>Wants</th>
                  <th className={`${th} text-right`}>Asking</th>
                  <th className={`${th} text-right`}>Interest</th>
                  <th className={th}><span className="sr-only">Negotiate</span></th>
                </tr>
              </thead>
              <tbody>
                {exp.map((id) => {
                  const p = P[id];
                  const yrs = GM.preferredTerm(p);
                  const ask = GM.requiredPrice(lg, p, yrs);
                  const interest = GM.contractInterest(lg, p).score;
                  return (
                    <tr key={id} className={zebra}>
                      <td className={td}><PlayerCell p={p} onProfile={onProfile} /></td>
                      <td className={`${td} text-right font-mono text-[14px] font-semibold text-white`}>{ovrOf(p)}</td>
                      <td className={`${td} text-white/70`}>{GM.isRfa(p) ? 'RFA' : 'UFA'}</td>
                      <td className={`${td} text-right text-white/65`}><Money v={p.con.cap} /></td>
                      <td className={`${td} font-mono text-white/70`}>{yrs} {yrs === 1 ? 'yr' : 'yrs'}</td>
                      <td className={`${td} text-right text-white`}><Money v={ask} /></td>
                      <td className={`${td} text-right font-mono ${interest >= 70 ? 'text-emerald-300' : interest >= 50 ? 'text-blue-200' : interest >= 30 ? 'text-amber-200' : 'text-rose-300'}`}>{interest}</td>
                      <td className={`${td} text-right`}>
                        <span className="flex items-center justify-end gap-2">
                          {p.walk && <span className="text-[11.5px] text-rose-200">Wants to test the market</span>}
                          <button type="button" className={btn.small} onClick={() => setTalking(id)}>Negotiate</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[12.5px] text-white/60">Nobody left to decide on.</p>
        )}
      </Panel>
      {talking && <NegotiationModal lg={lg} act={act} id={talking} onClose={() => setTalking(null)} onProfile={onProfile} />}
      <div>
        <button type="button" className={btn.primary} onClick={() => act((l) => GM.finishResign(l))}>
          Continue to free agency
        </button>
        {exp.length > 0 && <span className="ml-3 text-[12.5px] text-white/60">{exp.length} unsigned {exp.length === 1 ? 'player' : 'players'} will hit the market.</span>}
      </div>
    </div>
  );
}

function FreeAgencyHeader({ lg, act, onSeasonStart }) {
  const [msg, setMsg] = useState(null);
  const day = lg.fo.faDay;
  const done = day > GM.FA_DAYS;
  const recent = lg.fo.log.filter((l) => l.type === 'sign' && l.when.includes('FA day')).slice(0, 6);
  const blocker = GM.seasonBlocker(lg);
  return (
    <section className={`${surface} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div>
          <div className={eyebrow}>Free agency</div>
          <div className="text-lg font-semibold text-white">{done ? 'The market has settled' : `Day ${day} of ${GM.FA_DAYS}`}</div>
          <div className="text-[12.5px] text-white/60">
            {done ? 'Remaining players can still be signed during the season.' : 'Each day, AI clubs sign players. The best go first.'}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {!done && <button type="button" className={btn.ghost} onClick={() => act((l) => GM.nextFreeAgencyDay(l))}>Next day</button>}
          <button
            type="button"
            className={btn.primary}
            onClick={() => { if (runAction(act, setMsg, (l) => GM.startSeason(l))) onSeasonStart(); }}
          >
            Start {E.seasonLabelOf(lg.season + 1)} season
          </button>
        </div>
      </div>
      {blocker && <Notice msg={{ kind: 'error', text: `Before the season: ${blocker}` }} />}
      <Notice msg={msg} onClose={() => setMsg(null)} />
      {recent.length > 0 && (
        <ul className="flex flex-col gap-1 border-t border-white/[0.06] pt-3 text-[12.5px] text-white/70">
          {recent.map((l, i) => <li key={i}>{l.text}</li>)}
        </ul>
      )}
    </section>
  );
}

export default function OffseasonView({ lg, act, onProfile, onSeasonStart, onOpenTrade }) {
  const phase = lg.phase;
  let body = null;
  if (phase === 'done') body = <WrapUp lg={lg} act={act} />;
  else if (phase === 'draft') body = <DraftView lg={lg} act={act} onProfile={onProfile} onOpenTrade={onOpenTrade} />;
  else if (phase === 'resign') body = <Resign lg={lg} act={act} onProfile={onProfile} />;
  else if (phase === 'fa') body = <FreeAgentsView lg={lg} act={act} onProfile={onProfile} header={<FreeAgencyHeader lg={lg} act={act} onSeasonStart={onSeasonStart} />} />;
  else body = <p className="text-[13px] text-white/60">The offseason starts once the Cup has been won.</p>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-white">{lg.season + 1} offseason</h2>
        <Stepper phase={phase} />
      </div>
      {body}
    </div>
  );
}
