# How has the league changed across seasons?

## Answer

Modern scoring is **entirely an efficiency story**: goals per team-game
recovered from 2.57 to 3.08 while shots per game fell to a 25-year low, so 104%
of the recovery is shooting percentage. Players attempt more shots than ever and
land fewer of them — attempts up 5.5%, missed shots up 18.6%, blocked up 13.3%.
Separately and importantly, **a scorekeeping change in 2024-25 broke takeaways
and giveaways** (giveaways more than doubled league-wide, 11.3 sigma), so those
two stats cannot be compared across that season boundary. Scoring is
de-concentrating rather than concentrating, defencemen take a growing share of
offence, finishing is about 39% skill, and burst frequency is a more repeatable
description of a player than points are.

**Question:** How have the league, its playing styles and its players changed
across seasons — and which measured relationships have changed with them?

**Sample:** 1,226 team-seasons (1980-81 to 2025-26), 19,958 skater-seasons
(1995-96 onward, 20+ GP), 14,227 realtime skater-seasons (2005-06 onward), and
1,823 Edge player-seasons (2023-24 to 2025-26, 40+ GP).

---

## Headline findings

### 1. Modern scoring is entirely an efficiency story, not a volume one

Goals per team-game recovered from 2.57 (2003-04, the lowest since 1954) to
3.08 today. None of that came from shooting more:

| | shots/GP | shooting % | goals/GP |
|---|---|---|---|
| 1981-82 (peak) | 31.1 | 12.9% | 4.01 |
| 2003-04 (trough) | 28.1 | 9.2% | 2.57 |
| 2025-26 | 27.8 | 11.1% | 3.08 |

Decomposing `G/GP = shots/GP × Sh%` in logs, **104% of the recovery since
2003-04 is shooting percentage** — shot volume actually fell slightly and
worked against it. Measured from 2005-06 the effect is starker still: shots
fell from 30.0 to 27.8 while shooting % climbed 10.1% → 11.1%.

2025-26 has the **4th-lowest shot volume of the last 30 seasons**. The three
seasons below it (1997-98, 2000-01, 2001-02) scored 2.62-2.76 goals per game.
Today's league scores 3.08 on the same shot diet, at the **highest shooting
percentage since 1992-93**.

A league with under 28.5 shots per game and over 3.0 goals per game has
existed in exactly two seasons since 1980 — the last two.

### 2. The shots did not disappear. They stopped reaching the net.

The realtime report carries shot *attempts*, so the attempt can be followed all
the way through. Comparing the two intact data windows (see the data-gap
warning below), per 60 among qualified skaters:

| | attempts | on goal | missed | blocked | on-goal share |
|---|---|---|---|---|---|
| 2009-10..2016-17 | 11.08 | 6.02 | 2.32 | 2.74 | 54.3% |
| 2022-23..2025-26 | 11.69 | 5.84 | 2.75 | 3.11 | 49.9% |
| change | **+5.5%** | −3.1% | **+18.6%** | **+13.3%** | −4.4 pts |

Players attempt *more* shots than they used to and land fewer of them. Missed
shots per 60 rise across the whole 21-season series (r = 0.595, p = 0.0044);
fewer than half of all attempts now reach the goal.

So "shots on goal are down" is not a story about passivity. It is a story about
traffic, blocked lanes and shooting from worse angles — with the shots that do
arrive being far more dangerous than they used to be.

### 3. A scorekeeping change broke takeaways and giveaways in 2024-25

**This one has direct product consequences.**

League-wide giveaways **more than doubled** in one offseason — 18,945 in
2023-24 to 37,544 in 2024-25 — while takeaways fell 32%. A purpose-built
discontinuity detector (script 6) flags it at **11.3 sigma** against the
metric's own 21-season history of year-to-year movement.

Corroboration that it is definitional, not behavioural:

- Every position roughly doubled its giveaways (forwards +92 to +103%,
  defencemen +114%). Real behaviour change does not move all four position
  groups by the same factor at once.
- Forward takeaways fell 42-47% while defencemen **rose 6%**.
- The top 30 in takeaways went from **0 defencemen to 15**.
- The giveaway leaderboard flipped from forwards (Pastrnak 98, Kucherov 96) to
  defencemen (Weegar 159, Karlsson 140).

Verified against the live API, so it is not an artefact of this harvest. A
smaller, similar break shows up in giveaways in 2007-08 (−19.4%, 3.6 sigma).

**Consequence:** `/leaderboards` now has a season picker. Comparing takeaways
or giveaways across the 2024-25 boundary is meaningless, and nothing in the UI
says so. The same applies to any analyst answer that trends them.

The detector also flags the 2003-04 → 2005-06 jump in shots (+8.9%) and points
(+20.7%), which is the real post-lockout rule change — useful evidence that it
catches genuine events too, not only data errors. Note that forward shot rates
rose 9-14% while **defencemen did not move at all** (3.86 → 3.86).

### 4. Giveaways are a possession statistic, not a mistake statistic

Among forwards since 2015-16, giveaways per 60 correlate **positively** with
points per 60 (r = 0.364, p < 0.0001), and the relationship is cleanly monotone
across all six buckets — 1.40 points/60 in the fewest-giveaways bucket rising
to 2.23 in the most.

You cannot give away a puck you never had. Ranking "giveaway leaders" as a
negative therefore mostly ranks players by how often they carry the puck.
`src/lib/leaderboardStats.js` marks giveaways `higherIsBetter: false`, which is
right for sorting but invites exactly the wrong reading.

Hits (r = −0.469) and blocked shots (r = −0.391) are both *negatively*
correlated with scoring, for both positions — they mark players who don't have
the puck.

### 5. Scoring is spreading out, not concentrating

The common assumption is a widening superstar gap. Among qualified skaters the
Gini coefficient of points/60 has fallen steadily, from 0.321 (2000-01) to
0.292 (2025-26): r = −0.830, p < 0.0001 over 28 seasons.

The nuance matters: the **top 10%'s share of scoring is flat** (21.3% → 20.6%).
Stars have not declined — the floor has risen. Depth scoring is what changed.

### 6. Defencemen take a growing share of the offence

D share of all points rose from 22.8% (2000-01) to 25.0% (2025-26),
r = 0.653, p = 0.0002. Defence points/60 rose 0.81 → 0.99 (+22%) against
forwards' 1.77 → 1.86 (+5%).

### 7. What separates scorers has shifted from finishing toward volume and usage

Standardised regression of points/60 on shot rate, shooting % and ice time,
forwards only, refit per era:

| era | shots/60 | shooting % | TOI/gp | R² |
|---|---|---|---|---|
| 1995-2000 | 0.423 | 0.506 | 0.307 | 0.731 |
| 2005-2010 | 0.383 | 0.473 | 0.346 | 0.731 |
| 2015-2020 | 0.340 | 0.427 | 0.420 | 0.736 |
| 2020-2026 | **0.405** | **0.388** | 0.408 | 0.760 |

Shooting % was the dominant differentiator for 25 years and is now the weakest
of the three. In the current era **shot volume outweighs finishing for the
first time in the sample**, and ice time has risen throughout.

This sits in deliberate tension with finding 1, and both are true: the *league*
scores more because shots go in more often, while *individual players* are
separated less by finishing than they used to be. League-wide efficiency rose
for everyone; it is no longer what distinguishes you.

### 8. Finishing is roughly 39% skill

Goals above shot-location expected goals ("finishing edge") repeats year over
year at r = 0.397 (n = 1,028). About **39% of a season's edge carries into the
next**; the rest regresses.

Regression is strong and usable: finishing edge this season against the *change*
in goals/60 next season gives r = −0.480, p < 0.0001.

| finishing edge quintile | next-season change in goals/60 |
|---|---|
| lowest (−0.62 to −0.15) | **+0.150** |
| middle | −0.006 |
| highest (+0.18 to +1.09) | **−0.219** |

But real finishers exist. Of 417 players with all three seasons, **184 landed
on the same side of expected every year** against ~104 expected by chance.
Leon Draisaitl (+0.82 goals/60 above expected, every season), Nikita Kucherov
(+0.64) and Kirill Kaprizov (+0.61) head the list.

### 9. Repeatability ranking — which metrics describe a player

Year-over-year correlation in the same sample (n = 1,028, 40+ GP):

| metric | r |
|---|---|
| xG-lite/60 | **0.927** |
| **bursts over 20 mph /60** | **0.919** |
| shots/60 | 0.888 |
| distance/gp | 0.875 |
| points/60 | 0.846 |
| O-zone time % | 0.745 |
| top speed | 0.660 |
| shooting % | 0.652 |
| finishing edge/60 | 0.397 |

Burst frequency is the second-most-repeatable thing measured — **more stable
than points**. Peak speed, the stat that gets the attention, is among the
least. This independently confirms [burst-thresholds](../burst-thresholds/) on
a different sample and metric set.

### 10. Aging: the legs go before the hands, and top speed barely goes at all

From 984 within-player consecutive-season pairs, **era-adjusted** (each
player's change minus the league's change that same year — without this the
league-wide shot decline masquerades as aging at every age):

| age | points/60 | shots/60 | bursts/60 | distance/gp | top speed |
|---|---|---|---|---|---|
| 18-21 | +7.7% | +9.3% | +17.8% | +3.8% | +0.2% |
| 22-23 | +10.3% | +4.8% | +8.9% | +4.1% | +0.2% |
| 24-29 | ~−1% | ~0% | ~−2% | ~+1% | ~+0.1% |
| 30-31 | +2.1% | −0.7% | −5.1% | −0.3% | +0.0% |
| 32-33 | −3.5% | −1.8% | +7.2% | −2.5% | −0.5% |
| 34-40 | −4.0% | −2.4% | −2.0% | −4.2% | −0.1% |

Distance skated per game is the clearest physical decline (age vs change:
r = −0.224, p < 0.0001). **Top speed shows no significant age relationship at
all** (r = −0.054, p = 0.09) — players keep their top gear and stop using it.
Production declines much more slowly than the legs do.

### 11. Two different routes to the same production

Five k-means archetypes on forward Edge profiles (1,209 forward-seasons,
features deliberately exclude points and goals). Two clusters produce nearly
identical output from opposite profiles:

| archetype | n | P/60 | defining features |
|---|---|---|---|
| Burners | 114 | **2.62** | top speed +1.50, bursts +1.41, shots +1.00 |
| Volume possession | 291 | **2.57** | shots +0.91, O-zone +0.75, bursts −0.38, speed −0.15 |
| High-danger craft | 279 | 2.08 | high-danger share +0.97, bursts −0.62, speed −0.52 |
| Fast, no zone time | 278 | 1.37 | bursts +0.92, speed +0.72, O-zone −0.82 |
| Low-event | 247 | 1.36 | everything below average |

The first two are McDavid/MacKinnon and Kucherov/Panarin respectively — elite
production reached either by outskating people or by never leaving the
offensive zone. Meanwhile the "fast but no zone time" group has *more* speed
than the volume-possession group and produces 47% less, which is the same
conclusion [speed-vs-offense](../speed-vs-offense/) reached by regression.

Archetypes are stable (66% of players keep theirs the next season, vs 20% by
chance) and add R² 0.057 over ice time alone in predicting points/60.

---

## Data traps found (read before extending this)

1. **The Postgres mirror is survivorship-biased and must not be used for
   league trends.** `player_stats` looks longitudinal — 42 seasons, 6,977 rows
   — but `scripts/ingest-players.js` walks the *current* season's roster, so a
   2014-15 row only exists if that player was still active in 2025-26. That
   season has 180 players in the DB, all of them good enough to last another
   decade. Any season-over-season aggregate from it measures who survived. The
   API returns the true population per season; use it. The DB is correct for
   per-player history, which is what the player pages use it for.

2. **Edge is current-season only.** `api-web.nhle.com/v1/edge/skater-detail/
   {id}/{season}` 404s for any season; only `/now` works. The three seasons
   used here survive solely because earlier studies froze them to disk. **Every
   season not captured before it rolls over is gone.** An annual freeze is the
   only way to build Edge history.

3. **`totalShotAttempts` and `shotAttemptsBlocked` are null for 2005-06 to
   2008-09 and again for 2017-18 to 2021-22.** The second hole sits in the
   middle of the range, so a trend line drawn through it invents a slope across
   five missing seasons. Verified against the live API. Shots on goal and
   missed shots are complete throughout.

4. **`null * 3600 === 0` in JavaScript.** A missing stat silently becomes a
   real zero and drags every average down instead of being excluded. Guard the
   numerator in any per-60 helper.

5. **Consecutive NHL season ids differ by 10001, not 1** (20232024 → 20242025).
   A `> 10000` gap check discards every valid pair; this silently cut a
   984-pair sample to 18 before it was caught.

6. **Within-player change is not aging unless you remove the league trend.**
   Shots/60 fell league-wide across exactly the three Edge seasons, so the
   unadjusted curve showed shot rates declining at *every* age including 24.
   Subtracting the league's mean change for the same season-pair removes it.

---

## Method notes

- p-values come from a t-approximation on the correlation; `scripts/stats.js`
  is validated against Anscombe's quartet (r = 0.8164, slope 0.500, intercept
  3.000, p = 0.0022) and exact multivariate recovery. At n in the thousands,
  significance is cheap — effect sizes are what carry the findings.
- Everything is rate-adjusted per 60 minutes. Raw totals are not comparable
  across 48-, 56- and 82-game seasons.
- Correlation is not causation anywhere in this document. Ice time in
  particular confounds nearly every player-level relationship, which is why the
  archetype test controls for it explicitly.

## Scripts

```
1-fetch-seasons.js      harvest (cached; safe to re-run)
stats.js                shared statistics, validated
2-goal-environment.js   finding 1
3-player-trends.js      findings 5, 6, 7
4-aging-and-finishing.js findings 8, 9, 10
5-style-trends.js       findings 2, 4
6-discontinuities.js    finding 3
7-player-outliers.js    finding 8 detail
8-archetypes.js         finding 11
```
