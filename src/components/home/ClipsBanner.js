'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { removeOnError } from '@/lib/ui';

function IconHorn() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1z" />
      <path d="M16 8a5 5 0 0 1 0 8" />
      <path d="M19 5a9 9 0 0 1 0 14" />
    </svg>
  );
}
function IconWhistle() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="15" r="6" />
      <path d="M15 15h4a2 2 0 0 0 2-2v-1h-3" />
      <path d="M9 12v0" />
    </svg>
  );
}
function IconWave() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12c1.5-3 3.5-3 5 0s3.5 3 5 0 3.5-3 5 0 3.5 3 5 0" />
      <path d="M2 18c1.5-3 3.5-3 5 0s3.5 3 5 0 3.5-3 5 0 3.5 3 5 0" />
    </svg>
  );
}
function IconPlay() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

// Real thumbnails cut by the clipper itself (generated-clips/…/clips/*.jpg)
// instead of a mockup, one per cue type, picked for a matching moment.
// generated-clips/ is gitignored (it's per-machine output), so this only
// shows real frames on a machine that's actually run the clipper; the
// gradient + play icon below is the fallback if the file isn't there.
const CLIP_TYPES = [
  {
    key: 'horn',
    label: 'Goal horn',
    color: '#ef4444',
    frame: 'from-red-950/70 to-black/40',
    icon: IconHorn,
    thumbnail: '/api/clip/1789153743630-nkjrb1/clips/clip_02_score38.jpg',
    description: 'A sudden low-frequency horn blast is the clearest goal signal in the broadcast audio, and it gets caught automatically.',
  },
  {
    key: 'whistle',
    label: 'Whistle',
    color: '#3b82f6',
    frame: 'from-blue-950/70 to-black/40',
    icon: IconWhistle,
    thumbnail: '/api/clip/1789153743630-nkjrb1/clips/clip_04_score36.jpg',
    description: 'Play stoppages often follow a big save, hit, or scrum, so the whistle marks the moment worth clipping.',
  },
  {
    key: 'roar',
    label: 'Crowd surge',
    color: '#f59e0b',
    frame: 'from-amber-950/70 to-black/40',
    icon: IconWave,
    thumbnail: '/api/clip/1789153743630-nkjrb1/clips/clip_01_score39.jpg',
    description: 'A sharp spike in crowd volume flags hits, saves, and close calls the other cues can miss.',
  },
];

function ClipTypeCardBody({ type }) {
  const Icon = type.icon;
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ backgroundColor: `${type.color}26`, color: type.color }}
        >
          <Icon />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">{type.label}</p>
      </div>

      <div className={`relative mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br ${type.frame}`}>
        {type.thumbnail && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={type.thumbnail}
            alt=""
            onError={removeOnError}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-black/20" />
        <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur">
          <IconPlay />
        </div>
        <span className="absolute right-2 bottom-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white/70">0:08</span>
      </div>

      <p className="text-[12px] leading-5 text-white/55">{type.description}</p>
    </>
  );
}

// Same diagonal stacked-deck "product shot" pattern as StatsBanner's
// PreviewCard, but for the clipper: the cue categories are static (no
// fetch needed, there's no global feed of clips, they're generated
// per-upload), so this just auto-rotates through the 3 detection types.
function ClipPreviewCard({ reduceMotion }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (reduceMotion || paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % CLIP_TYPES.length), 4500);
    return () => clearInterval(id);
  }, [reduceMotion, paused]);

  const total = CLIP_TYPES.length;
  const activeType = CLIP_TYPES[index];

  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative w-full max-w-sm pb-8 pr-8">
        {/* Invisible sizer: reserves real content height so the stacked
            cards below (all absolutely positioned) never clip. */}
        <div className="invisible rounded-2xl border border-white/10 p-5" aria-hidden="true">
          <ClipTypeCardBody type={activeType} />
        </div>

        {CLIP_TYPES.map((type, i) => {
          const diff = (i - index + total) % total;
          const isFront = diff === 0;
          return (
            <motion.div
              key={type.key}
              onClick={() => !isFront && setIndex(i)}
              initial={false}
              animate={{
                x: diff * 22,
                y: diff * 26,
                scale: 1 - diff * 0.035,
                opacity: isFront ? 1 : Math.max(0.45, 0.75 - (diff - 1) * 0.18),
                zIndex: total - diff,
              }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute inset-0 overflow-hidden rounded-2xl border p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)] ${
                isFront ? 'border-red-500/30 bg-[#0d1119]' : 'cursor-pointer border-white/10 bg-[#0d1119] hover:brightness-125'
              }`}
            >
              <ClipTypeCardBody type={type} />
            </motion.div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-center gap-2">
        {CLIP_TYPES.map((t, i) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show ${t.label}`}
            className="h-1.5 rounded-full transition-all duration-300"
            style={{
              width: i === index ? 20 : 6,
              backgroundColor: i === index ? CLIP_TYPES[index].color : 'rgba(255,255,255,0.15)',
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ClipsBanner({ reduceMotion }) {
  return (
    // Background on a plain, always-visible wrapper (not the animated
    // motion.div below) so it never fades with the entrance animation -
    // same fix applied to StatsBanner. `isolate` scopes the -z-10 layers
    // to this wrapper instead of letting them escape behind ancestor content.
    <div className="relative isolate py-24">
      <div className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 bg-[#0b0f18]" />
      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2"
        style={{
          background: 'radial-gradient(60% 90% at 85% 40%, rgba(239,68,68,0.12) 0%, rgba(11,15,24,0) 65%)',
        }}
      />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
        animate={reduceMotion ? { opacity: 1, y: 0 } : undefined}
        viewport={{ once: true, amount: 0.3 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-8"
      >
        <div className="flex justify-center lg:order-1 lg:justify-start">
          <ClipPreviewCard reduceMotion={reduceMotion} />
        </div>

        <div className="flex flex-col items-center text-center lg:order-2 lg:items-start lg:text-left">
          <span className="mb-6 rounded-full border border-white/10 bg-white/[0.04] px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-white/55">
            Runs locally, no upload limits
          </span>

          <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            Full games in.
            <span className="block text-white/40">Highlight reels out.</span>
          </h2>

          <p className="mt-5 max-w-md text-[15px] leading-7 text-white/55">
            Drop in a broadcast recording and the clipper listens for goal horns, whistles, and crowd
            surges, then cross-checks commentary for keywords before cutting clean, thumbnailed
            clips you can preview, save, and combine into one reel.
          </p>

          <Link
            href="/clips"
            className="group mt-9 flex items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.98]"
          >
            Try the highlight clipper
            <span className="transition-transform duration-300 group-hover:translate-x-1">&rarr;</span>
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
