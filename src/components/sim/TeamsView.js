'use client';

// League > Teams: any club's lines, roster and contracts, prospects and
// picks, with a "Trade for" button on each player.

import { DIVISIONS } from '@/lib/teams';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { staffOf, moraleLabel, staffPhoto } from '@/lib/sim/staff';
import { btn, surface, eyebrow, Panel, TeamLogo, Headshot } from './ui';
import { th, td, zebra, Money, StatusBadge, PotentialBadge, PlayerCell, ContractCells, CapBar, byPosThenOvr, ovrOf } from './gmUi';

const MODE_LABEL = { rebuild: 'Rebuilding', contend: 'Contending', middle: 'In the mix' };

function TeamGrid({ lg, value, onPick }) {
  return (
    <section className={surface} aria-label="Choose a club">
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {DIVISIONS.map((div) => (
          <div key={div.name}>
            <div className={`${eyebrow} mb-1.5`}>{div.name}</div>
            <ul className="flex flex-col gap-0.5">
              {E.sortTeams(lg, div.teams.map((t) => t.slug)).map((ab) => (
                <li key={ab}>
                  <button
                    type="button"
                    aria-pressed={value === ab}
                    onClick={() => onPick(ab)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                      value === ab ? 'bg-blue-500/15 text-white ring-1 ring-inset ring-blue-500/50' : 'text-white/75 hover:bg-white/[0.05]'
                    }`}
                  >
                    <TeamLogo ab={ab} className="h-5 w-5" />
                    <span className="min-w-0 flex-1 truncate">{lg.teams[ab].name}{ab === lg.user ? ' (you)' : ''}</span>
                    <span className="font-mono text-[11px] text-white/55">{E.pts(lg.rec[ab])}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function LineChip({ p, onProfile }) {
  if (!p) return <span className="rounded-lg border border-dashed border-white/10 px-2 py-1.5 text-[12px] text-white/40">Empty</span>;
  return (
    <button
      type="button"
      onClick={() => onProfile(p.id)}
      className="flex min-w-0 items-center gap-2 rounded-lg bg-white/[0.04] px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-blue-500/60"
    >
      <Headshot src={p.head} seed={p.id} className="hidden h-6 w-6 md:block" />
      <span className="min-w-0 flex-1 truncate text-[12px] text-white" title={p.n}>{p.n}</span>
      <span className="font-mono text-[12px] font-semibold text-white/80">{ovrOf(p)}</span>
    </button>
  );
}

function Lines({ lg, ab, onProfile }) {
  const t = lg.teams[ab];
  const P = lg.players;
  const row = (label, ids) => (
    <div key={label} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-white/55">{label}</span>
      <div className={`grid gap-1.5 ${ids.length === 3 ? 'grid-cols-3' : ids.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {ids.map((id, i) => <LineChip key={id ?? i} p={P[id]} onProfile={onProfile} />)}
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5">
      {[0, 1, 2, 3].map((i) => row(`F${i + 1}`, [0, 1, 2].map((k) => t.fwd[i * 3 + k])))}
      <div className="h-1" />
      {[0, 1, 2].map((i) => row(`D${i + 1}`, [0, 1].map((k) => t.def[i * 2 + k])))}
      <div className="h-1" />
      {row('G', [t.g[t.starter || 0]])}
    </div>
  );
}

function RosterTable({ lg, ids, onProfile, onTradeFor, mine }) {
  const P = lg.players;
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[640px] text-[12.5px]">
        <thead>
          <tr>
            <th className={th}>Player</th>
            <th className={`${th} text-right`}>OVR</th>
            <th className={th}>Potential</th>
            <th className={`${th} text-right`}>Cap hit</th>
            <th className={th}>Through</th>
            <th className={th}>Status</th>
            {!mine && <th className={th}><span className="sr-only">Trade</span></th>}
          </tr>
        </thead>
        <tbody>
          {ids.slice().sort(byPosThenOvr(P)).map((id) => {
            const p = P[id];
            return (
              <tr key={id} className={zebra}>
                <td className={td}><PlayerCell p={p} onProfile={onProfile} sub={p.dr ? `${p.dr.y} #${p.dr.n}` : null} /></td>
                <td className={`${td} text-right font-mono text-[14px] font-semibold text-white`}>{ovrOf(p)}</td>
                <td className={td}><PotentialBadge p={p} /></td>
                <ContractCells lg={lg} p={p} />
                <td className={td}><StatusBadge p={p} /></td>
                {!mine && (
                  <td className={`${td} text-right`}>
                    <button type="button" className={btn.small} onClick={() => onTradeFor(p.t, id)}>Trade for</button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function TeamsView({ lg, team, setTeam, onProfile, onTradeFor }) {
  const ab = team && lg.teams[team] ? team : Object.keys(lg.teams).find((x) => x !== lg.user);
  const t = lg.teams[ab];
  const r = E.teamRatings(lg, ab);
  const pr = GM.payroll(lg, ab);
  const mine = ab === lg.user;
  const picks = GM.picksOf(lg, ab);
  return (
    <div className="flex flex-col gap-5">
      <TeamGrid lg={lg} value={ab} onPick={setTeam} />

      <section className={`${surface} relative grid gap-5 overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]`}>
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: t.accent }} />
        <div className="flex min-w-0 items-center gap-4">
          <TeamLogo ab={ab} className="h-14 w-14" />
          <div className="min-w-0">
            <div className={eyebrow}>{t.conf} · {t.div} · {MODE_LABEL[GM.teamMode(lg, ab)]}</div>
            <h2 className="truncate text-2xl font-semibold text-white">{t.name}</h2>
            <div className="font-mono text-[12.5px] text-white/60">
              {E.recStr(lg, ab)} · {E.pts(lg.rec[ab])} pts · OVR {r.ovr} · OFF {r.off} · DEF {r.def} · G {r.g}
            </div>
            {lg.staff && (() => {
              const s = staffOf(lg, ab);
              return (
                <div className="mt-1 text-[12px] text-white/65">
                  {GM.gmOf(lg, ab) && <>GM <span className="text-white">{GM.gmOf(lg, ab).n}</span> ({GM.gmOf(lg, ab).traits.map((x) => GM.GM_TRAITS[x].label).join(', ')}) · </>}
                  Head coach {s.hc ? (
                    <span className="inline-flex items-center gap-1.5 align-middle">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={staffPhoto(s.hc)} alt="" className="h-5 w-5 rounded-full object-cover object-[50%_20%]" />
                      <span className="text-white">{s.hc.n} ({s.hc.ovr})</span>
                    </span>
                  ) : 'vacant'}
                  {s.sc && <> · Scouting {s.sc.ovr}</>} · Morale {moraleLabel(t.morale ?? 50)}
                </div>
              );
            })()}
          </div>
        </div>
        <div>
          <div className={`${eyebrow} mb-2`}>Payroll</div>
          <CapBar pr={pr} />
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title="Lines" aside="Top of the lineup card">
          <Lines lg={lg} ab={ab} onProfile={onProfile} />
        </Panel>
        <Panel title="Draft picks" aside={`${picks.length} owned`}>
          {picks.length ? (
            <ul className="flex flex-col gap-1 text-[12.5px]">
              {picks.map((pk) => (
                <li key={pk.id} className="flex items-center gap-2 text-white/80">
                  <TeamLogo ab={pk.o} className="h-5 w-5" />
                  <span className="flex-1">{GM.pickLabel(lg, pk)}</span>
                  {pk.y === lg.season + 1 && <span className="font-mono text-[11px] text-white/55">proj. #{GM.projectedSlot(lg, pk)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-white/55">No picks in the next two drafts.</p>
          )}
        </Panel>
      </div>

      <Panel title="Roster & contracts" aside={`${GM.rosterIds(t).length} on the roster`}>
        <RosterTable lg={lg} ids={GM.rosterIds(t)} onProfile={onProfile} onTradeFor={onTradeFor} mine={mine} />
      </Panel>

      <Panel title="Minors & prospects" aside={`${t.pros.length} players`}>
        {t.pros.length ? (
          <RosterTable lg={lg} ids={t.pros} onProfile={onProfile} onTradeFor={onTradeFor} mine={mine} />
        ) : (
          <p className="text-[12.5px] text-white/55">Nobody in the system yet. Draft picks land here.</p>
        )}
      </Panel>
    </div>
  );
}

