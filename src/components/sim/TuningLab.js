'use client';

// TEMPORARY tuning lab for the season simulator (/simulator/tune).
//
// Move the engine's TUNING constants with sliders, simulate whole seasons with
// every club AI-managed, and compare the league that comes out against the real
// 2025-26 NHL. The point is to judge by eye whether the sim looks legitimate
// and then bake the values you like into src/lib/sim/engine.js.
//
// Nothing here can leak into a real career: the slider values are written onto
// E.TUNING only for the duration of a lab run and the calibrated defaults are
// put back in a finally block, so /simulator always runs the shipped numbers.
//
// Delete this file, src/app/simulator/tune/page.js and the "Tuning lab" link in
// Simulator.js once the tuning is settled.

import { useCallback, useEffect, useRef, useState } from 'react';
import * as E from '@/lib/sim/engine';
import { btn, surface, eyebrow, Panel, Segmented, TeamLogo } from './ui';

const DEFAULTS = { ...E.TUNING };

// Sliders, grouped by what a viewer would notice rather than by engine order.
const GROUPS = [
  {
    title: 'Scoring',
    items: [
      ['shotRate', 'Shot rate', 0.05, 0.12, 0.001, 'How often a team gets a shot away. Moves shots per game, and goals with it.'],
      ['goalBase', 'Shooting success', 0.06, 0.12, 0.001, 'Chance a shot goes in when shooter and goalie are evenly matched. Moves save % and goals.'],
    ],
  },
  {
    title: 'How much talent matters',
    items: [
      ['shotSpread', 'Talent effect on shots', 20, 120, 1, 'Lower means better teams out-shoot weaker ones by more. Widens the standings.'],
      ['goalSpread', 'Talent effect on finishing', 20, 120, 1, 'Lower means great shooters and great goalies matter more. Widens save % and scoring gaps.'],
      ['shooterSpread', 'Shot spread', 4, 60, 0.5, 'Lower means the best shooter on the ice (by shooting rating) takes more of the shots. Drives goal totals at the top.'],
      ['assistSpread', 'Assist concentration', 2, 30, 0.5, 'Lower means assists go to the best playmakers more often. Drives 100-point seasons.'],
      ['skateWeight', 'Skating influence', 0, 0.5, 0.01, 'How much of a line’s attacking push comes from skating rather than offence.'],
      ['faceoffSpread', 'Faceoff influence', 150, 1500, 25, 'Lower means winning draws matters more for possession and shots.'],
    ],
  },
  {
    title: 'Penalties and special teams',
    items: [
      ['penaltyRate', 'Penalty rate', 0.005, 0.02, 0.0005, 'How often penalties are called. Moves power-play chances per game.'],
      ['ppShotMult', 'Power-play shot boost', 1, 3, 0.05, 'Shots on the power play compared with even strength.'],
      ['ppGoalMult', 'Power-play finishing boost', 1, 2.5, 0.02, 'How much more likely a power-play shot is to score.'],
      ['pkShotMult', 'Shorthanded shooting', 0.1, 0.8, 0.01, 'Shots for the team killing the penalty, compared with even strength.'],
    ],
  },
  {
    title: 'Late game and overtime',
    items: [
      ['extraAttackerMult', 'Extra-attacker shot boost', 1, 2.5, 0.05, 'Shots with the goalie pulled.'],
      ['emptyNetGoal', 'Empty-net finishing', 0.2, 0.9, 0.01, 'Chance a shot at an empty net goes in.'],
      ['ot3ShotMult', '3-on-3 shot boost', 1, 3.5, 0.05, 'Shots in overtime. Higher means fewer games reach a shootout.'],
      ['ot3GoalMult', '3-on-3 finishing boost', 0.8, 2, 0.01, 'Scoring chance per overtime shot.'],
    ],
  },
];

// Real 2025-26 regular season, pulled from api.nhle.com/stats/rest on
// 2026-09-26 (team summary, team power play and goalie summary reports).
// `tol` is how far off still counts as close.
const METRICS = [
  { key: 'goals', label: 'Goals per team-game', real: 3.08, tol: 0.1, fmt: (v) => v.toFixed(2) },
  { key: 'shots', label: 'Shots per team-game', real: 27.8, tol: 1, fmt: (v) => v.toFixed(1) },
  { key: 'svp', label: 'League save %', real: 0.896, tol: 0.004, fmt: (v) => v.toFixed(3).replace(/^0/, '') },
  { key: 'pp', label: 'Power play %', real: 21.1, tol: 1.5, fmt: (v) => `${v.toFixed(1)}%` },
  { key: 'ppo', label: 'Power-play chances per team-game', real: 2.88, tol: 0.25, fmt: (v) => v.toFixed(2) },
  { key: 'pastReg', label: 'Games past regulation', real: 24.8, tol: 3, fmt: (v) => `${v.toFixed(1)}%` },
  { key: 'so', label: 'Games to a shootout', real: 9.1, tol: 2, fmt: (v) => `${v.toFixed(1)}%` },
  { key: 'best', label: 'Best team (points)', real: 121, tol: 8, fmt: (v) => v.toFixed(0) },
  { key: 'worst', label: 'Worst team (points)', real: 58, tol: 8, fmt: (v) => v.toFixed(0) },
  { key: 'sd', label: 'Spread of team points (SD)', real: 13.2, tol: 3, fmt: (v) => v.toFixed(1) },
  { key: 'topPts', label: 'Top scorer (points)', real: 138, tol: 15, fmt: (v) => v.toFixed(0) },
  { key: 'n100', label: '100-point players', real: 8, tol: 3, fmt: (v) => v.toFixed(1) },
  { key: 'n40', label: '40-goal scorers', real: 15, tol: 4, fmt: (v) => v.toFixed(1) },
  { key: 'topG', label: 'Top goal scorer (goals)', real: 53, tol: 8, fmt: (v) => v.toFixed(0) },
  { key: 'bestSv', label: 'Best save % (25+ GP)', real: 0.921, tol: 0.008, fmt: (v) => v.toFixed(3).replace(/^0/, '') },
  { key: 'worstSv', label: 'Worst save % (25+ GP)', real: 0.87, tol: 0.008, fmt: (v) => v.toFixed(3).replace(/^0/, '') },
];

// Everything METRICS compares, from one finished regular season.
function collect(lg) {
  const games = lg.games.filter((g) => g.p);
  const n = games.length;
  let goals = 0, shots = 0, pastReg = 0, so = 0;
  for (const g of games) {
    goals += g.hs + g.as;
    shots += g.hsog + g.asog;
    if (g.ot) pastReg++;
    if (g.ot === 'SO') so++;
  }
  const recs = Object.values(lg.rec);
  const ppg = recs.reduce((a, r) => a + (r.ppg ?? 0), 0);
  const ppo = recs.reduce((a, r) => a + (r.ppo ?? 0), 0);
  const pts = recs.map((r) => r.w * 2 + r.otl).sort((a, b) => a - b);
  const mean = pts.reduce((a, b) => a + b, 0) / pts.length;
  const sd = Math.sqrt(pts.reduce((a, p) => a + (p - mean) ** 2, 0) / (pts.length - 1));

  const players = Object.values(lg.players);
  const skaters = players.filter((p) => p.pos !== 'G' && p.s.gp > 0);
  const goalies = players.filter((p) => p.pos === 'G');
  const sa = goalies.reduce((a, p) => a + p.s.sa, 0);
  const ga = goalies.reduce((a, p) => a + p.s.ga, 0);
  const sv = (p) => (p.s.sa ? (p.s.sa - p.s.ga) / p.s.sa : 0);
  const qualified = goalies.filter((p) => p.s.gp >= 25).sort((a, b) => sv(b) - sv(a));
  const byPts = [...skaters].sort((a, b) => b.s.g + b.s.a - (a.s.g + a.s.a));
  const byG = [...skaters].sort((a, b) => b.s.g - a.s.g);

  return {
    values: {
      goals: goals / n / 2,
      shots: shots / n / 2,
      svp: sa ? (sa - ga) / sa : 0,
      pp: ppo ? (ppg / ppo) * 100 : 0,
      ppo: ppo / n / 2,
      pastReg: (pastReg / n) * 100,
      so: (so / n) * 100,
      best: pts.at(-1),
      worst: pts[0],
      sd,
      topPts: byPts[0] ? byPts[0].s.g + byPts[0].s.a : 0,
      n100: skaters.filter((p) => p.s.g + p.s.a >= 100).length,
      n40: skaters.filter((p) => p.s.g >= 40).length,
      topG: byG[0]?.s.g ?? 0,
      bestSv: qualified[0] ? sv(qualified[0]) : 0,
      worstSv: qualified.at(-1) ? sv(qualified.at(-1)) : 0,
    },
    // The gut check: real names to judge by eye.
    standings: E.sortTeams(lg, Object.keys(lg.teams)).map((ab) => ({ ab, name: lg.teams[ab].name, rec: E.recStr(lg, ab), pts: E.pts(lg.rec[ab]) })),
    scorers: byPts.slice(0, 10).map((p) => ({ id: p.id, n: p.n, t: p.t, gp: p.s.gp, g: p.s.g, a: p.s.a })),
    goalies: qualified.map((p) => ({ id: p.id, n: p.n, t: p.t, gp: p.s.gp, sv: sv(p), gaa: p.s.gp ? p.s.ga / p.s.gp : 0 })),
  };
}

function statusOf(m, v) {
  const d = v - m.real;
  if (Math.abs(d) <= m.tol) return { label: 'Close', cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' };
  return d > 0
    ? { label: 'High', cls: 'border-amber-500/30 bg-amber-500/10 text-amber-300' }
    : { label: 'Low', cls: 'border-amber-500/30 bg-amber-500/10 text-amber-300' };
}

const fmtSlider = (v, step) => (step >= 1 ? String(v) : v.toFixed(Math.min(4, String(step).split('.')[1]?.length ?? 2)));

function Slider({ id, label, min, max, step, value, def, help, onChange }) {
  const changed = Math.abs(value - def) > step / 2;
  const defPct = ((def - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`tune-${id}`} className="text-[13px] font-medium text-white">
          {label}
        </label>
        <span className="flex items-baseline gap-2">
          <span className={`font-mono text-[13px] ${changed ? 'text-blue-300' : 'text-white/70'}`}>{fmtSlider(value, step)}</span>
          {changed && (
            <button
              type="button"
              onClick={() => onChange(def)}
              className="rounded text-[11px] text-white/55 underline-offset-2 outline-none hover:text-white hover:underline focus-visible:ring-2 focus-visible:ring-blue-500/60"
            >
              reset
            </button>
          )}
        </span>
      </div>
      <div className="relative">
        <input
          id={`tune-${id}`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full accent-blue-500"
        />
        {/* Where the shipped value sits, so it's always easy to find the way back. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[3px] h-3 w-px bg-white/40"
          style={{ left: `${defPct}%` }}
        />
      </div>
      <p className="text-[11.5px] leading-snug text-white/50">
        {help} <span className="text-white/40">Default {fmtSlider(def, step)}.</span>
      </p>
    </div>
  );
}

export default function TuningLab() {
  const dataRef = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | error | ready | running
  const [error, setError] = useState('');
  const [tuning, setTuning] = useState({ ...DEFAULTS });
  const [seasons, setSeasons] = useState('3');
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/sim/league')
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || `Request failed (${r.status})`);
        dataRef.current = json;
        setStatus('ready');
      })
      .catch((err) => {
        setError(err.message);
        setStatus('error');
      });
  }, []);

  const changedKeys = Object.keys(DEFAULTS).filter((k) => Math.abs(tuning[k] - DEFAULTS[k]) > 1e-9);

  const run = useCallback(() => {
    if (!dataRef.current) return;
    const n = Number(seasons);
    const snapshot = { ...tuning };
    const per = [];
    setStatus('running');
    setResult(null);

    // One season per timer tick, so the page can paint progress between them
    // instead of freezing for the whole run.
    const next = (i) => {
      setProgress(`Simulating season ${i + 1} of ${n}…`);
      setTimeout(() => {
        try {
          Object.assign(E.TUNING, snapshot);
          const lg = E.newLeague(dataRef.current);
          lg.user = '__lab__'; // not a real club, so every team is AI-managed
          E.simRegularSeason(lg);
          per.push(collect(lg));
        } catch (err) {
          setError(err.message);
          setStatus('error');
          return;
        } finally {
          Object.assign(E.TUNING, DEFAULTS);
        }
        if (i + 1 < n) return next(i + 1);

        const values = {};
        for (const m of METRICS) values[m.key] = per.reduce((a, s) => a + s.values[m.key], 0) / per.length;
        const last = per.at(-1);
        const res = { values, seasons: n, tuning: snapshot, standings: last.standings, scorers: last.scorers, goalies: last.goalies };
        setResult(res);
        setHistory((h) => [{ id: Date.now(), ...res }, ...h].slice(0, 6));
        setProgress('');
        setStatus('ready');
      }, 30);
    };
    next(0);
  }, [seasons, tuning]);

  const copy = async () => {
    const changed = Object.fromEntries(changedKeys.map((k) => [k, tuning[k]]));
    const lines = [
      'Simulator tuning',
      `Changed from default: ${changedKeys.length ? JSON.stringify(changed) : 'nothing'}`,
    ];
    if (result) {
      lines.push(`Result over ${result.seasons} season(s), simulated vs real 2025-26:`);
      for (const m of METRICS) lines.push(`  ${m.label}: ${m.fmt(result.values[m.key])} vs ${m.fmt(m.real)}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed: the browser blocked clipboard access.');
    }
  };

  if (status === 'loading') {
    return <p className="py-24 text-center text-sm text-white/60">Loading 32 rosters and player ratings…</p>;
  }
  if (status === 'error' && !result) {
    return <p className="py-24 text-center text-sm text-white/60">{error}</p>;
  }

  const running = status === 'running';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className={eyebrow}>Temporary</div>
          <h1 className="mt-1 text-xl font-semibold text-white">Simulator tuning lab</h1>
          <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-white/60">
            Move the sliders, simulate a season and compare it with the real 2025-26 NHL. These settings only apply to
            runs on this page. Your career always uses the shipped values. When it looks right, copy the settings and
            send them over to be built in.
          </p>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* ---- controls ---- */}
        <div className="flex flex-col gap-5 lg:sticky lg:top-20">
          <section className={surface}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btn.primary} onClick={run} disabled={running}>
                {running ? progress : 'Simulate'}
              </button>
              <Segmented label="Seasons per run" value={seasons} onChange={setSeasons} options={[['1', '1 season'], ['3', '3 seasons']]} />
              <button type="button" className={btn.ghost} onClick={copy}>
                {copied ? 'Copied' : 'Copy settings'}
              </button>
              {changedKeys.length > 0 && (
                <button type="button" className={btn.small} onClick={() => setTuning({ ...DEFAULTS })}>
                  Reset all
                </button>
              )}
            </div>
            <p className="mt-3 text-[11.5px] text-white/50">
              {changedKeys.length ? `${changedKeys.length} setting${changedKeys.length > 1 ? 's' : ''} changed from default.` : 'All settings at their shipped values.'}{' '}
              One season is noisy at the extremes (top scorer, best team); three averages that out and takes a few seconds.
            </p>
          </section>

          <div className="flex max-h-none flex-col gap-5 lg:max-h-[calc(100vh-13rem)] lg:overflow-y-auto lg:pr-1">
            {GROUPS.map((grp) => (
              <Panel key={grp.title} title={grp.title}>
                <div className="flex flex-col gap-5">
                  {grp.items.map(([key, label, min, max, step, help]) => (
                    <Slider
                      key={key}
                      id={key}
                      label={label}
                      min={min}
                      max={max}
                      step={step}
                      value={tuning[key]}
                      def={DEFAULTS[key]}
                      help={help}
                      onChange={(v) => setTuning((t) => ({ ...t, [key]: v }))}
                    />
                  ))}
                </div>
              </Panel>
            ))}
          </div>
        </div>

        {/* ---- results ---- */}
        <div className="flex flex-col gap-5">
          {!result && (
            <section className={`${surface} text-[13px] text-white/60`}>
              {running ? progress : 'Press Simulate to run a season with the current settings.'}
            </section>
          )}

          {result && (
            <>
              <Panel title="Simulated vs real" aside={`Average of ${result.seasons} season${result.seasons > 1 ? 's' : ''}`}>
                <div className="-mx-2 overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="text-left text-[10.5px] uppercase tracking-[0.08em] text-white/50">
                        <th className="px-2 pb-2 font-semibold">Measure</th>
                        <th className="px-2 pb-2 text-right font-semibold">Sim</th>
                        <th className="px-2 pb-2 text-right font-semibold">Real</th>
                        <th className="px-2 pb-2 text-right font-semibold" />
                      </tr>
                    </thead>
                    <tbody>
                      {METRICS.map((m) => {
                        const v = result.values[m.key];
                        const st = statusOf(m, v);
                        return (
                          <tr key={m.key} className="border-t border-white/[0.05]">
                            <td className="px-2 py-1.5 text-white/80">{m.label}</td>
                            <td className="px-2 py-1.5 text-right font-mono text-white">{m.fmt(v)}</td>
                            <td className="px-2 py-1.5 text-right font-mono text-white/55">{m.fmt(m.real)}</td>
                            <td className="px-2 py-1.5 text-right">
                              <span className={`inline-flex min-w-[48px] justify-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${st.cls}`}>
                                {st.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>

              <div className="grid gap-5 xl:grid-cols-2">
                <Panel title="Standings" aside="Last simulated season">
                  <ol className="flex flex-col text-[12.5px]">
                    {result.standings.map((s, i) => (
                      <li
                        key={s.ab}
                        className={`flex items-center gap-2 border-t border-white/[0.05] py-1 first:border-0 ${i === 5 ? 'mt-1' : ''} ${
                          i >= 5 && i < result.standings.length - 5 ? 'hidden' : ''
                        }`}
                      >
                        <span className="w-5 font-mono text-white/50">{i + 1}</span>
                        <TeamLogo ab={s.ab} className="h-5 w-5" />
                        <span className="min-w-0 flex-1 truncate text-white/85">{s.name}</span>
                        <span className="font-mono text-white/55">{s.rec}</span>
                        <span className="w-9 text-right font-mono font-semibold text-white">{s.pts}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-2 text-[11px] text-white/45">Top five and bottom five.</p>
                </Panel>

                <Panel title="Scoring leaders" aside="Last simulated season">
                  <ol className="flex flex-col text-[12.5px]">
                    {result.scorers.map((p, i) => (
                      <li key={p.id} className="flex items-center gap-2 border-t border-white/[0.05] py-1 first:border-0">
                        <span className="w-5 font-mono text-white/50">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-white/85">{p.n}</span>
                        <span className="font-mono text-[11.5px] text-white/50">{p.t}</span>
                        <span className="w-20 text-right font-mono text-white/60">{p.g}-{p.a}</span>
                        <span className="w-9 text-right font-mono font-semibold text-white">{p.g + p.a}</span>
                      </li>
                    ))}
                  </ol>
                </Panel>
              </div>

              <Panel title="Goalies, 25+ games" aside="Best three and worst three">
                <ol className="flex flex-col text-[12.5px]">
                  {[...result.goalies.slice(0, 3), ...result.goalies.slice(-3)].map((p, i) => (
                    <li key={`${p.id}-${i}`} className={`flex items-center gap-2 border-t border-white/[0.05] py-1 first:border-0 ${i === 3 ? 'mt-2' : ''}`}>
                      <span className="min-w-0 flex-1 truncate text-white/85">{p.n}</span>
                      <span className="font-mono text-[11.5px] text-white/50">{p.t} · {p.gp} GP</span>
                      <span className="w-14 text-right font-mono text-white/60">{p.gaa.toFixed(2)}</span>
                      <span className="w-12 text-right font-mono font-semibold text-white">{p.sv.toFixed(3).replace(/^0/, '')}</span>
                    </li>
                  ))}
                </ol>
              </Panel>
            </>
          )}

          {history.length > 1 && (
            <Panel title="Recent runs" aside="Newest first">
              <div className="-mx-2 overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.08em] text-white/50">
                      <th className="px-2 pb-2 font-semibold">Changed</th>
                      <th className="px-2 pb-2 text-right font-semibold">G/GP</th>
                      <th className="px-2 pb-2 text-right font-semibold">SV%</th>
                      <th className="px-2 pb-2 text-right font-semibold">PP%</th>
                      <th className="px-2 pb-2 text-right font-semibold">Best/worst</th>
                      <th className="px-2 pb-2 text-right font-semibold">Top pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => {
                      const diff = Object.keys(DEFAULTS).filter((k) => Math.abs(h.tuning[k] - DEFAULTS[k]) > 1e-9);
                      return (
                        <tr key={h.id} className="border-t border-white/[0.05]">
                          <td className="max-w-[16rem] truncate px-2 py-1.5 text-white/70" title={diff.map((k) => `${k} ${h.tuning[k]}`).join(', ')}>
                            {diff.length ? diff.map((k) => `${k} ${h.tuning[k]}`).join(', ') : 'Defaults'}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-white">{h.values.goals.toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-white">{h.values.svp.toFixed(3).replace(/^0/, '')}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-white">{h.values.pp.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-white">{h.values.best.toFixed(0)}/{h.values.worst.toFixed(0)}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-white">{h.values.topPts.toFixed(0)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
