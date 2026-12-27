'use client';

// League transactions: trades, signings, the draft's first round, retirements
// and roster moves, newest first.

import { useState } from 'react';
import { Panel, Segmented, TeamLogo } from './ui';

const FILTERS = [['all', 'All'], ['mine', 'My club'], ['trade', 'Trades'], ['sign', 'Signings'], ['draft', 'Draft'], ['staff', 'Coaches'], ['retire', 'Retirements']];
const TYPE = {
  trade: ['Trade', 'border-blue-400/30 bg-blue-400/10 text-blue-200'],
  sign: ['Signing', 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'],
  fa: ['Free agent', 'border-amber-400/30 bg-amber-400/10 text-amber-200'],
  draft: ['Draft', 'border-sky-400/30 bg-sky-400/10 text-sky-200'],
  retire: ['Retired', 'border-white/15 bg-white/[0.05] text-white/70'],
  release: ['Release', 'border-rose-400/30 bg-rose-400/10 text-rose-200'],
  move: ['Roster', 'border-white/15 bg-white/[0.05] text-white/70'],
  phase: ['League', 'border-white/15 bg-white/[0.05] text-white/70'],
  staff: ['Coaching', 'border-violet-300/30 bg-violet-300/10 text-violet-100'],
  facility: ['Facilities', 'border-amber-300/30 bg-amber-300/10 text-amber-100'],
  dev: ['Prospects', 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'],
};

export default function TransactionsView({ lg }) {
  const [filter, setFilter] = useState('all');
  const list = lg.fo.log.filter((l) =>
    filter === 'all' ? true : filter === 'mine' ? l.teams.includes(lg.user) : filter === 'sign' ? l.type === 'sign' || l.type === 'fa' : l.type === filter
  );
  return (
    <Panel title="Transactions" aside={<Segmented label="Filter" value={filter} onChange={setFilter} options={FILTERS} />}>
      {list.length ? (
        <ol className="flex flex-col">
          {list.slice(0, 200).map((l, i) => {
            const [label, style] = TYPE[l.type] ?? TYPE.phase;
            return (
              <li key={i} className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-t border-white/[0.05] py-2.5 first:border-0 sm:grid-cols-[200px_88px_minmax(0,1fr)]">
                <span className="hidden font-mono text-[11px] text-white/55 sm:block">{l.when}</span>
                <span>
                  <span className={`inline-flex rounded-md border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${style}`}>{label}</span>
                </span>
                <span className="flex min-w-0 items-start gap-2 text-[13px] text-white/85">
                  <span className="flex shrink-0 -space-x-1.5 pt-0.5">
                    {l.teams.slice(0, 2).map((ab) => <TeamLogo key={ab} ab={ab} className="h-5 w-5" />)}
                  </span>
                  <span className="min-w-0">
                    {l.text}
                    <span className="block font-mono text-[11px] text-white/50 sm:hidden">{l.when}</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-[13px] text-white/60">
          Nothing yet. AI clubs trade as the season goes, most of all in the week before the deadline.
        </p>
      )}
    </Panel>
  );
}
