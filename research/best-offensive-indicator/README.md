# What is the best indicator of offensive success?

**Sampled:** 2026-09-14
**Sample:** 991 year-over-year player pairs (665 forwards, 326 defencemen)
**Transitions:** 2023-24 → 2024-25, 2024-25 → 2025-26
**Published in-app at:** `/advanced-stats/research/best-offensive-indicator`

---

## Why the question is framed this way

Asking which metric correlates with *this* season's points is nearly circular —
shots lead to goals lead to points. The useful question is predictive: which
metric measured in season N best forecasts production in season N+1? Every
result here uses that design, on players who qualified in both seasons, with all
counting stats rate-adjusted per 60 minutes.

## Headline

| | |
|---|---|
| **Best raw forecast** | Past points/60 (r = 0.845) |
| **Best indicator** | xG-lite/60 — r = 0.695 predictive, **0.927 repeatable** |
| **Least trustworthy** | Shooting % — repeats at only r = 0.647 |

## 1. Predicting next season's points/60

| Metric | Predicts next pts/60 | Repeatability | Same-season | Luck gap |
|---|---|---|---|---|
| Points/60 | **0.845** | 0.845 | 1.000 | +0.155 |
| Goals/60 | 0.746 | 0.798 | 0.859 | +0.113 |
| Assists/60 | 0.740 | 0.754 | 0.896 | +0.156 |
| Shots/60 | 0.702 | 0.887 | 0.751 | +0.049 |
| **xG-lite/60** | **0.695** | **0.927** | 0.736 | **+0.041** |
| Shot attempts/60 | 0.663 | 0.891 | 0.711 | +0.048 |
| PP point share | 0.608 | 0.761 | 0.644 | +0.036 |
| High-danger goals/60 | 0.597 | 0.751 | 0.696 | +0.098 |
| Shooting % | 0.587 | **0.647** | 0.704 | +0.117 |
| High-danger shots/60 | 0.564 | 0.904 | 0.607 | +0.043 |
| Offensive zone time % | 0.500 | 0.746 | 0.551 | +0.051 |
| Distance/60 | 0.441 | **0.942** | 0.431 | −0.009 |
| 20+ mph bursts/60 | 0.281 | 0.917 | 0.274 | −0.006 |
| Top skating speed | 0.238 | 0.649 | 0.233 | −0.005 |
| Ice time per game | 0.149 | 0.893 | 0.185 | +0.036 |

"Luck gap" = same-season correlation minus predictive correlation. A large gap
means the metric describes the season that just happened better than it forecasts
the next — i.e. it contains noise.

**Outcome stats carry the big gaps** (assists +0.156, points +0.155, shooting %
+0.117). **Process stats barely move** (distance −0.009, bursts −0.006, xG +0.041).

**Ice time is a poor standalone predictor** (r = 0.149). How much a coach played
someone last year says little about their per-minute production next year.

## 2. Does expected goals beat actual goals?

Predicting next season's **goals/60**:

| Metric | r |
|---|---|
| **xG-lite/60** | **0.803** |
| Goals/60 | 0.798 |
| Shots/60 | 0.747 |
| High-danger shots/60 | 0.701 |
| Shooting % | 0.636 |

Narrowly yes — replicating the best-known finding in hockey analytics on this
site's own data. The margin is small, so the fair claim is "as good as goals and
far more stable," not a decisive win. Note this xG is a three-bucket
approximation from Edge danger zones, not a full shot-quality model; a proper one
would likely widen the gap.

## 3. Combining metrics

Predicting next-season points/60:

| Model | R² |
|---|---|
| Points/60 alone | 0.714 |
| + xG-lite/60 | 0.726 |
| + ice time/game | 0.731 |
| Full 8-predictor model | 0.746 |

Gains from adding metrics are real but modest. Nothing here transforms the
forecast — worth knowing before building a product feature that implies otherwise.

**Caution on the full model:** shots/60 (β = −0.172) and high-danger shots/60
(β = −0.388) take negative coefficients. That is collinearity — xG is constructed
from those same shots — not evidence that shooting less helps. Read the
single-metric columns, not those betas.

## 4. By position

Top predictors of next-season points/60:

- **Forwards (n=665):** Points/60 0.78 · Assists/60 0.71 · Ice time 0.68 · PP share 0.62 · Goals/60 0.62
- **Defence (n=326):** Points/60 0.78 · Assists/60 0.75 · PP share 0.68 · xG-lite/60 0.64 · Shot attempts/60 0.59

Power-play usage matters more for defencemen, consistent with the
[playoff-vs-nonplayoff](../playoff-vs-nonplayoff/) and
[speed-vs-offense](../speed-vs-offense/) findings that deployment drives a large
share of defenceman offence.

## 5. Limitations

- **Survivorship bias.** Only players qualified in both seasons are included.
  Anyone who lost their roster spot — often after a poor season — drops out,
  which likely inflates every repeatability figure here.
- **Persistence isn't purely skill.** Points predicting points partly reflects
  role continuity: same linemates, same power-play unit, same deployment.
- **Two transitions only**, so this is a short window rather than a long-run law.
- **xG-lite is an approximation** — three danger buckets, excluding the
  bad-angle shots Edge doesn't grade. See `src/lib/edgeStats.js`.
- Observational throughout; none of this establishes causation.

## 6. Conclusion

- **One number:** past points/60. It forecasts better than anything else tested.
- **One indicator:** xG-lite/60. Nearly as predictive, much more repeatable, and
  it edges out goals at predicting future goals — which makes it the right tool
  for spotting players whose results are about to move in either direction.
- **Distrust:** shooting percentage. Least repeatable metric in the study and the
  most common false breakout signal.

## Files

| Path | What |
|---|---|
| `data/indicator-pairs.json` | The 991 year-over-year pairs with every metric. |
| `scripts/analyze.cjs` | Reproduces every number above. Reads season files from `../../speed-vs-offense/data/`. |
| `scripts/stats.cjs` | Correlation, significance, OLS. |

Run: `cd scripts && node analyze.cjs`
