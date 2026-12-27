# Burst thresholds vs peak speed: which indicates offence better?

**Sampled:** 2026-09-14
**Sample:** 1,823 player-seasons (1,209 forwards, 614 defence) across 2023-24, 2024-25, 2025-26, plus 991 year-over-year pairs
**Published in-app at:** `/advanced-stats/research/burst-thresholds`

---

## Read this first: what the NHL actually publishes

Verified directly against the Edge API, not assumed:

| Metric | Status |
|---|---|
| **20+ mph bursts** | ✅ Published for every player — the only league-wide burst count |
| 18–20 / 20–22 / 22+ tiers | ⚠️ Only inside `skater-speed-top-10`, **hard-capped at 10 rows** |
| 23+ / 24+ mph counts | ❌ Not exposed at player, team or leaderboard level |
| % of shifts containing a burst | ❌ No shift-level data published |
| Distance skated at high speed | ❌ Only total distance |

The tier fields (`bursts18To20`, `bursts20To22`, `burstsOver22`) are real, but the
report containing them returns exactly ten players — chosen *because* they have
the highest peak speeds. Correlating production against that is n=10 with severe
range restriction. `?limit=100`, a `top-50` path, and `forwards`/`defensemen`
scopes all still return ten.

**Consequence:** thresholds above 20 mph are tested here as a binary
"did this player ever reach X mph" using season peak speed. Frequency is tested
with the one burst count published for everyone.

Anyone publishing a league-wide comparison of 18+/22+/24+ burst counts is not
using per-player Edge data, because it is not available at that level.

## 1. Frequency vs peak speed

Correlation with each offensive metric (all 1,823 player-seasons):

| Target | Peak speed | Bursts/game | Bursts/60 |
|---|---|---|---|
| Points/60 | 0.258 | **0.430** | 0.265 |
| Goals/60 | 0.267 | **0.431** | 0.343 |
| xG-lite/60 | 0.290 | **0.472** | 0.450 |
| High-danger shots/60 | 0.239 | 0.408 | **0.429** |

Frequency wins on every target.

## 2. The strongest test — forecasting next season

| Metric | Predicts next pts/60 | Repeats year to year |
|---|---|---|
| **Bursts per game** | **0.413** | **0.917** |
| Bursts per 60 | 0.281 | 0.917 |
| Peak speed | 0.238 | 0.649 |
| Distance per 60 | 0.441 | 0.942 |

Bursts per game forecast next-season scoring **nearly twice as well** as peak
speed, and repeat far more reliably. Peak speed is one recorded moment all
season — inherently noisy.

## 3. But most of it is position

Points/60 by burst-rate decile, with the share of forwards in each:

| Decile | Bursts/60 | Points/60 | % forwards |
|---|---|---|---|
| D1 | 0.0–1.0 | 1.07 | **16%** |
| D2 | 1.0–1.5 | 1.22 | 22% |
| D3 | 1.5–2.1 | 1.38 | 32% |
| D4 | 2.1–2.8 | 1.54 | 50% |
| D5 | 2.8–3.6 | 1.74 | 71% |
| D6 | 3.6–4.5 | 1.91 | 88% |
| D7 | 4.5–5.6 | 1.86 | 90% |
| D8 | 5.6–7.2 | 1.91 | 97% |
| D9 | 7.2–9.3 | 1.86 | 98% |
| D10 | 9.3–22.9 | 1.80 | **100%** |

Burst rate does not primarily measure explosiveness — it measures whether a
player is a forward. Production also plateaus after D6 and drifts down, because
the highest burst rates belong to energy and checking forwards.

## 4. Within position

| | Peak → pts/60 | Bursts/game → pts/60 | Bursts/60 → pts/60 | Bursts/60 → xG/60 |
|---|---|---|---|---|
| Forwards (n=1,209) | 0.095 | 0.227 | **−0.068** | −0.009 |
| Defence (n=614) | 0.291 | 0.443 | 0.322 | **0.465** |

For forwards, burst rate per 60 is *negative* — once ice time is removed, the
forwards bursting most are chasing the puck, not driving play. For defencemen the
signal is genuine and is the strongest skating relationship found across all the
studies in this folder.

Under controls for ice time and power-play usage, skating adds:

| Group | Controls only R² | + skating | Adds |
|---|---|---|---|
| Pooled | 0.423 | 0.499 | +0.077 |
| Forwards | 0.634 | 0.642 | **+0.008** |
| Defence | 0.565 | 0.581 | +0.017 |

## 5. Threshold analysis

| Threshold | Reached | Pts/60 reached | Pts/60 not | Pooled gap | d | Gap within forwards |
|---|---|---|---|---|---|---|
| 21+ mph | 1,761/1,823 | 1.65 | 1.02 | +0.63 | 0.78 | +0.20 |
| 22+ mph | 1,225/1,823 | 1.74 | 1.41 | +0.33 | 0.41 | **+0.08** |
| 23+ mph | 312/1,823 | 1.91 | 1.57 | +0.35 | 0.43 | +0.19 |
| 24+ mph | 22/1,823 | 2.45 | 1.62 | +0.83 | 1.03 | +0.67 |

Pooled, thresholds look meaningful. Within forwards they mostly collapse —
reaching 22+ mph is worth +0.08 points/60. The 24+ group is 22 player-seasons
league-wide across three years, so that effect size is not reliable.

## 6. Limitations

- **Thresholds are "ever reached", not counts.** Without league-wide tier data,
  22+/23+/24+ can only be tested as a binary from season peak speed. A player who
  hit 23 mph once is scored the same as one who does it weekly.
- **Position dominates.** Nearly every pooled result here is substantially a
  forward/defence contrast. Always read the split table.
- **Bursts per game rewards ice time**; bursts per 60 removes it. They disagree
  for forwards (+0.227 vs −0.068), and that disagreement is informative rather
  than a contradiction.
- **Observational.** Nothing here shows that training burst frequency would raise
  production; deployment and role explain much of it.
- Three seasons only.

## 7. Conclusion

**Frequency beats peak speed** — on every target, and most convincingly as a
forecast. It also repeats far more reliably, which is what makes an indicator
usable.

**But attribute it carefully.** Most of the pooled advantage is position. Within
forwards the effect is nil or slightly negative; within defencemen it is real and
meaningful (0.465 with expected goals).

## Files

| Path | What |
|---|---|
| `data/burst-rows.json` | 1,823 player-seasons with speed, burst and production metrics. |
| `scripts/analyze.cjs` | Reproduces every number above. Reads season files from `../../speed-vs-offense/data/`. |
| `scripts/stats.cjs` | Correlation, significance, OLS. |

Run: `cd scripts && node analyze.cjs`
