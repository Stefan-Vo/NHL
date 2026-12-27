'use client';

import Link from 'next/link';
import {
  ScatterChart,
  Scatter,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { SPEED_SHOTS_STUDY as S } from '@/lib/speedShotsStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const TOOLTIP_STYLE = {
  backgroundColor: '#0f1117',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 12,
};

function Stat({ value, label, sub, tone = 'text-white' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-4">
      <p className={`font-mono text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[12.5px] font-medium text-white/70">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-white/35">{sub}</p>}
    </div>
  );
}

function ScatterTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.name}</p>
      <p className="text-white/45">
        {d.pos} · {d.team} · {d.gp} GP
      </p>
      <p className="mt-1 text-white/70">
        {d.speed} mph top speed · <span className="font-mono">{d.spg}</span> shots/game
      </p>
    </div>
  );
}

export default function SpeedShotsInsightsPage() {
  const { meta, fit, correlations, headline, quintiles, byPosition, speedRange, rows } = S;

  const xMin = Math.floor(speedRange.min * 2) / 2;
  const xMax = Math.ceil(speedRange.max * 2) / 2;
  const trend = [
    { x: xMin, y: fit.intercept + fit.slope * xMin },
    { x: xMax, y: fit.intercept + fit.slope * xMax },
  ];

  const forwards = rows.filter((r) => r.pos !== 'D');
  const defence = rows.filter((r) => r.pos === 'D');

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
            Does skating speed predict how much a player shoots?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">
            Short answer: barely. Across {meta.n} skaters, top speed explains about 3% of the variation in shot
            volume. What a player does with their legs over 60 minutes matters far more than how fast they can go
            in a straight line.
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={meta.n} label="Skaters analysed" sub={`≥${meta.minGP} games, ${meta.season} season`} />
          <Stat value={headline.rPerGame.toFixed(2)} label="Correlation (r)" sub="speed vs shots per game" tone="text-amber-400" />
          <Stat
            value={`${(headline.rPerGame ** 2 * 100).toFixed(0)}%`}
            label="Variance explained (r²)"
            sub="the other ~97% is something else"
            tone="text-amber-400"
          />
          <Stat value="p = 0.025" label="Statistically significant" sub="real, but small" tone="text-emerald-400" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* 1. The scatter */}
          <Section
            title="Every player in the study"
            subtitle={`Each dot is one skater. The line is the least-squares fit — it slopes up, but gently: +${fit.slope.toFixed(2)} shots per game for each extra mph.`}
            accent="#3b82f6"
          >
            <ResponsiveContainer width="100%" height={380}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number"
                  dataKey="speed"
                  name="Top speed"
                  unit=" mph"
                  domain={[xMin, xMax]}
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  label={{ value: 'Top skating speed (mph)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="spg"
                  name="Shots per game"
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  label={{ value: 'Shots per game', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[42, 42]} />
                <Tooltip content={<ScatterTooltip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <ReferenceLine
                  segment={trend}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  ifOverflow="extendDomain"
                />
                <Scatter name="Forwards" data={forwards} fill="#3b82f6" fillOpacity={0.75} />
                <Scatter name="Defence" data={defence} fill="#a78bfa" fillOpacity={0.8} />
              </ScatterChart>
            </ResponsiveContainer>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-white/40">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-blue-500" /> Forwards ({forwards.length})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-violet-400" /> Defence ({defence.length})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-amber-500" /> Trend line
              </span>
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The cloud is wide and the slope is shallow — that&apos;s what a weak correlation looks like. Plenty of
              21.5 mph players out-shoot 24 mph players. Note also how narrow the x-axis is: every NHL regular is an
              elite skater, and the whole league fits in {speedRange.min.toFixed(1)}–{speedRange.max.toFixed(1)} mph
              (sd {speedRange.sd}). That compressed range mathematically suppresses the correlation, so the true
              effect across a wider population of hockey players would likely be larger.
            </p>
          </Section>

          {/* 2. Correlation comparison — the real finding */}
          <Section
            title="What actually predicts shot volume"
            subtitle="Correlation with shots per game. Everything here is rate-adjusted, so none of it is just a playing-time proxy."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={correlations} layout="vertical" margin={{ top: 5, right: 40, bottom: 5, left: 140 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[0, 0.65]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={140} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v) => [v.toFixed(3), 'correlation (r)']}
                />
                <Bar dataKey="r" radius={[0, 4, 4, 0]}>
                  {correlations.map((c) => (
                    <Cell key={c.key} fill={c.key === 'speed' ? '#f59e0b' : '#10b981'} />
                  ))}
                  <LabelList dataKey="r" position="right" formatter={(v) => v.toFixed(2)} style={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              This is the actual story. <span className="text-amber-400">Top skating speed (amber)</span> is the
              weakest predictor on the board. <strong className="text-white/70">Distance skated per game</strong>{' '}
              (r&nbsp;=&nbsp;{correlations.find((c) => c.key === 'dist')?.r}) and{' '}
              <strong className="text-white/70">offensive zone time</strong> (r&nbsp;=&nbsp;
              {correlations.find((c) => c.key === 'ozone')?.r}) predict roughly three times better. Volume of skating
              and field position beat raw top-end speed.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Even <strong className="text-white/70">burst frequency</strong> (how often a player exceeds 20 mph,
              r&nbsp;=&nbsp;{correlations.find((c) => c.key === 'bursts')?.r}) more than doubles top speed&apos;s
              predictive power — which makes sense. Top speed is an extreme-value stat: the single fastest moment of
              an entire season. One breakaway in October says very little about how a player generates chances.
            </p>
          </Section>

          {/* 3. Quintiles — the threshold effect */}
          <Section
            title="It's a threshold, not a gradient"
            subtitle="Average shots per game, with players grouped into five equal bands by top speed."
            accent="#f59e0b"
          >
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={quintiles} margin={{ top: 20, right: 20, bottom: 24, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="range"
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  label={{ value: 'Top speed band (mph)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis domain={[0, 2.2]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(v, _n, p) => [`${v} shots/game (n=${p.payload.n})`, p.payload.label]}
                />
                <Bar dataKey="spg" radius={[4, 4, 0, 0]}>
                  {quintiles.map((q, i) => (
                    <Cell key={q.label} fill={i === 0 ? '#ef4444' : '#f59e0b'} fillOpacity={i === 0 ? 0.9 : 0.55} />
                  ))}
                  <LabelList dataKey="spg" position="top" style={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Almost the entire effect sits in the first step. The slowest fifth of the league{' '}
              <span className="text-red-400">(red)</span> shoots{' '}
              {(((quintiles[1].spg - quintiles[0].spg) / quintiles[0].spg) * 100).toFixed(0)}% less than the next
              band up. After that the line goes flat: {quintiles[1].spg} → {quintiles[2].spg} → {quintiles[3].spg} →{' '}
              {quintiles[4].spg} shots per game across the top four bands — a spread of just{' '}
              {(quintiles[4].spg - quintiles[1].spg).toFixed(2)}, which is noise.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              The practical read: being genuinely slow for an NHL player holds your shot volume down. Past roughly 22
              mph, extra speed buys you essentially nothing. Speed is a floor requirement, not a scaling advantage.
            </p>
          </Section>

          {/* 4. Robustness */}
          <Section title="Checks I ran" subtitle="The ways this result could have been an artifact, and why it isn't." accent="#a78bfa">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {byPosition.map((g) => (
                <div key={g.group} className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">{g.group}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-white">r = {g.r.toFixed(2)}</p>
                  <p className="mt-1 text-[11px] text-white/40">
                    n={g.n} · {g.meanSpeed} mph avg · {g.meanSpg} shots/gp
                  </p>
                </div>
              ))}
              <div className="rounded-xl bg-white/[0.04] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">Controlling ice time</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white">r = {headline.partialTOI.toFixed(2)}</p>
                <p className="mt-1 text-[11px] text-white/40">partial correlation — effect holds</p>
              </div>
            </div>

            <ul className="mt-5 space-y-2.5 text-[12.5px] leading-relaxed text-white/45">
              <li>
                <strong className="text-white/70">No Simpson&apos;s paradox.</strong> Forwards and defencemen show
                the same weak positive relationship separately as they do pooled, so combining positions isn&apos;t
                manufacturing the effect.
              </li>
              <li>
                <strong className="text-white/70">Not an ice-time artifact.</strong> Top speed is essentially
                uncorrelated with ice time (r = −0.04). Holding ice time constant, the speed effect actually ticks
                up slightly rather than vanishing.
              </li>
              <li>
                <strong className="text-white/70">Not a playing-time artifact either.</strong> Distance skated as a
                season total correlates with games played at r = 0.69 — so I converted it to a per-game rate before
                comparing. It got <em>stronger</em> (0.47 → 0.58), confirming the relationship is real rather than
                just &quot;this player appeared in more games.&quot;
              </li>
              <li>
                <strong className="text-white/70">Sampling was deliberate.</strong> {meta.note} Sampling only the
                top of the leaderboard would have restricted the range and deflated every correlation here.
              </li>
            </ul>
          </Section>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/25">
          Sample: {meta.n} skaters with ≥{meta.minGP} games played, drawn {meta.sampledOn} from the {meta.season}{' '}
          season. Speed, burst and distance figures are NHL Edge tracking data; shots, games and position come from
          the NHL stats API. This is an independent analysis, not an official NHL statistic.
        </p>
      </div>
    </div>
  );
}
