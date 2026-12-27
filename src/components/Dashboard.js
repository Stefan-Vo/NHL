'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence, useReducedMotion, useScroll, useMotionValueEvent } from 'framer-motion';
import {
  ListIcon,
  XIcon,
  CaretDownIcon,
  HouseIcon,
  UserIcon,
  RankingIcon,
  ShieldIcon,
  FlaskIcon,
} from '@phosphor-icons/react';

// Global navigation. Redesign notes, so the next person doesn't undo them:
//
//  - Icons come from @phosphor-icons/react, already a dependency and already
//    covered by optimizePackageImports in next.config.mjs. The previous version
//    hand-drew the burger, close and chevron as inline SVG paths and used a
//    literal "→" glyph for the submenu affordance.
//  - Submenu children are ?view= variants of one route. usePathname() drops the
//    query string, so nothing here could ever mark the current view as active.
//    See useActiveView below for why that is read from the browser instead.
//  - The bar is translucent and sticky. It now gains a border and a denser
//    background once the page is scrolled, so content passing underneath reads
//    as "behind the bar" rather than bleeding into it.
//
// Design system per CLAUDE.md: dark only, blue-500/600 as the single accent,
// controls rounded-full, surfaces rounded-2xl, motion gated behind
// useReducedMotion. framer-motion rather than motion/react because the rest of
// the project is on framer-motion; one animation library per project.

const ICON_WEIGHT = 'regular';

// Advanced Stats is a section rather than a single page, so it carries a
// submenu. Everything else is a plain link.
const NAV_LINKS = [
  { href: '/leaderboards', label: 'Leaderboards' },
  { href: '/teams', label: 'Teams' },
  {
    href: '/advanced-stats',
    label: 'Advanced Stats',
    children: [
      { href: '/advanced-stats', view: '', label: 'Home', description: 'Search any skater, leaderboards & charts', Icon: HouseIcon },
      { href: '/advanced-stats?view=players', view: 'players', label: 'Players', description: 'What a full player profile contains', Icon: UserIcon },
      { href: '/advanced-stats?view=leaderboard', view: 'leaderboard', label: 'Leaderboard', description: 'Rank every skater by any Edge metric', Icon: RankingIcon },
      { href: '/advanced-stats?view=teams', view: 'teams', label: 'Teams', description: 'Club tracking data and league leaders', Icon: ShieldIcon },
      { href: '/advanced-stats?view=research', view: 'research', label: 'Research', description: 'Original statistical studies', Icon: FlaskIcon },
    ],
  },
  { href: '/simulator', label: 'Simulator' },
  { href: '/draft', label: 'Draft Center' },
  { href: '/clips', label: 'Clips' },
  { href: '/analyst', label: 'AI Analyst' },
  { href: '/users', label: 'Users' },
];

// The current ?view=, read after mount rather than through useSearchParams.
//
// useSearchParams() in a component rendered by the root layout forces every
// statically generated page in the app to opt out of static rendering unless
// each one is wrapped in its own Suspense boundary. Highlighting a submenu row
// is not worth de-optimising the whole site for, and reading it here is safe:
// the first render is identical on server and client (nothing highlighted), so
// there is no hydration mismatch, and the highlight settles on mount.
function useActiveView(pathname) {
  const [view, setView] = useState(null);
  useEffect(() => {
    setView(new URLSearchParams(window.location.search).get('view') ?? '');
  }, [pathname]);
  return view;
}

// Shared pill styling so the plain links and the section trigger stay identical.
function navPillClass(active) {
  return `relative rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
    active ? 'text-white' : 'text-white/60 hover:text-white'
  }`;
}

// Painted before the label, with the label as a positioned sibling above it,
// which avoids a negative z-index that would drop the pill behind the header's
// own background.
function ActivePill({ reduceMotion }) {
  return (
    <motion.span
      layoutId={reduceMotion ? undefined : 'nav-active-pill'}
      className="absolute inset-0 rounded-full bg-white/[0.08] ring-1 ring-inset ring-white/[0.09]"
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
    />
  );
}

function NavLink({ link, active, reduceMotion }) {
  return (
    <Link href={link.href} aria-current={active ? 'page' : undefined} className={navPillClass(active)}>
      {active && <ActivePill reduceMotion={reduceMotion} />}
      <span className="relative">{link.label}</span>
    </Link>
  );
}

// A nav item that opens a submenu on hover. The close is deliberately delayed
// so the cursor can travel from the trigger down into the panel without the
// menu vanishing under it. The panel also sits flush beneath the trigger with
// no gap, so there is no dead zone to cross.
function NavSection({ link, active, activeView, reduceMotion }) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(null);
  const triggerRef = useRef(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
      onFocus={() => setOpen(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false);
          triggerRef.current?.focus();
        }
        // The trigger is a link, so Enter navigates. Down arrow is the
        // keyboard route into the panel without leaving the page.
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setOpen(true);
        }
      }}
    >
      <Link
        ref={triggerRef}
        href={link.href}
        aria-current={active ? 'page' : undefined}
        aria-expanded={open}
        className={`${navPillClass(active)} flex items-center gap-1`}
      >
        {active && <ActivePill reduceMotion={reduceMotion} />}
        <span className="relative">{link.label}</span>
        <CaretDownIcon
          size={11}
          weight="bold"
          aria-hidden="true"
          className={`relative transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </Link>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            // pt-2 keeps the hoverable area continuous with the trigger
            className="absolute left-1/2 top-full z-10 w-[30rem] -translate-x-1/2 pt-2"
          >
            <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#12141a]/95 p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-xl">
              <div className="grid grid-cols-2 gap-1">
                {link.children.map((child) => {
                  const childActive = active && activeView === child.view;
                  return (
                    <Link
                      key={child.href}
                      href={child.href}
                      onClick={() => setOpen(false)}
                      aria-current={childActive ? 'page' : undefined}
                      className={`group flex items-start gap-2.5 rounded-xl px-3 py-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                        childActive ? 'bg-blue-500/[0.12] ring-1 ring-inset ring-blue-500/25' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <child.Icon
                        size={16}
                        weight={ICON_WEIGHT}
                        aria-hidden="true"
                        className={`mt-0.5 shrink-0 transition-colors ${
                          childActive ? 'text-blue-300' : 'text-white/45 group-hover:text-white/75'
                        }`}
                      />
                      <span className="min-w-0">
                        <span
                          className={`block text-[13px] font-medium ${
                            childActive ? 'text-blue-100' : 'text-white/85 group-hover:text-white'
                          }`}
                        >
                          {child.label}
                        </span>
                        {/* white/55 = 6.2:1 on this panel. The previous white/35
                            measured 3.21:1, under the AA floor for body text. */}
                        <span className="mt-0.5 block text-[11px] leading-tight text-white/55">
                          {child.description}
                        </span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Dashboard() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const reduceMotion = useReducedMotion();
  const activeView = useActiveView(pathname);

  // Scroll state via framer-motion rather than a scroll listener, and stored as
  // a boolean so it commits twice rather than on every frame.
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (y) => {
    const next = y > 8;
    setScrolled((prev) => (prev === next ? prev : next));
  });

  // Close the sheet on navigation, including browser back, which an onClick
  // handler on each link cannot catch.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // A full-height sheet over a scrollable page lets the page scroll behind it.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <header
      className={`sticky top-0 z-50 backdrop-blur-xl transition-colors duration-300 ${
        scrolled
          ? 'border-b border-white/[0.09] bg-[#0f1117]/90'
          : 'border-b border-transparent bg-[#0f1117]/70'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-6">
        <Link
          href="/"
          className="shrink-0 rounded-lg opacity-90 outline-none transition-opacity duration-200 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-blue-500/60"
          onClick={() => setOpen(false)}
        >
          <Image
            src="/NHLapi.png"
            width={140}
            height={36}
            className="h-8 w-auto brightness-0 invert"
            alt="NHLapi logo"
            priority
          />
        </Link>

        {/* Desktop nav. The seven labels need roughly 900px alongside the logo
            and the CTA, so they collapse into the sheet below lg rather than
            wrapping to a second line. */}
        <nav className="hidden items-center gap-0.5 lg:flex">
          {NAV_LINKS.map((link) =>
            link.children ? (
              <NavSection
                key={link.href}
                link={link}
                active={pathname.startsWith(link.href)}
                activeView={activeView}
                reduceMotion={reduceMotion}
              />
            ) : (
              <NavLink key={link.href} link={link} active={pathname === link.href} reduceMotion={reduceMotion} />
            )
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/submit"
            onClick={() => setOpen(false)}
            className="hidden rounded-full bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white shadow-[0_4px_14px_-6px_rgba(37,99,235,0.9)] outline-none transition-colors duration-200 hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400 active:translate-y-px active:bg-blue-700 sm:inline-flex"
          >
            Sign up
          </Link>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-white/70 outline-none transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/60 active:translate-y-px lg:hidden"
          >
            {open ? <XIcon size={18} weight="bold" /> : <ListIcon size={18} weight="bold" />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-white/[0.07] bg-[#0f1117]/95 lg:hidden"
          >
            <nav className="mx-auto flex max-h-[calc(100dvh-4rem)] max-w-7xl flex-col gap-0.5 overflow-y-auto px-5 py-3 sm:px-6">
              {NAV_LINKS.map((link) => {
                const active = link.children ? pathname.startsWith(link.href) : pathname === link.href;
                return (
                  <div key={link.href}>
                    <Link
                      href={link.href}
                      onClick={() => setOpen(false)}
                      aria-current={active && !link.children ? 'page' : undefined}
                      className={`block rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                        active
                          ? 'bg-white/[0.07] text-white ring-1 ring-inset ring-white/[0.09]'
                          : 'text-white/60 hover:bg-white/[0.04] hover:text-white'
                      }`}
                    >
                      {link.label}
                    </Link>

                    {/* Sections expand inline on mobile. Hover menus do not
                        exist on touch, so the children are always visible. */}
                    {link.children && (
                      <div className="mt-0.5 mb-1 ml-3.5 flex flex-col gap-0.5 border-l border-white/[0.08] pl-3">
                        {link.children.map((child) => {
                          const childActive = active && activeView === child.view;
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={() => setOpen(false)}
                              aria-current={childActive ? 'page' : undefined}
                              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                                childActive
                                  ? 'bg-blue-500/[0.12] text-blue-100'
                                  : 'text-white/55 hover:bg-white/[0.04] hover:text-white'
                              }`}
                            >
                              <child.Icon
                                size={15}
                                weight={ICON_WEIGHT}
                                aria-hidden="true"
                                className={childActive ? 'text-blue-300' : 'text-white/40'}
                              />
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <Link
                href="/submit"
                onClick={() => setOpen(false)}
                className="mt-2 rounded-full bg-blue-600 px-3.5 py-2.5 text-center text-sm font-semibold text-white outline-none transition-colors hover:bg-blue-500 focus-visible:ring-2 focus-visible:ring-blue-400 active:translate-y-px sm:hidden"
              >
                Sign up
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
