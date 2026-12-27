'use client';

// Season simulator shell: loads (or restores) the league, owns the tabs, and
// runs every action against the league object held in a ref.
//
// State model: the league is one big mutable plain object (see
// src/lib/sim/engine.js). Actions mutate it in place, then bump a counter to
// re-render and write it to localStorage. Cloning ~1,000 players and 1,312
// games on every click to satisfy immutability would buy nothing here — no
// child memoises on league identity.

import Link from 'next/link';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import * as E from '@/lib/sim/engine';
import { addDays, currentDate } from '@/lib/sim/calendar';
import { btn } from './ui';
import { TeamPicker, GameDayView, LinesView, StandingsView, ScheduleView, PlayoffsView } from './views';
import LeadersView from './LeadersView';
import { HomeView } from './HomeView';
import LiveGame from './LiveGame';
import PlayerProfile from './PlayerProfile';
import Sidebar, { OFFSEASON_TAB, showOffseason } from './Sidebar';
import RosterView from './RosterView';
import AhlView from './AhlView';
import TradeView, { emptyDeal } from './TradeView';
import TeamsView from './TeamsView';
import FreeAgentsView from './FreeAgentsView';
import DraftView from './DraftView';
import OffseasonView from './OffseasonView';
import TransactionsView from './TransactionsView';
import DraftDay from './DraftDay';
import StaffView from './StaffView';
import ScoutingView from './ScoutingView';
import FacilitiesMode from './FacilitiesMode';
import DraftMode from './DraftMode';
import OffseasonHub, { OffseasonBanner } from './OffseasonHub';
import * as OFF from '@/lib/sim/offseason';
// Installs the mid-season hooks (the sim stops for Trade Deadline Day).
import * as MID from '@/lib/sim/midseason';
import DeadlineDay, { DeadlineBanner } from './DeadlineDay';
// Importing gm also registers the engine's day hook, so AI clubs trade as
// the season is simmed.
import * as GM from '@/lib/sim/gm';

const SAVE_KEY = 'nhl-sim-league-v2';


function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const lg = raw && JSON.parse(raw);
    return lg?.v === 2 && lg.user ? lg : null;
  } catch {
    return null;
  }
}
function writeSave(lg) {
  try {
    if (lg?.user) localStorage.setItem(SAVE_KEY, JSON.stringify(lg));
  } catch {
    // Storage full or blocked: the game still works, it just won't resume.
  }
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

export default function Simulator() {
  const lgRef = useRef(null);
  const [, rerender] = useReducer((x) => x + 1, 0);
  const [status, setStatus] = useState('loading'); // loading | error | ready
  const [error, setError] = useState('');
  const [tab, setTab] = useState('home');
  const [standView, setStandView] = useState('division');
  const [leadView, setLeadView] = useState('s');
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [profileId, setProfileId] = useState(null);
  const [teamView, setTeamView] = useState(null);
  const [tradeDeal, setTradeDeal] = useState(() => emptyDeal());
  // The sidebar can collapse to an icon rail; the choice is remembered.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem('nhl-sim-sidebar') === 'collapsed'); } catch { /* storage blocked */ }
  }, []);
  const toggleSidebar = useCallback(() => {
    setCollapsed((c) => {
      try { localStorage.setItem('nhl-sim-sidebar', c ? 'open' : 'collapsed'); } catch { /* storage blocked */ }
      return !c;
    });
  }, []);
  const closeProfile = useCallback(() => setProfileId(null), []);

  // A new career's league: a saved roster, the latest unless `rosterId` asks
  // for another (RosterBar on the team picker).
  const fetchLeague = useCallback(async (rosterId = null) => {
    setStatus('loading');
    setError('');
    try {
      const res = await fetch(rosterId ? `/api/sim/league?roster=${rosterId}` : '/api/sim/league');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      lgRef.current = GM.ensureFrontOffice(E.newLeague(data));
      setStatus('ready');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const saved = readSave();
    // Saves from before the front office get contracts, picks and minors now.
    // Saves from before draft pedigree or handedness also pull them from a
    // fresh league build once (the route caches it), so real prospects project
    // properly and real defencemen play their real side.
    const needsPedigree = saved && (saved.fo?.pv ?? 0) < 1;
    if (saved && (needsPedigree || !saved.shv)) {
      fetch('/api/sim/league')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((data) => {
          if (data?.teams) {
            if (needsPedigree) GM.mergePedigree(saved, data);
            E.mergeHandedness(saved, data);
          }
          lgRef.current = GM.ensureFrontOffice(saved);
          writeSave(lgRef.current);
          setStatus('ready');
        });
    } else if (saved) { lgRef.current = GM.ensureFrontOffice(saved); setStatus('ready'); }
    else fetchLeague();
  }, [fetchLeague]);

  const lg = lgRef.current;

  // Mutate, re-render, persist. `heavy` actions (whole-season sims) get a
  // frame to paint the busy state before blocking the main thread.
  // `after` gets the action's result once it has run (heavy ones run later).
  const act = useCallback((fn, heavy = false, after = null) => {
    const go = () => {
      const out = fn(lgRef.current);
      writeSave(lgRef.current);
      setBusy(false);
      rerender();
      after?.(out);
      return out;
    };
    if (!heavy) return go();
    setBusy(true);
    setTimeout(go, 30);
  }, []);

  // `arg` is the target date (UTC ms) for 'simTo'.
  const run = useCallback((what, arg) => {
    if (what === 'playLive') {
      // Sims up to the user's game synchronously, then hands it to LiveGame.
      // Deliberately not saved here: if the page closes mid-game, the save
      // still points at the start of this day and the game is simply replayed.
      const out = E.playNext(lgRef.current, true);
      if (out.live) { setLive(out.live); window.scrollTo({ top: 0 }); }
      else { writeSave(lgRef.current); rerender(); if (out.stop) nav('deadline'); }
      return;
    }
    const actions = {
      playQuick: (l) => (l.phase === 'playoffs' ? E.playoffDay(l, false) : E.playNext(l, false)),
      // Calendar days, off days included (calendar.js currentDate).
      simDay: (l) => E.simToDate(l, addDays(currentDate(l), 1)),
      sim7: (l) => E.simToDate(l, addDays(currentDate(l), 7)),
      simTo: (l) => E.simToDate(l, arg),
      simSeason: (l) => E.simRegularSeason(l),
      simRound: (l) => E.simRound(l),
      simPlayoffs: (l) => E.simPlayoffs(l),
    };
    // A sim that stops for Trade Deadline Day goes straight to it.
    act(actions[what], what !== 'playQuick' && what !== 'simDay', (out) => { if (out?.stop) nav('deadline'); });
  }, [act]);

  const finishLive = useCallback((g) => {
    E.finishLive(lgRef.current, live, g);
    writeSave(lgRef.current);
    setLive(null);
    rerender();
    window.scrollTo({ top: 0 });
  }, [live]);

  // Facilities and the Draft are full-screen modes; leaving one goes back to
  // the page the user came from.
  const tabRef = useRef(tab);
  useEffect(() => { tabRef.current = tab; }, [tab]);
  const backTab = useRef('home');
  const nav = useCallback((k) => {
    if ((k === 'facilities' || k === 'draft') && tabRef.current !== k && tabRef.current !== 'facilities' && tabRef.current !== 'draft') backTab.current = tabRef.current;
    setTab(k);
    setSel(null);
    window.scrollTo({ top: 0 });
  }, []);
  // A save that sits on Trade Deadline Day opens on it, once a session.
  const deadlineShown = useRef(null);
  useEffect(() => {
    const l = lgRef.current;
    if (status === 'ready' && l?.user && MID.deadlinePending(l) && deadlineShown.current !== l.season) {
      deadlineShown.current = l.season;
      nav('deadline');
    }
  });

  // "Trade for" on another club's player, and "Shop" on one of yours, open the
  // trade page with that player already in the deal.
  const tradeFor = useCallback((ab, id) => {
    setTradeDeal({ ...emptyDeal(ab), get: { players: [id], picks: [] } });
    nav('trades');
  }, [nav]);
  const shop = useCallback((id) => {
    setTradeDeal((d) => ({ ...emptyDeal(d.b), give: { players: [id], picks: [] } }));
    nav('trades');
  }, [nav]);

  // Draft-day "Adjust in Trades": carry the deal over to the trade page.
  const openTrade = useCallback((deal) => {
    setTradeDeal({ b: deal.b, give: deal.give, get: deal.get });
    nav('trades');
  }, [nav]);

  const pickTeam = (ab) => {
    act((l) => { l.user = ab; GM.ensureNextClass(l); });
    setTab('home');
  };

  const reset = () => {
    clearSave();
    setConfirmReset(false);
    setLive(null);
    setSel(null);
    setTeamView(null);
    setTradeDeal(emptyDeal());
    lgRef.current = null;
    fetchLeague();
  };

  let body;
  if (status === 'loading') {
    body = (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-blue-500 motion-reduce:animate-none" />
        <p className="text-sm text-white/60">Loading 32 NHL rosters and rating every player from real stats…</p>
        <p className="max-w-md text-[12px] text-white/35">
          The first load after a restart pulls about 55 requests from the NHL API and can take a minute or two if it
          rate-limits. After that it&apos;s cached for six hours.
        </p>
      </div>
    );
  } else if (status === 'error') {
    body = (
      <div className="flex flex-col items-center gap-4 py-24 text-center">
        <p className="max-w-md text-sm text-white/60">{error}</p>
        <button type="button" className={btn.primary} onClick={() => fetchLeague()}>Try again</button>
      </div>
    );
  } else if (!lg.user) {
    body = <TeamPicker lg={lg} onPick={pickTeam} onRoster={fetchLeague} />;
  } else if (live) {
    body = (
      <LiveGame
        lg={lg}
        live={live}
        onFinish={finishLive}
        onTactic={(v) => { lgRef.current.teams[lgRef.current.user].tactic = v; rerender(); }}
      />
    );
  } else {
    const views = {
      home: <HomeView lg={lg} run={run} act={act} onNav={nav} onProfile={setProfileId} />,
      gameday: <GameDayView lg={lg} run={run} onOffseason={() => nav(OFFSEASON_TAB)} />,
      roster: <RosterView lg={lg} act={act} onProfile={setProfileId} onTrade={shop} />,
      ahl: <AhlView lg={lg} act={act} onProfile={setProfileId} onNav={nav} />,
      staff: <StaffView lg={lg} act={act} onNav={nav} />,
      scouting: <ScoutingView lg={lg} act={act} onProfile={setProfileId} onNav={nav} />,
      trades: <TradeView lg={lg} act={act} deal={tradeDeal} setDeal={setTradeDeal} onProfile={setProfileId} />,
      fa: <FreeAgentsView lg={lg} act={act} onProfile={setProfileId} />,
      draft: <DraftView lg={lg} act={act} onProfile={setProfileId} onOpenTrade={openTrade} />,
      log: <TransactionsView lg={lg} />,
      teams: <TeamsView lg={lg} team={teamView} setTeam={setTeamView} onProfile={setProfileId} onTradeFor={tradeFor} />,
      [OFFSEASON_TAB]: <OffseasonView lg={lg} act={act} onProfile={setProfileId} onSeasonStart={() => nav('home')} onOpenTrade={openTrade} />,
      lines: <LinesView lg={lg} act={act} sel={sel} setSel={setSel} onProfile={setProfileId} />,
      standings: <StandingsView lg={lg} view={standView} setView={setStandView} />,
      leaders: <LeadersView lg={lg} view={leadView} setView={setLeadView} onProfile={setProfileId} />,
      schedule: <ScheduleView lg={lg} />,
      playoffs: <PlayoffsView lg={lg} onOffseason={() => nav(OFFSEASON_TAB)} />,
      deadline: <DeadlineDay lg={lg} act={act} onOpenTrade={openTrade} onTrades={() => nav('trades')} onDone={() => nav('home')} />,
    };
    body = views[tab] ?? views.home;
    // While Deadline Day is live, every other page points back to it.
    if (MID.deadlinePending(lg) && tab !== 'deadline') {
      body = (
        <>
          <DeadlineBanner lg={lg} onOpen={() => nav('deadline')} />
          {body}
        </>
      );
    }
    // During the offseason every page points to the next step.
    if (showOffseason(lg) && tab !== OFFSEASON_TAB) {
      body = (
        <>
          <OffseasonBanner lg={lg} onOpen={() => nav(OFFSEASON_TAB)} />
          {body}
        </>
      );
    }
  }

  const inCareer = status === 'ready' && lg?.user;
  const phase = !inCareer
    ? ''
    : lg.phase === 'regular'
      ? `Day ${Math.min(lg.day + 1, lg.nDays)} of ${lg.nDays}`
      : lg.phase === 'playoffs'
        ? E.ROUND_NAMES[lg.po.round - 1]
        : lg.phase === 'done'
          ? 'Season over'
          : `Offseason · ${({ draft: 'Draft', resign: 'Re-signing', fa: `Free agency day ${Math.min(lg.fo?.faDay ?? 1, GM.FA_DAYS)}` })[lg.phase] ?? ''}`;

  // Draft Day is its own mode: it takes over the whole screen, with its own
  // navigation, and the franchise sidebar and header step aside.
  const lotteryDone = inCareer && lg.phase === 'draft' && (OFF.seen(lg, 'lottery') || lg.fo.draft?.started);
  if (inCareer && !live && lotteryDone && (tab === 'draft' || tab === OFFSEASON_TAB)) {
    return (
      <>
        <DraftDay lg={lg} act={act} onProfile={setProfileId} onExit={() => nav('home')} onDone={() => nav(OFFSEASON_TAB)} />
        <PlayerProfile lg={lg} id={profileId} onClose={closeProfile} act={act} />
      </>
    );
  }

  // The rest of the offseason is its own mode as well: the hub, with its
  // timeline of events (OffseasonHub.js). The end of the season takes over
  // the screen until the user has seen it.
  const seasonJustEnded = inCareer && lg.phase === 'done' && !OFF.seen(lg, 'announce');
  if (inCareer && !live && showOffseason(lg) && (tab === OFFSEASON_TAB || (tab === 'draft' && lg.phase === 'draft') || seasonJustEnded)) {
    return (
      <>
        <OffseasonHub
          lg={lg}
          act={act}
          onExit={() => nav(tab === OFFSEASON_TAB || tab === 'draft' ? 'home' : tab)}
          onProfile={setProfileId}
          onSeasonStart={() => nav('home')}
        />
        <PlayerProfile lg={lg} id={profileId} onClose={closeProfile} act={act} />
      </>
    );
  }

  // Facilities is its own mode too. Draft Day is checked first, so it always
  // wins while the draft is on; the mode's Offseason button leads back to it.
  // No sim controls in here: the user exits to play games.
  if (inCareer && !live && tab === 'facilities') {
    return (
      <FacilitiesMode
        lg={lg}
        act={act}
        phase={`${E.seasonLabelOf(lg.season)} · ${phase}`}
        onExit={() => nav(backTab.current === 'facilities' ? 'home' : backTab.current)}
        onOffseason={showOffseason(lg) ? () => nav(OFFSEASON_TAB) : null}
      />
    );
  }

  // The Draft tab outside Draft Day: its own mode, built around the big board.
  if (inCareer && !live && tab === 'draft') {
    return (
      <>
        <DraftMode
          lg={lg}
          act={act}
          phase={`${E.seasonLabelOf(lg.season)} · ${phase}`}
          onExit={() => nav(backTab.current === 'draft' ? 'home' : backTab.current)}
          onProfile={setProfileId}
          onTrades={() => nav('trades')}
        />
        <PlayerProfile lg={lg} id={profileId} onClose={closeProfile} act={act} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div
        className={`mx-auto px-4 py-6 sm:px-6 lg:py-8 ${
          inCareer && !live
            ? `${tab === 'home' ? 'max-w-[1880px]' : 'max-w-[1440px]'} lg:flex lg:items-start lg:gap-8`
            : 'max-w-6xl'
        }`}
      >
        {inCareer && !live && <Sidebar lg={lg} tab={tab} onNav={nav} collapsed={collapsed} onToggle={toggleSidebar} />}
        <main className="min-w-0 flex-1">
          {inCareer && (
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <h1 className="text-xl font-semibold text-white">Season Simulator</h1>
              <span className="font-mono text-[12px] text-white/60">{E.seasonLabelOf(lg.season)} · {phase}</span>
              <div className="ml-auto flex items-center gap-2">
                {/* Temporary: remove with src/components/sim/TuningLab.js. */}
                <Link href="/simulator/tune" className={btn.small}>Tuning lab</Link>
                {confirmReset ? (
                  <>
                    <span className="text-[12.5px] text-white/55">Start over with fresh rosters? This career will be lost.</span>
                    <button type="button" className={btn.small} onClick={reset}>Start over</button>
                    <button type="button" className={btn.small} onClick={() => setConfirmReset(false)}>Keep playing</button>
                  </>
                ) : (
                  <button type="button" className={btn.small} onClick={() => setConfirmReset(true)}>New career</button>
                )}
              </div>
            </div>
          )}

          {body}
        </main>
      </div>

      {status === 'ready' && lg && <PlayerProfile lg={lg} id={profileId} onClose={closeProfile} act={act} />}

      {busy && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-[#070b12]/70 backdrop-blur-sm">
          <div className="flex items-center gap-3 text-sm text-white/70">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-blue-500 motion-reduce:animate-none" />
            Simulating…
          </div>
        </div>
      )}
    </div>
  );
}
