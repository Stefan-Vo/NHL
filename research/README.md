# Research

Completed data analyses on this project's NHL data. Each study is self-contained:
the written findings, the frozen dataset it was computed from, and the scripts to
reproduce it.

**If you are an AI agent or a new contributor: read the study README before running
new analysis on the same question.** Several non-obvious data traps are already
documented here, and rediscovering them costs real time and API rate-limit budget.

## Studies

| Study | Question | Headline finding |
|---|---|---|
| [burst-thresholds](./burst-thresholds/) | Is burst frequency a better indicator than peak speed? | Yes — nearly 2× as predictive of next season (0.41 vs 0.24) and far more repeatable. But most of the edge is position: burst rate runs 16%→100% forwards across its range. **Only the 20+ mph count is published league-wide.** |
| [best-offensive-indicator](./best-offensive-indicator/) | What best indicates offensive success? | Past points forecast next season best (r=0.85), but xG-lite is the better *indicator* — nearly as predictive, far more repeatable (0.93), and it edges out actual goals at predicting future goals. Shooting % is least trustworthy. 991 year-over-year pairs. |
| [playoff-vs-nonplayoff](./playoff-vs-nonplayoff/) | What do playoff teams have in common? | More O-zone time, less D-zone time, more high-danger conversion. They burst faster too — but that vanishes once you control for goals. Identical distance skated. 95 team-seasons. |
| [speed-vs-offense](./speed-vs-offense/) | Does skating speed drive offensive production? | **Position-dependent.** Real signal for defencemen; essentially none for forwards, where distance/60 is *negatively* related to scoring. Skating adds 0.5% of R² over ice time / shooting % / PP usage. 1,823 player-seasons. |
| [league-evolution](./league-evolution/) | How have the league and its players changed across seasons? | Modern scoring is **all efficiency**: shots/game sit at a 25-year low while shooting % is the highest since 1992-93. Attempts rose 5.5% but 18.6% more miss the net. **Takeaways/giveaways broke in 2024-25** (11.3 sigma) — a scorekeeping change, so cross-season comparison of them is invalid. Scoring is de-concentrating. 1,226 team-seasons + 19,958 skater-seasons. |
| [speed-vs-shots](./speed-vs-shots/) | Does skating speed predict shot volume? | Weak (r = 0.18). Distance skated per game and offensive zone time predict ~3× better. Superseded in scope by speed-vs-offense. |

The findings are also published in the app at `/advanced-stats/insights`, rendered
from `src/lib/speedShotsStudy.js`.

## Conventions

Each study folder contains:

```
<study-name>/
  README.md          findings, method, limitations
  data/              frozen input + output data (JSON)
  scripts/           numbered, runnable in order
```

**Datasets are frozen deliberately.** A study describes a fixed sample. If the data
were re-fetched live, the prose and the numbers would silently drift apart and the
write-up would become wrong without anyone noticing. Re-run the scripts only when
you intend to restate the findings — and update the README and the in-app page
together when you do.

## Before running any new NHL data harvest

The NHL API rate-limits aggressively: **HTTP 429 with `Retry-After: ~42` seconds.**
It was hit during this work by firing ~140 requests at concurrency 6 with no delay.

Worse than the failure itself: the harvest returned *partial* data (24 of 140), and
because the successful requests were the early ones, the surviving sample was biased
toward the top of the sorted list — which produced a plausible-looking but wrong
result (r = 0.064 instead of 0.207). **A rate-limited harvest fails silently into
bad statistics, not into an obvious error.**

Use `speed-vs-shots/scripts/1-fetch-edge.js` as the template: concurrency 2, a
~400 ms stagger, retries that honour `Retry-After`, and a disk cache so a re-run
never re-requests a player it already has.
