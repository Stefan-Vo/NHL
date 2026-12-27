'use client';

// Decorate the GM's office (office.js): a panel from the right with a row of
// choices per piece. Every pick applies at once, so the office beside it is
// the preview. Locked pieces show what unlocks them.

import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { XIcon, LockSimpleIcon, CheckIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import * as OFF from '@/lib/sim/office';
import { shade } from './iso';

// A swatch colour for the options that have one.
function swatchOf(key, opt, accent) {
  if (key === 'wall') return opt.color ?? shade(accent, -0.68);
  if (key === 'floor') return opt.color ?? shade(accent, -0.55);
  if (key === 'desk') return opt.body;
  return null;
}

export default function OfficeDecorator({ lg, act, onClose }) {
  const reduce = useReducedMotion();
  const closeRef = useRef(null);
  const decor = OFF.officeStyle(lg);
  const accent = lg.teams[lg.user].accent ?? '#3b82f6';
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-label="Decorate your office">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/30" />
      <motion.div
        initial={reduce ? false : { x: '100%' }}
        animate={{ x: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 36 }}
        className="relative flex h-full w-full max-w-sm flex-col border-l border-white/10 bg-[#0c1119] shadow-[0_0_60px_rgba(2,6,15,0.6)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-5 pb-4 pt-5">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-white">Decorate your office</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-white/55">Changes show straight away. Some pieces are earned with the career.</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/60 outline-none hover:bg-white/[0.08] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400/60">
            <XIcon size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 [scrollbar-width:thin]">
          {OFF.OFFICE_ORDER.map((key) => {
            const group = OFF.OFFICE_OPTIONS[key];
            return (
              <fieldset key={key} className="border-b border-white/[0.06] py-4 first:pt-0 last:border-b-0">
                <legend className="mb-2.5 text-[13px] font-semibold text-white">{group.label}</legend>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(group.options).map(([value, opt]) => {
                    const on = decor[key] === value;
                    const { locked, text } = OFF.unlockOf(lg, key, value);
                    const sw = swatchOf(key, opt, accent);
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        disabled={locked}
                        title={locked ? `Locked: ${text}` : opt.label}
                        onClick={() => act((l) => OFF.setOffice(l, key, value))}
                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sky-400/60 disabled:cursor-not-allowed ${
                          on ? 'border-sky-400/70 bg-sky-500/15 text-white' : locked ? 'border-white/[0.06] text-white/35' : 'border-white/10 text-white/75 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {sw && <span className="h-4 w-4 shrink-0 rounded-full border border-white/20" style={{ background: sw }} />}
                        {opt.label}
                        {on && <CheckIcon size={13} weight="bold" className="text-sky-300" />}
                        {locked && <LockSimpleIcon size={12} />}
                      </button>
                    );
                  })}
                </div>
                {Object.entries(group.options).some(([v]) => OFF.unlockOf(lg, key, v).locked) && (
                  <p className="mt-2 text-[11.5px] text-white/40">
                    {Object.entries(group.options).filter(([v]) => OFF.unlockOf(lg, key, v).locked).map(([v, o]) => `${o.label}: ${OFF.unlockOf(lg, key, v).text}.`).join(' ')}
                  </p>
                )}
              </fieldset>
            );
          })}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-white/[0.07] px-5 py-3">
          <button type="button" onClick={() => act((l) => OFF.resetOffice(l))} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] text-white/60 outline-none hover:bg-white/[0.07] hover:text-white focus-visible:ring-2 focus-visible:ring-sky-400/60">
            <ArrowCounterClockwiseIcon size={14} /> Reset to default
          </button>
          <button type="button" onClick={onClose} className="rounded-full bg-sky-500 px-4 py-1.5 text-[12.5px] font-semibold text-sky-950 outline-none hover:bg-sky-400 focus-visible:ring-2 focus-visible:ring-sky-300">Done</button>
        </footer>
      </motion.div>
    </div>
  );
}
