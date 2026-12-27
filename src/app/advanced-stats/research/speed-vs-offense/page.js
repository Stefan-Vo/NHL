'use client';

import Link from 'next/link';
import {
  ScatterChart, Scatter, BarChart, Bar, Cell, XAxis, YAxis, ZAxis,
  CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, LabelList, Legend,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { SPEED_OFFENSE_STUDY as S } from '@/lib/speedOffenseStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const TIP = { backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 };

function Stat({ value, label, sub, tone = 'text-white' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-4">
      <p className={`font-mono text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[12.5px] font-medium text-white/70">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-white/35">{sub}</p>}
    </div>
  );
}

function ScatterTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.n}</p>
      <p className="text-white/45">{d.p} · {d.t} · {d.toi} min/game</p>
      <p className="mt-1 text-white/70">{d.s} mph · <span className="font-mono">{d.y}</span> pts/60</p>
    </div>
  );
}

export default function SpeedOffenseArticle() {
  const { meta, matrix, simpson, positionSplit, decilesSpeed, decilesBursts, regression, reproduction, scatter, fits, exemplars, speedRange } = S;

  const fwd = scatter.filter((r) => r.f === 1);
  const def = scatter.filter((r) => r.f === 0);
  const xMin = speedRange.min - 0.2;
  const xMax = speedRange.max + 0.2;
  const seg = (fit) => [
    { x: xMin, y: fit.intercept + fit.slope * xMin },
    { x: xMax, y: fit.intercept + fit.slope * xMax },
  ];

  // regression terms sorted by magnitude, for the "what actually predicts" chart
  const terms = [...regression.pooled.terms].sort((a, b) => Math.abs(b.beta) - Math.abs(a.beta));

  const splitChart = ['Forwards', 'Defence'].map((group) => {
    const rows = positionSplit.filter((p) => p.group === group);
    const avg = (k) => +(rows.reduce((s, r) => s + r[k], 0) / rows.length).toFixed(3);
    return { group, speedMax: avg('speedMax'), bursts20_60: avg('bursts20_60'), distance60: avg('distance60') };
  });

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
            Does skating speed drive offensive production?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">
            It depends almost entirely on position. Across {meta.totalPlayerSeasons.toLocaleString()} player-seasons,
            skating speed has real predictive value for defencemen and essentially none for forwards — where skating
            more is, if anything, a sign of a checking role. Once ice time, shooting percentage and power-play usage
            are accounted for, top speed adds nothing at all.
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={meta.totalPlayerSeasons.toLocaleString()} label="Player-seasons" sub={`${meta.seasons.join(', ')} — a census, not a sample`} />
          <Stat value={simpson[2].forwards.toFixed(2)} label="Distance/60 vs points — forwards" sub="negative, every season" tone="text-red-400" />
          <Stat value={simpson[1].defence.toFixed(2)} label="Bursts/60 vs points — defence" sub="real, replicated signal" tone="text-emerald-400" />
          <Stat value={`+${regression.pooled.skatingAdds.toFixed(3)}`} label="R² skating adds" sub="over ice time, shooting %, PP usage" tone="text-amber-400" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* 1. Simpson's paradox — the headline */}
          <Section
            title="The pooled answer is the wrong answer"
            subtitle="Correlation with points/60. Pool the league together and skating looks predictive; split by position and it inverts for forwards."
            accent="#ef4444"
          >
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={simpson} margin={{ top: 20, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="metric" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis domain={[-0.25, 0.45]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => v.toFixed(3)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="pooled" name="Pooled (all skaters)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="forwards" name="Forwards only" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="defence" name="Defence only" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              This is a textbook Simpson&apos;s paradox. Forwards both skate more per 60 minutes and score more than
              defencemen, so pooling the two groups manufactures a positive relationship that doesn&apos;t exist
              within either one. For distance skated the pooled correlation is{' '}
              <span className="text-white/70">+{simpson[2].pooled}</span>, but among forwards alone it is{' '}
              <span className="text-red-400">{simpson[2].forwards}</span> — skating more is associated with scoring
              slightly <em>less</em>, because the forwards covering the most ground are checking and energy players.
            </p>
          </Section>

          {/* 2. Replication */}
          <Section
            title="It replicates across three seasons"
            subtitle="Average correlation with points/60 across 2023-24, 2024-25 and 2025-26 — the split is stable, not a one-season fluke."
            accent="#3b82f6"
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={splitChart} margin={{ top: 20, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="group" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis domain={[-0.2, 0.4]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => v.toFixed(3)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="speedMax" name="Top speed" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="bursts20_60" name="20+ bursts/60" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="distance60" name="Distance/60" fill="#a78bfa" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-[11.5px]">
                <thead>
                  <tr className="text-white/35">
                    <th className="px-2 py-1.5 text-left font-medium">Season</th>
                    <th className="px-2 py-1.5 text-left font-medium">Group</th>
                    <th className="px-2 py-1.5 text-right font-medium">n</th>
                    <th className="px-2 py-1.5 text-right font-medium">Top speed</th>
                    <th className="px-2 py-1.5 text-right font-medium">Bursts/60</th>
                    <th className="px-2 py-1.5 text-right font-medium">Distance/60</th>
                  </tr>
                </thead>
                <tbody>
                  {positionSplit.map((p, i) => (
                    <tr key={i} className="border-t border-white/[0.06]">
                      <td className="px-2 py-1.5 text-white/55">{p.season}</td>
                      <td className={`px-2 py-1.5 font-medium ${p.group === 'Defence' ? 'text-emerald-300' : 'text-red-300'}`}>{p.group}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-white/45">{p.n}</td>
                      {['speedMax', 'bursts20_60', 'distance60'].map((k) => (
                        <td key={k} className={`px-2 py-1.5 text-right font-mono ${p[k] < 0 ? 'text-red-400' : 'text-white/70'}`}>
                          {p[k].toFixed(3)}{p[`${k}_sig`] ? '*' : ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[10.5px] text-white/25">* p &lt; 0.05</p>
            </div>
          </Section>

          {/* 3. Scatter */}
          <Section
            title="Every skater, by position"
            subtitle={`${scatter.length} skaters in ${meta.primarySeason}. Two trend lines — the forward line is nearly flat, the defence line clearly rises.`}
            accent="#22d3ee"
          >
            <ResponsiveContainer width="100%" height={400}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number" dataKey="s" name="Top speed" unit=" mph" domain={[xMin, xMax]}
                  stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Top skating speed (mph)', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number" dataKey="y" name="Points/60" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Points per 60 min', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[26, 26]} />
                <Tooltip content={<ScatterTip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <ReferenceLine segment={seg(fits.forwards)} stroke="#3b82f6" strokeWidth={2} strokeDasharray="6 4" ifOverflow="extendDomain" />
                <ReferenceLine segment={seg(fits.defence)} stroke="#a78bfa" strokeWidth={2} strokeDasharray="6 4" ifOverflow="extendDomain" />
                <Scatter name="Forwards" data={fwd} fill="#3b82f6" fillOpacity={0.55} />
                <Scatter name="Defence" data={def} fill="#a78bfa" fillOpacity={0.7} />
              </ScatterChart>
            </ResponsiveContainer>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-white/40">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-500" /> Forwards ({fwd.length})</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-400" /> Defence ({def.length})</span>
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The two clouds barely overlap vertically — defencemen simply score less — which is exactly what creates
              the pooled illusion. Note also how narrow the horizontal axis is: the entire league fits in{' '}
              {speedRange.min}–{speedRange.max} mph. Every NHL regular is already an elite skater, and that compressed
              range suppresses any correlation you could find here.
            </p>
          </Section>

          {/* 4. What actually predicts */}
          <Section
            title="What actually predicts scoring"
            subtitle="Standardized regression coefficients on points/60 — directly comparable to one another. Skating variables in amber."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={terms} layout="vertical" margin={{ top: 5, right: 50, bottom: 5, left: 110 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[-0.1, 0.45]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="name" width={110} stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.6)' }} />
                <ReferenceLine x={0} stroke="rgba(255,255,255,0.3)" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => [v.toFixed(3), 'standardized beta']} />
                <Bar dataKey="beta" radius={[0, 4, 4, 0]}>
                  {terms.map((t, i) => (
                    <Cell key={i} fill={t.isSkating ? '#f59e0b' : t.sig ? '#10b981' : '#475569'} />
                  ))}
                  <LabelList dataKey="beta" position="right" formatter={(v) => v.toFixed(3)} style={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[['Pooled', regression.pooled], ['Forwards', regression.forwards], ['Defence', regression.defence]].map(([label, reg]) => (
                <div key={label} className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">{label}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-white">R² {reg.r2.toFixed(3)}</p>
                  <p className="mt-1 text-[11px] text-white/40">
                    controls alone {reg.controlsOnlyR2.toFixed(3)} · skating adds{' '}
                    <span className={reg.skatingAdds > 0.015 ? 'text-emerald-400' : 'text-amber-400'}>
                      +{reg.skatingAdds.toFixed(3)}
                    </span>
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Shooting percentage, ice time and power-play usage dominate. Burst rate is the only skating variable that
              stays significant, at roughly a quarter their weight — and <strong className="text-white/70">top speed
              adds 0.000 to R²</strong> once everything else is known. Notably, skating earns its keep more for
              defencemen (+{regression.defence.skatingAdds.toFixed(3)}) than forwards (+{regression.forwards.skatingAdds.toFixed(3)}).
            </p>
          </Section>

          {/* 5. Linearity */}
          <Section
            title="Diminishing — and reversing — returns"
            subtitle="Average points/60 by decile. Top speed shows a floor effect; burst rate actually turns back down."
            accent="#f59e0b"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {[['Top speed (mph)', decilesSpeed, '#f59e0b'], ['20+ bursts per 60', decilesBursts, '#3b82f6']].map(([title, rows, color]) => (
                <div key={title}>
                  <p className="mb-2 text-center text-[12px] font-semibold text-white/60">{title}</p>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={rows} margin={{ top: 18, right: 10, bottom: 10, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="label" stroke={AXIS_STROKE} tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.35)' }} />
                      <YAxis domain={[0, 2.3]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                      <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP}
                        formatter={(v, _n, p) => [`${v} pts/60 (n=${p.payload.n})`, p.payload.range]} />
                      <Bar dataKey="points60" fill={color} fillOpacity={0.65} radius={[4, 4, 0, 0]}>
                        <LabelList dataKey="points60" position="top" style={{ fill: 'rgba(255,255,255,0.5)', fontSize: 9 }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              For top speed, adding a quadratic term does not improve the fit (p = 0.67) — there is no statistically
              detectable curve, just a floor: the slowest decile is clearly worse and the rest is roughly flat.
              Burst rate is different: production peaks around the 6th decile and then <em>falls</em> in the
              highest-burst decile, because the players bursting most often per 60 minutes are disproportionately
              energy and checking forwards.
            </p>
          </Section>

          {/* 6. Reconciling published claims */}
          <Section
            title="Why published analyses report R² ≈ 0.75"
            subtitle="Correlation of bursts vs shots using raw season totals, across different populations."
            accent="#a78bfa"
          >
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={reproduction} layout="vertical" margin={{ top: 5, right: 50, bottom: 5, left: 190 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
                <XAxis type="number" domain={[0, 0.8]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="label" width={190} stroke={AXIS_STROKE} tick={{ fontSize: 10.5, fill: 'rgba(255,255,255,0.6)' }} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => [v.toFixed(3), 'R²']} />
                <Bar dataKey="r2" radius={[0, 4, 4, 0]}>
                  {reproduction.map((r, i) => (
                    <Cell key={i} fill={r.label.includes('Published') ? '#ef4444' : '#a78bfa'} fillOpacity={r.label.includes('Published') ? 0.9 : 0.6} />
                  ))}
                  <LabelList dataKey="r2" position="right" formatter={(v) => v.toFixed(3)} style={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              A widely-cited public analysis reports R² = 0.758 for skating bursts against shots, computed on raw
              season totals with no rate adjustment and no control for ice time or games played. Both variables are
              counting stats: a player who plays twice as much accumulates roughly twice the bursts and twice the
              shots without being any faster.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Adding low-games players to this study&apos;s census does inflate the figure (0.240 → 0.314), confirming
              the mechanism — but it does not reach 0.758, and{' '}
              <strong className="text-white/70">this study could not reproduce that number under any specification
              tried</strong>. Remaining candidate explanations, offered as hypotheses rather than conclusions: they
              used 18+ mph bursts (player-level Edge publishes only 20+, so it could not be tested here), a different
              season, or regression on binned group means rather than individual players.
            </p>
          </Section>

          {/* 7. Players */}
          <Section title="Who illustrates it — and who breaks it" subtitle="Minimum 500 minutes played." accent="#22d3ee">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {[
                ['Fast and productive', exemplars.onModel, 'text-emerald-300', 'The relationship, when it holds.'],
                ['Slow but elite', exemplars.slowProductive, 'text-amber-300', 'Skill and positioning beating pace.'],
                ['Fast but unproductive', exemplars.fastUnproductive, 'text-red-300', 'Elite speed in a checking role.'],
              ].map(([title, list, tone, blurb]) => (
                <div key={title} className="rounded-xl bg-white/[0.04] p-4">
                  <p className={`text-[11px] font-semibold uppercase tracking-wider ${tone}`}>{title}</p>
                  <p className="mt-0.5 mb-3 text-[11px] text-white/35">{blurb}</p>
                  <div className="space-y-2">
                    {list.map((p) => (
                      <div key={p.name} className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] text-white/80">{p.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-white/45">{p.speed} · {p.p60}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Values shown are top speed (mph) and points per 60. Nikita Kucherov and David Pastrnak make the case on
              their own: both sit around or below the league median for speed while ranking among its most productive
              forwards. Meanwhile the second-fastest skater in the league posts under 1.0 points per 60.
            </p>
          </Section>

          {/* 8. Caveats */}
          <Section title="Correlation is not causation" subtitle="Three non-causal explanations fit this data equally well." accent="#94a3b8">
            <ul className="space-y-2.5 text-[12.5px] leading-relaxed text-white/45">
              <li>
                <strong className="text-white/70">Deployment.</strong> Coaches give power-play time and offensive-zone
                starts to players they already rate. PP share is the single strongest predictor for defencemen
                (β = {regression.defence.terms.find((t) => t.name === 'PP point share')?.beta.toFixed(3)}) — that is
                role assignment, not physiology.
              </li>
              <li>
                <strong className="text-white/70">Selection.</strong> A slow forward only holds an NHL job if he is
                exceptional at something else. That truncation suppresses the correlation among forwards and is a fact
                about who gets employed, not about speed.
              </li>
              <li>
                <strong className="text-white/70">Reverse causation.</strong> Players carrying the puck in transition
                record more high-speed bursts <em>because</em> they are driving offence. The burst is as much a
                consequence of the role as a cause of the result.
              </li>
              <li>
                <strong className="text-white/70">What could not be measured.</strong> Zone entries, rush chances and
                true expected-goals models are not available in the public NHL API. The xG figure here is a
                three-bucket approximation from Edge danger zones. Player-level Edge also publishes no 22+ mph bursts
                and no average skating speed — both verified directly against the API.
              </li>
            </ul>
          </Section>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/25">
          {meta.totalPlayerSeasons.toLocaleString()} player-seasons across {meta.seasons.join(', ')} — every skater with
          ≥{meta.minGP} games played. Skating data from NHL Edge; production from the NHL stats API. Independent
          analysis, not an official NHL statistic. Full data and reproduction scripts live in{' '}
          <code className="text-white/40">research/speed-vs-offense/</code>.
        </p>
      </div>
    </div>
  );
}
