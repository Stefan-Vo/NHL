'use client';

import Link from 'next/link';
import {
  ComposedChart,
  LineChart,
  BarChart,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { Section } from '@/components/EdgePanels';
import { LEAGUE_EVOLUTION_STUDY as S } from '@/lib/leagueEvolutionStudy';

const AXIS_STROKE = 'rgba(255,255,255,0.15)';
const AXIS_TICK = { fontSize: 11, fill: 'rgba(255,255,255,0.4)' };
const GRID = 'rgba(255,255,255,0.06)';
const TOOLTIP = {
  backgroundColor: '#0f1117',
  border: '1px solid rgba(255,255,255,0.08)',
  borderRadius: 12,
  fontSize: 12,
};

const seasonLabel = (s) => `${String(s).slice(2, 4)}-${String(s).slice(6)}`;
const startYear = (s) => Math.floor(s / 10000);

function Stat({ value, label, sub, tone = 'text-white' }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-4">
      <p className={`font-mono text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="mt-1 text-[12.5px] font-medium text-white/70">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] leading-snug text-white/45">{sub}</p>}
    </div>
  );
}

// Small labelled table — used wherever a chart would add nothing over numbers.
function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/[0.12]">
            {head.map((h, i) => (
              <th
                key={h}
                className={`px-3 py-2 text-[10.5px] font-semibold uppercase tracking-wide text-white/50 ${
                  i === 0 ? 'text-left' : 'text-right'
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={i}
              className={`border-b border-white/[0.05] last:border-0 ${r.hl ? 'bg-blue-500/[0.07]' : ''}`}
            >
              {r.cells.map((c, j) => (
                <td
                  key={j}
                  className={`px-3 py-2 ${
                    j === 0
                      ? 'text-left font-medium text-white/85'
                      : 'text-right font-mono tabular-nums text-white/70'
                  }`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LeagueEvolutionPage() {
  const { meta, league, eras, decomposition, fate, style, break2024, betas, repeatability, aging, agingCorr, finishing, archetypes, archetypeStability, possession, giniTrend, defenceTrend, concentration } = S;

  const leagueRows = league.map((r) => ({ ...r, year: startYear(r.s), label: seasonLabel(r.s) }));
  const styleRows = style.map((r) => ({ ...r, year: startYear(r.s), label: seasonLabel(r.s) }));
  const concRows = concentration.map((r) => ({ ...r, year: startYear(r.s), label: seasonLabel(r.s) }));
  const repRows = [...repeatability].sort((a, b) => b.r - a.r);
  const fateRows = fate.windows.map((w) => ({
    name: w.label,
    'On goal': w.on,
    Missed: w.miss,
    Blocked: w.blk,
    share: w.share,
  }));

  return (
    <div className="min-h-screen bg-[#0f1117] text-white">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <Link
          href="/advanced-stats?view=research"
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-white/50 transition-colors hover:text-white"
        >
          <span aria-hidden="true">←</span> Back to Research
        </Link>

        <header className="mb-8">
          <span className="inline-flex items-center rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
            Research
          </span>
          <h1 className="mt-4 text-[32px] font-bold leading-tight tracking-tight sm:text-4xl">
            How has the league changed across seasons?
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-white/55">
            Scoring is at a thirty-year high and shots are at a twenty-five-year low, at the same time.
            Understanding why changes how most other numbers here should be read — including two that quietly
            stopped meaning the same thing in 2024-25.
          </p>
        </header>

        <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value="3.08" label="Goals per team-game" sub="up 20% from the 2003-04 trough" tone="text-sky-400" />
          <Stat value="27.8" label="Shots per game" sub="4th-lowest of the last 30 seasons" tone="text-amber-400" />
          <Stat value="104%" label="Of the recovery is shooting %" sub="shot volume worked against it" tone="text-sky-400" />
          <Stat value="11.3σ" label="The 2024-25 data break" sub="giveaways more than doubled" tone="text-red-400" />
        </div>

        <div className="grid grid-cols-1 gap-6">
          {/* ---------------- 1. Goal environment ---------------- */}
          <Section
            title="The scoring recovery is efficiency, not volume"
            subtitle={`Goals fell for two decades, bottomed at 2.57 in 2003-04, and have climbed back to 3.08 — without the shots coming with them.`}
            accent="#38bdf8"
          >
            <ResponsiveContainer width="100%" height={330}>
              <ComposedChart data={leagueRows} margin={{ top: 8, right: 18, bottom: 22, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis
                  dataKey="year"
                  type="number"
                  domain={[1980, 2025]}
                  ticks={[1980, 1990, 2000, 2010, 2020, 2025]}
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                />
                <YAxis
                  yAxisId="goals"
                  domain={[2.4, 4.2]}
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  width={40}
                  label={{ value: 'Goals / game', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }}
                />
                <YAxis
                  yAxisId="pct"
                  orientation="right"
                  domain={[8.5, 13.5]}
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                  width={44}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={TOOLTIP}
                  labelFormatter={(v) => {
                    const row = leagueRows.find((r) => r.year === v);
                    return row ? `${String(row.s).slice(0, 4)}-${String(row.s).slice(6)}` : v;
                  }}
                  formatter={(v, n) => [n === 'Shooting %' ? `${v}%` : v, n]}
                />
                <Line yAxisId="goals" type="monotone" dataKey="sv" name="Shots / game" stroke="rgba(255,255,255,0.3)" strokeWidth={1} dot={false} />
                <Line yAxisId="pct" type="monotone" dataKey="sh" name="Shooting %" stroke="#f59e0b" strokeWidth={1.8} dot={false} />
                <Line yAxisId="goals" type="monotone" dataKey="g" name="Goals / game" stroke="#38bdf8" strokeWidth={2.6} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
            <p className="mt-1 text-[11px] text-white/40">
              Shots per game share the left axis with goals for scale only — the grey line runs between 27 and 32.
            </p>

            <div className="mt-5">
              <Table
                head={['season', 'shots/GP', 'shooting %', 'goals/GP']}
                rows={eras.map((e) => ({
                  hl: e.now,
                  cells: [e.label, e.shots.toFixed(1), `${e.shPct.toFixed(1)}%`, e.goals.toFixed(2)],
                }))}
              />
            </div>
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              Decomposing <span className="font-mono text-white/80">G/GP = shots × Sh%</span> in logs splits the
              recovery exactly: <strong className="text-sky-300">{decomposition.pctShare}% of it is shooting
              percentage</strong>, and shot volume contributed {decomposition.shotShare}% — it moved the wrong way.
              A league under 28.5 shots and over 3.0 goals per game has existed in exactly two seasons since 1980:
              the last two.
            </p>
          </Section>

          {/* ---------------- 2. Where the shots went ---------------- */}
          <Section
            title="The shots didn't disappear — they stopped reaching the net"
            subtitle="Players attempt more than they used to and land fewer. Fewer than half of all attempts now arrive on goal."
            accent="#f59e0b"
          >
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={fateRows} margin={{ top: 8, right: 18, bottom: 8, left: 0 }} barSize={90}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="name" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} width={36} label={{ value: 'per 60', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }} />
                <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                <Bar dataKey="On goal" stackId="a" fill="#38bdf8" />
                <Bar dataKey="Missed" stackId="a" fill="rgba(255,255,255,0.35)" />
                <Bar dataKey="Blocked" stackId="a" fill="#f59e0b" />
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat value={`+${fate.change.att}%`} label="Attempts / 60" tone="text-sky-400" />
              <Stat value={`${fate.change.on}%`} label="On goal / 60" tone="text-white" />
              <Stat value={`+${fate.change.miss}%`} label="Missed / 60" tone="text-amber-400" />
              <Stat value={`+${fate.change.blk}%`} label="Blocked / 60" tone="text-amber-400" />
            </div>
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              The on-goal share fell from {fate.windows[0].share}% to {fate.windows[1].share}%. So &ldquo;shots are
              down&rdquo; is not a story about passivity — it is blocked lanes, traffic and worse angles, with the
              shots that do arrive being far more dangerous than they used to be.
            </p>
            <p className="mt-2 text-[11px] text-white/40">
              Two windows rather than a line: shot attempts are missing upstream for 2005-09 and again for
              2017-22, and a trend drawn through that second gap would invent a slope across five absent seasons.
            </p>
          </Section>

          {/* ---------------- 3. The data break ---------------- */}
          <Section
            title="A scorekeeping change broke takeaways and giveaways in 2024-25"
            subtitle="Seven hundred players do not change how they handle a puck over one summer."
            accent="#ef4444"
          >
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={styleRows} margin={{ top: 8, right: 18, bottom: 22, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis
                  dataKey="year"
                  type="number"
                  domain={[2005, 2025]}
                  ticks={[2006, 2010, 2014, 2018, 2022, 2025]}
                  stroke={AXIS_STROKE}
                  tick={AXIS_TICK}
                />
                <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} width={36} domain={[0, 3.4]} label={{ value: 'per 60', angle: -90, position: 'insideLeft', fill: 'rgba(255,255,255,0.35)', fontSize: 11 }} />
                <Tooltip
                  contentStyle={TOOLTIP}
                  labelFormatter={(v) => {
                    const row = styleRows.find((r) => r.year === v);
                    return row ? `${String(row.s).slice(0, 4)}-${String(row.s).slice(6)}` : v;
                  }}
                />
                <ReferenceLine
                  x={2024}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{ value: 'definition change', fill: '#fca5a5', fontSize: 10, position: 'insideTopLeft' }}
                />
                <Line type="monotone" dataKey="give" name="Giveaways" stroke="#ef4444" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="take" name="Takeaways" stroke="rgba(255,255,255,0.55)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>

            <div className="mt-5">
              <Table
                head={['evidence', '2023-24', '2024-25']}
                rows={[
                  { cells: ['League giveaways', break2024.giveBefore.toLocaleString(), break2024.giveAfter.toLocaleString()], hl: true },
                  { cells: ['Forward takeaways / 60', '1.66', '0.91'] },
                  { cells: ['Defence takeaways / 60', '0.92', '0.98'] },
                  { cells: ['Defencemen in takeaway top 30', `${break2024.takeTop30DefenceBefore} / 30`, `${break2024.takeTop30DefenceAfter} / 30`], hl: true },
                  { cells: ['Giveaway leader', break2024.giveLeaderBefore, break2024.giveLeaderAfter] },
                ]}
              />
            </div>

            <p className="mt-4 text-[13px] leading-6 text-white/60">
              Every position group roughly doubled its giveaways — forwards +92 to +103%, defencemen +114%. Real
              behaviour change does not move four position groups by the same factor at once. Meanwhile forward
              takeaways collapsed while defence takeaways <em>rose</em>, and the category changed hands entirely.
              Verified against the live API, so it is not an artefact of this site&apos;s harvest.
            </p>

            <div className="mt-4 rounded-xl border-l-2 border-red-500/60 bg-red-500/[0.07] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-red-300">
                What this means for the leaderboards
              </p>
              <p className="mt-2 text-[13px] leading-6 text-white/70">
                The season picker will happily rank takeaways or giveaways in 2023-24 and again in 2024-25. Those
                are two different definitions, and the difference is not hockey. The same applies to the per-60
                variants and to any analyst answer that trends them across that boundary.
              </p>
            </div>
          </Section>

          {/* ---------------- 4. Repeatability ---------------- */}
          <Section
            title="Burst frequency describes a player better than points do"
            subtitle="Year-over-year repeatability separates what a player is from what happened to him."
            accent="#10b981"
          >
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={repRows} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 96 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                <XAxis type="number" domain={[0, 1]} stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis type="category" dataKey="metric" stroke={AXIS_STROKE} tick={{ ...AXIS_TICK, fontSize: 10.5 }} width={94} />
                <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v) => [v, 'r']} />
                <Bar dataKey="r" radius={[0, 3, 3, 0]}>
                  {repRows.map((r) => (
                    <Cell key={r.metric} fill={r.metric.startsWith('bursts') ? '#10b981' : 'rgba(255,255,255,0.28)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-3 text-[13px] leading-6 text-white/60">
              Counts of 20+ mph bursts repeat at <strong className="text-emerald-300">0.919</strong> — second only
              to expected goals, and <em>above points</em>. Top speed, the number that gets the attention, repeats
              at just 0.660. This independently confirms the{' '}
              <Link href="/advanced-stats/research/burst-thresholds" className="text-blue-400 hover:underline">
                burst-thresholds study
              </Link>{' '}
              on a different sample and metric set.
            </p>
          </Section>

          {/* ---------------- 5. Aging ---------------- */}
          <Section
            title="The legs go before the hands — and top speed barely goes at all"
            subtitle={`${finishing.n} within-player season pairs, era-adjusted so the league's own drift isn't mistaken for aging.`}
            accent="#a78bfa"
          >
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={aging} margin={{ top: 8, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="age" stroke={AXIS_STROKE} tick={AXIS_TICK} />
                <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} width={40} tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`} />
                <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v, n) => [`${v > 0 ? '+' : ''}${v}%`, n]} />
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.25)" />
                <Bar dataKey="p60" name="Points / 60" fill="#a78bfa" />
                <Bar dataKey="dist" name="Distance / game" fill="rgba(255,255,255,0.4)" />
                <Bar dataKey="speed" name="Top speed" fill="#f59e0b" />
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-4">
              <Table
                head={['vs age', 'r', 'p', '']}
                rows={agingCorr.map((c) => ({
                  cells: [
                    c.metric,
                    c.r.toFixed(3),
                    c.p < 0.001 ? '<0.001' : c.p.toFixed(3),
                    c.sig ? 'significant' : 'not significant',
                  ],
                }))}
              />
            </div>
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              Distance skated per game is the clearest physical decline. <strong className="text-white/85">Top
              speed shows no significant age relationship at all</strong> — players keep their top gear and stop
              using it. Improvement is concentrated before 24; the 32-33 burst reading rests on 111 pairs and is
              noise, not a late-career revival.
            </p>
          </Section>

          {/* ---------------- 6. Finishing ---------------- */}
          <Section
            title="Finishing is about 39% skill"
            subtitle="Goals above shot-location expected goals, and how much of it survives to next season."
            accent="#22d3ee"
          >
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat value={finishing.repeatability.toFixed(3)} label="Year-over-year repeatability" sub={`n = ${finishing.n}`} tone="text-cyan-400" />
              <Stat value={`${finishing.carryover}%`} label="Of an edge carries over" sub="the rest regresses" tone="text-cyan-400" />
              <Stat value={finishing.regressionR.toFixed(3)} label="Edge → next-season change" sub="strongly negative" tone="text-amber-400" />
              <Stat value={`${finishing.persistent} / ${finishing.persistentOf}`} label="Same side every year" sub={`~${finishing.byChance} by chance`} tone="text-white" />
            </div>
            <div className="mt-5">
              <Table
                head={['finishing edge quintile', 'next-season change in goals/60']}
                rows={finishing.quintiles.map((q, i) => ({
                  hl: i === 0 || i === finishing.quintiles.length - 1,
                  cells: [q.label, `${q.change > 0 ? '+' : ''}${q.change.toFixed(3)}`],
                }))}
              />
            </div>
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              But real finishers exist. The players who cleared their expectation in all three seasons:
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {finishing.topFinishers.map((f) => (
                <span key={f.name} className="rounded-lg bg-white/[0.05] px-3 py-1.5 text-[12.5px] text-white/80">
                  {f.name} <span className="font-mono text-cyan-300">+{f.mean.toFixed(2)}</span>
                </span>
              ))}
            </div>
          </Section>

          {/* ---------------- 7. Archetypes ---------------- */}
          <Section
            title="Two opposite profiles produce the same elite output"
            subtitle="Five k-means archetypes built on how forwards play — features deliberately exclude points and goals."
            accent="#f472b6"
          >
            <Table
              head={['archetype', 'n', 'P/60', 'defining features']}
              rows={archetypes.map((a, i) => ({
                hl: i < 2,
                cells: [
                  a.examples[0] ? `${a.examples[0].split(' ').slice(-1)[0]}-type` : `Cluster ${i + 1}`,
                  a.n,
                  a.p60.toFixed(2),
                  [...a.profile]
                    .sort((x, y) => Math.abs(y.z) - Math.abs(x.z))
                    .slice(0, 2)
                    .map((p) => `${p.name} ${p.z > 0 ? '+' : ''}${p.z.toFixed(2)}`)
                    .join(', '),
                ],
              }))}
            />
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              The top two land within 0.05 points per 60 of each other from nearly opposite profiles — McDavid and
              MacKinnon in one, Kucherov and Panarin in the other, the latter slower than league average and just
              as productive. The &ldquo;fast but no zone time&rdquo; group has <em>more</em> speed than the volume
              group and produces 47% less: speed without the puck buys nothing.
            </p>
            <p className="mt-2 text-[12px] text-white/45">
              Archetypes hold for {archetypeStability.same}% of players the next season ({archetypeStability.chance}%
              would be chance) and add R² {archetypeStability.r2Gain} over ice time alone.
            </p>
          </Section>

          {/* ---------------- 8. Possession ---------------- */}
          <Section
            title="Giveaways are a possession statistic wearing a mistake's name"
            subtitle="You cannot give away a puck you never had."
            accent="#eab308"
          >
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={possession.buckets} margin={{ top: 8, right: 18, bottom: 22, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="range" stroke={AXIS_STROKE} tick={{ ...AXIS_TICK, fontSize: 10 }} label={{ value: 'giveaways / 60', position: 'insideBottom', offset: -14, fill: 'rgba(255,255,255,0.35)', fontSize: 11 }} />
                <YAxis stroke={AXIS_STROKE} tick={AXIS_TICK} width={36} domain={[0, 2.5]} />
                <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgba(255,255,255,0.04)' }} formatter={(v) => [v, 'points / 60']} />
                <Bar dataKey="p60" name="Points / 60" fill="#eab308" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-3 text-[13px] leading-6 text-white/60">
              Among forwards since 2015-16 giveaways per 60 correlate <strong className="text-amber-300">
              +{possession.giveaways.r.toFixed(3)}</strong> with scoring, cleanly monotone across all six buckets.
              Hits ({possession.hits.r.toFixed(3)}) and blocked shots ({possession.blocks.r.toFixed(3)}) run the
              other way for both positions — they mark players who <em>don&apos;t</em> have the puck. None of the
              three is a virtue or a vice on its own; each is mostly a measure of possession.
            </p>
          </Section>

          {/* ---------------- 9. Era betas + concentration ---------------- */}
          <Section
            title="What separates scorers moved from finishing toward volume and ice time"
            subtitle="Standardised regression of points/60 on shot rate, shooting % and ice time — forwards only, refit per era."
            accent="#818cf8"
          >
            <Table
              head={['era', 'n', 'shots/60', 'shooting %', 'TOI/gp', 'R²']}
              rows={betas.map((b) => ({
                hl: b.now,
                cells: [b.era, b.n.toLocaleString(), b.shots.toFixed(3), b.shPct.toFixed(3), b.toi.toFixed(3), b.r2.toFixed(3)],
              }))}
            />
            <p className="mt-4 text-[13px] leading-6 text-white/60">
              Shooting percentage was the dominant differentiator for 25 years and is now the weakest of the three.
              This sits in deliberate tension with the first section, and both are true: the <em>league</em> scores
              more because shots go in more often, while individual players are separated <em>less</em> by
              finishing — because league-wide efficiency rose for everybody, and rising for everyone is exactly
              what stops a thing from being a differentiator.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-white/[0.04] p-4">
                <p className="text-[12.5px] font-semibold text-white/85">Scoring is spreading out</p>
                <p className="mt-1 text-[12px] leading-5 text-white/55">
                  Gini of points/60 fell {giniTrend.from} → {giniTrend.to} (r = {giniTrend.r}, p &lt; 0.0001).
                  But the top 10%&apos;s share is flat — stars didn&apos;t decline, the floor rose.
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-4">
                <p className="text-[12.5px] font-semibold text-white/85">Defencemen take a bigger share</p>
                <p className="mt-1 text-[12px] leading-5 text-white/55">
                  {defenceTrend.from}% → {defenceTrend.to}% of all points (r = {defenceTrend.r}, p = 0.0002).
                  Defence points/60 rose 22% against forwards&apos; 5%.
                </p>
              </div>
            </div>
          </Section>

          {/* ---------------- Caveats ---------------- */}
          <Section title="Method and limits" accent="#64748b">
            <ul className="space-y-2.5 text-[13px] leading-6 text-white/60">
              <li>
                <strong className="text-white/85">Sample.</strong> {meta.teamSeasons.toLocaleString()} team-seasons
                ({meta.range}), {meta.skaterSeasons.toLocaleString()} skater-seasons from 1995-96, and{' '}
                {meta.edgeSeasons.toLocaleString()} Edge player-seasons across 2023-24 to 2025-26. Full populations
                per season, not leaderboard slices.
              </li>
              <li>
                <strong className="text-white/85">Correlation is not causation anywhere here.</strong> Ice time
                confounds nearly every player-level relationship, which is why the archetype test controls for it
                explicitly.
              </li>
              <li>
                <strong className="text-white/85">The Edge findings rest on three seasons</strong> — the entire Edge
                era — and should be revisited as it lengthens. Edge data is also current-season only upstream: any
                season not frozen to disk before it rolls over is gone for good.
              </li>
              <li>
                <strong className="text-white/85">Everything is rate-adjusted per 60 minutes.</strong> Raw totals
                are not comparable across 48-, 56- and 82-game seasons.
              </li>
              <li>
                <strong className="text-white/85">Significance is cheap at this sample size.</strong> With n in the
                thousands a correlation of 0.03 is significant and meaningless — effect sizes carry the findings.
              </li>
            </ul>
            <p className="mt-4 text-[12px] text-white/40">
              Data, scripts and the full write-up live in <span className="font-mono">research/league-evolution/</span>.
              Sampled {meta.sampledOn}.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
