'use client';

// Small presentational pieces shared by the simulator views. Kept at module
// scope (see CLAUDE.md: components defined inside a render body remount).

import { useEffect, useState } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react';
import { hideOnError, positionLabel } from '@/lib/ui';

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
  ghost:
    'inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
  small:
    'inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[12px] font-medium text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60',
};

export const surface = 'min-w-0 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5';
export const eyebrow = 'text-[10.5px] font-semibold uppercase tracking-[0.13em] text-white/35';

export function Panel({ title, aside, children, className = '' }) {
  return (
    <section className={`${surface} ${className}`}>
      {(title || aside) && (
        <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold text-white">{title}</h2>}
          {aside && <div className="text-[12px] text-white/40">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

// A Panel whose body folds away behind its title. `summary` is shown in its
// place while it's closed. Open or closed is remembered per `id` in this
// browser (a convenience only; it falls back to `defaultOpen`).
export function Collapsible({ id, title, aside, summary, defaultOpen = true, className = '', children }) {
  const [open, setOpen] = useState(defaultOpen);
  const store = `nhl-sim-open:${id}`;
  useEffect(() => {
    try {
      const v = localStorage.getItem(store);
      if (v != null) setOpen(v === '1');
    } catch { /* storage blocked: keep the default */ }
  }, [store]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(store, next ? '1' : '0'); } catch { /* ignore */ }
  };
  return (
    <section className={`${surface} ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={`panel-${id}`}
          className="group -m-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          <CaretDownIcon size={14} weight="bold" className={`shrink-0 text-white/45 transition-transform group-hover:text-white/80 ${open ? '' : '-rotate-90'}`} />
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
        </button>
        {aside && <div className="text-[12px] text-white/40">{aside}</div>}
      </header>
      {!open && summary && <p className="mt-2 pl-6 text-[12.5px] text-white/55">{summary}</p>}
      {open && <div id={`panel-${id}`} className="mt-4">{children}</div>}
    </section>
  );
}

export function Segmented({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
            value === v ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function TeamLogo({ ab, className = 'h-7 w-7' }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://assets.nhle.com/logos/nhl/svg/${ab}_light.svg`} alt="" onError={hideOnError} className={`shrink-0 object-contain ${className}`} />
  );
}

export function TeamTag({ ab, name }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <TeamLogo ab={ab} className="h-6 w-6" />
      <span className="truncate">{name ?? ab}</span>
    </span>
  );
}

// Players with no NHL photo (generated prospects, journeymen, anyone whose
// photo fails to load) get one of the headshots in public/PlayerImages/generic.
// Which one comes from a hash of the player's id, so it's random across
// players but the same for a given player every time he appears. Each is
// zoomed a little so the circle sits on the face and trims the edges.
// (The old silhouettes are in PlayerImages/oldplayerheadshots.)
const AVATARS = Array.from({ length: 17 }, (_, i) => [`/PlayerImages/generic/player-${String(i + 1).padStart(2, '0')}.png`, 1.12]);
export function avatarFor(seed) {
  const str = String(seed ?? '');
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return AVATARS[Math.abs(h) % AVATARS.length];
}

export function Headshot({ src, seed, className = 'h-9 w-9' }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const [img, zoom] = avatarFor(seed ?? src);
    return (
      <span className={`inline-block shrink-0 overflow-hidden rounded-full bg-white/[0.06] align-middle ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt="" className="h-full w-full object-cover object-[50%_30%]" style={{ transform: `scale(${zoom})` }} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" onError={() => setFailed(true)} className={`shrink-0 rounded-full bg-white/[0.06] object-cover object-top ${className}`} />
  );
}

export function ResultPill({ kind }) {
  const map = {
    W: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    L: 'border-red-500/30 bg-red-500/10 text-red-300',
    OTL: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    '–': 'border-white/10 bg-white/[0.04] text-white/40',
  };
  return <span className={`inline-flex min-w-[38px] justify-center rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${map[kind]}`}>{kind}</span>;
}

// "20252026" -> "25-26"
export const shortSeason = (id) => (id ? `${String(id).slice(2, 4)}-${String(id).slice(6)}` : '');

export function realLine(p) {
  if (!p.real) return 'No NHL games';
  const r = p.real;
  return p.pos === 'G'
    ? `${shortSeason(r.season)}: ${r.gp} GP, ${r.svp != null ? r.svp.toFixed(3).replace(/^0/, '') : '–'} SV%`
    : `${shortSeason(r.season)}: ${r.g}-${r.a}-${r.p} in ${r.gp}`;
}

export const posOf = (p) => positionLabel(p.pos);

// Comparison bars for two clubs' ratings, away on the left, home on the right.
export function RatingCompare({ a, b }) {
  const rows = [['Offence', 'off'], ['Defence', 'def'], ['Goalie', 'g'], ['Overall', 'ovr']];
  const w = (v) => `${Math.max(4, Math.min(100, ((v - 60) / 38) * 100))}%`;
  return (
    <div className="grid gap-2.5">
      {rows.map(([label, k]) => (
        <div key={k} className="grid grid-cols-[32px_1fr_64px_1fr_32px] items-center gap-2 text-[12px]">
          <span className="text-center font-mono font-semibold text-white">{a[k]}</span>
          <span className="flex h-1.5 justify-end overflow-hidden rounded-full bg-white/[0.06]">
            <span className={`h-full rounded-full ${a[k] >= b[k] ? 'bg-blue-500' : 'bg-white/20'}`} style={{ width: w(a[k]) }} />
          </span>
          <span className="text-center text-[10px] font-semibold uppercase tracking-[0.1em] text-white/35">{label}</span>
          <span className="flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <span className={`h-full rounded-full ${b[k] >= a[k] ? 'bg-blue-500' : 'bg-white/20'}`} style={{ width: w(b[k]) }} />
          </span>
          <span className="text-center font-mono font-semibold text-white">{b[k]}</span>
        </div>
      ))}
    </div>
  );
}
