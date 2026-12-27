'use client';

import Link from 'next/link';
import {
  BarChart, Bar, Cell, ComposedChart, Line, ScatterChart, Scatter,
  XAxis, YAxis, ZAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer, LabelList, Legend,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { BURST_THRESHOLD_STUDY as S } from '@/lib/burstThresholdStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const TIP = { backgroundColor: '#0f1117', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 };

const STATUS_STYLE = {
  available: { dot: 'bg-emerald-400', text: 'text-emerald-300', label: 'Available' },
  partial: { dot: 'bg-amber-400', text: 'text-amber-300', label: 'Top 10 only' },
  missing: { dot: 'bg-red-400', text: 'text-red-300', label: 'Not published' },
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

function PlayerTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-white/10 bg-[#0f1117] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">{d.n}</p>
      <p className="text-white/45">{d.p} · {d.t}</p>
      <p className="mt-1 text-white/70">{d.x} bursts/game · {d.y} pts/60</p>
    </div>
  );
}

export default function BurstThresholdArticle() {
  const { meta, availability, headToHead, predictive, thresholds, deciles, byPosition, controls, scatter } = S;

  const peak = predictive.find((p) => p.label === 'Peak speed');
  const perGame = predictive.find((p) => p.label === 'Bursts per game');
  const fwd = byPosition.find((b) => b.group === 'Forwards');
  const def = byPosition.find((b) => b.group === 'Defence');

  const scatterF = scatter.filter((r) => r.f === 1);
  const scatterD = scatter.filter((r) => r.f === 0);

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
            Is how often you skate fast better than how fast you can skate?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/45">
            Peak speed is a single moment — one breakaway in October. Burst frequency is a behaviour repeated all
            season. Across {meta.n.toLocaleString()} player-seasons, frequency beats peak on every measure tested,
            and by a wide margin when forecasting the following season. But most of that advantage turns out to be
            position in disguise.
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={meta.n.toLocaleString()} label="Player-seasons" sub={`${meta.seasons.join(', ')}`} />
          <Stat value={perGame.predicts.toFixed(2)} label="Bursts/game → next season" sub={`vs ${peak.predicts.toFixed(2)} for peak speed`} tone="text-emerald-400" />
          <Stat value={perGame.repeats.toFixed(2)} label="Burst rate repeatability" sub={`vs ${peak.repeats.toFixed(2)} for peak speed`} tone="text-emerald-400" />
          <Stat value={fwd.per60Points.toFixed(2)} label="Bursts/60 vs points — forwards" sub="negative once position is removed" tone="text-red-400" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* 0. Data availability — this shapes everything below */}
          <Section
            title="What the NHL actually publishes"
            subtitle="Verified directly against the Edge API. Most burst thresholds simply aren't available league-wide."
            accent="#94a3b8"
          >
            <div className="space-y-2">
              {availability.map((a) => {
                const st = STATUS_STYLE[a.status];
                return (
                  <div key={a.threshold} className="flex items-start gap-3 rounded-xl bg-white/[0.03] px-4 py-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-[13px] font-medium text-white/85">{a.threshold}</span>
                        <span className={`text-[10.5px] font-semibold uppercase tracking-wider ${st.text}`}>{st.label}</span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-white/35">{a.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The 18–20, 20–22 and 22+ tiers do exist — but only inside a report capped at ten rows, whose members are
              chosen <em>because</em> they have the highest top speeds. Correlating production against that is n=10
              with severe range restriction, so it cannot support a finding. Requests for 100 rows, a top-50 endpoint
              and position-scoped variants all return exactly ten.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              So thresholds above 20 mph are tested here as <strong className="text-white/70">&quot;did this player
              ever reach X mph&quot;</strong> using season peak speed, and frequency is tested with the one burst
              count that is published for everyone.
            </p>
          </Section>

          {/* 1. Head to head */}
          <Section
            title="Frequency vs peak speed, head to head"
            subtitle="Correlation with each offensive metric across all player-seasons."
            accent="#3b82f6"
          >
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={headToHead} margin={{ top: 20, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="target" stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} />
                <YAxis domain={[0, 0.55]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => `r = ${v.toFixed(3)}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="peak" name="Peak speed" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="perGame" name="Bursts per game" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="per60" name="Bursts per 60" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Frequency wins against every target. The gap is widest for chance generation: bursts per game correlate
              with expected goals at {headToHead.find((h) => h.target === 'xG-lite/60').perGame} against{' '}
              {headToHead.find((h) => h.target === 'xG-lite/60').peak} for peak speed — roughly 1.6× stronger.
            </p>
          </Section>

          {/* 2. Predictive + stability — the strongest evidence */}
          <Section
            title="The strongest test: forecasting next season"
            subtitle="How well each metric predicts the following season's points/60, and how reliably it repeats."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={predictive} margin={{ top: 20, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke={AXIS_STROKE} tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} />
                <YAxis domain={[0, 1]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP} formatter={(v) => `r = ${v.toFixed(3)}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="predicts" name="Predicts next-season points/60" fill="#10b981" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="predicts" position="top" formatter={(v) => v.toFixed(2)} style={{ fill: 'rgba(255,255,255,0.5)', fontSize: 10 }} />
                </Bar>
                <Bar dataKey="repeats" name="Repeats year to year" fill="#475569" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="repeats" position="top" formatter={(v) => v.toFixed(2)} style={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              This is the clearest evidence for frequency. Bursts per game forecast next-season scoring at{' '}
              <strong className="text-white/70">r = {perGame.predicts}</strong> against{' '}
              {peak.predicts} for peak speed — close to twice as well — while repeating at {perGame.repeats} versus
              {' '}{peak.repeats}. Peak speed is a single recorded moment, so it is both noisier and less informative.
              Distance per 60 is the most stable metric of all ({predictive.find((p) => p.label === 'Distance per 60').repeats}).
            </p>
          </Section>

          {/* 3. The mechanism — deciles with position share */}
          <Section
            title="But burst rate is largely a position marker"
            subtitle="Average points/60 by burst-rate decile (bars), with the share of forwards in each decile (line)."
            accent="#ef4444"
          >
            <ResponsiveContainer width="100%" height={330}>
              <ComposedChart data={deciles} margin={{ top: 20, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" stroke={AXIS_STROKE} tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.4)' }} />
                <YAxis yAxisId="left" domain={[0, 2.2]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} unit="%" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={TIP}
                  formatter={(v, n, p) => [n === 'forwardPct' ? `${v}% forwards` : `${v} pts/60 (n=${p.payload.n})`, p.payload.range + ' bursts/60']}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="points60" name="Points/60" fill="#3b82f6" fillOpacity={0.6} radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="forwardPct" name="% forwards" stroke="#ef4444" strokeWidth={2.5} dot={{ fill: '#ef4444', r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The red line is the finding. Share of forwards climbs from{' '}
              <strong className="text-white/70">{deciles[0].forwardPct}% in the lowest burst-rate decile to{' '}
              {deciles[deciles.length - 1].forwardPct}% in the highest</strong>. Burst rate does not primarily measure
              how explosive a player is — it measures whether they are a forward. Since forwards also score far more,
              pooling the two groups manufactures most of the correlation in the charts above.
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-white/45">
              Production also stops rising around the sixth decile and drifts back down, because the very highest
              burst rates belong to energy and checking forwards rather than scorers.
            </p>
          </Section>

          {/* 4. Position split */}
          <Section
            title="Split by position, most of the advantage disappears"
            subtitle="Correlation with points/60 and xG-lite/60 within each group."
            accent="#a78bfa"
          >
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {byPosition.map((g) => (
                <div key={g.group} className="rounded-xl bg-white/[0.04] p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">
                    {g.group} · n = {g.n.toLocaleString()}
                  </p>
                  <div className="mt-4 space-y-3">
                    {[
                      ['Peak speed → points/60', g.peakPoints],
                      ['Bursts per game → points/60', g.perGamePoints],
                      ['Bursts per 60 → points/60', g.per60Points],
                      ['Bursts per 60 → xG-lite/60', g.per60Xg],
                    ].map(([label, v]) => (
                      <div key={label}>
                        <div className="mb-1 flex items-baseline justify-between gap-2">
                          <span className="text-[12px] text-white/70">{label}</span>
                          <span className={`font-mono text-[12px] font-semibold ${v < 0 ? 'text-red-400' : v > 0.3 ? 'text-emerald-400' : 'text-white/60'}`}>
                            {v >= 0 ? '+' : ''}{v.toFixed(3)}
                          </span>
                        </div>
                        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="absolute h-full rounded-full"
                            style={{
                              left: v < 0 ? `${50 + v * 100}%` : '50%',
                              width: `${Math.min(50, Math.abs(v) * 100)}%`,
                              backgroundColor: v < 0 ? '#ef4444' : '#10b981',
                            }}
                          />
                          <div className="absolute left-1/2 h-full w-px bg-white/20" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              For <strong className="text-white/70">forwards</strong>, bursts per 60 goes{' '}
              <span className="text-red-400">negative</span> ({fwd.per60Points.toFixed(3)}) — once ice time is removed,
              the forwards bursting most often are the ones chasing the puck, not driving play. For{' '}
              <strong className="text-white/70">defencemen</strong> the signal is genuine: burst rate correlates{' '}
              {def.per60Xg.toFixed(3)} with expected goals, the strongest skating relationship anywhere in this study.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {controls.map((c) => (
                <div key={c.group} className="rounded-xl bg-white/[0.04] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35">{c.group}</p>
                  <p className="mt-1 font-mono text-xl font-bold text-white">+{c.adds.toFixed(3)}</p>
                  <p className="mt-0.5 text-[10.5px] leading-tight text-white/35">
                    R² skating adds over ice time + PP usage ({c.controlsOnly.toFixed(3)} → {c.withSkating.toFixed(3)})
                  </p>
                </div>
              ))}
            </div>
          </Section>

          {/* 5. Thresholds */}
          <Section
            title="Does crossing a speed threshold matter?"
            subtitle="Points/60 for players who reached each peak-speed mark versus those who didn't — pooled, then within forwards only."
            accent="#f59e0b"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="text-white/35">
                    <th className="px-3 py-2 text-left font-medium">Threshold</th>
                    <th className="px-3 py-2 text-right font-medium">Reached</th>
                    <th className="px-3 py-2 text-right font-medium">Pts/60 reached</th>
                    <th className="px-3 py-2 text-right font-medium">Pts/60 not</th>
                    <th className="px-3 py-2 text-right font-medium">Pooled gap</th>
                    <th className="px-3 py-2 text-right font-medium">Cohen d</th>
                    <th className="px-3 py-2 text-right font-medium">Gap within forwards</th>
                  </tr>
                </thead>
                <tbody>
                  {thresholds.map((t) => (
                    <tr key={t.threshold} className="border-t border-white/[0.06]">
                      <td className="px-3 py-2 font-medium text-white/85">{t.threshold}</td>
                      <td className="px-3 py-2 text-right font-mono text-white/45">{t.reached}/{t.total}</td>
                      <td className="px-3 py-2 text-right font-mono text-white/70">{t.ptsReached}</td>
                      <td className="px-3 py-2 text-right font-mono text-white/45">{t.ptsNot}</td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-400">+{t.diff}</td>
                      <td className="px-3 py-2 text-right font-mono text-white/55">{t.d.toFixed(2)}</td>
                      <td className={`px-3 py-2 text-right font-mono ${t.fwdDiff > 0.15 ? 'text-white/70' : 'text-white/30'}`}>
                        {t.fwdDiff != null ? `+${t.fwdDiff}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              Pooled, every threshold looks meaningful. Within forwards the gaps mostly collapse — reaching{' '}
              <strong className="text-white/70">22+ mph is worth just +{thresholds.find((t) => t.threshold === '22+ mph').fwdDiff} points/60</strong>,
              essentially nothing. The 24+ group looks dramatic but contains only{' '}
              {thresholds.find((t) => t.threshold === '24+ mph').reached} player-seasons league-wide across three years,
              so that effect size is not reliable.
            </p>
          </Section>

          {/* 6. Scatter */}
          <Section
            title="Bursts per game against scoring rate"
            subtitle={`A random half of the player-seasons, coloured by position — the pattern is identical in the full set.`}
            accent="#22d3ee"
          >
            <ResponsiveContainer width="100%" height={380}>
              <ScatterChart margin={{ top: 10, right: 24, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  type="number" dataKey="x" name="Bursts per game" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: '20+ mph bursts per game', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  type="number" dataKey="y" name="Points/60" stroke={AXIS_STROKE} tick={AXIS_TICK}
                  label={{ value: 'Points per 60', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <ZAxis range={[22, 22]} />
                <Tooltip content={<PlayerTip />} cursor={{ strokeDasharray: '3 3', stroke: 'rgba(255,255,255,0.2)' }} />
                <Scatter name="Forwards" data={scatterF} fill="#3b82f6" fillOpacity={0.5} />
                <Scatter name="Defence" data={scatterD} fill="#a78bfa" fillOpacity={0.6} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </ScatterChart>
            </ResponsiveContainer>
            <p className="mt-4 text-[12.5px] leading-relaxed text-white/45">
              The two clouds sit almost side by side rather than on top of each other — defencemen occupy the low-burst,
              low-scoring corner and forwards the high-burst, higher-scoring one. That separation is what produces the
              pooled correlation, and why splitting by position removes most of it.
            </p>
          </Section>

          {/* 7. Conclusion */}
          <Section title="The answer" accent="#10b981">
            <div className="space-y-3 text-[13px] leading-relaxed text-white/60">
              <p>
                <strong className="text-white">Yes — frequency beats peak speed.</strong> On every target tested, and
                most convincingly when forecasting the next season, how often a player reaches high speed carries more
                information than how fast they have ever gone. Burst rate also repeats far more reliably
                ({perGame.repeats} vs {peak.repeats}), which is what you want from an indicator.
              </p>
              <p>
                <strong className="text-white">But be careful what you attribute it to.</strong> Most of the pooled
                advantage is position: burst rate rises from {deciles[0].forwardPct}% to{' '}
                {deciles[deciles.length - 1].forwardPct}% forwards across its range. Within forwards, burst rate per 60
                is slightly negative. Within defencemen it is real and the strongest skating signal in this research.
              </p>
              <p>
                <strong className="text-white">And the thresholds you may have read about mostly can&apos;t be
                tested.</strong> Only the 20+ mph count is published league-wide. Anyone reporting a comparison of
                18+, 22+ or 24+ burst counts across the league is not using per-player NHL Edge data, because it does
                not exist at that level.
              </p>
            </div>
          </Section>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/25">
          {meta.n.toLocaleString()} player-seasons ({meta.forwards.toLocaleString()} forward,{' '}
          {meta.defence.toLocaleString()} defence) across {meta.seasons.join(', ')}, plus {meta.pairs.toLocaleString()}{' '}
          year-over-year pairs. Independent analysis, not an official NHL statistic. Data and reproduction script in{' '}
          <code className="text-white/40">research/burst-thresholds/</code>.
        </p>
      </div>
    </div>
  );
}
