'use client';

import { motion } from 'framer-motion';
import { ordinal, percentileLabel } from '@/lib/edgeStats';

// Shared panel + bar chrome for the Edge views. Player endpoints report a
// percentile (0-1); team endpoints report a rank (1 of 32). StatBar takes
// either so both views stay visually identical instead of drifting into two
// near-duplicate implementations.

export function Section({ title, subtitle, accent = '#3b82f6', children, className = '' }) {
  return (
    <section
      className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 ${className}`}
    >
      <div className="absolute inset-x-0 top-0 h-[2px]" style={{ backgroundColor: `${accent}80` }} />
      <header className="mb-5">
        <h2 className="text-base font-bold text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-white/40">{subtitle}</p>}
      </header>
      {children}
    </section>
  );
}

// Green = elite, red = bottom of the league, so scanning the column tells you
// where they stand without reading every number.
export function standingColor(fraction) {
  if (fraction == null) return '#64748b';
  if (fraction >= 0.9) return '#10b981';
  if (fraction >= 0.75) return '#22c55e';
  if (fraction >= 0.5) return '#3b82f6';
  if (fraction >= 0.25) return '#f59e0b';
  return '#ef4444';
}

export function StatBar({ label, value, percentile, rank, rankOf = 32, leagueAvg }) {
  const hasRank = rank != null && !Number.isNaN(rank);
  // rank 1 is best, so invert it into the same 0-1 "higher is better" scale
  // the percentile fields already use.
  const fraction = hasRank ? (rankOf - rank + 1) / rankOf : percentile ?? null;
  if (fraction == null && value == null) return null;

  const color = standingColor(fraction);
  const width = fraction != null ? Math.max(2, Math.min(100, fraction * 100)) : 0;
  const standing = hasRank ? `${ordinal(rank)} of ${rankOf}` : percentileLabel(percentile) ?? 'No league rank';

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] font-medium text-white/70">{label}</span>
        <span className="shrink-0 font-mono text-[12.5px] font-semibold text-white">{value ?? '—'}</span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: 0 }}
          animate={{ width: `${width}%` }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <span className="text-[10px]" style={{ color: fraction != null && fraction >= 0.75 ? color : 'rgba(255,255,255,0.3)' }}>
          {standing}
        </span>
        {leagueAvg != null && <span className="text-[10px] text-white/25">League avg {leagueAvg}</span>}
      </div>
    </div>
  );
}

export function GoalsAboveExpectedPanel({ gax, subject = 'player' }) {
  if (!gax) return null;
  const positive = gax.diff >= 0;

  return (
    <Section
      title="Goals above expected"
      subtitle="Finishing vs. what an average shooter converts from the same spots."
      accent="#10b981"
    >
      <div className="flex items-baseline gap-3">
        <span className={`font-mono text-4xl font-bold tabular-nums ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
          {positive ? '+' : '−'}
          {Math.abs(gax.diff).toFixed(1)}
        </span>
        <div>
          <p className="text-[13px] text-white/70">
            {gax.totalGoals != null ? `${gax.goals} of ${gax.totalGoals} goals` : `${gax.goals} goals`} vs{' '}
            {gax.expected.toFixed(1)} expected
          </p>
          <p className="text-[11px] text-white/30">from danger-graded shots only</p>
        </div>
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-white/30">
        <span className="font-semibold text-white/45">Unofficial estimate.</span> Edge only grades shots from the
        crease, slot, circles and points
        {gax.totalShots ? ` (${gax.shots} of ${gax.totalShots} shots)` : ''} — bad-angle attempts from behind the net,
        the corners and out wide get no grade and no league baseline, so both sides exclude them
        {gax.totalGoals != null && gax.totalGoals > gax.goals
          ? `, which is why ${gax.totalGoals - gax.goals} of this ${subject}'s goals aren't counted here`
          : ''}
        .
      </p>
    </Section>
  );
}
