# What do playoff teams have in common?

**Sampled:** 2026-09-14 · **Seasons:** 2023-24, 2024-25, 2025-26
**Sample:** 95 team-seasons — 48 playoff, 47 non-playoff
**Playoff membership:** taken from the official `playoff-bracket/{year}` endpoint (16 teams/season), not re-derived from tiebreak rules.

---

## Headline

Playoff teams out-score, out-chance and out-possess non-playoff teams — and they
**do burst at high speed noticeably more often**. But once you account for goals
scored, the skating advantage **disappears entirely**. Speed is a marker of good
teams, not an independent ingredient. Territory (zone time) and high-danger shot
generation are the tracking metrics that retain independent signal.

Average standings points: **playoff 102.6 vs non-playoff 79.5.**

## 1. What separates them (ranked by effect size)

All values normalized per 82 games. Cohen's *d* — 0.8+ is a large effect.

| Metric | Playoff | Non-playoff | d | p |
|---|---|---|---|---|
| Goals | 268 | 233 | **1.67** | <0.001 ** |
| High-danger goals | 135 | 116 | **1.27** | <0.001 ** |
| High-danger shots | 671 | 608 | **1.05** | <0.001 ** |
| Shooting % | 11.09% | 10.17% | **1.00** | <0.001 ** |
| Defensive zone time % | 40.32% | 41.81% | **−0.95** | <0.001 ** |
| O-zone time % (even strength) | 41.43% | 40.07% | **0.91** | <0.001 ** |
| Offensive zone time % | 41.74% | 40.44% | **0.91** | <0.001 ** |
| **22+ mph bursts** | **97.2** | **65.5** | **0.80** | <0.001 ** |
| 20+ mph bursts | 1,831 | 1,626 | 0.70 | <0.001 ** |
| Shots on goal | 2,423 | 2,301 | 0.68 | <0.001 ** |
| Top skating speed | 23.83 mph | 23.58 mph | 0.60 | 0.003 * |
| High-danger shooting % | 20.07% | 19.17% | 0.55 | 0.007 * |
| Neutral zone time % | 17.94% | 17.75% | 0.48 | 0.019 * |
| Long-range shots | 518 | 494 | 0.39 | 0.055 |
| 90+ mph shot attempts | 70.2 | 58.3 | 0.37 | 0.073 |
| Mid-danger shots | 678 | 657 | 0.36 | 0.076 |
| Top shot speed | 99.73 mph | 100.22 mph | −0.24 | 0.247 |
| **Distance skated** | **3,726** | **3,726** | **0.01** | **0.969** |

`**` survives Bonferroni correction for 18 tests (p < 0.0028) · `*` nominally significant

**Two null results worth as much as the positives:**

- **Distance skated is identical** (d = 0.01, p = 0.97). Playoff teams do not skate
  farther. *How* they skate differs; how much does not.
- **Top shot speed is marginally higher for non-playoff teams** (d = −0.24, n.s.).
  Shooting hard is not a winning trait.

## 2. Single-metric classification accuracy

Best possible threshold on one metric, across all 95 team-seasons:

| Metric | Accuracy | Threshold |
|---|---|---|
| Goals | 82.1% | 254 |
| High-danger goals | 76.8% | 131 |
| High-danger shots | 72.6% | 668 |
| Defensive zone time % | 72.6% | 40.93% |
| Offensive zone time % | 72.6% | 40.59% |
| Shooting % | 69.5% | 10.75% |
| 22+ mph bursts | 69.5% | 69 |

Zone time alone classifies playoff teams at ~73% — as accurately as high-danger
shot volume, and without looking at a single goal.

## 3. Does any of it survive controlling for goals scored?

Goals are close to definitional for making the playoffs, so the real question is
what adds information *beyond* them.

| Metric | r with points | Partial r (controlling goals) |
|---|---|---|
| Offensive zone time % | 0.529 | **0.256** |
| Defensive zone time % | −0.540 | **−0.261** |
| Distance skated | 0.102 | **0.262** ↑ |
| Shots on goal | 0.464 | 0.115 |
| High-danger shots | 0.566 | 0.103 |
| Top skating speed | 0.286 | 0.095 |
| **22+ mph bursts** | **0.293** | **−0.064** |
| **20+ mph bursts** | **0.292** | **−0.076** |

**The burst advantage evaporates.** Teams that burst more score more; among teams
that score the same, bursting more is worth nothing (and trends slightly negative).

**Distance behaves oppositely** — a suppression effect. Raw correlation with points
is near zero (0.102), but among teams scoring the same it rises to 0.262. Holding
scoring constant, the teams that skate more do somewhat better, which is plausibly
work-rate showing up once finishing talent is held fixed.

Regression on tracking metrics alone (no goals, no shooting %): **R² = 0.426**, and
only high-danger shots is individually significant (β = 0.356, p < 0.001). Zone
time, bursts, top speed and distance all fail once entered together — they overlap
heavily with each other.

## 4. Relationship to the player-level study

This mirrors [speed-vs-offense](../speed-vs-offense/) almost exactly. At both team
and player level, speed metrics look meaningful in raw comparisons and then largely
evaporate under controls. The consistent survivors are **positioning and chance
quality**, not pace.

## 5. Replication of prior work

The [JSCR study on NHL Edge playoff vs non-playoff teams](https://www.ovid.com/jnls/nsca-jscr/abstract/10.1519/jsc.0000000000005543~comparisons-of-national-hockey-league-edge-data-for-playoff)
reports playoff teams having greater 22+ mph bursts, greater 20–22 mph bursts,
greater offensive zone time, and more goals, shots on goal, shooting %, high-danger
shots and high-danger goals.

**Every one of those replicates here**, independently, on a different three-season
window. The addition this study makes is the controlled analysis in §3 — the burst
difference is real but not independently informative.

## 6. Limitations

- **95 of 96 team-seasons.** Utah is missing for 2023-24: the franchise was Arizona
  that season and the Utah team id has no Edge record for it.
- **Correlational, and partly definitional.** Goals → wins → playoffs is close to
  circular. Only the tracking metrics (zone time, bursts, distance) are genuinely
  descriptive findings.
- **Team aggregates hide composition.** A team's "22+ mph bursts" is the sum of its
  roster; it says nothing about whether speed is concentrated in one line.
- **Multiple comparisons.** 18 metrics tested; the table marks which survive
  Bonferroni correction. Everything at d ≥ 0.70 does.
- **No strength-state split** beyond the even-strength zone-time field, so
  special-teams effects are baked into most metrics.
- **Regular season only** (gameTypeId=2). Says nothing about playoff series success.

## 7. Conclusion

If you want a one-line description of a playoff team from tracking data alone:
**they spend more time in the offensive zone, less in their own end, and convert
more high-danger chances.** They also skate faster in bursts — but that is a
symptom of being good, not a cause, and they do not skate any farther.

## Files

| Path | What |
|---|---|
| `data/team-seasons.json` | 95 team-seasons, joined and normalized per 82 games. |
| `data/edge-team-raw.json` | Raw Edge team payloads keyed `{season}:{teamId}`. |
| `scripts/harvest-and-analyze.cjs` | Harvests (cached) and prints every number above. |
| `scripts/stats.cjs` | Correlation, Welch t-test, Cohen's d, OLS. |

Run: `cd scripts && node harvest-and-analyze.cjs` (uses the cache; no API calls needed).
