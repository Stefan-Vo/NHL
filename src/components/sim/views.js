'use client';

import { useState } from 'react';
import RosterBar from './RosterBar';
import { InfoIcon, CheckCircleIcon, WarningCircleIcon } from '@phosphor-icons/react';

// The simulator's tabs. Each view reads the league object directly and calls
// `act(fn)` to mutate it — Simulator re-renders and saves after every act.

import { DIVISIONS } from '@/lib/teams';
import * as E from '@/lib/sim/engine';
import { btn, surface, eyebrow, Panel, Segmented, TeamLogo, TeamTag, Headshot, ResultPill, posOf, RatingCompare, shortSeason } from './ui';
import { dayDate, fmtDate } from '@/lib/sim/calendar';
import ArenaScene from './ArenaScene';
import SpecialTeamsEditor from './SpecialTeamsRink';
import TacticsBoard from './TacticsBoard';
import { currentTier } from '@/lib/sim/potential';

const ordinal = E.ord;

// ---------------------------------------------------------------------------
// Team picker
// ---------------------------------------------------------------------------

export function TeamPicker({ lg, onPick, onRoster }) {
  const ratings = Object.fromEntries(Object.keys(lg.teams).map((ab) => [ab, E.teamRatings(lg, ab)]));
  const star = (ab) => {
    const t = lg.teams[ab];
    return [...t.fwd, ...t.def].map((id) => lg.players[id]).sort((a, b) => b.off - a.off)[0];
  };
  return (
    <div>
      <div className="mb-7 max-w-2xl">
        <h1 className="text-xl font-semibold text-white">Season Simulator</h1>
        <p className="mt-1 text-sm text-white/45">
          Pick a club and run it: set lines, choose a starting goalie and a game plan, then play games live or sim the
          82-game season and playoffs. Rosters are the NHL&apos;s current ones; every player is rated from his real{' '}
          {shortSeason(lg.source.ratingSeasons[1])} and {shortSeason(lg.source.ratingSeasons[0])} stats.
        </p>
      </div>
      {onRoster && <RosterBar lg={lg} onRoster={onRoster} />}
      <div className="grid gap-8 lg:grid-cols-2">
        {DIVISIONS.map((div) => {
          const list = div.teams.map((t) => t.slug).sort((x, y) => ratings[y].ovr - ratings[x].ovr);
          return (
            <section key={div.name}>
              <header className="mb-3 flex items-baseline gap-2 border-b border-white/[0.08] pb-2">
                <h2 className="text-base font-bold text-white">{div.name}</h2>
                <span className="text-[11px] font-semibold uppercase tracking-widest text-white/30">{div.conference} Conference</span>
              </header>
              <div className="flex flex-col gap-1.5">
                {list.map((ab) => {
                  const t = lg.teams[ab], r = ratings[ab], s = star(ab);
                  return (
                    <button
                      key={ab}
                      type="button"
                      onClick={() => onPick(ab)}
                      className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.02] py-2.5 pl-4 pr-3 text-left transition-colors hover:border-white/[0.14] hover:bg-white/[0.05] outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                    >
                      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] opacity-70 group-hover:opacity-100" style={{ backgroundColor: t.accent }} />
                      <TeamLogo ab={ab} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-white">{t.name}</span>
                        <span className="block truncate text-[11.5px] text-white/35">Top skater: {s?.n}</span>
                      </span>
                      <span className="hidden font-mono text-[11px] text-white/35 sm:block">
                        OFF {r.off} · DEF {r.def} · G {r.g}
                      </span>
                      <span className="w-8 text-right font-mono text-[15px] font-semibold text-white">{r.ovr}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Game Day: the user's team hub (next game, last result, scoreboard)
// ---------------------------------------------------------------------------

function leagueRank(lg, ab, key) {
  const all = Object.keys(lg.teams).map((a) => [a, E.teamRatings(lg, a)[key]]).sort((x, y) => y[1] - x[1]);
  return all.findIndex((x) => x[0] === ab) + 1;
}
const divRank = (lg, ab) => E.sortTeams(lg, E.teamsWhere(lg, (x) => x.div === lg.teams[ab].div)).indexOf(ab) + 1;

export function GameDayView({ lg, run, onOffseason }) {
  const t = lg.teams[lg.user], r = E.teamRatings(lg, lg.user), rec = lg.rec[lg.user];
  const strk = rec.strk ? rec.strk.replace(/^O/, 'OTL ').replace(/^W/, 'W').replace(/^L/, 'L') : '';
  return (
    <div className="flex flex-col gap-5">
      <ChampionBanner lg={lg} onOffseason={onOffseason} />
      <ArenaScene lg={lg} run={run} />
      <div className={`${surface} relative flex flex-wrap items-center gap-x-8 gap-y-4 overflow-hidden`}>
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: t.accent }} />
        <div className="flex min-w-0 items-center gap-4">
          <TeamLogo ab={lg.user} className="h-14 w-14" />
          <div className="min-w-0">
            <div className={eyebrow}>{t.conf} Conference · {t.div}</div>
            <div className="truncate text-2xl font-semibold text-white">{t.name}</div>
            <div className="font-mono text-[12.5px] text-white/50">
              {E.recStr(lg, lg.user)} · {E.pts(rec)} pts · {ordinal(divRank(lg, lg.user))} in {t.div}
              {strk ? ` · ${strk}` : ''}
            </div>
          </div>
        </div>
        <div className="ml-auto grid grid-cols-4 gap-x-6 gap-y-1">
          {[['OVR', 'ovr'], ['OFF', 'off'], ['DEF', 'def'], ['G', 'g']].map(([l, k]) => (
            <div key={k}>
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/35">{l} · #{leagueRank(lg, lg.user, k)}</div>
              <div className="font-mono text-2xl font-semibold text-white">{r[k]}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <NextGame lg={lg} run={run} />
          <LastGame lg={lg} />
          <Scoreboard lg={lg} />
        </div>
        <div className="flex flex-col gap-5">
          <Panel title={t.div} aside={null}>
            <StandingsTable lg={lg} list={E.sortTeams(lg, E.teamsWhere(lg, (x) => x.div === t.div))} />
          </Panel>
          <TeamScoring lg={lg} />
        </div>
      </div>
    </div>
  );
}

function ChampionBanner({ lg, onOffseason }) {
  if (lg.phase !== 'done') return null;
  const c = lg.po.champ, h = lg.history[0], mine = c === lg.user;
  return (
    <div className={`${surface} flex flex-wrap items-center justify-between gap-4 ${mine ? 'border-blue-500/40 bg-blue-500/[0.06]' : ''}`}>
      <div className="flex items-center gap-4">
        <TeamLogo ab={c} className="h-12 w-12" />
        <div>
          <div className={eyebrow}>{E.seasonLabelOf(lg.season)} champions</div>
          <div className="text-lg font-semibold text-white">
            {lg.teams[c].name} win the Cup{mine ? ' — that’s your team' : ''}
          </div>
          <div className="text-[12.5px] text-white/45">Final: {h.res} over {lg.teams[h.ru].name}</div>
        </div>
      </div>
      {onOffseason && (
        <button type="button" className={btn.primary} onClick={onOffseason}>
          Go to the offseason
        </button>
      )}
    </div>
  );
}

export function Matchup({ lg, away, home, label }) {
  const side = (ab, right) => (
    <div className={`flex min-w-0 flex-col gap-1.5 ${right ? 'items-end text-right' : ''}`}>
      <TeamLogo ab={ab} className="h-10 w-10" />
      <span className="truncate text-[15px] font-semibold text-white">{lg.teams[ab].name}</span>
      <span className="font-mono text-[11.5px] text-white/40">{E.recStr(lg, ab)} · {E.pts(lg.rec[ab])} pts</span>
    </div>
  );
  return (
    <div>
      <div className={eyebrow}>{label}</div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-4">
        {side(away, false)}
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/30">at</span>
        {side(home, true)}
      </div>
      <RatingCompare a={E.teamRatings(lg, away)} b={E.teamRatings(lg, home)} />
    </div>
  );
}

export function NextGame({ lg, run }) {
  if (lg.phase === 'regular') {
    let d = lg.day;
    while (d < lg.nDays && !E.userGameOn(lg, d)) d++;
    const gr = d < lg.nDays ? E.userGameOn(lg, d) : null;
    const left = lg.games.filter((g) => !g.p && (g.h === lg.user || g.a === lg.user)).length;
    return (
      <Panel title="Next game" aside={`${left} games left`}>
        {gr ? <Matchup lg={lg} away={gr.a} home={gr.h} label={`${fmtDate(dayDate(lg, d), { weekday: 'short', month: 'short', day: 'numeric' })} · ${gr.h === lg.user ? 'Home' : 'Road'} game`} /> : <p className="text-sm text-white/45">Regular season complete.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={btn.primary} onClick={() => run('playLive')}>Play live</button>
          <button type="button" className={btn.ghost} onClick={() => run('playQuick')}>Quick sim</button>
          <button type="button" className={btn.ghost} onClick={() => run('sim7')}>Sim 7 days</button>
          <button type="button" className={btn.ghost} onClick={() => run('simSeason')}>Sim to playoffs</button>
        </div>
      </Panel>
    );
  }
  if (lg.phase !== 'playoffs') return null;
  const round = lg.po.rounds[lg.po.round - 1];
  const se = round.find((s) => E.inSeries(lg, s));
  const alive = se && !se.w;
  let body;
  if (alive) {
    const [h, a] = E.seriesHomeAway(se);
    const lead = se.hw === se.lw ? `Series tied ${se.hw}–${se.lw}` : `${se.hw > se.lw ? se.hi : se.lo} leads ${Math.max(se.hw, se.lw)}–${Math.min(se.hw, se.lw)}`;
    body = <Matchup lg={lg} away={a} home={h} label={`${E.ROUND_NAMES[lg.po.round - 1]} · Game ${se.hw + se.lw + 1} · ${lead}`} />;
  } else {
    body = (
      <p className="text-sm text-white/50">
        {se && se.w === lg.user
          ? 'You won your series. Waiting on the rest of the round.'
          : E.wasEliminated(lg)
            ? 'Your season is over. Sim the rest of the playoffs to see who lifts the Cup.'
            : 'You missed the playoffs this season.'}
      </p>
    );
  }
  return (
    <Panel title="Playoffs" aside={E.ROUND_NAMES[lg.po.round - 1]}>
      {body}
      <div className="mt-5 flex flex-wrap gap-2">
        {alive ? (
          <>
            <button type="button" className={btn.primary} onClick={() => run('playLive')}>Play live</button>
            <button type="button" className={btn.ghost} onClick={() => run('playQuick')}>Quick sim game</button>
          </>
        ) : (
          <button type="button" className={btn.primary} onClick={() => run('playQuick')}>Sim next day</button>
        )}
        <button type="button" className={btn.ghost} onClick={() => run('simRound')}>Sim round</button>
        <button type="button" className={btn.ghost} onClick={() => run('simPlayoffs')}>Sim to the Cup</button>
      </div>
    </Panel>
  );
}

export function StarsRow({ lg, stars }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-3">
      {stars.map((s, i) => {
        const p = lg.players[s.id];
        if (!p) return null;
        return (
          <div key={s.id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <Headshot src={p.head} seed={p.id} className="h-11 w-11" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-blue-400/80">{['First', 'Second', 'Third'][i]} star</div>
              <div className="truncate text-[13.5px] font-medium text-white">{p.n}</div>
              <div className="truncate text-[11.5px] text-white/40">{p.t} · {s.line}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LastGame({ lg }) {
  const L = lg.lastUser;
  if (!L) return null;
  const mine = L.h === lg.user ? 'h' : 'a';
  const won = mine === 'h' ? L.hs > L.as : L.as > L.hs;
  const kind = won ? 'W' : L.ot && !L.playoff ? 'OTL' : 'L';
  return (
    <Panel title="Last game" aside={L.label}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ResultPill kind={kind} />
          <span className="font-mono text-xl font-semibold text-white">
            {L.a} {L.as} · {L.h} {L.hs}
            {L.ot && <span className="ml-1.5 text-sm text-white/40">({L.ot})</span>}
          </span>
        </div>
        <span className="font-mono text-[11.5px] text-white/40">SOG {L.asog}–{L.hsog} · PP {L.pp.a} / {L.pp.h}</span>
      </div>
      <StarsRow lg={lg} stars={L.stars} />
    </Panel>
  );
}

function Scoreboard({ lg }) {
  let list, label;
  if (lg.phase === 'regular' || !lg.po) {
    const d = lg.day - 1;
    if (d < 0) return null;
    list = E.gamesOnDay(lg, d);
    label = `Day ${d + 1}`;
  } else {
    list = lg.po.rounds.flat().flatMap((se) => (se.g.length ? [se.g[se.g.length - 1]] : [])).slice(-8);
    label = 'Latest playoff games';
  }
  if (!list.length) return null;
  return (
    <Panel title="Around the league" aside={label}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
        {list.map((g, i) => {
          const aw = g.as > g.hs;
          return (
            <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-mono text-[12.5px]">
              {[[g.a, g.as, aw], [g.h, g.hs, !aw]].map(([ab, sc, win]) => (
                <div key={ab} className={`flex items-center justify-between ${win ? 'text-white' : 'text-white/45'}`}>
                  <span className="flex items-center gap-2"><TeamLogo ab={ab} className="h-4 w-4" />{ab}</span>
                  <span className={win ? 'font-semibold' : ''}>{sc}</span>
                </div>
              ))}
              <div className="mt-1 text-[10.5px] text-white/30">Final{g.ot ? ` / ${g.ot}` : ''}</div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function TeamScoring({ lg }) {
  const t = lg.teams[lg.user];
  const sk = [...t.fwd, ...t.def].map((id) => lg.players[id]).sort((x, y) => (y.s.g + y.s.a) - (x.s.g + x.s.a) || y.s.g - x.s.g || y.off - x.off).slice(0, 6);
  const gs = t.g.map((id) => lg.players[id]);
  const th = 'pb-2 text-right text-[10px] font-semibold uppercase tracking-[0.1em] text-white/30';
  const td = 'py-1.5 text-right font-mono text-[12.5px] text-white/70';
  return (
    <Panel title="Team scoring" aside="This season">
      <table className="w-full">
        <thead><tr><th className={`${th} text-left`}>Player</th><th className={th}>GP</th><th className={th}>G</th><th className={th}>A</th><th className={th}>P</th></tr></thead>
        <tbody>
          {sk.map((p) => (
            <tr key={p.id} className="border-t border-white/[0.05]">
              <td className="py-1.5 text-[13px] text-white"><span className="flex items-center gap-2"><Headshot src={p.head} seed={p.id} className="h-6 w-6" /><span className="truncate">{p.n}</span></span></td>
              <td className={td}>{p.s.gp}</td><td className={td}>{p.s.g}</td><td className={td}>{p.s.a}</td><td className={`${td} font-semibold text-white`}>{p.s.g + p.s.a}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="mt-4 w-full">
        <thead><tr><th className={`${th} text-left`}>Goalie</th><th className={th}>GP</th><th className={th}>W-L-OT</th><th className={th}>SV%</th><th className={th}>GAA</th></tr></thead>
        <tbody>
          {gs.map((p) => (
            <tr key={p.id} className="border-t border-white/[0.05]">
              <td className="py-1.5 text-[13px] text-white"><span className="flex items-center gap-2"><Headshot src={p.head} seed={p.id} className="h-6 w-6" /><span className="truncate">{p.n}</span></span></td>
              <td className={td}>{p.s.gp}</td><td className={td}>{p.s.w}-{p.s.l}-{p.s.otl}</td><td className={td}>{E.svp(p.s)}</td><td className={td}>{E.gaa(p.s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Standings
// ---------------------------------------------------------------------------

export function StandingsTable({ lg, list, full = false, rank = false, cut = 0 }) {
  const th = 'px-2 pb-2 text-right text-[10px] font-semibold uppercase tracking-[0.1em] text-white/30 whitespace-nowrap';
  const td = 'px-2 py-2 text-right font-mono text-[12.5px] text-white/65 whitespace-nowrap';
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th className={`${th} text-left`}>Team</th><th className={th}>GP</th><th className={th}>W</th><th className={th}>L</th><th className={th}>OTL</th><th className={th}>Pts</th>
            {full && (<><th className={th}>P%</th><th className={th}>ROW</th><th className={th}>GF</th><th className={th}>GA</th><th className={th}>Diff</th><th className={th}>Strk</th></>)}
          </tr>
        </thead>
        <tbody>
          {list.map((ab, i) => {
            const r = lg.rec[ab], gp = E.gpOf(r), diff = r.gf - r.ga, me = ab === lg.user;
            return (
              <tr key={ab} className={`${cut && i === cut ? 'border-t-2 border-dashed border-blue-500/40' : 'border-t border-white/[0.05]'} ${me ? 'bg-blue-500/[0.08]' : ''}`}>
                <td className="px-2 py-2 text-[13px] text-white">
                  <span className="flex items-center gap-2">
                    {rank && <span className="w-5 text-right font-mono text-[11px] text-white/30">{i + 1}</span>}
                    <TeamTag ab={ab} name={full ? lg.teams[ab].name : ab} />
                  </span>
                </td>
                <td className={td}>{gp}</td><td className={td}>{r.w}</td><td className={td}>{r.l}</td><td className={td}>{r.otl}</td>
                <td className={`${td} font-semibold text-white`}>{E.pts(r)}</td>
                {full && (
                  <>
                    <td className={td}>{gp ? (E.pts(r) / (gp * 2)).toFixed(3).replace(/^0/, '') : '.000'}</td>
                    <td className={td}>{r.row}</td><td className={td}>{r.gf}</td><td className={td}>{r.ga}</td>
                    <td className={`${td} ${diff > 0 ? 'text-emerald-400/85' : diff < 0 ? 'text-red-400/80' : ''}`}>{diff > 0 ? '+' : ''}{diff}</td>
                    <td className={td}>{r.strk.replace(/^O/, 'OT') || '—'}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function StandingsView({ lg, view, setView }) {
  let body;
  if (view === 'division') {
    body = (
      <div className="grid gap-5 xl:grid-cols-2">
        {DIVISIONS.map((d) => (
          <Panel key={d.name} title={d.name} aside={`${d.conference} Conference`}>
            <StandingsTable lg={lg} full list={E.sortTeams(lg, E.teamsWhere(lg, (t) => t.div === d.name))} />
          </Panel>
        ))}
      </div>
    );
  } else if (view === 'conference') {
    body = (
      <div className="flex flex-col gap-5">
        {['Eastern', 'Western'].map((c) => (
          <Panel key={c} title={`${c} Conference`} aside="Top 8 make the playoffs">
            <StandingsTable lg={lg} full rank cut={8} list={E.sortTeams(lg, E.teamsWhere(lg, (t) => t.conf === c))} />
          </Panel>
        ))}
      </div>
    );
  } else {
    body = <Panel><StandingsTable lg={lg} full rank list={E.sortTeams(lg, Object.keys(lg.teams))} /></Panel>;
  }
  return (
    <div>
      <ViewHeader title="Standings">
        <Segmented label="Standings view" value={view} onChange={setView} options={[['division', 'Division'], ['conference', 'Conference'], ['league', 'League']]} />
      </ViewHeader>
      {body}
    </div>
  );
}

function ViewHeader({ title, sub, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {sub && <p className="mt-0.5 text-[12.5px] text-white/40">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

export function ScheduleView({ lg }) {
  const mine = lg.games.filter((g) => g.h === lg.user || g.a === lg.user);
  const nextIdx = mine.findIndex((g) => !g.p);
  const th = 'px-2 pb-2 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-white/30';
  return (
    <div className="flex flex-col gap-5">
      <ViewHeader title={`${lg.teams[lg.user].name} schedule`} sub={`${E.seasonLabelOf(lg.season)} regular season · 82 games`} />
      <Panel>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className={th}>#</th><th className={th}>Date</th><th className={th}>Opponent</th><th className={th}>Result</th><th className={`${th} text-right`}>Score</th><th className={`${th} text-right`}>SOG</th></tr></thead>
            <tbody>
              {mine.map((g, i) => {
                const home = g.h === lg.user, o = home ? g.a : g.h;
                let kind = '–', score = '', sog = '';
                if (g.p) {
                  const my = home ? g.hs : g.as, th2 = home ? g.as : g.hs;
                  kind = my > th2 ? 'W' : g.ot ? 'OTL' : 'L';
                  score = `${my}–${th2}${g.ot ? ` ${g.ot}` : ''}`;
                  sog = home ? `${g.hsog}–${g.asog}` : `${g.asog}–${g.hsog}`;
                }
                return (
                  <tr key={i} className={`border-t border-white/[0.05] ${i === nextIdx ? 'bg-blue-500/[0.08]' : ''}`}>
                    <td className="px-2 py-1.5 font-mono text-[11.5px] text-white/30">{i + 1}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[12px] text-white/55">{fmtDate(dayDate(lg, g.d))}</td>
                    <td className="px-2 py-1.5 text-[13px] text-white"><span className="flex items-center gap-2"><span className="w-4 text-[11px] text-white/35">{home ? 'vs' : '@'}</span><TeamTag ab={o} name={lg.teams[o].name} /></span></td>
                    <td className="px-2 py-1.5"><ResultPill kind={kind} /></td>
                    <td className="px-2 py-1.5 text-right font-mono text-[12.5px] text-white/70">{score}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-[12px] text-white/40">{sog}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {lg.history.length > 0 && (
        <Panel title="Past champions">
          <div className="flex flex-col">
            {lg.history.map((h) => (
              <div key={h.season} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.05] py-2 text-[13px] first:border-0">
                <span className="w-16 font-mono text-white/40">{E.seasonLabelOf(h.season)}</span>
                <span className="font-medium text-white"><TeamTag ab={h.champ} name={lg.teams[h.champ].name} /></span>
                <span className="text-white/40">def. {lg.teams[h.ru].name} {h.res}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Playoffs
// ---------------------------------------------------------------------------

function SeriesCard({ lg, se, seeds }) {
  const row = (ab, w) => (
    <div className={`flex items-center justify-between gap-2 ${se.w && se.w !== ab ? 'opacity-40' : ''}`}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="w-3 text-right font-mono text-[10px] text-white/30">{seeds[ab]}</span>
        <TeamLogo ab={ab} className="h-5 w-5" />
        <span className="font-mono text-[12.5px] text-white">{ab}</span>
      </span>
      <span className="font-mono text-[14px] font-semibold text-white">{w}</span>
    </div>
  );
  return (
    <div className={`flex flex-col gap-1.5 rounded-xl border bg-white/[0.02] px-3 py-2 ${E.inSeries(lg, se) ? 'border-blue-500/50' : 'border-white/[0.06]'}`}>
      {row(se.hi, se.hw)}
      {row(se.lo, se.lw)}
    </div>
  );
}

export function PlayoffsView({ lg, onOffseason }) {
  if (!lg.po) {
    return (
      <div>
        <ViewHeader title="Playoff picture" sub="If the season ended today · top 8 per conference · best of seven" />
        <div className="grid gap-5 lg:grid-cols-2">
          {['Eastern', 'Western'].map((c) => {
            const top = E.playoffSeeds(lg, c);
            const seeds = Object.fromEntries(top.map((ab, i) => [ab, i + 1]));
            return (
              <Panel key={c} title={`${c} Conference`}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {E.R1_PAIRS.map(([x, y]) => (
                    <SeriesCard key={x} lg={lg} seeds={seeds} se={{ hi: top[x], lo: top[y], hw: E.pts(lg.rec[top[x]]), lw: E.pts(lg.rec[top[y]]), w: null }} />
                  ))}
                </div>
                <p className="mt-3 text-[11.5px] text-white/35">Numbers are current points.</p>
              </Panel>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <ChampionBanner lg={lg} onOffseason={onOffseason} />
      <ViewHeader title="Playoffs" sub="Seeded 1–8 by conference · Eastern series listed first in each round" />
      <Panel>
        <div className="grid min-w-0 grid-cols-[repeat(4,minmax(150px,1fr))] gap-3 overflow-x-auto pb-1">
          {[0, 1, 2, 3].map((r) => (
            <div key={r} className="flex flex-col justify-around gap-2.5">
              <div className={eyebrow}>{E.ROUND_NAMES[r]}</div>
              {(lg.po.rounds[r] ?? []).length
                ? lg.po.rounds[r].map((se, i) => <SeriesCard key={i} lg={lg} se={se} seeds={lg.po.seeds} />)
                : <div className="rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-[12px] text-white/30">To be decided</div>}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

const TACTICS = [
  ['defensive', 'Defensive', 'Fewer shots both ways. Protect a lead.'],
  ['balanced', 'Balanced', 'Standard systems for most nights.'],
  ['aggressive', 'Aggressive', 'Pinch the D and fire more pucks. Gives up more too.'],
];

export function TacticPicker({ value, onChange, compact }) {
  if (compact) {
    return <Segmented label="Game plan" value={value} onChange={onChange} options={[['defensive', 'Defend'], ['balanced', 'Balanced'], ['aggressive', 'Attack']]} />;
  }
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {TACTICS.map(([k, l, d]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
            value === k ? 'border-blue-500/60 bg-blue-500/[0.08]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.14]'
          }`}
        >
          <div className="text-[13.5px] font-semibold text-white">{l}</div>
          <div className="mt-0.5 text-[12px] text-white/45">{d}</div>
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Forecheck: the system the club plays at even strength, and how well its
// forwards suit it (engine.js FORECHECKS)
// ---------------------------------------------------------------------------

// Where the five sit in each system: forwards (F) and D, on the offensive
// zone with the net at the top (percent of a 100 x 70 box).
const FC_SHAPES = {
  '1-2-2': { F: [[50, 16], [28, 40], [72, 40]], D: [[30, 62], [70, 62]] },
  '2-1-2': { F: [[34, 14], [66, 14], [50, 36]], D: [[26, 60], [74, 60]] },
  '1-3-1': { F: [[50, 14], [20, 40], [80, 40]], D: [[50, 42], [50, 64]] },
  lwl: { F: [[62, 14], [62, 34], [22, 58]], D: [[48, 62], [76, 62]] },
};
function FcDiagram({ k }) {
  const sh = FC_SHAPES[k];
  return (
    <svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" className="h-28 w-full rounded-lg bg-[radial-gradient(ellipse_at_50%_20%,#1d2c45,#0b1220_80%)]" aria-hidden="true">
      <path d="M8 70 V22 Q8 6 24 6 H76 Q92 6 92 22 V70" fill="none" stroke="rgba(226,232,240,0.3)" strokeWidth="1" />
      <rect x="45" y="3" width="10" height="4" rx="1" fill="none" stroke="rgba(248,113,113,0.7)" strokeWidth="0.8" />
      <line x1="8" y1="68" x2="92" y2="68" stroke="#3b82f6" strokeWidth="1.6" />
      {sh.F.map(([x, y], i) => <circle key={`f${i}`} cx={x} cy={y} r="4.6" fill="#fbbf24" stroke="#0b1220" strokeWidth="1" />)}
      {sh.D.map(([x, y], i) => <circle key={`d${i}`} cx={x} cy={y} r="4.6" fill="#93c5fd" stroke="#0b1220" strokeWidth="1" />)}
    </svg>
  );
}
const fitLabel = (eff) => (eff >= 0.5 ? ['Great fit', 'text-emerald-300', 'bg-emerald-400'] : eff >= 0 ? ['Good fit', 'text-sky-300', 'bg-sky-400'] : eff >= -0.5 ? ['Shaky fit', 'text-amber-300', 'bg-amber-400'] : ['Poor fit', 'text-rose-300', 'bg-rose-400']);
const pctText = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%`;

export function ForecheckPicker({ lg, value, onChange, compact = false }) {
  const t = lg.teams[lg.user];
  const best = E.bestForecheck(lg, lg.user);
  if (compact) {
    return <Segmented label="Forecheck" value={value} onChange={onChange} options={E.FORECHECK_ORDER.map((k) => [k, E.FORECHECKS[k].label])} />;
  }
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {E.FORECHECK_ORDER.map((k) => {
        const S = E.FORECHECKS[k];
        const fit = E.teamFcFit(lg, lg.user, k);
        const eff = E.fcEff(k, fit);
        const fx = E.fcEffect(k, fit);
        const [label, tone, bar] = fitLabel(eff);
        const on = value === k;
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(k)}
            aria-pressed={on}
            className={`flex flex-col gap-2 rounded-xl border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'border-blue-500 bg-blue-500/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span><span className="font-mono text-[15px] font-bold text-white">{S.label}</span> <span className="text-[12px] text-white/60">{S.name}</span></span>
              {k === best && <span className="rounded bg-emerald-400/15 px-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-emerald-200">Best fit</span>}
            </span>
            <FcDiagram k={k} />
            <span className="text-[11.5px] leading-snug text-white/60">{S.blurb}</span>
            <span className="text-[11px] text-white/45">Needs: <span className="text-white/75">{S.needs}</span></span>
            <span className="flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.round(((eff + 1) / 2) * 100)}%` }} /></span>
              <span className={`text-[11px] font-semibold ${tone}`}>{label}</span>
            </span>
            <span className="flex justify-between font-mono text-[11px]">
              <span className={fx.own >= 0 ? 'text-emerald-200' : 'text-rose-200'}>Shots for {pctText(fx.own)}</span>
              <span className={fx.allow <= 0 ? 'text-emerald-200' : 'text-rose-200'}>against {pctText(fx.allow)}</span>
            </span>
            <span className="flex gap-1">
              {[0, 1, 2, 3].map((l) => {
                const ps = t.fwd.slice(l * 3, l * 3 + 3).map((id) => lg.players[id]).filter(Boolean);
                const lf = fitLabel(E.fcEff(k, E.fcFit(ps, k)));
                return <span key={l} title={`Line ${l + 1}: ${lf[0].toLowerCase()}`} className="flex flex-1 items-center justify-center gap-1 rounded bg-white/[0.04] py-0.5 text-[10px] text-white/55"><span className={`h-1.5 w-1.5 rounded-full ${lf[2]}`} />L{l + 1}</span>;
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Defensive coverage: man-to-man or zone (engine.js COVERAGES)
// ---------------------------------------------------------------------------

// The defensive zone with your net at the top: your five (blue) and the
// attackers (hollow red). Man: each defender on an attacker. Zone: a box and
// one, the areas each guards shaded.
function CovDiagram({ k }) {
  const attackers = [[20, 30], [80, 30], [50, 44], [28, 62], [72, 62]];
  const man = [[25, 26], [75, 26], [50, 36], [33, 58], [67, 58]];
  const zone = [[36, 22], [64, 22], [50, 36], [30, 52], [70, 52]];
  const D = k === 'man' ? man : zone;
  return (
    <svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" className="h-32 w-full rounded-lg bg-[radial-gradient(ellipse_at_50%_20%,#1d2c45,#0b1220_80%)]" aria-hidden="true">
      <path d="M8 70 V22 Q8 6 24 6 H76 Q92 6 92 22 V70" fill="none" stroke="rgba(226,232,240,0.3)" strokeWidth="1" />
      <rect x="45" y="3" width="10" height="4" rx="1" fill="none" stroke="rgba(248,113,113,0.7)" strokeWidth="0.8" />
      <path d="M43 7 Q50 16 57 7" fill="rgba(59,130,246,0.25)" stroke="#3b82f6" strokeWidth="0.6" />
      <line x1="8" y1="68" x2="92" y2="68" stroke="#3b82f6" strokeWidth="1.6" />
      {k === 'zone' && D.map(([x, y], i) => <circle key={`a${i}`} cx={x} cy={y} r="12" fill="rgba(147,197,253,0.08)" stroke="rgba(147,197,253,0.25)" strokeWidth="0.5" strokeDasharray="1.5 1.5" />)}
      {k === 'man' && D.map(([x, y], i) => <line key={`m${i}`} x1={x} y1={y} x2={attackers[i][0]} y2={attackers[i][1]} stroke="rgba(251,191,36,0.7)" strokeWidth="0.8" strokeDasharray="2 1.2" />)}
      {attackers.map(([x, y], i) => <circle key={`o${i}`} cx={x} cy={y} r="3.6" fill="none" stroke="#f87171" strokeWidth="1.1" />)}
      {D.map(([x, y], i) => <circle key={`d${i}`} cx={x} cy={y} r="4.4" fill="#93c5fd" stroke="#0b1220" strokeWidth="1" />)}
      <text x="50" y="15" textAnchor="middle" fontSize="3.6" fontWeight="700" fill="rgba(255,255,255,0.4)">YOUR NET</text>
    </svg>
  );
}

export function CoveragePicker({ lg, value, onChange, compact = false }) {
  const t = lg.teams[lg.user];
  const best = E.bestCoverage(lg, lg.user);
  if (compact) {
    return <Segmented label="Coverage" value={value} onChange={onChange} options={E.COVERAGE_ORDER.map((k) => [k, E.COVERAGES[k].name])} />;
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {E.COVERAGE_ORDER.map((k) => {
        const S = E.COVERAGES[k];
        const fit = E.teamCovFit(lg, lg.user, k);
        const eff = E.covEff(k, fit);
        const fx = E.covEffect(k, fit);
        const [label, tone, bar] = fitLabel(eff);
        const on = value === k;
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(k)}
            aria-pressed={on}
            className={`flex flex-col gap-2.5 rounded-xl border p-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${on ? 'border-blue-500 bg-blue-500/[0.08]' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="text-[16px] font-bold text-white">{S.name}</span>
              {k === best && <span className="rounded bg-emerald-400/15 px-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-emerald-200">Best fit</span>}
            </span>
            <CovDiagram k={k} />
            <span className="text-[12px] leading-snug text-white/65">{S.blurb}</span>
            <span className="grid gap-3 sm:grid-cols-2">
              <span className="flex flex-col gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-300/80">Pros</span>
                {S.pros.map((x) => <span key={x} className="flex gap-1.5 text-[11.5px] leading-snug text-white/75"><CheckCircleIcon size={13} weight="fill" className="mt-0.5 shrink-0 text-emerald-400" />{x}</span>)}
              </span>
              <span className="flex flex-col gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300/80">Cons</span>
                {S.cons.map((x) => <span key={x} className="flex gap-1.5 text-[11.5px] leading-snug text-white/75"><WarningCircleIcon size={13} weight="fill" className="mt-0.5 shrink-0 text-amber-400" />{x}</span>)}
              </span>
            </span>
            <span className="text-[11px] text-white/45">Needs: <span className="text-white/75">{S.needs}</span></span>
            <span className="flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.round(((eff + 1) / 2) * 100)}%` }} /></span>
              <span className={`text-[11px] font-semibold ${tone}`}>{label}</span>
            </span>
            <span className="flex flex-wrap justify-between gap-x-3 font-mono text-[11px]">
              <span className={fx.shots <= 0 ? 'text-emerald-200' : 'text-rose-200'}>Shots against {pctText(fx.shots)}</span>
              <span className={fx.quality <= 0 ? 'text-emerald-200' : 'text-rose-200'}>Goal chance {pctText(fx.quality)}</span>
              <span className={fx.pim <= 1 ? 'text-emerald-200' : 'text-rose-200'}>Penalties {pctText(fx.pim - 1)}</span>
            </span>
            <span className="flex gap-1">
              {[0, 1, 2, 3].map((l) => {
                const d = Math.min(l, 2);
                const ps = [...t.fwd.slice(l * 3, l * 3 + 3), ...t.def.slice(d * 2, d * 2 + 2)].map((id) => lg.players[id]).filter(Boolean);
                const lf = fitLabel(E.covEff(k, E.covFit(ps, k)));
                return <span key={l} title={`Line ${l + 1} with pair ${d + 1}: ${lf[0].toLowerCase()}`} className="flex flex-1 items-center justify-center gap-1 rounded bg-white/[0.04] py-0.5 text-[10px] text-white/55"><span className={`h-1.5 w-1.5 rounded-full ${lf[2]}`} />L{l + 1}</span>;
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// A strip at the top of the lineup: the club's current systems at a glance.
function StrategyStrip({ lg, onOpen }) {
  const t = lg.teams[lg.user];
  const fc = t.forecheck ?? '1-2-2', cov = t.coverage ?? 'zone';
  const fcFit = fitLabel(E.fcEff(fc, E.teamFcFit(lg, lg.user, fc)));
  const covFit = fitLabel(E.covEff(cov, E.teamCovFit(lg, lg.user, cov)));
  const item = (label, value, fit) => (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">{label}</span>
      <span className="text-[12.5px] font-medium text-white">{value}</span>
      {fit && <span className={`text-[10.5px] ${fit[1]}`}>{fit[0].toLowerCase()}</span>}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
      {item('Game plan', ({ defensive: 'Defensive', balanced: 'Balanced', aggressive: 'Aggressive' })[t.tactic] ?? 'Balanced')}
      {item('Forecheck', `${E.FORECHECKS[fc].label} ${E.FORECHECKS[fc].name.toLowerCase()}`, fcFit)}
      {item('Coverage', E.COVERAGES[cov].name, covFit)}
      <button type="button" onClick={onOpen} className={`${btn.small} ml-auto`}>Change strategy</button>
    </div>
  );
}

// The main button selects the player (for swapping); the small button beside
// it opens his profile. Two sibling buttons rather than one nested in the
// other, which HTML doesn't allow. The card takes its tier's colour (gold for
// Elite, light blue for Star), so the best players read at a glance.
function PlayerCard({ p, selected, onClick, badge, onProfile, extra, short = false }) {
  const ovr = p.ovr ?? E.playerOvr(p);
  const tier = currentTier(p);
  const elite = tier === 'Elite';
  const star = tier === 'Star';
  // In the tight forward columns a long name becomes "A. Matthews".
  const name = short && p.n.length > 14 && p.n.includes(' ') ? `${p.n[0]}. ${E.lastName(p)}` : p.n;
  const frame = selected
    ? 'border-blue-500 bg-blue-500/[0.1]'
    : elite
      ? 'border-amber-300/60 bg-[linear-gradient(135deg,rgba(252,211,77,0.16),rgba(255,255,255,0.03)_55%,rgba(252,211,77,0.08))] shadow-[0_0_20px_-6px_rgba(252,211,77,0.55)] hover:border-amber-200/80'
      : star
        ? 'border-sky-300/30 bg-[linear-gradient(135deg,rgba(125,211,252,0.08),rgba(255,255,255,0.03)_60%)] hover:border-sky-300/50'
        : 'border-white/[0.06] bg-white/[0.03] hover:border-white/[0.16]';
  return (
    <div className={`flex min-w-0 items-stretch rounded-xl border transition-colors ${frame}`}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/60"
      >
        <span
          className="shrink-0 rounded-full"
          style={elite ? { boxShadow: '0 0 0 2px #fcd34d, 0 0 12px rgba(252,211,77,0.5)' } : star ? { boxShadow: '0 0 0 1.5px rgba(125,211,252,0.7)' } : undefined}
        >
          <Headshot src={p.head} seed={p.id} className="h-11 w-11 rounded-full" />
        </span>
        {/* Name on top; position, badge and any extra underneath. */}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`truncate text-[14px] font-semibold ${elite ? 'text-amber-50' : 'text-white'}`} title={p.n}>{name}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-[11px]">
            <span className="font-mono font-semibold text-white/60">{posOf(p)}</span>
            {p.pos === 'D' && <span className="text-white/45" title="Shoots">{E.handOf(p)} shot</span>}
            {badge && <span className="shrink-0 rounded-full bg-blue-500/15 px-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-blue-300">{badge}</span>}
            {extra && <span className="truncate text-white/60">{extra.label} {extra.value}</span>}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end leading-none">
          <span
            className={`font-mono text-[20px] font-bold ${
              elite ? 'bg-gradient-to-b from-amber-100 to-amber-400 bg-clip-text text-transparent' : OVR_TONE[tier] ?? 'text-white'
            }`}
          >
            {ovr}
          </span>
          <span className={`mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] ${elite ? 'text-amber-300/80' : 'text-white/45'}`}>
            {elite ? '★ OVR' : 'OVR'}
          </span>
        </span>
      </button>
      {onProfile && (
        <button
          type="button"
          onClick={onProfile}
          aria-label={`Open ${p.n} profile`}
          title="Profile"
          className={`grid w-8 shrink-0 place-items-center rounded-r-xl border-l text-white/55 outline-none transition-colors hover:bg-white/[0.05] hover:text-white focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/60 ${
            elite ? 'border-amber-300/25' : 'border-white/[0.06]'
          }`}
        >
          <InfoIcon size={16} />
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Special teams
// ---------------------------------------------------------------------------

// The power-play and penalty-kill editor is SpecialTeamsRink.js: units set
// on a rink.

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Lines extras: tier colours, line strength, the mini rink
// ---------------------------------------------------------------------------

// Overall coloured by current tier, so the stars stand out.
const OVR_TONE = { Elite: 'text-amber-300', Star: 'text-sky-300', Impact: 'text-emerald-300', 'NHL Regular': 'text-white', Depth: 'text-white/55' };
const TIER_RING = { Elite: '#fcd34d', Star: '#7dd3fc', Impact: '#6ee7b7' };
const ovrOfP = (p) => p.ovr ?? E.playerOvr(p);
// A line's (or pair's) average overall and where it sits among the same
// line on all 32 clubs.
function unitIds(t, grp, l) {
  return grp === 'fwd' ? t.fwd.slice(l * 3, l * 3 + 3) : t.def.slice(l * 2, l * 2 + 2);
}
function lineStrength(lg, grp, l) {
  const avg = (t) => {
    const ps = unitIds(t, grp, l).map((id) => lg.players[id]).filter(Boolean);
    return ps.length ? ps.reduce((s, p) => s + ovrOfP(p), 0) / ps.length : 0;
  };
  const mine = avg(lg.teams[lg.user]);
  const all = Object.values(lg.teams).map(avg);
  return { avg: Math.round(mine), rank: all.filter((v) => v > mine + 1e-9).length + 1, of: all.length };
}
// Line identities (engine.js unitProfile): each has its own colour, so a
// lineup's shape reads at a glance.
const IDENTITY_TONE = {
  scoring: 'bg-rose-400/[0.12] text-rose-200 ring-rose-400/30',
  shutdown: 'bg-indigo-400/[0.14] text-indigo-200 ring-indigo-400/30',
  rush: 'bg-cyan-400/[0.12] text-cyan-200 ring-cyan-400/30',
  energy: 'bg-orange-400/[0.12] text-orange-200 ring-orange-400/30',
  twoway: 'bg-violet-400/[0.14] text-violet-200 ring-violet-400/30',
  balanced: 'bg-violet-400/[0.14] text-violet-200 ring-violet-400/30',
  offensive: 'bg-rose-400/[0.12] text-rose-200 ring-rose-400/30',
};
// What each effect means, and whether a rise is good for you.
const EFFECT_LABELS = [
  ['shots', 'Shots for', 1],
  ['q', 'Finishing', 1],
  ['allow', 'Shots against', -1],
  ['qa', 'Chances against', -1],
  ['draw', 'Penalties drawn', 1],
  ['pim', 'Penalties taken', -1],
];
const pctStr = (v) => `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}%`;
// An effect object as short chips: "Shots for +7%" in green or amber.
function EffectList({ eff, className = '' }) {
  const items = EFFECT_LABELS.filter(([k]) => Math.abs(eff?.[k] ?? 0) >= 0.005);
  if (!items.length) return <span className={`text-[10.5px] text-white/40 ${className}`}>No effect</span>;
  return (
    <span className={`flex flex-wrap gap-x-2.5 gap-y-0.5 ${className}`}>
      {items.map(([k, label, dir]) => (
        <span key={k} className="text-[10.5px] text-white/55">
          {label} <span className={`font-mono font-semibold ${eff[k] * dir > 0 ? 'text-emerald-300' : 'text-amber-300'}`}>{pctStr(eff[k])}</span>
        </span>
      ))}
    </span>
  );
}
function IdentityChip({ identity, empty = 'No clear identity' }) {
  if (!identity) {
    return <span className="rounded-full px-2 py-0.5 text-[10.5px] font-medium text-white/40 ring-1 ring-inset ring-white/10">{empty}</span>;
  }
  return (
    <span
      title={`${identity.blurb}${identity.str < 1 ? ` Only partly fits (${Math.round(identity.str * 100)}% effect).` : ''}`}
      className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset ${IDENTITY_TONE[identity.key] ?? 'bg-white/[0.06] text-white/70 ring-white/15'}`}
    >
      {identity.name}{identity.str < 1 && <span className="font-normal opacity-70"> · partial</span>}
    </span>
  );
}

// The label above a line: its name and ice time, its strength with a bar and
// league rank, its identity, and underneath what the whole unit does at
// 5-on-5 plus the chemistry behind it. Selects the line for the rink.
function LineLabel({ name, share, st, prof, active, onClick }) {
  const pct = Math.max(4, Math.min(100, ((st.avg - 60) / 35) * 100));
  const tone = st.rank <= 8 ? 'bg-emerald-400' : st.rank <= 20 ? 'bg-sky-400' : 'bg-amber-400';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title="Show this line on the rink"
      className={`flex w-full flex-col gap-1.5 rounded-lg px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${active ? 'bg-blue-500/[0.12] ring-1 ring-inset ring-blue-500/40' : 'hover:bg-white/[0.04]'}`}
    >
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-white/75">{name}</span>
        <span className="text-[10.5px] text-white/45">{Math.round(share * 100)}% TOI</span>
        <span className="flex items-center gap-1.5">
          <span className="font-mono text-[13px] font-semibold text-white">{st.avg}</span>
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} /></span>
          <span className="text-[10.5px] text-white/50">{E.ord(st.rank)} in NHL</span>
        </span>
        <IdentityChip identity={prof.identity} />
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <EffectList eff={prof.eff} />
        {prof.notes.map((n) => (
          <span
            key={n.text}
            title={n.why}
            className={`rounded px-1.5 py-px text-[10px] font-medium ${n.kind === 'good' ? 'bg-emerald-400/10 text-emerald-200' : 'bg-amber-400/10 text-amber-200'}`}
          >
            {n.text}
          </span>
        ))}
      </span>
    </button>
  );
}

// What each identity needs and does, for the group on show: an info icon
// beside the panel title that opens the guide on hover or focus (so a tap
// works on touch screens too).
function IdentityInfo({ grp }) {
  const table = grp === 'fwd' ? E.LINE_IDENTITIES : E.PAIR_IDENTITIES;
  const title = grp === 'fwd' ? 'Line identities' : 'Pair identities';
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={`About ${title.toLowerCase()}`}
        className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium text-white/45 outline-none transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60"
      >
        <InfoIcon size={15} />
        {title}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute left-0 top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-white/10 bg-[#111827] p-4 text-left font-normal opacity-0 shadow-2xl shadow-black/50 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100"
      >
        <span className="block text-[11.5px] leading-relaxed text-white/60">
          {grp === 'fwd'
            ? 'A line takes the identity its players stand out at, measured against the league. It changes how the line plays at 5-on-5, and each one gives something up.'
            : 'A pair takes its identity from what each defenceman does best. A left shot on the left and a right shot on the right move the puck out cleanest.'}
        </span>
        <span className="mt-3 flex flex-col gap-3">
          {Object.entries(table).map(([key, idn]) => (
            <span key={key} className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <IdentityChip identity={{ key, ...idn, str: 1 }} />
                {idn.needs && <span className="text-[10.5px] text-white/45">{idn.needs}</span>}
              </span>
              <span className="text-[11.5px] leading-snug text-white/65">{idn.blurb}</span>
              <EffectList eff={idn.eff} />
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

// The selected forward line and D pair in formation on the offensive zone.
// Clicking a player selects him for a swap, like clicking his card.
// Lined up for the opening faceoff at centre ice (percent of the 400 x 440
// drawing in CentreIce): the centre on the draw, the wingers on the edge of
// the circle, the pair back by the blue line. Your end is at the bottom.
const RINK_SPOTS = [
  { grp: 'fwd', k: 0, label: 'LW', x: 18, y: 57 },
  { grp: 'fwd', k: 1, label: 'C', x: 50, y: 58 },
  { grp: 'fwd', k: 2, label: 'RW', x: 82, y: 57 },
  { grp: 'def', k: 0, label: 'LD', x: 30, y: 81 },
  { grp: 'def', k: 1, label: 'RD', x: 70, y: 81 },
];
// The other team, faint, across the red line.
const OPP_SPOTS = [[18, 36], [50, 36.5], [82, 36]];

// Centre ice, drawn: the red line and centre circle, both blue lines and the
// four neutral-zone dots. Their end is at the top.
function CentreIce() {
  return (
    <svg viewBox="0 0 400 440" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <line x1="12" y1="0" x2="12" y2="440" stroke="rgba(226,232,240,0.35)" strokeWidth="3" />
      <line x1="388" y1="0" x2="388" y2="440" stroke="rgba(226,232,240,0.35)" strokeWidth="3" />
      <rect x="12" y="26" width="376" height="9" fill="#3b82f6" opacity="0.85" />
      <rect x="12" y="376" width="376" height="9" fill="#3b82f6" opacity="0.85" />
      <rect x="12" y="199" width="376" height="6" fill="#dc2626" opacity="0.85" />
      <circle cx="200" cy="202" r="72" fill="none" stroke="#60a5fa" strokeWidth="3" opacity="0.9" />
      <circle cx="200" cy="202" r="6" fill="#60a5fa" />
      {[[95, 118], [305, 118], [95, 290], [305, 290]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#ef4444" opacity="0.8" />)}
      <text x="200" y="18" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2.5" fill="rgba(255,255,255,0.35)">THEIR END</text>
      <text x="200" y="430" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2.5" fill="rgba(255,255,255,0.35)">YOUR END</text>
    </svg>
  );
}
function MiniRink({ lg, line, pair, setLine, setPair, sel, onPick }) {
  const t = lg.teams[lg.user];
  const P = lg.players;
  const five = RINK_SPOTS.map((s) => {
    const i = s.grp === 'fwd' ? line * 3 + s.k : pair * 2 + s.k;
    return { ...s, i, p: P[t[s.grp][i]] };
  });
  const ps = five.map((s) => s.p).filter(Boolean);
  const avg = (f) => (ps.length ? Math.round(ps.reduce((s, p) => s + f(p), 0) / ps.length) : 0);
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-white">On the ice</h2>
        <span className="text-[11.5px] text-white/50">Line {line + 1} with pair {pair + 1}</span>
      </div>
      <div className="mb-3 flex flex-col gap-1.5 rounded-lg bg-white/[0.03] px-2.5 py-2">
        <span className="flex flex-wrap items-center gap-1.5">
          <IdentityChip identity={E.unitProfile(lg, lg.user, 'fwd', line).identity} />
          <span className="text-[10.5px] text-white/35">+</span>
          <IdentityChip identity={E.unitProfile(lg, lg.user, 'def', pair).identity} empty="No pair identity" />
        </span>
        <EffectList eff={E.unitEffect(lg, lg.user, line, pair)} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Segmented label="Forward line" value={line} onChange={setLine} options={[0, 1, 2, 3].map((l) => [l, `L${l + 1}`])} />
        <Segmented label="Defence pair" value={pair} onChange={setPair} options={[0, 1, 2].map((l) => [l, `D${l + 1}`])} />
      </div>
      <div className="relative aspect-[400/440] w-full select-none overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_46%,#22324d,#0b1220_80%)]">
        <CentreIce />
        {OPP_SPOTS.map(([x, y], i) => (
          <span key={i} aria-hidden="true" className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-white/25 bg-white/[0.04]" style={{ left: `${x}%`, top: `${y}%` }} />
        ))}
        {five.map((s) => {
          const p = s.p;
          const tier = p ? currentTier(p) : null;
          const selected = !!sel && sel.grp === s.grp && sel.i === s.i;
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => onPick(s.grp, s.i)}
              aria-pressed={selected}
              aria-label={p ? `${s.label}: ${p.n}, ${ovrOfP(p)} overall. Click to select for a swap.` : `${s.label}: empty`}
              className="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
              style={{ left: `${s.x}%`, top: `${s.y}%` }}
            >
              <span
                className="relative grid h-10 w-10 place-items-center rounded-full transition-transform hover:scale-105"
                style={{ boxShadow: selected ? '0 0 0 3px #3b82f6, 0 0 16px rgba(59,130,246,0.6)' : `0 0 0 2.5px ${TIER_RING[tier] ?? t.accent}` }}
              >
                {p ? <Headshot src={p.head} seed={p.id} className="h-full w-full rounded-full" /> : <span className="h-full w-full rounded-full border-2 border-dashed border-white/40" />}
                <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded bg-[#0b1220] px-1 font-mono text-[8.5px] font-bold text-white/70">{s.label}</span>
              </span>
              {p && (
                <span className="flex max-w-full flex-col items-center rounded bg-[#0b1220]/85 px-1.5 py-0.5">
                  <span className="max-w-full truncate text-[10.5px] font-semibold text-white">{E.lastName(p)}</span>
                  <span className={`font-mono text-[10px] font-semibold ${OVR_TONE[tier] ?? 'text-white'}`}>{ovrOfP(p)}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[['OVR', avg(ovrOfP)], ['OFF', avg((p) => p.off)], ['DEF', avg((p) => p.def)]].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/[0.04] py-1.5">
            <dt className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-white/45">{k}</dt>
            <dd className="font-mono text-[15px] font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] text-white/45">Click a player here or on the cards, then another, to swap them.</p>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-white/50">
        <span className="text-amber-300">Elite</span><span className="text-sky-300">Star</span><span className="text-emerald-300">Impact</span><span className="text-white">Regular</span><span className="text-white/55">Depth</span>
      </div>
    </section>
  );
}

const LINE_MODES = [
  ['es', 'Even strength'],
  ['pp', 'Power play'],
  ['pk', 'Penalty kill'],
  ['sys', 'Strategy'],
];

const LINE_UNITS = [
  ['fwd', 'Forwards'],
  ['def', 'Defence'],
  ['g', 'Goalies'],
];

export function LinesView({ lg, act, sel, setSel, onProfile }) {
  const t = lg.teams[lg.user];
  const P = lg.players;
  const r = E.teamRatings(lg, lg.user);
  const [mode, setMode] = useState('es');
  const [rinkLine, setRinkLine] = useState(0);
  const [rinkPair, setRinkPair] = useState(0);
  // Which group of even-strength slots is on show. The selection survives a
  // tab switch, so a forward can still be swapped onto the blue line.
  const [unit, setUnit] = useState('fwd');

  // Two clicks swap. Skaters swap with skaters (lineup or reserves, any
  // group), goalies with goalies. A special-teams player sent to the reserves
  // is replaced on his unit by the best dressed skater.
  const click = (grp, i) => {
    // An empty lineup slot takes a skater; the goalie group takes goalies.
    const isG = (g, j) => (P[t[g][j]] ? P[t[g][j]].pos === 'G' : g === 'g');
    if (sel && !(sel.grp === grp && sel.i === i) && isG(sel.grp, sel.i) === isG(grp, i)) {
      act((l) => {
        const tt = l.teams[l.user];
        const a = tt[sel.grp][sel.i];
        tt[sel.grp][sel.i] = tt[grp][i];
        tt[grp][i] = a;
        // Filling an empty slot leaves a hole where the player came from.
        for (const g of ['fwd', 'def', 'g', 'res']) tt[g] = tt[g].filter((id) => id != null && l.players[id]);
        E.syncSpecialTeams(l, l.user);
      });
      setSel(null);
    } else {
      setSel(sel && sel.grp === grp && sel.i === i ? null : { grp, i });
    }
  };
  const card = (grp, i, badge) => (!P[t[grp][i]] ? (
    <button
      key={`empty-${grp}-${i}`}
      type="button"
      onClick={() => click(grp, i)}
      aria-pressed={!!sel && sel.grp === grp && sel.i === i}
      className={`flex min-h-[68px] items-center justify-center rounded-xl border border-dashed p-2 text-[12px] text-white/55 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
        sel && sel.grp === grp && sel.i === i ? 'border-blue-500 bg-blue-500/[0.1]' : 'border-white/[0.16] hover:border-white/30'
      }`}
    >
      Empty: click, then a reserve
    </button>
  ) : (
    <PlayerCard
      key={t[grp][i]}
      p={P[t[grp][i]]}
      selected={!!sel && sel.grp === grp && sel.i === i}
      onClick={() => click(grp, i)}
      badge={badge}
      short={grp === 'fwd'}
      onProfile={onProfile ? () => onProfile(t[grp][i]) : undefined}
    />
  ));
  // A forward out of his position: a winger at centre, or on the other wing.
  // (A centre on the wing is normal and isn't flagged.)
  const offSlot = (i) => {
    const p = P[t.fwd[i]];
    const at = E.slotPos(i);
    if (!p || p.pos === 'D' || E.slotFit(p, at) > 0) return p?.pos === 'D' ? `D at ${posOf({ pos: at })}` : null;
    return at === 'C' ? 'Playing C' : 'Off wing';
  };
  const short = E.lineupProblem(lg, lg.user);
  const lineLabel = (grp, l) => (
    <LineLabel
      name={grp === 'fwd' ? `Line ${l + 1}` : `Pair ${l + 1}`}
      share={grp === 'fwd' ? E.FW[l] : E.DW[l]}
      st={lineStrength(lg, grp, l)}
      prof={E.unitProfile(lg, lg.user, grp, l)}
      active={grp === 'fwd' ? rinkLine === l : rinkPair === l}
      onClick={() => (grp === 'fwd' ? setRinkLine(l) : setRinkPair(l))}
    />
  );
  const reserves = t.res.map((id, i) => [id, i]).filter(([id]) => P[id]);
  // Under the lines, in the same column, so a swap is one short reach away.
  const reservesPanel = (
    <Panel title="Reserves" aside={`${reserves.length} players · click one, then a lineup player, to swap`}>
      {reserves.length ? (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{reserves.map(([, i]) => card('res', i))}</div>
      ) : (
        <p className="text-[13px] text-white/55">Everyone on the roster is dressed.</p>
      )}
    </Panel>
  );

  const auto = {
    es: ['Auto-set lines', (l) => E.autoLines(l, l.user)],
    pp: ['Auto-set power play', (l) => E.autoSpecialTeams(l, l.user, 'pp')],
    pk: ['Auto-set penalty kill', (l) => E.autoSpecialTeams(l, l.user, 'pk')],
    sys: ['Use best fits', (l) => { const tt = l.teams[l.user]; tt.forecheck = E.bestForecheck(l, l.user); tt.coverage = E.bestCoverage(l, l.user); }],
  }[mode];

  const sub = {
    es: `OFF ${r.off} · DEF ${r.def} · G ${r.g} · Click two players to swap them.`,
    pp: 'Two units of five. Any mix of forwards and defencemen.',
    pk: 'Two units of four. Any mix of forwards and defencemen.',
    sys: 'How the team plays: the game plan, the forecheck and defensive-zone coverage. Systems work as well as the players suit them.',
  }[mode];

  return (
    <div className="flex flex-col gap-5">
      <ViewHeader title="Lines" sub={sub}>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Lineup situation"
            value={mode}
            onChange={(m) => {
              setSel(null);
              // A save from before special teams existed has no units yet.
              if (m !== 'es') act((l) => E.syncSpecialTeams(l, l.user));
              setMode(m);
            }}
            options={LINE_MODES}
          />
          <button type="button" className={btn.ghost} onClick={() => { setSel(null); act(auto[1]); }}>{auto[0]}</button>
        </div>
      </ViewHeader>

      {(mode === 'pp' || mode === 'pk') && <SpecialTeamsEditor key={mode} lg={lg} act={act} kind={mode} onProfile={onProfile} />}

      {mode === 'sys' && (
        <>
          <Panel title="Game plan" aside="Also adjustable during live games">
            <TacticPicker value={t.tactic} onChange={(v) => act((l) => { l.teams[l.user].tactic = v; })} />
          </Panel>
          {/* Systems on a tactics board (TacticsBoard.js): preview each on the
              rink with your own players, then apply it. */}
          <Panel title="Forecheck" aside="Even strength. Fit is worked out line by line as they hit the ice, so check every line.">
            <TacticsBoard lg={lg} act={act} kind="forecheck" />
          </Panel>
          <Panel title="Defensive coverage" aside="Even strength. All five skaters defend, so every line's fit counts.">
            <TacticsBoard lg={lg} act={act} kind="coverage" />
          </Panel>
        </>
      )}

      {mode === 'es' && (
        <>
          {short && (
            <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/[0.07] px-4 py-3 text-[13px] text-amber-100">
              {short} Fill the empty slots from your reserves, use Auto-set lines, or call players up on Roster &amp; cap.
            </div>
          )}
          <StrategyStrip lg={lg} onOpen={() => { setSel(null); setMode('sys'); }} />

          <div>
            <Segmented label="Lineup group" value={unit} onChange={setUnit} options={LINE_UNITS} />
          </div>

          {unit === 'g' && (
            <>
              <Panel title="Goalies" aside="Click Start to change your starter">
                <div className="grid gap-3 md:grid-cols-2">
                  {t.g.map((id, i) => (
                    <div key={id} className="flex min-w-0 items-center gap-2">
                      <div className="min-w-0 flex-1">{card('g', i, (t.starter || 0) === i ? 'Starter' : null)}</div>
                      {(t.starter || 0) !== i && (
                        <button type="button" className={btn.small} onClick={() => act((l) => { l.teams[l.user].starter = i; })}>Start</button>
                      )}
                    </div>
                  ))}
                </div>
              </Panel>
              {reservesPanel}
            </>
          )}
          {unit !== 'g' && (
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
              <div className="flex min-w-0 flex-col gap-5">
                {unit === 'fwd' ? (
                  <Panel title={<span className="flex items-center gap-2">Forwards <IdentityInfo grp="fwd" /></span>} aside="LW · C · RW · click a line to see it on the rink">
                    <div className="flex flex-col gap-5">
                      {[0, 1, 2, 3].map((l) => (
                        <div key={l} className="flex flex-col gap-2">
                          {lineLabel('fwd', l)}
                          <div className="grid min-w-0 gap-3 md:grid-cols-3">{[0, 1, 2].map((k) => card('fwd', l * 3 + k, offSlot(l * 3 + k)))}</div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                ) : (
                  <Panel title={<span className="flex items-center gap-2">Defence <IdentityInfo grp="def" /></span>} aside="LD · RD · click a pair to see it on the rink">
                    <div className="flex flex-col gap-5">
                      {[0, 1, 2].map((l) => (
                        <div key={l} className="flex flex-col gap-2">
                          {lineLabel('def', l)}
                          <div className="grid min-w-0 gap-3 md:grid-cols-2">{[0, 1].map((k) => card('def', l * 2 + k))}</div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}
                {reservesPanel}
              </div>
              <div className="xl:sticky xl:top-4">
                <MiniRink lg={lg} line={rinkLine} pair={rinkPair} setLine={setRinkLine} setPair={setRinkPair} sel={sel} onPick={click} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
