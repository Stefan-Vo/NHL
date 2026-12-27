'use client';

import Link from 'next/link';
import {
  BarChart, Bar, Cell, ScatterChart, Scatter, XAxis, YAxis, ZAxis,
  CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, LabelList, Legend,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { BEST_INDICATOR_STUDY as S } from '@/lib/bestIndicatorStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const TIP = { backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 };

const KIND_COLOR = { outcome: '#f59e0b', process: '#10b981', context: '#64748b' };
const KIND_LABEL = { outcome: 'Outcome stat', process: 'Process stat', context: 'Context' };

function Stat({ value, label, sub, tone = 'text-white' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-4">
      <p className={`font-mono text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[12.5px] font-medium text-white/70">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-white/35">{sub}</p>}
    </div>
  );
}

function QuadrantTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.label}</p>
      <p className="text-white/45">{KIND_LABEL[d.kind]}</p>
      <p className="mt-1 text-white/70">repeats r = {d.stability} · predicts r = {d.predPoints}</p>
    </div>
  );
}

function PlayerTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.n}</p>
      <p className="text-white/45">{d.p} · {d.t}</p>
      <p className="mt-1 text-white/70">{d.x} xG/60 → {d.y} pts/60 next season</p>
    </div>
  );
}

export default function BestIndicatorArticle() {
  const { meta, metrics, headToHead, incremental, byPosition, scatter } = S;

  const best = metrics[0];
  const xg = metrics.find((m) => m.key === 'xg60');
  const shPct = metrics.find((m) => m.key === 'shootingPct');
  const toi = metrics.find((m) => m.key === 'toiPerGame');

  const luck = [...metrics].sort((a, b) => b.luckGap - a.luckGap).slice(0, 8);
  const fwd = scatter.filter((r) => r.f === 1);
  const def = scatter.filter((r) => r.f === 0);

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
            What is the best indicator of offensive success?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">
            Asked usefully, this is a question about the future, not the present. Any stat that correlates with
            this season&apos;s points is close to a restatement of them. So this tests {meta.pairs.toLocaleString()}{' '}
            year-over-year player pairs: which metric measured in one season best forecasts production in the next?
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={meta.pairs.toLocaleString()} label="Player pairs" sub="qualified in consecutive seasons" />
          <Stat value={best.predPoints.toFixed(2)} label="Best predictor: past points/60" sub="unglamorous, but it wins" tone="text-amber-400" />
          <Stat value={xg.stability.toFixed(2)} label="xG-lite repeatability" sub={`vs ${best.stability.toFixed(2)} for points`} tone="text-emerald-400" />
          <Stat value={shPct.stability.toFixed(2)} label="Shooting % repeatability" sub="the least reliable signal here" tone="text-red-400" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* 1. Predictive ranking */}
          <Section
            title="Which metric forecasts next season best?"
            subtitle="Correlation between a metric in season N and points/60 in season N+1. Green = process stats, amber = outcome stats."
            accent="#3b82f6"
          >
            <ResponsiveContainer width="100%" height={460}>
              <BarChart data={metrics} layout="vertical" margin={{ top: 5, right: 45, bottom: 5, left: 160 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[0, 0.95]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={160} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP}
                  formatter={(v, _n, p) => [`r = ${v}`, KIND_LABEL[p.payload.kind]]}
                />
                <Bar dataKey="predPoints" radius={[0, 4, 4, 0]}>
                  {metrics.map((m) => <Cell key={m.key} fill={KIND_COLOR[m.kind]} fillOpacity={0.8} />)}
                  <LabelList dataKey="predPoints" position="right" formatter={(v) => v.toFixed(2)} style={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The honest headline is unglamorous: <strong className="text-white/70">past scoring is the single best
              predictor of future scoring</strong> (r = {best.predPoints}). No tracking metric comes close on its own.
              But raw predictive power is only half the question — a number that swings wildly year to year is a poor
              indicator even when it correlates, which is what the next chart is for.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Worth noting how weak <strong className="text-white/70">ice time</strong> is on its own
              (r = {toi.predPoints}). Playing a lot tells you how a coach used a player last year, not how much they
              will produce per minute next year.
            </p>
          </Section>

          {/* 2. The quadrant — the real answer */}
          <Section
            title="Repeatability vs predictive power"
            subtitle="The upper-right corner is what you want: a metric that both repeats year to year and forecasts production."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={420}>
              <ScatterChart margin={{ top: 10, right: 28, bottom: 26, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number" dataKey="stability" name="Repeatability" domain={[0.6, 1]}
                  stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Repeatability — does it hold up year to year? (r)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number" dataKey="predPoints" name="Predictive" domain={[0, 0.95]}
                  stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Predicts next-season points (r)', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[90, 90]} />
                <Tooltip content={<QuadrantTip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <ReferenceLine x={0.85} stroke="rgba(255,255,255,0.15)" strokeDasharray="4 4" />
                <ReferenceLine y={0.6} stroke="rgba(255,255,255,0.15)" strokeDasharray="4 4" />
                <Scatter data={metrics.filter((m) => m.kind === 'process')} name="Process stats" fill="#10b981" fillOpacity={0.85} />
                <Scatter data={metrics.filter((m) => m.kind === 'outcome')} name="Outcome stats" fill="#f59e0b" fillOpacity={0.85} />
                <Scatter data={metrics.filter((m) => m.kind === 'context')} name="Context" fill="#64748b" fillOpacity={0.8} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </ScatterChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              This is the real answer. <strong className="text-white/70">xG-lite/60 sits closest to the ideal
              corner</strong> — it predicts next-season points nearly as well as points themselves
              (r = {xg.predPoints} vs {best.predPoints}) while repeating far more reliably
              (r = {xg.stability} vs {best.stability}). Points are the better raw forecast; xG is the better
              <em> indicator</em>, because when it disagrees with a player&apos;s results, it is usually the results
              that move.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Shooting percentage sits in the worst position on the chart: it repeats at only r = {shPct.stability},
              the weakest of any metric here. A hot shooting percentage is the classic thing that looks like a
              breakout and is usually just variance.
            </p>
          </Section>

          {/* 3. Luck gap */}
          <Section
            title="Which stats are flattered by luck?"
            subtitle="How much better a metric describes the current season than it forecasts the next. A big gap means the number contains noise."
            accent="#f59e0b"
          >
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={luck} layout="vertical" margin={{ top: 5, right: 45, bottom: 5, left: 160 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[-0.02, 0.2]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={160} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <ReferenceLine x={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => [v.toFixed(3), 'describes − predicts']} />
                <Bar dataKey="luckGap" radius={[0, 4, 4, 0]}>
                  {luck.map((m) => <Cell key={m.key} fill={KIND_COLOR[m.kind]} fillOpacity={0.75} />)}
                  <LabelList dataKey="luckGap" position="right" formatter={(v) => v.toFixed(3)} style={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Outcome stats (amber) carry the biggest gaps — assists, points, shooting percentage and goals all
              describe the season that just happened considerably better than they forecast the next one. Process
              stats (green) barely move: shot volume, high-danger chances and distance skated forecast about as well
              as they describe, which is exactly what you want from an indicator.
            </p>
          </Section>

          {/* 4. xG vs goals */}
          <Section
            title="Does expected goals beat actual goals?"
            subtitle="Predicting next season's goals/60 from each metric this season."
            accent="#22d3ee"
          >
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={headToHead} layout="vertical" margin={{ top: 5, right: 45, bottom: 5, left: 160 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[0, 0.9]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={160} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => [`r = ${v}`, 'predicts next goals/60']} />
                <Bar dataKey="r" radius={[0, 4, 4, 0]}>
                  {headToHead.map((h, i) => <Cell key={h.label} fill={i === 0 ? '#22d3ee' : '#475569'} fillOpacity={i === 0 ? 0.9 : 0.6} />)}
                  <LabelList dataKey="r" position="right" formatter={(v) => v.toFixed(3)} style={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Narrowly, yes — and it replicates the best-known finding in hockey analytics on this site&apos;s own
              data. Expected goals predicts a player&apos;s next-season goal rate (r = {headToHead[0].r}) slightly
              better than <em>their actual goals</em> do ({metrics.find((m) => m.key === 'goals60').predGoals}).
              Chance quality carries more forward than finishing did.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              The margin is small, so treat it as &quot;as good as goals, and far more stable&quot; rather than a
              decisive win. Note too that this xG is a three-bucket approximation built from Edge danger zones, not a
              full shot-quality model — a proper xG would likely widen the gap.
            </p>
          </Section>

          {/* 5. Scatter + incremental */}
          <Section
            title="xG this season against points next season"
            subtitle={`Every one of the ${scatter.length.toLocaleString()} player pairs.`}
            accent="#a78bfa"
          >
            <ResponsiveContainer width="100%" height={360}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number" dataKey="x" name="xG/60" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'xG-lite per 60 (season N)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number" dataKey="y" name="Points/60" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Points per 60 (season N+1)', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[22, 22]} />
                <Tooltip content={<PlayerTip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <Scatter name="Forwards" data={fwd} fill="#3b82f6" fillOpacity={0.5} />
                <Scatter name="Defence" data={def} fill="#a78bfa" fillOpacity={0.6} />
              </ScatterChart>
            </ResponsiveContainer>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {incremental.map((step, i) => (
                <div key={step.label} className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-[11px] font-medium text-white/45">{step.label}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-white">R² {step.r2.toFixed(3)}</p>
                  {i > 0 && (
                    <p className="text-[10.5px] text-emerald-400">+{(step.r2 - incremental[i - 1].r2).toFixed(3)}</p>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Past points alone already explain {(incremental[0].r2 * 100).toFixed(0)}% of next-season scoring rate.
              Adding xG gains a little, ice time a little more — real but modest. There is no combination here that
              transforms the forecast, which is worth knowing before building anything that promises to.
            </p>
          </Section>

          {/* 6. By position + caveats */}
          <Section title="By position, and how to read this" subtitle="Top five predictors of next-season points/60 within each group." accent="#94a3b8">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {byPosition.map((g) => (
                <div key={g.group} className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">
                    {g.group} · n = {g.n}
                  </p>
                  <div className="mt-3 space-y-2">
                    {g.top.map((t) => (
                      <div key={t.label} className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] text-white/75">{t.label}</span>
                        <span className="shrink-0 font-mono text-[11px] text-white/45">{t.r.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <ul className="mt-5 space-y-2.5 text-[12.5px] leading-relaxed text-white/45">
              <li>
                <strong className="text-white/70">Survivorship.</strong> Only players who qualified in both seasons
                appear here. Anyone who lost their roster spot — often after a bad year — drops out, which likely
                inflates every stability figure on this page.
              </li>
              <li>
                <strong className="text-white/70">Persistence isn&apos;t only skill.</strong> Points predicting points
                partly reflects role continuity: the same player tends to get the same linemates, power-play time and
                deployment the following season.
              </li>
              <li>
                <strong className="text-white/70">The regression has collinearity.</strong> In a combined model,
                shots and high-danger shots take negative coefficients — not because shooting less helps, but because
                xG is built from them. Read the single-metric results, not those betas.
              </li>
              <li>
                <strong className="text-white/70">Two transitions only</strong> ({meta.transitions.join(', ')}), so
                this is a short window rather than a long-run law.
              </li>
            </ul>
          </Section>

          {/* 7. Conclusion */}
          <Section title="So what is the best indicator?" accent="#10b981">
            <div className="space-y-3 text-[13px] leading-relaxed text-white/60">
              <p>
                <strong className="text-white">If you want one number: past points per 60.</strong> It forecasts
                next-season scoring better than anything else tested (r = {best.predPoints}). Analytics writing often
                skips past this, but it is the honest answer.
              </p>
              <p>
                <strong className="text-white">If you want one indicator: expected goals per 60.</strong> It nearly
                matches points as a forecast while repeating far more reliably year to year, and it edges out actual
                goals at predicting future goals. That combination is what makes it useful for spotting players whose
                results are about to move — in either direction.
              </p>
              <p>
                <strong className="text-white">What to distrust: shooting percentage.</strong> It is the least
                repeatable metric here. A player shooting well above their chance quality is the most common false
                signal in hockey.
              </p>
            </div>
          </Section>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/25">
          {meta.pairs.toLocaleString()} year-over-year player pairs across {meta.transitions.join(' and ')}. Metrics
          rate-adjusted per 60 minutes. Independent analysis, not an official NHL statistic. Data and reproduction
          script in <code className="text-white/40">research/best-offensive-indicator/</code>.
        </p>
      </div>
    </div>
  );
}
