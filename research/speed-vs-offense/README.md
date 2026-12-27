# Does skating speed drive offensive production?

**Sampled:** 2026-09-14 · **Seasons:** 2023-24, 2024-25, 2025-26
**Sample:** 1,823 player-seasons (a census of every skater with ≥40 GP and ≥200 TOI minutes)
**Primary season:** 2025-26, n = 612 (409 forwards, 203 defencemen)

---

## Headline answer

**Pooled, yes — weakly. Within position, almost entirely no for forwards, and
genuinely yes for defencemen.** Once you control for ice time, shooting
percentage, power-play usage and position, skating metrics add **0.5% of
explanatory power** to points/60, and top speed adds **nothing at all**.

The widely-cited public claim that skating drives offence (R² ≈ 0.7–0.76) is
computed on raw season totals with no rate adjustment. That is largely a
volume artifact.

---

## 1. Rate-adjusted correlations (primary season, n = 612)

Correlation of each skating metric with each offensive metric, everything per 60 minutes:

| Offensive metric | Top speed | 20+ bursts/60 | Distance/60 |
|---|---|---|---|
| Goals/60 | 0.284 | 0.344 | **0.483** |
| Assists/60 | 0.189 | 0.140 | 0.232 |
| Points/60 | 0.260 | 0.261 | **0.388** |
| Shots/60 | 0.314 | 0.374 | **0.495** |
| Shot attempts/60 | 0.265 | 0.267 | 0.347 |
| High-danger shots/60 | 0.254 | 0.433 | **0.628** |
| High-danger goals/60 | 0.239 | 0.340 | **0.522** |
| xG-lite/60 | 0.305 | 0.449 | **0.641** |

All p < 0.001. **Distance skated per 60 beats top speed on every single metric** —
but see §3 before trusting that.

## 2. Linearity and diminishing returns

**Top speed — roughly linear, with a floor effect.** Deciles of points/60:

```
D1  20.4-21.4 mph   1.19      D6   22.4-22.5   1.79
D2  21.4-21.7       1.51      D7   22.5-22.7   1.66
D3  21.7-22.0       1.54      D8   22.8-23.0   1.73
D4  22.0-22.2       1.55      D9   23.0-23.3   1.89
D5  22.2-22.4       1.66      D10  23.4-24.9   2.04
```

Adding a quadratic term does not improve fit (R² 0.0677 → 0.0680, p = 0.666), so
there is no statistically detectable curvature. The visible pattern is a **floor**:
the slowest decile is clearly worse, then it is roughly flat-to-slowly-rising.

**Burst rate — inverted-U.** Points/60 rises to a peak around the 6th decile
(1.97) and then *declines* to 1.77 in the highest-burst decile. Players who burst
most often per 60 are disproportionately energy/checking forwards. This is a real
diminishing-and-reversing return.

## 3. Forwards vs defencemen — a Simpson's paradox

This is the most important finding, and it **replicates in all three seasons**.

Correlation with points/60:

| Season | Group | n | Top speed | 20+ bursts/60 | Distance/60 |
|---|---|---|---|---|---|
| 2025-26 | Forwards | 409 | 0.109* | −0.062 | **−0.146*** |
| 2025-26 | Defence | 203 | 0.264* | 0.323* | 0.240* |
| 2024-25 | Forwards | 395 | 0.019 | −0.121* | **−0.129*** |
| 2024-25 | Defence | 205 | 0.325* | 0.331* | 0.286* |
| 2023-24 | Forwards | 405 | 0.157* | −0.024 | **−0.140*** |
| 2023-24 | Defence | 206 | 0.287* | 0.311* | 0.268* |

`*` = p < 0.05

**The pooled correlation is substantially an artifact of position mix.** Forwards
both skate more per 60 (9.61 vs 8.48 distance units) and score more (1.95 vs 1.04
points/60), so pooling the groups manufactures a positive relationship. Split them
and:

- **Forwards:** distance/60 is *negatively* associated with scoring in all three
  seasons. Skating more, among forwards, indicates checking/energy deployment.
- **Defencemen:** every skating metric is positively and significantly associated
  with offence, every season. This is where the real signal lives.

Within defence, skating relates most strongly to chance generation:
20+ bursts/60 vs xG-lite/60 = **0.478**, vs high-danger shots/60 = **0.437**.

## 4. Does it survive controls? (multiple regression on points/60)

Standardized betas, so magnitudes are comparable:

| Predictor | Pooled | Forwards | Defence |
|---|---|---|---|
| Top speed | −0.003 | 0.006 | −0.051 |
| 20+ bursts/60 | **0.083*** | **0.090*** | **0.175*** |
| Distance/60 | 0.033 | 0.031 | 0.015 |
| TOI/game | **0.370*** | **0.441*** | **0.221*** |
| Age | 0.007 | −0.008 | 0.090* |
| Shooting % | **0.382*** | **0.330*** | **0.336*** |
| PP point share | **0.294*** | **0.291*** | **0.472*** |
| Is forward | **0.350*** | — | — |
| **Model R²** | **0.777** | 0.730 | 0.678 |
| Controls only (no skating) | 0.772 | 0.720 | 0.659 |
| **Skating adds** | **+0.005** | +0.010 | +0.018 |

**Top speed adds 0.0000 to R² once the other variables are known.** Burst rate is
the only skating variable that stays significant, and it is roughly a quarter the
weight of shooting percentage, ice time or power-play usage.

For high-danger shots/60 specifically, skating adds +0.005 and distance/60 flips
**negative** (β = −0.136, p < 0.001) once position is controlled — confirming the
raw 0.628 correlation in §1 was mostly position.

## 5. Reconciling with published claims

[Apex Hockey's NHL EDGE analysis](https://apexhockey.com/nhl-edge/) reports R² of
**0.758** (total shots), **0.693** (high-danger shots), **0.706** (goals) against
18+ mph burst counts, on 2023-24 data covering "over 99% of NHL players."
Confirmed by reading their methodology: **raw season totals, no rate adjustment,
and no control for ice time or games played.**

I tried to reproduce it and **could not**:

| Population (raw totals, bursts vs shots) | n | r | R² |
|---|---|---|---|
| This study's census (GP ≥ 40) | 612 | 0.490 | 0.240 |
| Low-GP players only (5–25 games) | 70 | 0.558 | 0.312 |
| Combined (≈ "99% of NHL players") | 682 | 0.560 | **0.314** |

Including low-games players **does** inflate it (0.240 → 0.314), confirming the
mechanism — both variables are counting stats driven by games played (GP vs shots
r = 0.667 in the combined set). But it gets nowhere near 0.758. Remaining
candidate explanations, **untested and offered as hypotheses**: they used 18+ mph
bursts (player-level Edge only publishes 20+, so I could not test this), a
different season, or regression on binned/aggregated group means rather than
individual players — binning inflates R² dramatically.

**What is not in dispute:** their correlation is computed on unadjusted totals. A
player who plays twice as much accumulates roughly twice the bursts and twice the
shots without being any faster.

## 6. Correlation vs causation

Everything here is observational. Even the defencemen result does not show that
*training* speed would produce offence. At least three non-causal explanations fit
the same data:

1. **Deployment.** Coaches give offensive-zone starts and power-play time to
   players they already consider dynamic. PP share is the strongest single
   predictor for defencemen (β = 0.472) — role assignment, not physiology.
2. **Selection.** A slow forward only holds an NHL job if he is exceptional
   elsewhere (Kucherov, Pastrnak, Malkin below). That truncation suppresses the
   observed correlation among forwards and is a property of who gets employed.
3. **Reverse/common cause.** Players carrying the puck in transition record more
   high-speed bursts *because* they are driving offence. The burst is a
   consequence of the role as much as a cause of the result.

## 7. Players who illustrate it — and who don't

**On-model (fast and productive):** Nathan MacKinnon (24.8 mph, 4.28 P/60),
Connor McDavid (24.6, 4.39), Martin Nečas (23.9, 3.58), William Nylander
(23.5, 3.76).

**Fast, unproductive:** Beck Malenstyn (24.9 mph — the 2nd-fastest skater in the
league — 0.92 P/60), Brandon Tanev (23.0, 0.34), Joseph Veleno (23.2, 0.41),
Brandon Duhaime (23.3, 0.59). Elite speed in a checking role produces nothing.

**Slow, highly productive:** Nikita Kucherov (22.4 mph, **5.05 P/60** — the
league's top scorer is mid-pack in speed), David Pastrnak (21.5 — bottom decile —
3.77), Evgeni Malkin (21.5, 3.71), Macklin Celebrini (22.3, 3.95), Mark Stone
(22.4, 3.80).

Kucherov and Pastrnak alone make the case: the two are near the bottom of the
league in top speed and near the top in production.

## 8. Method

1. **Pool:** every skater with GP ≥ 40, per season, from
   `api.nhle.com/stats/rest/en/skater/summary` (+ `/realtime` for shot attempts).
   Census, not a sample — no sampling error.
2. **Skating:** `api-web.nhle.com/v1/edge/skater-detail/{id}/{season}/2`.
3. **Rate adjustment:** every counting stat converted to per-60 using
   `timeOnIcePerGame × GP`. Players under 200 total minutes excluded.
4. **xG-lite:** shots in each Edge danger zone × the league shooting % for that
   zone. Ungraded (bad-angle) shots excluded — Edge publishes no baseline for them.
5. **Stats:** Pearson + Spearman, Fisher-z 95% CIs, two-tailed p via the
   t-distribution, partial correlations, and OLS multiple regression with
   standardized predictors (own implementation in `scripts/stats.cjs`).

Reproduce offline: `cd scripts && node analyze.cjs`
Re-harvest from the API: `node harvest.cjs 20252026` then `node merge-realtime.cjs 20252026`.

## 9. Limitations

- **Range restriction.** Every NHL regular is an elite skater (21.0–24.9 mph,
  sd 0.66). This compresses correlations; the effect across a wider population
  would be larger. This is the biggest single caveat.
- **No 22+ mph bursts at player level.** Edge publishes `burstsOver22` for *teams*
  only; player payloads carry just `speedMax` and `burstsOver20`. Verified directly.
- **No average skating speed.** Edge exposes max speed, not mean speed, so
  "average skating speed" could not be tested — distance/60 is the closest proxy.
- **No real xG, zone entries, or rush chances.** None are in the public NHL API.
  Requested metrics that could NOT be analysed: expected goals (proper models),
  rush attempts, offensive-zone entries. The xG-lite here is a 3-bucket
  approximation, not a shot-quality model.
- **Season aggregates only** — no per-game or per-shot data, so no within-season
  time series.
- **Observational.** See §6.

## 10. Conclusion for product use

Skating speed is **not** a useful standalone predictor of forward offence and
should not be presented as one. It is genuinely informative for **defencemen**,
where burst rate relates meaningfully to chance generation (r ≈ 0.44–0.48 with
high-danger shots and xG).

The most defensible product framing is **contextual, not predictive**: show where
a player ranks in speed alongside their production, and let the mismatch be the
story (Kucherov: 40th percentile speed, elite production). A feature that implies
"faster ⇒ more offence" would be misleading for two-thirds of the league.

## Files

| Path | What |
|---|---|
| `data/season-*.json` | Joined per-player rows, one file per season (1,823 rows total). |
| `data/edge-*.json` | Raw Edge harvest per season (the expensive ~1,800 API calls). |
| `scripts/analyze.cjs` | Reproduces every number above, offline. |
| `scripts/harvest.cjs` | Throttled multi-season harvester. |
| `scripts/merge-realtime.cjs` | Adds shot attempts (the `realtime` report). |
| `scripts/stats.cjs` | Correlation, significance, OLS regression. |

## Sources

- [Apex Hockey — NHL EDGE Data Reveals the Link Between Skating Speed and Offensive Success](https://apexhockey.com/nhl-edge/)
- [Puck Over The Glass — NHL EDGE: Skating Speed, Part 1](https://puckovertheglass.substack.com/p/nhl-edge-skating-speed-part-1) (rate-adjusts to per-60; offence instalment not published at time of writing)
- [Journal of Strength & Conditioning Research — Comparisons of NHL Edge Data for Playoff vs non-playoff teams](https://www.ovid.com/jnls/nsca-jscr/abstract/10.1519/jsc.0000000000005543~comparisons-of-national-hockey-league-edge-data-for-playoff)
- [NHL.com — NHL EDGE launches website for puck and player tracking data](https://www.nhl.com/news/nhl-edge-launches-website-for-puck-and-player-tracking-data)
