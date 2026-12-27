'use client';

import Link from 'next/link';
import {
  BarChart, Bar, Cell, ScatterChart, Scatter, XAxis, YAxis, ZAxis,
  CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, LabelList, Legend,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { PLAYOFF_TEAMS_STUDY as S } from '@/lib/playoffTeamsStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const TIP = { backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 };

const fmtVal = (v, fmt) => (fmt === 'pct' ? `${(v * 100).toFixed(2)}%` : v >= 1000 ? v.toLocaleString() : v.toFixed(2));

function Stat({ value, label, sub, tone = 'text-white' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-4">
      <p className={`font-mono text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[12.5px] font-medium text-white/70">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-white/35">{sub}</p>}
    </div>
  );
}

function TeamTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.t} <span className="font-normal text-white/40">{d.s}</span></p>
      <p className="mt-1 text-white/70">{d.oz}% O-zone · {d.pts} pts</p>
      <p className={d.playoff ? 'text-emerald-400' : 'text-white/35'}>{d.playoff ? 'Made playoffs' : 'Missed playoffs'}</p>
    </div>
  );
}

export default function PlayoffTeamsArticle() {
  const { meta, effects, controls, accuracy, scatter, regression } = S;

  const madeIt = scatter.filter((r) => r.playoff === 1);
  const missed = scatter.filter((r) => r.playoff === 0);

  // controls chart: raw vs partial, ordered by how much they collapse
  const collapse = [...controls].sort((a, b) => (b.raw - b.partial) - (a.raw - a.partial));

  const burst = controls.find((c) => c.key === 'bursts22');
  const distance = effects.find((e) => e.key === 'distance');
  const ozone = effects.find((e) => e.key === 'ozone');

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <Link
          href="/advanced-stats?view=research"
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-white/45 transition-colors hover:text-white"
        >
          <span aria-hidden="true">←</span> Back to Research
        </Link>

        <header className="mb-8">
          <span className="inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Research
          </span>
          <h1 className="mt-4 text-[32px] font-bold leading-tight tracking-tight sm:text-4xl">
            What do playoff teams have in common?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">
            Across {meta.n} team-seasons, playoff teams out-chance and out-possess everyone else — and they burst at
            high speed far more often. But the speed advantage disappears the moment you account for goals scored.
            They also skate exactly as far as teams that miss.
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={meta.n} label="Team-seasons" sub={`${meta.playoff} playoff vs ${meta.nonPlayoff} missed`} />
          <Stat value={`${meta.pointsPlayoff}`} label="Avg points — playoff" sub={`vs ${meta.pointsNonPlayoff} for non-playoff`} tone="text-emerald-400" />
          <Stat value={`+${(ozone.playoff * 100 - ozone.nonPlayoff * 100).toFixed(2)}%`} label="More offensive zone time" sub="d = 0.91, survives correction" tone="text-emerald-400" />
          <Stat value={distance.d.toFixed(2)} label="Distance skated — effect size" sub="identical. they don't skate farther" tone="text-white/50" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* 1. Effect sizes */}
          <Section
            title="What separates them"
            subtitle="Cohen's d — the standardized gap between playoff and non-playoff teams. Above 0.8 is a large effect. Skating metrics in amber."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={520}>
              <BarChart data={effects} layout="vertical" margin={{ top: 5, right: 45, bottom: 5, left: 165 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[-0.4, 1.8]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={165} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <ReferenceLine x={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={TIP}
                  formatter={(v, _n, p) => [
                    `d = ${v}  ·  ${fmtVal(p.payload.playoff, p.payload.fmt)} vs ${fmtVal(p.payload.nonPlayoff, p.payload.fmt)}`,
                    p.payload.bonferroni ? 'significant (corrected)' : 'not significant after correction',
                  ]}
                />
                <Bar dataKey="d" radius={[0, 4, 4, 0]}>
                  {effects.map((e) => (
                    <Cell
                      key={e.key}
                      fill={e.isSkating ? '#f59e0b' : e.d < 0 ? '#ef4444' : '#10b981'}
                      fillOpacity={e.bonferroni ? 0.95 : 0.35}
                    />
                  ))}
                  <LabelList dataKey="d" position="right" formatter={(v) => v.toFixed(2)} style={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Faded bars fail Bonferroni correction for the 18 tests run here. Negative bars mean non-playoff teams
              have <em>more</em> of it — defensive zone time is the clearest example, and it is one of the strongest
              separators on the board.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Two null results carry as much weight as the positives.{' '}
              <strong className="text-white/70">Distance skated is identical</strong> (d = {distance.d.toFixed(2)},
              p = {distance.p.toFixed(2)}) — playoff teams do not skate farther, they skate differently. And{' '}
              <strong className="text-white/70">top shot speed is marginally higher for non-playoff teams</strong>.
              Shooting hard is not a winning trait.
            </p>
          </Section>

          {/* 2. The controls chart — the key insight */}
          <Section
            title="What survives controlling for goals scored"
            subtitle="Goals are close to definitional for reaching the playoffs. The real question is what still carries information once you know them."
            accent="#ef4444"
          >
            <ResponsiveContainer width="100%" height={330}>
              <BarChart data={collapse} margin={{ top: 20, right: 20, bottom: 55, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke={AXIS_STROKE} tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} angle={-25} textAnchor="end" height={70} interval={0} />
                <YAxis domain={[-0.6, 0.65]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => v.toFixed(3)} />
                <Legend wrapperStyle={{ fontSize: 12 }} verticalAlign="top" />
                <Bar dataKey="raw" name="Raw correlation with points" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="partial" name="Controlling for goals scored" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              <strong className="text-white/70">The burst advantage evaporates.</strong> 22+ mph bursts correlate{' '}
              {burst.raw.toFixed(2)} with standings points — but among teams that score the same number of goals, the
              correlation is <span className="text-red-400">{burst.partial.toFixed(3)}</span>. Teams that burst more
              score more; bursting more does not appear to help you beyond that. The same holds for 20+ bursts.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              <strong className="text-white/70">Zone time survives.</strong> Offensive and defensive zone share keep
              roughly half their signal after the control, making territory the most durable tracking metric here.
              And distance moves the other way — near-zero raw ({controls.find((c) => c.key === 'distance').raw.toFixed(3)}),
              but {controls.find((c) => c.key === 'distance').partial.toFixed(3)} once scoring is held constant. That
              is a suppression effect: hold finishing talent fixed, and the teams covering more ground do somewhat
              better.
            </p>
          </Section>

          {/* 3. Territory scatter */}
          <Section
            title="Territory, team by team"
            subtitle={`Offensive zone share against standings points. Every team-season in the study.`}
            accent="#3b82f6"
          >
            <ResponsiveContainer width="100%" height={380}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number" dataKey="oz" name="O-zone %" unit="%" domain={['dataMin - 0.3', 'dataMax + 0.3']}
                  stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Offensive zone time (%)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number" dataKey="pts" name="Points" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Standings points', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[40, 40]} />
                <Tooltip content={<TeamTip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <Scatter name="Made playoffs" data={madeIt} fill="#10b981" fillOpacity={0.75} />
                <Scatter name="Missed playoffs" data={missed} fill="#64748b" fillOpacity={0.6} />
              </ScatterChart>
            </ResponsiveContainer>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-white/40">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Made playoffs ({madeIt.length})</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-500" /> Missed ({missed.length})</span>
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The separation is real but noisy — there are plenty of high-possession teams that missed and
              low-possession teams that made it. Zone time is a tendency, not a rule, which is exactly what a
              correlation around 0.53 looks like.
            </p>
          </Section>

          {/* 4. Classification */}
          <Section
            title="How far does one number get you?"
            subtitle="Best possible accuracy classifying playoff vs non-playoff from a single metric and an optimal threshold."
            accent="#a78bfa"
          >
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={accuracy} layout="vertical" margin={{ top: 5, right: 55, bottom: 5, left: 165 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[50, 90]} stroke={AXIS_STROKE} tick={AXIS_TICK} unit="%" />
                <YAxis type="category" dataKey="label" width={165} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <ReferenceLine x={50} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 3" label={{ value: 'coin flip', fill: 'rgba(255,255,255,0.3)', fontSize: 10, position: 'top' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP}
                  formatter={(v, _n, p) => [`${v}% accurate (threshold ${fmtVal(p.payload.threshold, p.payload.fmt)})`, p.payload.label]}
                />
                <Bar dataKey="accuracy" fill="#a78bfa" fillOpacity={0.7} radius={[0, 4, 4, 0]}>
                  <LabelList dataKey="accuracy" position="right" formatter={(v) => `${v}%`} style={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Zone time alone classifies playoff teams about as accurately as high-danger shot volume — roughly 73% —
              without looking at a single goal. Note these are best-case thresholds fitted on the same data they are
              scored against, so treat them as an upper bound rather than out-of-sample performance.
            </p>
          </Section>

          {/* 5. Tracking-only regression */}
          <Section
            title="Tracking data alone"
            subtitle={`Standings points regressed on tracking metrics only — no goals, no shooting percentage. R² = ${regression.r2.toFixed(3)}.`}
            accent="#f59e0b"
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {regression.terms.map((t) => (
                <div key={t.name} className="rounded-xl bg-white/[0.04] p-3.5">
                  <p className="text-[11px] font-medium text-white/50">{t.name}</p>
                  <p className={`mt-1 font-mono text-lg font-bold ${t.sig ? 'text-emerald-400' : 'text-white/45'}`}>
                    {t.beta >= 0 ? '+' : ''}{t.beta.toFixed(3)}
                  </p>
                  <p className="text-[10px] text-white/30">p = {t.p < 0.001 ? '<0.001' : t.p.toFixed(3)}{t.sig ? ' ✓' : ''}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Tracking metrics alone explain {(regression.r2 * 100).toFixed(0)}% of the variation in standings points
              — respectable. But entered together, only <strong className="text-white/70">high-danger shots</strong>{' '}
              is individually significant. Zone time, bursts, top speed and distance all overlap heavily with one
              another, so once high-danger generation is in the model they add little of their own.
            </p>
          </Section>

          {/* 6. Caveats */}
          <Section title="How to read this" subtitle="What the numbers do and don't establish." accent="#94a3b8">
            <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-white/45">
              <li>
                <strong className="text-white/70">Partly circular by construction.</strong> Goals lead to wins lead to
                playoff berths. The goals and shooting-percentage results are close to definitional — the genuinely
                descriptive findings are the tracking ones: zone time, bursts, distance.
              </li>
              <li>
                <strong className="text-white/70">Correlational.</strong> Nothing here shows that a team which trained
                to burst more, or engineered more offensive-zone time, would gain points. Good teams control play; the
                tracking signature is plausibly a symptom.
              </li>
              <li>
                <strong className="text-white/70">Team aggregates hide composition.</strong> A club&apos;s burst count
                is the sum of its roster. It says nothing about whether that speed is concentrated on one line.
              </li>
              <li>
                <strong className="text-white/70">Multiple comparisons.</strong> Eighteen metrics were tested; the
                chart fades anything failing Bonferroni correction. Everything at d ≥ 0.70 survives it.
              </li>
              <li>
                <strong className="text-white/70">Regular season only</strong>, and {meta.missing}
              </li>
            </ul>
          </Section>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/25">
          {meta.n} team-seasons across {meta.seasons.join(', ')}. Playoff membership from the NHL playoff-bracket
          endpoint; tracking data from NHL Edge. Independent analysis, not an official NHL statistic. Data and
          reproduction script in <code className="text-white/40">research/playoff-vs-nonplayoff/</code>.
        </p>
      </div>
    </div>
  );
}
