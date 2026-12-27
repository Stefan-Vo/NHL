'use client';

// Facilities is its own mode, like Draft Day: it takes over the whole screen
// with its own top bar (club, funds, current project, the way out) and its
// own views, so the campus map gets the room it needs. The page itself (map,
// details, lists, interiors) is FacilitiesView.js; this is the shell around it.
//
// Games can't be simmed from in here. Construction moves with the calendar,
// so the user exits to the franchise to play on.

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { MapTrifoldIcon, BuildingsIcon, TreeEvergreenIcon, PaintBrushIcon, TrophyIcon, SignOutIcon, CoinsIcon, HammerIcon, FlagIcon } from '@phosphor-icons/react';
import * as F from '@/lib/sim/facilities';
import * as E from '@/lib/sim/engine';
import { btn, TeamLogo } from './ui';
import FacilitiesView from './FacilitiesView';

const VIEWS = [['map', 'Campus map', MapTrifoldIcon], ['buildings', 'Buildings', BuildingsIcon], ['land', 'Expansion land', TreeEvergreenIcon], ['design', 'Design', PaintBrushIcon]];

// Funds, the current project and the campus's standing, for the top bar.
function Stats({ lg, ab }) {
  const f = lg.teams[ab].fac;
  const r = lg.rec[ab];
  const gp = E.gpOf(r);
  const projected = F.seasonRevenue(lg, ab, gp ? E.pts(r) / (gp * 2) : 0.5, 0);
  const built = F.BUILDING_ORDER.filter((k) => f.lv[k] > 0).length;
  const score = (x) => F.BUILDING_ORDER.reduce((s, k) => s + (lg.teams[x].fac?.lv[k] ?? 0), 0);
  const rank = Object.keys(lg.teams).sort((a, b) => score(b) - score(a)).indexOf(ab) + 1;
  const b = f.build;
  const project = b ? (b.room ? `${F.ROOMS[b.room].label} (${F.BUILDINGS[b.key].label})` : `${F.BUILDINGS[b.key].label}${f.lv[b.key] ? ` → level ${f.lv[b.key] + 1}` : ' (new)'}`) : null;
  const label = 'text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45';
  return (
    <dl className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
      <div className="flex items-center gap-2" title={`About $${projected}M more at season's end, plus $3M per playoff round`}>
        <CoinsIcon size={18} className="shrink-0 text-amber-300" />
        <div className="leading-tight">
          <dt className={label}>Club funds</dt>
          <dd className="font-mono text-[14px] font-semibold text-white">${f.funds.toFixed(1)}M <span className="hidden text-[11px] font-normal text-white/50 sm:inline">+${projected}M at season&apos;s end</span></dd>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <HammerIcon size={18} className={`shrink-0 ${b ? 'text-amber-300' : 'text-white/40'}`} />
        <div className="min-w-0 leading-tight">
          <dt className={label}>Current project</dt>
          {b ? (
            <dd className="flex min-w-0 items-center gap-2 text-[13px] text-white">
              <span className="max-w-[220px] truncate font-medium">{project}</span>
              <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/[0.08]"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(1 - b.left / b.total) * 100}%` }} /></span>
              <span className="shrink-0 text-[11.5px] text-white/55">{Math.max(0, Math.ceil(b.left))}d</span>
            </dd>
          ) : (
            <dd className="text-[13px] text-white/55">Nothing under construction</dd>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <BuildingsIcon size={18} className="shrink-0 text-blue-300" />
        <div className="leading-tight">
          <dt className={label}>Campus</dt>
          <dd className="text-[13px] text-white"><span className="font-semibold">{built}</span><span className="text-white/55"> of {F.BUILDING_ORDER.length} built · #{rank} in the league</span></dd>
        </div>
      </div>
    </dl>
  );
}

export default function FacilitiesMode({ lg, act, phase, onExit, onOffseason }) {
  const reduce = useReducedMotion();
  const ab = lg.user;
  const t = lg.teams[ab];
  const [view, setView] = useState('map');
  const [inside, setInside] = useState(null);
  // Trophy room is the Arena's interior, reached from its own tab.
  const [trophies, setTrophies] = useState(false);
  const scroller = useRef(null);
  const top = () => scroller.current?.scrollTo({ top: 0 });
  const goView = (v) => { setInside(null); setView(v); top(); };
  const goInside = (k, viaTab = false) => { setInside(k); setTrophies(viaTab); top(); };
  const arenaBuilt = t.fac.lv.arena > 0;

  // The mode owns the screen: the page behind it doesn't scroll.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Escape backs out one step: out of a building first, then out of the mode.
  // Keys already handled by something else (a modal, a text field) are left alone.
  const insideRef = useRef(inside);
  useEffect(() => { insideRef.current = inside; }, [inside]);
  const onKey = useCallback((e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [role="dialog"]')) return;
    if (insideRef.current) setInside(null);
    else onExit();
  }, [onExit]);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onKey]);

  const current = inside ? (inside === 'arena' && trophies ? 'history' : null) : view;
  const tabs = [...VIEWS, ['history', 'Trophy room', TrophyIcon]];

  return (
    <motion.div
      ref={scroller}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-[#060a0e] bg-[linear-gradient(rgba(96,165,250,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(96,165,250,0.035)_1px,transparent_1px)] bg-[size:36px_36px] text-white lg:overflow-hidden"
    >
      {/* The mode's own top bar: the club, its views, the money, and the way out. */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/[0.07] bg-[#060a0e]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6">
          <div className="order-1 flex min-w-0 flex-1 items-center gap-2.5 md:flex-none">
            <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: t.accent }} />
              <TeamLogo ab={ab} className="h-6 w-6" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="text-[14px] font-bold tracking-tight text-white">Facilities</div>
              <div className="truncate font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/55">{t.name}{phase ? ` · ${phase}` : ''}</div>
            </div>
          </div>

          <nav aria-label="Facilities views" className="order-3 -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 md:order-2 md:mx-0 md:w-auto md:px-0">
            <ul className="flex w-max gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5">
              {tabs.map(([k, label, Icon]) => (
                <li key={k}>
                  <button
                    type="button"
                    aria-current={current === k ? 'page' : undefined}
                    disabled={k === 'history' && !arenaBuilt}
                    onClick={() => (k === 'history' ? goInside('arena', true) : goView(k))}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:opacity-40 ${current === k ? 'bg-white/[0.12] text-white' : 'text-white/60 hover:text-white'}`}
                  >
                    <Icon size={14} weight={current === k ? 'fill' : 'regular'} className={current === k ? 'text-blue-300' : ''} />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="order-4 w-full min-w-0 2xl:order-3 2xl:ml-auto 2xl:w-auto">
            <Stats lg={lg} ab={ab} />
          </div>

          <div className="order-2 ml-auto flex shrink-0 items-center gap-2 md:order-3 2xl:order-4 2xl:ml-0">
            {onOffseason && (
              <button type="button" className={`${btn.ghost} hidden border-blue-500/30 text-blue-100 sm:inline-flex`} onClick={onOffseason} title="Leave Facilities for the offseason">
                <FlagIcon size={14} weight="fill" className="text-blue-400" /> Offseason
              </button>
            )}
            <button type="button" className={btn.ghost} onClick={onExit} title="Back to the franchise (Esc)">
              <SignOutIcon size={14} /> <span className="hidden sm:inline">Exit to franchise</span><span className="sm:hidden">Exit</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1800px] flex-col px-4 py-4 sm:px-6 lg:min-h-0 lg:flex-1">
        <FacilitiesView lg={lg} act={act} view={view} onView={goView} inside={inside} onInside={(k) => goInside(k)} onOutside={() => setInside(null)} />
      </main>
    </motion.div>
  );
}
