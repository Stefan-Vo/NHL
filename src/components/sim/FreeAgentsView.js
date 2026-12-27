'use client';

// Free agents: everyone unsigned, with what they'd ask from the user's club
// for the chosen term. Open all year except the playoffs; the big market is
// the offseason's free-agency days, when AI clubs sign players too.

import { useState } from 'react';
import * as GM from '@/lib/sim/gm';
import { btn, Panel, Segmented } from './ui';
import { th, td, zebra, Money, PlayerCell, ovrOf } from './gmUi';
import NegotiationModal from './NegotiationModal';

const GROUPS = [['all', 'All'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const inGroup = (p, g) => g === 'all' || (g === 'G' ? p.pos === 'G' : g === 'D' ? p.pos === 'D' : p.pos !== 'G' && p.pos !== 'D');

export default function FreeAgentsView({ lg, act, onProfile, header = null }) {
  const [group, setGroup] = useState('all');
  const [talking, setTalking] = useState(null);
  const pool = GM.freeAgents(lg).filter((p) => inGroup(p, group));
  const pr = GM.payroll(lg, lg.user);
  const closed = lg.phase === 'playoffs';
  return (
    <div className="flex flex-col gap-5">
      {header}
      <Panel
        title="Free agents"
        aside={<Segmented label="Position" value={group} onChange={setGroup} options={GROUPS} />}
      >
        <p className="-mt-1 mb-4 text-[12.5px] leading-relaxed text-white/60">
          {closed
            ? 'Signings reopen after the playoffs.'
            : <>Asking prices are for your club at the term each player wants. Open talks to negotiate: how far below the ask a player will go depends on how much he wants to play for you. You have <Money v={pr.space} className="text-white" /> in cap space
              {GM.inOffseason(lg) ? ' and can go up to 10% over the cap during the offseason, but must be under it before the season starts' : ''}.
</>}
        </p>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[700px] text-[12.5px]">
            <thead>
              <tr>
                <th className={th}>Player</th>
                <th className={`${th} text-right`}>OVR</th>
                <th className={th}>Last club</th>
                <th className={th}>Wants</th>
                <th className={`${th} text-right`}>Asking</th>
                <th className={`${th} text-right`}>Interest</th>
                <th className={th}><span className="sr-only">Negotiate</span></th>
              </tr>
            </thead>
            <tbody>
              {pool.slice(0, 120).map((p) => {
                const yrs = GM.preferredTerm(p);
                const ask = GM.requiredPrice(lg, p, yrs);
                const interest = GM.contractInterest(lg, p).score;
                return (
                  <tr key={p.id} className={zebra}>
                    <td className={td}><PlayerCell p={p} onProfile={onProfile} /></td>
                    <td className={`${td} text-right font-mono text-[14px] font-semibold text-white`}>{ovrOf(p)}</td>
                    <td className={`${td} text-white/65`}>{lg.teams[p.lastT]?.name ?? '–'}</td>
                    <td className={`${td} font-mono text-white/70`}>{yrs} {yrs === 1 ? 'yr' : 'yrs'}</td>
                    <td className={`${td} text-right text-white`}><Money v={ask} /></td>
                    <td className={`${td} text-right font-mono ${interest >= 70 ? 'text-emerald-300' : interest >= 50 ? 'text-blue-200' : interest >= 30 ? 'text-amber-200' : 'text-rose-300'}`}>{interest}</td>
                    <td className={`${td} text-right`}>
                      <button
                        type="button"
                        className={btn.small}
                        disabled={closed}
                        onClick={() => setTalking(p.id)}
                      >
                        Negotiate
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!pool.length && (
                <tr>
                  <td colSpan={7} className="px-2 py-6 text-center text-[13px] text-white/55">
                    No free agents{group !== 'all' ? ' at this position' : ''} right now. Contracts expire in the offseason.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      {talking && <NegotiationModal lg={lg} act={act} id={talking} onClose={() => setTalking(null)} onProfile={onProfile} />}
    </div>
  );
}
