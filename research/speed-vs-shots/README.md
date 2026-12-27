# Does skating speed predict how much a player shoots?

**Sampled:** 2026-09-14, from the 2025-26 season
**Sample:** 150 skaters with ≥40 games played
**Published in-app at:** `/advanced-stats/insights`

---

## Answer

**A real but weak positive correlation.** Top skating speed explains about 3% of the
variation in shot volume. It is statistically significant and practically minor.

| Relationship | r | r² | p |
|---|---|---|---|
| Top speed vs shots (raw) | 0.207 | 4.3% | 0.011 |
| Top speed vs shots per game | 0.183 | 3.3% | 0.025 |
| Same, controlling for ice time (partial) | 0.210 | — | — |

## The more useful finding

Top speed is the **weakest** of the tracking metrics tested. Rate-adjusted
correlations with shots per game:

| Metric | r |
|---|---|
| Distance skated per game | **0.582** |
| Offensive zone time % | **0.535** |
| 20+ mph bursts per game | 0.410 |
| Top *shot* speed | 0.227 |
| Top *skating* speed | 0.183 |

How much a player skates, and where they spend their time, predict shot volume about
three times better than how fast they can go.

**Why top speed underperforms:** it is an extreme-value statistic — the single fastest
burst of an entire season. Burst *frequency* correlates more than twice as well. One
24 mph breakaway in October says little about how a player generates chances.

## It's a threshold, not a gradient

Players grouped into equal fifths by top speed:

| Band | Speed (mph) | n | Shots/game |
|---|---|---|---|
| Q1 | 21.0–21.9 | 30 | 1.56 |
| Q2 | 21.9–22.3 | 30 | 1.81 |
| Q3 | 22.3–22.6 | 30 | 1.89 |
| Q4 | 22.6–23.0 | 30 | 1.91 |
| Q5 | 23.0–24.6 | 30 | 1.95 |

Nearly the whole effect is the Q1→Q2 step (+16%). Across Q2–Q5 the spread is 0.14
shots/game — noise. Being genuinely slow for an NHL player suppresses shot volume;
beyond roughly 22 mph, more speed adds nothing.

## Method

1. **Pool:** 500 skaters with GP ≥ 40, from `api.nhle.com/stats/rest/en/skater/summary`
   (gives shots, games, position, points).
2. **Sample:** every 3rd player from that pool sorted by points → 150 skaters spanning
   stars through depth players. Sampling only the top of the leaderboard would restrict
   the range and deflate every correlation.
3. **Speed:** per-player Edge reports, `skatingSpeed.speedMax.imperial` from
   `api-web.nhle.com/v1/edge/skater-detail/{id}/now`.
4. **Stats:** Pearson and Spearman, two-tailed p via the t-distribution, Fisher-z 95%
   confidence intervals, partial correlations for confound control.

Reproduce from the committed data with:

```bash
cd research/speed-vs-shots/scripts
node 2-analyze.cjs            # recomputes every number below from data/
```

To re-harvest from the live API (only if restating the findings):

```bash
node 0-build-sample.cjs       # rebuilds the pool + sample
node 1-fetch-edge.cjs         # throttled Edge harvest -> data/edge-raw.json
node 2-analyze.cjs
```

Scripts use `.cjs` on purpose: `package.json` sets `"type": "module"`, so a plain
`.js` file here is parsed as an ES module and `require` is undefined.

## Robustness checks

- **No Simpson's paradox.** Forwards (r = 0.163, n = 110) and defence (r = 0.099,
  n = 40) show the same weak positive separately as pooled.
- **Not an ice-time artifact.** Speed vs ice time is r = −0.035; the partial
  correlation controlling for ice time rises slightly to 0.210.
- **Not a playing-time artifact.** Distance skated *as a season total* correlates with
  games played at r = 0.69. Converted to a per-game rate it got **stronger**
  (0.472 → 0.582), so the relationship is real, not a volume proxy. Any future
  comparison of an Edge season total against a per-game rate must be rate-adjusted
  first.

## Limitations

- **Range restriction.** Every NHL regular is an elite skater. The whole sample spans
  21.0–24.6 mph (sd 0.66). That compressed range mathematically suppresses the
  correlation — the true effect across a broader population of hockey players would
  likely be larger. This is the single biggest caveat.
- **Season aggregates only.** Edge exposes no per-game or per-shot events, so no
  time-series, streak, or shot-level analysis is possible from this source.
- **Top speed is one event.** See above; `burstsOver20` is the better "speed usage"
  measure and is included in the dataset.
- Observational data. Correlation here is not evidence that training top speed would
  raise a player's shot volume.

## Data traps found (relevant to any future Edge analysis)

1. **Rate limiting fails silently into bad statistics.** 140 requests at concurrency 6
   returned HTTP 429 (`Retry-After: 42`) partway through. Only 24 rows survived — and
   they were the *early* requests, i.e. the top of the sorted pool. That biased sample
   produced r = 0.064, a plausible-looking but wrong near-zero result. Always verify
   your row count and sample range before trusting a harvest.
2. **Edge danger buckets don't cover every shot.** `sogSummary`'s high/mid/long buckets
   map exactly onto `sogDetails` zones (high = Crease + Low Slot, mid = High Slot +
   L/R Circle, long = L/R Point + Center Point). Everything else — behind the net,
   corners, net-side, perimeter — is ungraded. Not used in this study, but it governs
   the goals-above-expected stat in `src/lib/edgeStats.js`.

## Files

| Path | What |
|---|---|
| `data/study.json` | Frozen result: 150 rows + all computed statistics. Source for the in-app page. |
| `data/edge-raw.json` | Raw Edge harvest keyed by player id (the fetch cache). |
| `data/skater-pool.json` | The 500-skater pool the sample was drawn from. |
| `scripts/0-build-sample.cjs` | Rebuilds the pool and draws the systematic sample. |
| `scripts/1-fetch-edge.cjs` | Throttled, cached Edge harvester. Use as the template for any new harvest. |
| `scripts/2-analyze.cjs` | Computes every statistic reported above. Runs offline from `data/`. |
| `../../src/lib/speedShotsStudy.js` | The same frozen data, as an app-importable module. |
