'use client';

// Farm team: the user's AHL affiliate (src/lib/sim/ahl.js). Its record and
// coach, its players' AHL numbers with call-ups, the four division
// standings, league leaders, the Calder Cup, and the waiver wire, where the
// user can claim players other clubs have put on waivers.

import { useState } from 'react';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import * as A from '@/lib/sim/ahl';
import * as ST from '@/lib/sim/staff';
import { btn, surface, eyebrow, Panel, Segmented, TeamLogo } from './ui';
import { th, td, zebra, PlayerCell, StatusBadge, Notice, runAction, Money } from './gmUi';

const pct3 = (s) => (s.sa ? ((s.sa - s.ga) / s.sa).toFixed(3).replace(/^0/, '') : '–');
const gaa = (s) => (s.gp ? (s.ga / s.gp).toFixed(2) : '–');
const recLine = (r) => `${r.w}-${r.l}-${r.otl}`;

// The affiliate's record, place, coach and last ten results.
function Header({ lg, onNav }) {
  const ab = lg.user;
  const aff = A.affiliateOf(lg, ab);
  const r = lg.ahl?.rec?.[ab] ?? { gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0 };
  const place = A.divisionOf(lg, aff.div).indexOf(ab) + 1;
  const coach = ST.supportOf(lg, ab, 'ahl')[0] ?? null;
  const last = (lg.ahl?.log?.[ab] ?? []).slice(-10);
  const left = (lg.ahl?.days ?? []).filter((d) => d >= lg.day).length;
  return (
    <section className={`${surface} flex flex-wrap items-center gap-x-8 gap-y-4`}>
      <div className="flex min-w-0 items-center gap-3">
        <TeamLogo ab={ab} className="h-12 w-12" />
        <div className="min-w-0">
          <div className={eyebrow}>AHL affiliate · {aff.div} Division</div>
          <h2 className="truncate text-[20px] font-semibold text-white">{aff.name}</h2>
          <div className="text-[12.5px] text-white/60">
            {r.gp ? <>{recLine(r)} · <span className="text-white">{A.ahlPts(r)} pts</span> · {place}{place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'} in the {aff.div}</> : 'Season not started'}
            {lg.phase === 'regular' && ` · ${left} games left`}
          </div>
        </div>
      </div>
      <div className="text-[12.5px]">
        <div className="text-white/55">Head coach</div>
        <div className="text-white">{coach ? `${coach.n} · ${coach.ovr}` : 'Vacant'}</div>
        {onNav && <button type="button" onClick={() => onNav('staff')} className="mt-0.5 text-[11.5px] text-blue-300 hover:underline">{coach ? 'Change on Coaches & scouts' : 'Hire one on Coaches & scouts'}</button>}
      </div>
      {last.length > 0 && (
        <div className="text-[12.5px]">
          <div className="text-white/55">Last {last.length}</div>
          <div className="mt-1 flex gap-1" aria-label="Recent results">
            {last.map((g, i) => {
              const won = g.gf > g.ga;
              return (
                <span key={i} title={`${won ? 'W' : g.ot ? `${g.ot}L` : 'L'} ${g.gf}-${g.ga} ${g.home ? 'vs' : 'at'} ${A.affiliateOf(lg, g.opp).name}`}
                  className={`grid h-5 w-5 place-items-center rounded text-[10px] font-semibold ${won ? 'bg-emerald-500/20 text-emerald-200' : g.ot ? 'bg-amber-500/15 text-amber-200' : 'bg-rose-500/15 text-rose-200'}`}>
                  {won ? 'W' : g.ot ? 'O' : 'L'}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

// The affiliate's players with their AHL numbers, best first, and call-ups.
function Roster({ lg, act, setMsg, onProfile }) {
  const [group, setGroup] = useState('sk');
  const P = lg.players;
  const ids = lg.teams[lg.user].pros.filter((id) => P[id] && (group === 'g') === (P[id].pos === 'G'));
  const s = (p) => p.ah ?? {};
  const sorted = ids.map((id) => P[id]).sort((a, b) => (group === 'g' ? (s(b).gp ?? 0) - (s(a).gp ?? 0) : ((s(b).g ?? 0) + (s(b).a ?? 0)) - ((s(a).g ?? 0) + (s(a).a ?? 0))) || (b.ovr ?? 0) - (a.ovr ?? 0));
  const cols = group === 'g' ? ['GP', 'W', 'L', 'OTL', 'SV%', 'GAA', 'SO'] : ['GP', 'G', 'A', 'P', 'SOG', 'HIT', 'PIM'];
  const vals = (p) => {
    const x = s(p);
    return group === 'g' ? [x.gp ?? 0, x.w ?? 0, x.l ?? 0, x.otl ?? 0, pct3(x), gaa(x), x.so ?? 0] : [x.gp ?? 0, x.g ?? 0, x.a ?? 0, (x.g ?? 0) + (x.a ?? 0), x.sog ?? 0, x.hit ?? 0, x.pim ?? 0];
  };
  return (
    <Panel title="Roster" aside={<Segmented label="Players" value={group} onChange={setGroup} options={[['sk', 'Skaters'], ['g', 'Goalies']]} />}>
      <p className="-mt-1 mb-3 text-[12.5px] text-white/60">
        Your minor leaguers: prospects, players you&apos;ve sent down, and AHL depth players on AHL-only contracts (they don&apos;t count against the cap, and sign a one-year NHL deal at the minimum if called up). Young players who play a lot here develop faster.
      </p>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[12.5px]">
          <thead>
            <tr>
              <th className={th}>Player</th>
              <th className={`${th} text-right`}>OVR</th>
              {cols.map((c) => <th key={c} className={`${th} text-right`}>{c}</th>)}
              <th className={th}>Deal</th>
              <th className={`${th} text-right`}><span className="sr-only">Moves</span></th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.id} className={zebra}>
                <td className={td}><PlayerCell p={p} onProfile={onProfile} sub={p.dr ? `${p.dr.y} #${p.dr.n}` : null} /></td>
                <td className={`${td} text-right font-mono font-semibold text-white`}>{p.ovr}</td>
                {vals(p).map((v, i) => <td key={i} className={`${td} text-right font-mono text-white/80`}>{v}</td>)}
                <td className={td}>
                  {p.wv ? <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-200">On waivers</span> : <StatusBadge p={p} />}
                  {p.con && p.con.yrs > 0 && <span className="ml-1.5 text-white/55"><Money v={p.con.cap} /></span>}
                </td>
                <td className={`${td} text-right`}>
                  <button type="button" className={`${btn.small} disabled:cursor-not-allowed disabled:opacity-40`} disabled={!!p.wv} onClick={() => runAction(act, setMsg, (l) => GM.callUp(l, p.id), `${p.n} called up.`)}>Call up</button>
                </td>
              </tr>
            ))}
            {!sorted.length && <tr><td colSpan={cols.length + 4} className="px-2 py-6 text-center text-white/55">Nobody here.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Standings({ lg }) {
  return (
    <Panel title="Standings" aside="Top four in each division make the playoffs">
      <div className="grid gap-5 xl:grid-cols-2">
        {A.AHL_DIV_ORDER.map((div) => (
          <div key={div}>
            <div className={`${eyebrow} mb-1.5`}>{div} · {A.AHL_DIVS[div]}</div>
            <table className="w-full text-[12.5px]">
              <thead>
                <tr><th className={th}>Team</th>{['GP', 'W', 'L', 'OTL', 'PTS'].map((c) => <th key={c} className={`${th} text-right`}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {A.divisionOf(lg, div).map((ab, i) => {
                  const r = lg.ahl?.rec?.[ab] ?? { gp: 0, w: 0, l: 0, otl: 0 };
                  const mine = ab === lg.user;
                  return (
                    <tr key={ab} className={`border-t ${i === 4 ? 'border-white/25' : 'border-white/[0.05]'} ${mine ? 'bg-blue-500/[0.09]' : ''}`}>
                      <td className="py-1.5 pr-2"><span className="flex min-w-0 items-center gap-2"><TeamLogo ab={ab} className="h-5 w-5" /><span className={`truncate ${mine ? 'font-semibold text-white' : 'text-white/80'}`}>{A.affiliateOf(lg, ab).name}</span></span></td>
                      {[r.gp, r.w, r.l, r.otl].map((v, j) => <td key={j} className="py-1.5 text-right font-mono text-white/70">{v}</td>)}
                      <td className="py-1.5 text-right font-mono font-semibold text-white">{A.ahlPts(r)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Leaders({ lg, onProfile }) {
  const P = (by) => A.ahlLeaders(lg, by, 5);
  const list = (title, ps, val) => (
    <div>
      <div className={`${eyebrow} mb-1.5`}>{title}</div>
      <ol className="flex flex-col gap-1.5">
        {ps.map((p, i) => (
          <li key={p.id} className="flex items-center gap-2 text-[12.5px]">
            <span className="w-4 text-right font-mono text-white/45">{i + 1}</span>
            <span className="min-w-0 flex-1"><PlayerCell p={p} onProfile={onProfile} sub={A.affiliateOf(lg, p.t).code} /></span>
            <span className="font-mono font-semibold text-white">{val(p)}</span>
          </li>
        ))}
        {!ps.length && <li className="text-[12.5px] text-white/50">No games yet.</li>}
      </ol>
    </div>
  );
  return (
    <Panel title="League leaders">
      <div className="grid gap-5 md:grid-cols-3">
        {list('Points', P('p'), (p) => p.ah.g + p.ah.a)}
        {list('Goals', P('g'), (p) => p.ah.g)}
        {list('Save percentage', A.ahlGoalies(lg, 5), (p) => pct3(p.ah))}
      </div>
    </Panel>
  );
}

function CalderCup({ lg }) {
  const po = lg.ahl?.po;
  const name = (ab) => (ab ? A.affiliateOf(lg, ab).name : 'TBD');
  return (
    <Panel title="Calder Cup" aside={po?.champ ? `${E.seasonLabelOf(lg.season)} champions: ${name(po.champ)}` : 'Played when the NHL regular season ends'}>
      {po ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {po.rounds.map((round, i) => (
            <div key={i}>
              <div className={`${eyebrow} mb-1.5`}>{A.ROUND_NAMES_AHL[i]}</div>
              <ul className="flex flex-col gap-1.5 text-[12.5px]">
                {round.map((se, j) => (
                  <li key={j} className={`rounded-lg px-2.5 py-1.5 ${se.hi === lg.user || se.lo === lg.user ? 'bg-blue-500/10' : 'bg-white/[0.03]'}`}>
                    <span className="text-white">{name(se.w)}</span>
                    {se.lo && <span className="text-white/55"> over {name(se.w === se.hi ? se.lo : se.hi)}, {Math.max(se.hw, se.lw)}–{Math.min(se.hw, se.lw)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[12.5px] text-white/60">The top four in each division meet in best-of-five division semifinals and finals, then best-of-seven conference finals and the Calder Cup Final.</p>
      )}
      {(lg.ahl?.hist?.length ?? 0) > 0 && (
        <div className="mt-4">
          <div className={`${eyebrow} mb-1.5`}>Past champions</div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-white/70">
            {lg.ahl.hist.slice(0, 10).map((h) => <li key={h.season}><span className="font-mono text-white/50">{E.seasonLabelOf(h.season)}</span> {name(h.champ)}</li>)}
          </ul>
        </div>
      )}
    </Panel>
  );
}

// Everyone on waivers now; the user can claim (or take back a claim).
function WaiverWire({ lg, act, setMsg, onProfile }) {
  const wire = GM.waiverWire(lg).filter((w) => w.from !== lg.user);
  const mine = GM.waiverWire(lg).filter((w) => w.from === lg.user);
  const priority = GM.waiverOrder(lg).indexOf(lg.user) + 1;
  return (
    <Panel title="Waiver wire" aside={`Your claim priority: ${priority} of ${Object.keys(lg.teams).length}`}>
      <p className="-mt-1 mb-3 text-[12.5px] text-white/60">
        In the regular season, a player who isn&apos;t waiver-exempt can only go down through waivers: he spends a day on the wire, and any club can claim him, contract and all. The club lowest in the standings that claims him gets him. You need the cap room and a roster spot to claim.
      </p>
      {mine.length > 0 && <p className="mb-3 text-[12.5px] text-amber-200">Yours on waivers: {mine.map((w) => w.p.n).join(', ')}. If nobody claims {mine.length > 1 ? 'them' : 'him'}, {mine.length > 1 ? 'they report' : 'he reports'} to {A.affiliateOf(lg, lg.user).name}.</p>}
      {wire.length ? (
        <ul className="flex flex-col gap-2">
          {wire.map(({ p, from, claimed }) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2 text-[12.5px]">
              <span className="min-w-0 flex-1"><PlayerCell p={p} onProfile={onProfile} sub={`from ${lg.teams[from].name}`} /></span>
              <span className="font-mono text-white">{p.ovr}</span>
              <span className="text-white/60">{p.con ? <><Money v={p.con.cap} /> × {p.con.yrs}</> : '–'}</span>
              {claimed ? (
                <button type="button" className={btn.small} onClick={() => runAction(act, setMsg, (l) => GM.claimOffWaivers(l, p.id, false), `Claim on ${p.n} withdrawn.`)}>Withdraw claim</button>
              ) : (
                <button type="button" className={btn.small} onClick={() => runAction(act, setMsg, (l) => GM.claimOffWaivers(l, p.id), `Claim put in on ${p.n}. It's decided after the next day's games.`)}>Claim</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-white/50">Nobody on waivers right now.</p>
      )}
    </Panel>
  );
}

export default function AhlView({ lg, act, onProfile, onNav }) {
  const [msg, setMsg] = useState(null);
  if (!lg.ahl) return null;
  return (
    <div className="flex flex-col gap-5">
      <Header lg={lg} onNav={onNav} />
      <Notice msg={msg} onClose={() => setMsg(null)} />
      <WaiverWire lg={lg} act={act} setMsg={setMsg} onProfile={onProfile} />
      <Roster lg={lg} act={act} setMsg={setMsg} onProfile={onProfile} />
      <div className="grid gap-5 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Standings lg={lg} />
        <div className="flex flex-col gap-5">
          <Leaders lg={lg} onProfile={onProfile} />
          <CalderCup lg={lg} />
        </div>
      </div>
    </div>
  );
}
