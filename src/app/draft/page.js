'use client';

// ---------------------------------------------------------------------------
// Draft Center - editorial treatment.
//
// Design read: draft-prospect index for hockey fans tracking the 2026 class,
// editorial sports-almanac language, Tailwind v4 + Geist + Phosphor icons.
// Dials: DESIGN_VARIANCE 7 / MOTION_INTENSITY 5 / VISUAL_DENSITY 3.
//
// Deliberately airier and more asymmetric than the rest of this app, which is
// a dense dark dashboard. It stays DARK because the Dashboard nav is global
// and dark on every route: a light page under a dark nav reads as broken.
//
// Shape rule for this page: surfaces rounded-2xl, interactive controls
// rounded-full, inputs rounded-lg. Applied everywhere, no exceptions.
// ---------------------------------------------------------------------------

import React, { useState, useEffect, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  MagnifyingGlassIcon,
  CaretDownIcon,
  TrashIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  PlayCircleIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { positionLabel, formatHeight, ageFromBirthDate } from '@/lib/ui';

const DRAFT_YEAR = 2026;
const STORAGE_KEY = 'nhl-draft-my-board';

// The NHL sends 925 for "not ranked at midterm". It is a sentinel, not a
// ranking: there is a clean gap in the data with nothing between 250 and 900.
// Treating it as a real number renders a nonsense "+833" riser badge.
const UNRANKED_SENTINEL = 900;

// One round of picks. A meaningful default cut for a 253-name list, rather
// than an arbitrary "top 20".
const FIRST_ROUND = 32;

// Phosphor weight is standardised across the page.
const ICON_WEIGHT = 'bold';

// Real highlight reels, so the featured section uses genuine contextual
// photography instead of generic placeholder images. hqdefault is used rather
// than maxresdefault: one of these five 404s at maxres.
const FEATURED = [
  { name: 'Gavin McKenna', video: 'faJF6coS9bs' },
  { name: 'Ivar Stenberg', video: 'G6whlVngcx0' },
  { name: 'Alberts Smits', video: '-bGv9nlEHHw' },
  { name: 'Oscar Hemming', video: 'OvS3J5pmmQQ' },
  { name: 'Adam Novotny', video: 'qIsZRDm0myc' },
];
const VIDEO_BY_NAME = Object.fromEntries(FEATURED.map((f) => [f.name, f.video]));
const thumbnail = (id) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;

const POSITION_FILTERS = [
  { key: '', label: 'All' },
  { key: 'C', label: 'Centres' },
  { key: 'LW', label: 'Left wing' },
  { key: 'RW', label: 'Right wing' },
  { key: 'D', label: 'Defence' },
];

function rankMovement(player) {
  const midterm = player.midtermRank;
  const final = player.finalRank;
  const wasUnranked = midterm == null || midterm >= UNRANKED_SENTINEL;

  if (final == null) return wasUnranked ? null : { kind: 'dropped' };
  if (wasUnranked) return { kind: 'new' };

  const delta = midterm - final;
  if (delta === 0) return { kind: 'held' };
  return { kind: delta > 0 ? 'up' : 'down', delta: Math.abs(delta) };
}

function currentRank(player) {
  if (player.finalRank != null) return player.finalRank;
  if (player.midtermRank != null && player.midtermRank < UNRANKED_SENTINEL) return player.midtermRank;
  return Number.MAX_SAFE_INTEGER;
}

const rankText = (player) => {
  const r = currentRank(player);
  return r === Number.MAX_SAFE_INTEGER ? '-' : String(r);
};

function Movement({ movement }) {
  if (!movement || movement.kind === 'held') {
    return <span className="font-mono text-[11px] text-white/50">held</span>;
  }
  if (movement.kind === 'new') {
    return <span className="font-mono text-[11px] font-semibold text-sky-300">new</span>;
  }
  if (movement.kind === 'dropped') {
    return <span className="font-mono text-[11px] text-white/50">off list</span>;
  }
  const up = movement.kind === 'up';
  const Arrow = up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
      <Arrow size={11} weight={ICON_WEIGHT} aria-hidden="true" />
      {movement.delta}
    </span>
  );
}

function Reveal({ children, delay = 0, className = '' }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function ProspectRow({ player, isOpen, onToggle, onRemove }) {
  const name = `${player.firstName} ${player.lastName}`.trim();
  const movement = rankMovement(player);
  const age = ageFromBirthDate(player.birthDate);
  const height = formatHeight(player.heightInInches);
  const video = VIDEO_BY_NAME[name] || player.youtubeId;
  const hometown = [player.birthCity, player.birthStateProvince, player.birthCountry].filter(Boolean).join(', ');

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="group flex w-full items-baseline gap-5 py-5 text-left transition-colors duration-200 focus:outline-none focus-visible:bg-white/[0.07] sm:gap-8"
      >
        <span className="w-10 shrink-0 font-mono text-[13px] tabular-nums text-white/50 transition-colors group-hover:text-sky-300">
          {rankText(player)}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[19px] font-medium leading-tight tracking-tight text-white transition-colors group-hover:text-sky-200 sm:text-[22px]">
            {name}
          </span>
          <span className="mt-1.5 block truncate text-[12.5px] text-white/55">
            {[positionLabel(player.positionCode), player.lastAmateurClub, player.lastAmateurLeague]
              .filter(Boolean)
              .join('  /  ')}
          </span>
        </span>

        <span className="hidden shrink-0 sm:block">
          <Movement movement={movement} />
        </span>

        <span className="shrink-0 text-white/50 transition-all duration-200 group-hover:text-white/60">
          <CaretDownIcon
            size={15}
            weight={ICON_WEIGHT}
            aria-hidden="true"
            className={`transition-transform duration-200 motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="pb-8"
        >
          <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 self-start">
              {[
                ['Shoots', player.shootsCatches],
                ['Height', height],
                ['Weight', player.weightInPounds ? `${player.weightInPounds} lb` : null],
                ['Age', age != null ? `${age}` : null],
                ['Born', player.birthDate],
                ['Hometown', hometown],
                [
                  'Midterm to final',
                  player.midtermRank == null || player.midtermRank >= UNRANKED_SENTINEL
                    ? `unranked to ${player.finalRank ?? 'n/a'}`
                    : `${player.midtermRank} to ${player.finalRank ?? 'off list'}`,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="font-mono text-[11px] text-white/50">{label}</dt>
                  <dd className="mt-1 text-[14px] text-white/85">{value || 'n/a'}</dd>
                </div>
              ))}
            </dl>

            {video && (
              <div className="overflow-hidden rounded-2xl border border-white/[0.12]">
                <div className="aspect-video">
                  <iframe
                    src={`https://www.youtube.com/embed/${video}`}
                    title={`${name} highlight reel`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full"
                  />
                </div>
              </div>
            )}
          </div>

          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-[12.5px] text-white/60 transition-all duration-200 hover:border-rose-400/50 hover:text-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 active:scale-[0.98]"
            >
              <TrashIcon size={14} weight={ICON_WEIGHT} aria-hidden="true" />
              Remove
            </button>
          )}
        </motion.div>
      )}
    </div>
  );
}

function BoardList({ players, onRemove, emptyMessage }) {
  const [openKey, setOpenKey] = useState(null);

  if (!players.length) {
    return <p className="py-20 text-center text-[15px] text-white/50">{emptyMessage}</p>;
  }

  return (
    <div className="divide-y divide-white/[0.10]">
      {players.map((player, index) => {
        const key = `${player.firstName}-${player.lastName}-${player.midtermRank ?? index}`;
        return (
          <ProspectRow
            key={key}
            player={player}
            isOpen={openKey === key}
            onToggle={() => setOpenKey(openKey === key ? null : key)}
            onRemove={onRemove ? () => onRemove(index) : undefined}
          />
        );
      })}
    </div>
  );
}

function BoardSkeleton() {
  return (
    <div className="divide-y divide-white/[0.10]" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-baseline gap-8 py-5">
          <div className="h-3 w-6 animate-pulse rounded bg-white/[0.09] motion-reduce:animate-none" />
          <div className="flex-1 space-y-2.5">
            <div
              className="h-5 animate-pulse rounded bg-white/[0.09] motion-reduce:animate-none"
              style={{ width: `${38 + ((i * 11) % 26)}%` }}
            />
            <div
              className="h-2.5 animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none"
              style={{ width: `${22 + ((i * 7) % 18)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// Labels sit above inputs. No placeholder-as-label.
function Field({ id, label, value, onChange, onEnter }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[12px] font-medium text-white/55">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={onChange}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
        className="rounded-lg border border-white/20 bg-white/[0.07] px-3.5 py-2.5 text-[14px] text-white outline-none transition-colors duration-200 focus:border-sky-400/60 focus:ring-2 focus:ring-sky-400/25"
      />
    </div>
  );
}

export default function DraftPage() {
  const [northAmerican, setNorthAmerican] = useState([]);
  const [international, setInternational] = useState([]);
  const [status, setStatus] = useState('loading');
  const [tab, setTab] = useState('na');
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('');
  const [showAll, setShowAll] = useState(false);

  const [manualPlayers, setManualPlayers] = useState([]);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    positionCode: '',
    midtermRank: '',
    lastAmateurClub: '',
    lastAmateurLeague: '',
    youtubeId: '',
  });
  const [formError, setFormError] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setManualPlayers(JSON.parse(saved));
    } catch {
      // Private mode or cleared storage. An empty board is a fine fallback.
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(manualPlayers));
    } catch {
      // Persistence is a convenience, not a requirement.
    }
  }, [manualPlayers]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [resNA, resIntl] = await Promise.all([
          fetch('/api/nhl/draft?region=1'),
          fetch('/api/nhl/draft?region=2'),
        ]);
        if (!resNA.ok || !resIntl.ok) throw new Error('Draft rankings request failed');
        const [dataNa, dataIntl] = await Promise.all([resNA.json(), resIntl.json()]);
        if (cancelled) return;
        setNorthAmerican(dataNa.rankings ?? []);
        setInternational(dataIntl.rankings ?? []);
        setStatus('ready');
      } catch (err) {
        console.error('Draft rankings fetch failed:', err);
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAdd = () => {
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('First and last name are required.');
      return;
    }
    setFormError('');
    setManualPlayers((prev) => [
      ...prev,
      {
        ...form,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        positionCode: form.positionCode.trim().toUpperCase(),
        midtermRank: form.midtermRank ? Number(form.midtermRank) : null,
        finalRank: null,
        heightInInches: 0,
        weightInPounds: 0,
        shootsCatches: '',
        birthDate: '',
        birthCity: '',
        birthStateProvince: '',
        birthCountry: '',
      },
    ]);
    setForm({
      firstName: '',
      lastName: '',
      positionCode: '',
      midtermRank: '',
      lastAmateurClub: '',
      lastAmateurLeague: '',
      youtubeId: '',
    });
  };

  const source = tab === 'na' ? northAmerican : tab === 'intl' ? international : manualPlayers;

  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = source.filter((p) => {
      if (position && p.positionCode !== position) return false;
      if (!q) return true;
      return [p.firstName, p.lastName, p.lastAmateurClub, p.lastAmateurLeague, p.birthCountry]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    if (tab !== 'my') rows = [...rows].sort((a, b) => currentRank(a) - currentRank(b));
    return rows;
  }, [source, query, position, tab]);

  const visible = tab === 'my' || showAll || query || position ? ranked : ranked.slice(0, FIRST_ROUND);

  const movement = useMemo(() => {
    let up = 0;
    let down = 0;
    let fresh = 0;
    let biggest = null;
    for (const p of source) {
      const m = rankMovement(p);
      if (m?.kind === 'up') {
        up += 1;
        if (!biggest || m.delta > biggest.delta) biggest = { ...m, player: p };
      } else if (m?.kind === 'down') down += 1;
      else if (m?.kind === 'new') fresh += 1;
    }
    return { up, down, fresh, biggest };
  }, [source]);

  const topProspect = tab !== 'my' ? ranked.find((p) => currentRank(p) === 1) : null;
  const topVideo = topProspect ? VIDEO_BY_NAME[`${topProspect.firstName} ${topProspect.lastName}`] : null;

  const TABS = [
    { key: 'na', label: 'North American' },
    { key: 'intl', label: 'International' },
    { key: 'my', label: 'My board' },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#121722] text-white">
      <div className="mx-auto max-w-6xl px-6 pb-32 sm:px-10">
        {/* Hero: asymmetric split. Four text elements maximum. */}
        <header className="grid items-end gap-12 pt-16 pb-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:pt-24">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-sky-300/70">
              {DRAFT_YEAR} NHL Draft
            </p>
            <h1 className="mt-6 text-[44px] font-semibold leading-[0.95] tracking-tight sm:text-[64px] lg:text-[72px]">
              Every name
              <br />
              on the board.
            </h1>
            <p className="mt-6 max-w-[46ch] text-[16px] leading-relaxed text-white/60">
              Central Scouting&apos;s final rankings, and how far each prospect moved since the midterm list.
            </p>
            <a
              href="#board"
              className="mt-9 inline-flex items-center gap-2 rounded-full bg-sky-400 px-6 py-3 text-[14px] font-semibold text-[#121722] transition-all duration-200 hover:bg-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#121722] active:scale-[0.98]"
            >
              Open the board
            </a>
          </div>

          {topProspect && topVideo && (
            <Reveal delay={0.1}>
              <figure className="relative overflow-hidden rounded-2xl border border-white/[0.12]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumbnail(topVideo)}
                  alt={`${topProspect.firstName} ${topProspect.lastName} playing for ${topProspect.lastAmateurClub}`}
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#121722] via-[#121722]/20 to-transparent" />
                <figcaption className="absolute inset-x-0 bottom-0 p-5">
                  <p className="font-mono text-[11px] text-sky-300">
                    First overall
                  </p>
                  <p className="mt-1.5 text-[24px] font-semibold leading-tight tracking-tight">
                    {topProspect.firstName} {topProspect.lastName}
                  </p>
                  <p className="mt-1 text-[12.5px] text-white/60">
                    {positionLabel(topProspect.positionCode)} / {topProspect.lastAmateurClub}
                  </p>
                </figcaption>
              </figure>
            </Reveal>
          )}
        </header>

        {/* Movement: editorial numbers, deliberately unequal weighting. */}
        {status === 'ready' && tab !== 'my' && (
          <Reveal>
            <section className="border-y border-white/[0.12] py-14">
              <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
                <div>
                  <h2 className="text-[30px] font-semibold leading-tight tracking-tight sm:text-[36px]">
                    The list moved a lot.
                  </h2>
                  <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-white/55">
                    {movement.up + movement.down} of {source.length} skaters changed position between the two
                    lists.
                    {movement.biggest
                      ? ` ${movement.biggest.player.firstName} ${movement.biggest.player.lastName} climbed the furthest, up ${movement.biggest.delta} spots.`
                      : ''}
                  </p>
                </div>

                <dl className="grid grid-cols-3 gap-6 self-end">
                  {[
                    { label: 'up', value: movement.up, tone: 'text-emerald-400' },
                    { label: 'down', value: movement.down, tone: 'text-rose-400' },
                    { label: 'new', value: movement.fresh, tone: 'text-sky-300' },
                  ].map((s) => (
                    <div key={s.label}>
                      <dd className={`font-mono text-[40px] font-semibold leading-none tabular-nums ${s.tone}`}>
                        {s.value}
                      </dd>
                      <dt className="mt-2 font-mono text-[12px] text-white/55">
                        {s.label}
                      </dt>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
          </Reveal>
        )}

        {/* Film: real highlight thumbnails, asymmetric grid. */}
        {status === 'ready' && tab !== 'my' && (
          <section className="py-20">
            <Reveal>
              <h2 className="text-[30px] font-semibold leading-tight tracking-tight sm:text-[36px]">
                Watch the tape.
              </h2>
            </Reveal>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURED.map((f, i) => (
                <Reveal key={f.video} delay={i * 0.06} className={i === 0 ? 'sm:col-span-2 lg:row-span-2' : ''}>
                  <a
                    href={`https://www.youtube.com/watch?v=${f.video}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group block h-full overflow-hidden rounded-2xl border border-white/[0.12] transition-all duration-300 hover:border-sky-400/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50"
                  >
                    <div className="relative overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumbnail(f.video)}
                        alt={`${f.name} highlight reel thumbnail`}
                        className={`w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none ${
                          i === 0 ? 'aspect-[16/10]' : 'aspect-video'
                        }`}
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-[#121722]/30 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                        <PlayCircleIcon size={44} weight="fill" className="text-white/90" aria-hidden="true" />
                      </span>
                    </div>
                    <p className={`px-5 py-4 font-medium tracking-tight ${i === 0 ? 'text-[20px]' : 'text-[16px]'}`}>
                      {f.name}
                    </p>
                  </a>
                </Reveal>
              ))}
            </div>
          </section>
        )}

        {/* The board */}
        <section id="board" className="scroll-mt-8 pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-6 pb-8">
            <h2 className="text-[30px] font-semibold leading-tight tracking-tight sm:text-[36px]">
              {tab === 'my' ? 'Your board.' : 'The rankings.'}
            </h2>

            <nav className="flex flex-wrap gap-2" aria-label="Ranking lists">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  aria-current={tab === t.key ? 'page' : undefined}
                  className={`rounded-full border px-4 py-2 text-[13px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 active:scale-[0.98] ${
                    tab === t.key
                      ? 'border-sky-400/50 bg-sky-400/10 text-sky-200'
                      : 'border-white/20 text-white/55 hover:border-white/35 hover:text-white/75'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>

          {tab === 'my' && (
            <div className="mb-12 rounded-2xl border border-white/[0.12] bg-white/[0.05] p-6 sm:p-8">
              <h3 className="text-[18px] font-medium tracking-tight">Add a prospect</h3>
              <p className="mt-1.5 text-[13px] text-white/55">Saved in this browser.</p>

              <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ['firstName', 'First name'],
                  ['lastName', 'Last name'],
                  ['positionCode', 'Position'],
                  ['midtermRank', 'Your rank'],
                  ['lastAmateurClub', 'Club'],
                  ['lastAmateurLeague', 'League'],
                  ['youtubeId', 'YouTube video ID'],
                ].map(([key, label]) => (
                  <Field
                    key={key}
                    id={`field-${key}`}
                    label={label}
                    value={form[key]}
                    onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
                    onEnter={handleAdd}
                  />
                ))}
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleAdd}
                  className="inline-flex items-center gap-2 rounded-full bg-sky-400 px-5 py-2.5 text-[13.5px] font-semibold text-[#121722] transition-all duration-200 hover:bg-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 active:scale-[0.98]"
                >
                  <PlusIcon size={15} weight={ICON_WEIGHT} aria-hidden="true" />
                  Add prospect
                </button>
                {formError && (
                  <p role="alert" className="text-[13px] text-rose-300">
                    {formError}
                  </p>
                )}
              </div>
            </div>
          )}

          {status === 'ready' && tab !== 'my' && (
            <div className="mb-4 flex flex-wrap items-center gap-4 border-b border-white/[0.12] pb-6">
              <div className="relative min-w-[240px] flex-1">
                <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-white/50">
                  <MagnifyingGlassIcon size={16} weight={ICON_WEIGHT} aria-hidden="true" />
                </span>
                <label htmlFor="prospect-search" className="sr-only">
                  Search prospects
                </label>
                <input
                  id="prospect-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name, club or league"
                  className="w-full border-0 border-b border-transparent bg-transparent py-2 pl-7 text-[15px] text-white outline-none transition-colors duration-200 placeholder:text-white/50 focus:border-sky-400/50"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {POSITION_FILTERS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPosition(p.key)}
                    className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 active:scale-[0.98] ${
                      position === p.key
                        ? 'border-sky-400/50 bg-sky-400/10 text-sky-200'
                        : 'border-white/20 text-white/55 hover:border-white/35 hover:text-white/70'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {status === 'loading' && tab !== 'my' ? (
            <BoardSkeleton />
          ) : status === 'error' && tab !== 'my' ? (
            <p className="py-20 text-center text-[15px] text-white/55">
              The {DRAFT_YEAR} rankings did not load. The NHL endpoint may be rate limited, so try again shortly.
            </p>
          ) : (
            <>
              <BoardList
                players={visible}
                onRemove={tab === 'my' ? (i) => setManualPlayers((prev) => prev.filter((_, idx) => idx !== i)) : undefined}
                emptyMessage={
                  tab === 'my'
                    ? 'Nothing on your board yet. Add a prospect above.'
                    : 'No prospects match that search.'
                }
              />

              {tab !== 'my' && !showAll && !query && !position && ranked.length > FIRST_ROUND && (
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="mt-10 w-full rounded-full border border-white/20 py-4 text-[13.5px] font-medium text-white/60 transition-all duration-200 hover:border-sky-400/40 hover:text-sky-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 active:scale-[0.99]"
                >
                  Show all {ranked.length} skaters
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
