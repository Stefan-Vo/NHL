'use client';

// Roster & cap: the user's NHL roster and minor leaguers with their
// contracts, the cap picture for the next few seasons, and the moves a GM
// makes day to day (call up, send down, release).

import { useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as E from '@/lib/sim/engine';
import * as GM from '@/lib/sim/gm';
import { btn, surface, eyebrow, Panel, Segmented, Collapsible, avatarFor, posOf } from './ui';
import { NHL_TEAMS } from '@/lib/teams';
import { expectedCeiling, currentTier } from '@/lib/sim/potential';
import { affiliateOf } from '@/lib/sim/ahl';
import { th, td, zebra, Money, StatusBadge, PotentialBadge, PlayerCell, ContractCells, CapBar, Notice, runAction, byPosThenOvr, ovrOf, TIER_COLOR } from './gmUi';

function CapSummary({ lg }) {
  const pr = GM.payroll(lg, lg.user);
  const t = lg.teams[lg.user];
  const future = GM.commitments(lg, lg.user, 4);
  const dead = lg.fo.dead[lg.user] ?? [];
  return (
    <section className={`${surface} grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]`}>
      <div>
        <div className={eyebrow}>{E.seasonLabelOf(GM.capSeason(lg))} cap</div>
        <div className="mt-3">
          <CapBar pr={pr} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-4">
          {[
            ['NHL roster', <Money key="r" v={pr.roster} />],
            ['Buried in minors', <Money key="b" v={pr.buried} />],
            ['Dead money', <Money key="d" v={pr.dead} />],
            ['Cap floor', <Money key="f" v={pr.floor} />],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-white/55">{k}</dt>
              <dd className="text-white">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[12px] text-white/55">
          Roster {GM.rosterIds(t).length}/{GM.ROSTER_MAX} · Minors {t.pros.length}
          {dead.length > 0 && ` · Buyouts: ${dead.map((d) => `${d.n} (${GM.fmtMoney(d.cap)}, ${d.yrs} more)`).join(', ')}`}
        </p>
      </div>
      <div>
        <div className={eyebrow}>Committed</div>
        <table className="mt-2 w-full text-[12.5px]">
          <tbody>
            {future.map((f) => (
              <tr key={f.season} className="border-t border-white/[0.05] first:border-0">
                <td className="py-1.5 font-mono text-white/70">{E.seasonLabelOf(f.season)}</td>
                <td className="py-1.5 text-right text-white"><Money v={f.total} /></td>
                <td className="py-1.5 text-right text-white/55">of <Money v={f.cap} /></td>
                <td className="py-1.5 text-right text-emerald-300"><Money v={f.cap - f.total} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11.5px] text-white/50">Last column is room left for re-signings and new players.</p>
      </div>
    </section>
  );
}

// The selected player's deal in full: what it costs each season against that
// season's cap, how it compares with his market value, what happens when it
// ends, and what moving him would cost.
function ContractDetail({ lg, p, onRoster, onClose, onProfile, onTrade }) {
  const season = GM.capSeason(lg);
  const con = p.con && p.con.yrs > 0 ? p.con : null;
  const age = p.age ?? 27;
  const market = GM.marketValue(lg, p);
  const years = con ? Array.from({ length: con.yrs }, (_, k) => ({ s: season + k, cap: GM.capOf(season + k), age: age + k })) : [];
  // Age at the summer he's due a new deal, which decides RFA or UFA.
  const endAge = con ? age + con.yrs - 1 : age;
  const endsAs = GM.isRfa({ age: endAge }) ? 'RFA' : 'UFA';
  const nextYrs = GM.preferredTerm(p);
  const nextAsk = GM.requiredPrice(lg, p, nextYrs);
  const cost = GM.releaseCost(lg, p);
  const diff = con ? market - con.cap : 0;
  const maxShare = GM.maxSalary(season) / GM.capOf(season);
  return (
    <section
      aria-label={`${p.n} contract`}
      className="grid min-w-0 overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02] md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[230px_minmax(0,1fr)]"
    >
      <PlayerPortrait p={p} />

      <div className="flex min-w-0 flex-col gap-3.5 p-4 lg:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className={eyebrow}>Contract · {onRoster ? 'NHL roster' : 'Minors'}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <h2 className="truncate text-[18px] font-semibold leading-tight text-white">{p.n}</h2>
            <StatusBadge p={p} />
            {con?.elc && !GM.contractStatus(p) && <span className="text-[11px] text-white/55">Entry-level</span>}
          </div>
          <div className="mt-1 text-[12.5px] text-white/60">
            {posOf(p)} · {age} · <span className="font-mono text-white">{ovrOf(p)}</span> OVR · <span className={TIER_COLOR[currentTier(p)]}>{currentTier(p)}</span>
            {p.dr ? ` · drafted ${p.dr.y} #${p.dr.n}` : ''}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" className={btn.small} onClick={() => onProfile(p.id)}>Profile</button>
          <button type="button" className={btn.small} onClick={() => onTrade(p.id)}>Shop</button>
          <button type="button" className={btn.small} onClick={onClose} aria-label="Close contract details">✕</button>
        </div>
      </div>

      {con ? (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[12.5px] lg:grid-cols-4">
            <div>
              <dt className="text-white/55">Cap hit</dt>
              <dd className="text-[15px] text-white"><Money v={con.cap} /></dd>
              <dd className="text-[11.5px] text-white/50">{pct(con.cap / GM.capOf(season))} of the {E.seasonLabelOf(season)} cap</dd>
            </div>
            <div>
              <dt className="text-white/55">Term left</dt>
              <dd className="text-[15px] text-white">{con.yrs} {con.yrs === 1 ? 'season' : 'seasons'}</dd>
              <dd className="text-[11.5px] text-white/50">through {E.seasonLabelOf(GM.contractEnds(lg, p))} · <Money v={con.cap * con.yrs} /> total</dd>
            </div>
            <div>
              <dt className="text-white/55">Market value</dt>
              <dd className="text-[15px] text-white"><Money v={market} /></dd>
              <dd className={`text-[11.5px] ${Math.abs(diff) < 0.25 ? 'text-white/50' : diff > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                {Math.abs(diff) < 0.25 ? 'Paid about right' : diff > 0 ? `${GM.fmtMoney(diff)} a year under value` : `${GM.fmtMoney(-diff)} a year over value`}
              </dd>
            </div>
            <div>
              <dt className="text-white/55">When it ends</dt>
              <dd className="text-[15px] text-white">{endsAs} at {endAge}</dd>
              <dd className="text-[11.5px] text-white/50">
                {endsAs === 'RFA' ? 'Club keeps his rights' : 'Free to sign anywhere'}
              </dd>
            </div>
          </dl>

          {/* The hit is the same every year, so the strip shows what changes:
              his age and the share of a rising cap. */}
          <ol className="flex gap-1.5 overflow-x-auto text-[11px]" aria-label="Year by year">
            {years.map((y) => (
              <li key={y.s} className="min-w-[78px] flex-1">
                <div className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, (con.cap / y.cap / maxShare) * 100)}%` }} />
                </div>
                <div className="mt-1 font-mono text-white/75">{E.seasonLabelOf(y.s)}</div>
                <div className="text-white/45">{pct(con.cap / y.cap)} · age {y.age}</div>
              </li>
            ))}
            <li className="min-w-[110px] flex-[1.4]">
              <div className="h-1 rounded-full border border-dashed border-white/20" />
              <div className="mt-1 text-white/75">{endsAs} {GM.contractEnds(lg, p) + 1}</div>
              <div className="text-white/45">asks ~<Money v={nextAsk} /> × {nextYrs}</div>
            </li>
          </ol>
        </>
      ) : (
        <p className="text-[12.5px] text-white/60">
          {p.con
            ? `His contract has run out. Re-sign him from the Offseason page before free agency, or he walks. He'd ask about ${GM.fmtMoney(nextAsk)} for ${nextYrs} ${nextYrs === 1 ? 'season' : 'seasons'}.`
            : p.ahlc
              ? `On an AHL-only contract with ${affiliateOf(lg, p.t).name}. He costs nothing against the cap; called up, he signs a one-year NHL deal at the league minimum.`
              : 'Unsigned draft pick. He costs nothing until he signs an entry-level deal, which happens when you call him up.'}
        </p>
      )}

      {con && (
        <div className="mt-auto flex flex-wrap gap-x-6 gap-y-1 border-t border-white/[0.06] pt-2.5 text-[12px] text-white/60">
          {onRoster ? (
            <span>Send down: <span className="text-emerald-300">−<Money v={Math.min(con.cap, GM.BURY)} /></span> this season</span>
          ) : (
            <span>Buried: <Money v={Math.max(0, con.cap - GM.BURY)} className="text-white" /> still counts</span>
          )}
          <span>
            Buyout: {cost.cap ? <><Money v={cost.cap} className="text-white" /> dead cap × {cost.yrs} seasons (<Money v={cost.cap * cost.yrs} /> total)</> : 'no cap cost'}
          </span>
        </div>
      )}
      </div>
    </section>
  );
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;

// The left side of the contract card: his photo filling the column over a
// wash of his club's colour (the sanctioned team-identity use, see CLAUDE.md),
// with the club logo and his number faint behind him. Players without an NHL
// photo get the same generic headshot they have everywhere else.
function PlayerPortrait({ p }) {
  const [failed, setFailed] = useState(false);
  const src = p.head && !failed ? p.head : avatarFor(p.id)[0];
  const club = NHL_TEAMS.find((x) => x.slug === p.t);
  const tint = club?.accent ?? '#3b82f6';
  return (
    <div
      className="relative h-[200px] overflow-hidden border-b border-white/[0.06] md:h-auto md:min-h-[200px] md:border-b-0 md:border-r"
      style={{ background: `radial-gradient(120% 90% at 50% 100%, ${tint}55, transparent 70%), linear-gradient(180deg, #0d0f14, #070b12)` }}
    >
      {/* Photo, number and logo share one box so they stay together. */}
      {/* On a phone the column is a wide strip, so the square sits centred;
          beside the details it fills the column, cropped from the top. */}
      <div className="absolute bottom-0 left-1/2 aspect-square h-full -translate-x-1/2 md:inset-0 md:aspect-auto md:w-full md:translate-x-0">
        {club && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`https://assets.nhle.com/logos/nhl/svg/${club.slug}_light.svg`} alt="" aria-hidden="true" className="pointer-events-none absolute right-1 top-2 h-[34%] w-[34%] object-contain opacity-[0.1]" />
        )}
        {p.no != null && (
          <span aria-hidden="true" className="pointer-events-none absolute left-2 top-2 font-mono text-[48px] font-bold leading-none text-white/[0.08]">
            {p.no}
          </span>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={src}
          src={src}
          alt={p.n}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-contain object-bottom md:object-cover md:object-top"
        />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#070b12]/80 to-transparent" />
    </div>
  );
}

// A player's AHL season so far, short: games and points, or a goalie's
// games and save percentage.
function ahlLine(p) {
  const s = p.ah;
  if (!s?.gp) return '–';
  if (p.pos === 'G') return `${s.gp} GP · ${s.sa ? ((s.sa - s.ga) / s.sa).toFixed(3).replace(/^0/, '') : '–'}`;
  return `${s.gp} GP · ${s.g + s.a} P`;
}

function RosterTable({ lg, act, ids, where, onProfile, onTrade, setMsg, selected, onSelect }) {
  const P = lg.players;
  const [confirm, setConfirm] = useState(null);
  const sorted = ids.slice().sort(byPosThenOvr(P));
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[720px] text-[12.5px]">
        <thead>
          <tr>
            <th className={th}>Player</th>
            <th className={`${th} text-right`}>OVR</th>
            <th className={th}>Potential</th>
            <th className={`${th} text-right`}>Cap hit</th>
            <th className={th}>Through</th>
            <th className={th}>Status</th>
            <th className={th}>AHL</th>
            <th className={`${th} text-right`}>Moves</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((id) => {
            const p = P[id];
            const cost = GM.releaseCost(lg, p);
            const isSel = selected === id;
            return (
              <tr
                key={id}
                aria-selected={isSel}
                tabIndex={0}
                // Clicks on the row's own buttons (name, moves) do their own thing.
                onClick={(e) => !e.target.closest('button') && onSelect(isSel ? null : id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                  e.preventDefault();
                  onSelect(isSel ? null : id);
                }}
                className={`cursor-pointer outline-none transition-colors focus-visible:bg-white/[0.04] ${isSel ? 'border-t border-white/[0.05] bg-blue-500/[0.09] shadow-[inset_2px_0_0_var(--color-blue-500)]' : `${zebra} hover:bg-white/[0.03]`}`}
              >
                <td className={td}><PlayerCell p={p} onProfile={onProfile} sub={p.dr ? `${p.dr.y} #${p.dr.n}` : null} /></td>
                <td className={`${td} text-right font-mono text-[14px] font-semibold text-white`}>{ovrOf(p)}</td>
                <td className={td}><PotentialBadge p={p} /></td>
                <ContractCells lg={lg} p={p} />
                <td className={td}>{p.wv ? <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-200">On waivers</span> : <StatusBadge p={p} />}</td>
                <td className={`${td} font-mono text-[12px] text-white/65`}>{ahlLine(p)}</td>
                <td className={`${td} text-right`}>
                  {confirm?.id === id && confirm.kind === 'waive' ? (
                    <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <span className="max-w-[16rem] text-[11.5px] text-amber-100">Not waiver-exempt: he spends a day on waivers and any club can claim him.</span>
                      <button
                        type="button"
                        className={btn.small}
                        onClick={() => {
                          runAction(act, setMsg, (l) => GM.sendDown(l, id), `${p.n} placed on waivers. If nobody claims him by tomorrow, he reports to ${affiliateOf(lg, lg.user).name}.`);
                          setConfirm(null);
                        }}
                      >
                        Waive him
                      </button>
                      <button type="button" className={btn.small} onClick={() => setConfirm(null)}>Cancel</button>
                    </span>
                  ) : confirm?.id === id ? (
                    <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <span className="text-[11.5px] text-white/70">
                        {cost.cap ? `Buyout: ${GM.fmtMoney(cost.cap)} dead cap for ${cost.yrs} seasons` : 'No cap cost'}
                      </span>
                      <button
                        type="button"
                        className={btn.small}
                        onClick={() => {
                          runAction(act, setMsg, (l) => GM.release(l, id), `${p.n} released.`);
                          setConfirm(null);
                        }}
                      >
                        Release
                      </button>
                      <button type="button" className={btn.small} onClick={() => setConfirm(null)}>Cancel</button>
                    </span>
                  ) : (
                    <span className="inline-flex justify-end gap-1.5">
                      {where === 'roster' ? (
                        <button
                          type="button"
                          className={btn.small}
                          title={GM.waiverExempt(p) ? 'Waiver-exempt: goes straight down' : 'Not waiver-exempt: goes on waivers in the regular season'}
                          onClick={() => (GM.needsWaivers(lg, p) ? setConfirm({ id, kind: 'waive' }) : runAction(act, setMsg, (l) => GM.sendDown(l, id), `${p.n} sent to ${affiliateOf(lg, lg.user).name}.`))}
                        >
                          Send down
                        </button>
                      ) : (
                        <button type="button" className={`${btn.small} disabled:cursor-not-allowed disabled:opacity-40`} disabled={!!p.wv} onClick={() => runAction(act, setMsg, (l) => GM.callUp(l, id), `${p.n} called up.`)}>
                          Call up
                        </button>
                      )}
                      {GM.tradable(p) && <button type="button" className={btn.small} onClick={() => onTrade(id)}>Shop</button>}
                      <button type="button" className={btn.small} onClick={() => setConfirm({ id, kind: 'release' })}>Release</button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          {!sorted.length && (
            <tr>
              <td colSpan={8} className="px-2 py-6 text-center text-[13px] text-white/55">
                {where === 'roster' ? 'Nobody on the roster.' : 'Nobody in the minors. Drafted prospects and players you send down show up here.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function RosterView({ lg, act, onProfile, onTrade }) {
  const [where, setWhere] = useState('roster');
  const [msg, setMsg] = useState(null);
  // undefined: nothing chosen yet, so show the best player; null: closed.
  const [picked, setPicked] = useState(undefined);
  const detailRef = useRef(null);
  const reduce = useReducedMotion();
  const t = lg.teams[lg.user];
  const problem = E.lineupProblem(lg, lg.user);
  const roster = GM.rosterIds(t);
  // The page opens on the highest-rated player on the roster, and goes back to
  // him if the one selected leaves (released, traded).
  const best = roster.reduce((a, id) => (a == null || ovrOf(lg.players[id]) > ovrOf(lg.players[a]) ? id : a), null);
  const selected = picked === null ? null : picked && (roster.includes(picked) || t.pros.includes(picked)) ? picked : best;
  const select = (id) => {
    setPicked(id);
    // The details sit at the top; bring them into view if the row was far down.
    if (id) requestAnimationFrame(() => {
      const el = detailRef.current;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  };
  return (
    <div className="flex flex-col gap-5">
      <div ref={detailRef} className="scroll-mt-4 empty:hidden">
        {selected && (
          <ContractDetail
            lg={lg}
            p={lg.players[selected]}
            onRoster={roster.includes(selected)}
            onClose={() => setPicked(null)}
            onProfile={onProfile}
            onTrade={onTrade}
          />
        )}
      </div>
      <CapSummary lg={lg} />
      <Notice msg={msg} onClose={() => setMsg(null)} />
      {problem && <Notice msg={{ kind: 'error', text: `${problem} Call players up from the minors or sign free agents.` }} />}
      <Panel
        title={where === 'roster' ? 'NHL roster' : `${affiliateOf(lg, lg.user).name} (AHL)`}
        aside={
          <Segmented
            label="Roster section"
            value={where}
            onChange={setWhere}
            options={[['roster', `NHL (${GM.rosterIds(t).length})`], ['minors', `AHL (${t.pros.length})`]]}
          />
        }
      >
        <p className="-mt-1 mb-4 text-[12.5px] leading-relaxed text-white/60">
          {where === 'roster'
            ? `Everyone here counts against the cap. Send a player down to open a roster spot; up to ${GM.fmtMoney(GM.BURY)} of his cap hit comes off while he's in the minors. In the regular season, a player who isn't waiver-exempt (most veterans) goes through waivers first. Releasing a signed player is a buyout.`
            : 'Your AHL affiliate: prospects, unsigned draft picks, players sent down, and AHL depth players on AHL-only deals. NHL contracts only count above the buried allowance. A prospect signs an entry-level deal when called up; an AHL depth player a one-year deal at the minimum. Their AHL stats, standings and the waiver wire are on the Farm team page.'}
          {' '}Select a player to see his contract in detail at the top.
        </p>
        <RosterTable
          lg={lg}
          act={act}
          ids={where === 'roster' ? GM.rosterIds(t) : t.pros}
          where={where}
          onProfile={onProfile}
          onTrade={onTrade}
          setMsg={setMsg}
          selected={selected}
          onSelect={select}
        />
      </Panel>
      <YourProspects lg={lg} onProfile={onProfile} />
    </div>
  );
}

// The club's players 24 and under with a projection, best ceiling first:
// on the NHL roster or in the minors. (Moved here from the Draft tab.)
const GROUPS = [['all', 'All'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const inGroup = (p, g) => g === 'all' || (g === 'G' ? p.pos === 'G' : g === 'D' ? p.pos === 'D' : p.pos !== 'G' && p.pos !== 'D');
function YourProspects({ lg, onProfile }) {
  const [group, setGroup] = useState('all');
  const P = lg.players;
  const t = lg.teams[lg.user];
  const onRoster = new Set(GM.rosterIds(t));
  const all = [...t.pros, ...GM.rosterIds(t)].filter((id) => P[id]?.pot && (P[id].age ?? 30) <= 24).sort((a, b) => expectedCeiling(P[b]) - expectedCeiling(P[a]));
  const list = all.filter((id) => inGroup(P[id], group));
  const nhl = all.filter((id) => onRoster.has(id)).length;
  const summary = all.length ? `${all.length} prospects · ${nhl} on the NHL roster · best: ${P[all[0]].n}` : 'No prospects yet.';
  return (
    <Collapsible id="roster-prospects" title="Your prospects" aside={`${all.length} under 25`} summary={summary}>
      {all.length ? (
        <>
          <div className="mb-3"><Segmented label="Position" value={group} onChange={setGroup} options={GROUPS} /></div>
          <ul className="grid gap-x-6 gap-y-2 lg:grid-cols-2">
            {list.map((id) => {
              const p = P[id];
              return (
                <li key={id} className="flex items-center gap-3 text-[12.5px]">
                  <span className="min-w-0 flex-1"><PlayerCell p={p} onProfile={onProfile} sub={p.dr ? `drafted ${p.dr.y} #${p.dr.n}` : null} /></span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${onRoster.has(id) ? 'bg-blue-500/15 text-blue-200' : 'bg-white/[0.06] text-white/55'}`}>{onRoster.has(id) ? 'NHL' : 'Minors'}</span>
                  <span className="w-8 text-right font-mono text-white">{ovrOf(p)}</span>
                  <span className="w-20 text-right"><PotentialBadge p={p} /></span>
                </li>
              );
            })}
            {!list.length && <li className="text-[12.5px] text-white/50">None at that position.</li>}
          </ul>
        </>
      ) : (
        <p className="text-[12.5px] text-white/55">None yet. Prospects you draft show up here and in your minors.</p>
      )}
    </Collapsible>
  );
}
