# Season Simulator: how it works

The Season Simulator (`/simulator`) lets a user take over any NHL club, set its lines, and play or simulate a full 82-game season and a 16-team playoff. Rosters are the NHL's current ones. Every player is rated from his real stats, and every game is simulated shot by shot from those ratings.

This document explains how the pieces fit together, how real stats become player ratings, and how the engine turns ratings into goals, wins and standings.

> **Out of date in places (September 2026).** Several systems below were reworked after this was written. Until the sections are rewritten, trust the code comments over this document where they disagree:
>
> - **Goalie ratings** (§4.3) are now computed from save % with `gk = 96 - goalSpread * ln((1 - sv) / 0.08)`, not by percentile, and no longer blended toward 62 for small samples. See `gkFromSv` in `ratings.js`.
> - **Skaters** (§4.2) now have six attributes plus an OVR, an elite tail above 96 for the top scorers, and DEF built from even-strength and shorthanded ice time, takeaways and blocks. See `rateSkaters` in `ratings.js` and `ATTR_KEYS` in `engine.js`.
> - **The engine** (§5.2 to §5.5) picks shooters by shooting, assists by playmaking, blends skating into shot generation, gives the better faceoff man a small possession edge, picks penalty takers by physical rating, and uses user-set power-play and penalty-kill units (`t.pp`, `t.pk`).
> - **Development** between seasons follows per-attribute age curves from `research/league-evolution` instead of random changes. See `AGE_CURVES` in `engine.js`.
> - **Calibration**: current figures are in the header of `engine.js`. There is a temporary tuning lab at `/simulator/tune`.
> - **Front office** (not covered below): contracts, the salary cap, trades, the draft, prospects, retirements, re-signing and free agency live in `src/lib/sim/gm.js`, whose header explains the model. Seasons no longer roll straight into the next; the offseason runs draft, re-signing and free agency first.

---

## 1. The short version

1. **Load.** The server fetches the 32 current rosters from the NHL API and reads two seasons of player stats from our Postgres mirror.
2. **Rate.** Each player's stats become ratings on a 45–97 scale: OFF and DEF for skaters, GK for goalies.
3. **Build.** In the browser, the ratings become a league: teams, lines, and an 82-game schedule.
4. **Simulate.** A game is 60 minutes of 10-second ticks. Each tick, the engine decides who is on the ice, whether anyone shoots, and whether the shot goes in, all from the ratings.
5. **Accumulate.** Finished games update player stats, goalie stats and standings. The regular season feeds a best-of-seven playoff bracket.

Nothing is scripted. A team's record, a player's point total and the eventual champion all emerge from thousands of individual shot rolls.

---

## 2. Where the code lives

| File | Runs on | Job |  
|---|---|---|
| `src/app/simulator/page.js` | Server | The route. Renders `<Simulator />` and sets page metadata. |
| `src/app/api/sim/league/route.js` | Server | Gathers rosters and stats, returns a rated league as JSON. |
| `src/lib/sim/dbStats.js` | Server | Reads season stats from Postgres and checks the mirror is complete. |
| `src/lib/sim/assembleLeague.js` | Server | Joins rosters with stats and ratings into the response body. |
| `src/lib/sim/ratings.js` | Server | Converts real stats into OFF, DEF and GK ratings. |
| `src/lib/sim/engine.js` | Browser | The simulation: schedule, games, standings, playoffs, new seasons. |
| `src/components/sim/Simulator.js` | Browser | Page shell: loading, saving, tabs, running actions. |
| `src/components/sim/views.js` | Browser | Team picker, Game Day, Lines, Standings, Leaders, Schedule, Playoffs. |
| `src/components/sim/LiveGame.js` | Browser | A single game played on screen with a rink, clock and play-by-play. |
| `src/components/sim/ui.js` | Browser | Shared buttons, panels, logos, headshots and rating bars. |
| `src/lib/migrations/004_add_toi_and_goalie_stats.sql` | Database | Adds the ice-time and goalie columns the ratings need. |

`engine.js`, `ratings.js` and `assembleLeague.js` are plain JavaScript with no React or DOM code. They can run in Node as well as the browser, which is how the engine was calibrated.

---

## 3. Data flow

```
Browser                         Server (/api/sim/league)                   Sources
───────                         ────────────────────────                   ───────
Simulator mounts
  │ saved career in              
  │ localStorage? ── yes ──► resume, no request
  │ no
  ▼
GET /api/sim/league ───────►  1. current season id  ◄──────────────────  NHL API standings/now
                              2. 32 rosters         ◄──────────────────  NHL API roster/{team}/current
                              3. for each of 2 seasons:
                                   expected row count ◄───────────────  Stats API (1-row request)
                                   stats from mirror  ◄───────────────  Postgres player_stats
                                   (if mirror short: full report) ◄───  Stats API summary reports
                              4. ratings.js + assembleLeague.js
  ◄──────────── rated league JSON (≈225 KB, ≈980 players)
  │
engine.newLeague(data)
  → teams, auto lines, 82-game schedule
  → user picks a club → play
```

### Why rosters come from the API but stats come from the database

- **Rosters** must include rookies, prospects and summer signings. The database mirror only knows players who have appeared in an NHL game, so rosters are fetched live (32 requests).
- **Stats** for established players are already mirrored in Postgres, so reading them there avoids about 20 heavy API requests. Before this change a cold load made about 55 NHL requests; now it makes about 37.

### Guarding against incomplete data

Ratings are percentiles (see section 4), so if players are missing, everyone else's rating shifts without any visible error. The route therefore never builds a league from partial data:

- For each season it asks the Stats API how many players it has (a 1-row request that returns `total`).
- `dbStats.js` accepts the mirror only if it has at least that many rows, minus a small tolerance (5 players or 1%, whichever is larger) for players who debuted since the last ingest.
- If the mirror is short, or the database is unavailable, that season is downloaded from the Stats API instead. The response field `statsSource` records which source each season used, and the server log prints `mirror incomplete` with the reason.
- Stats API pages are sorted by `playerId` and checked against `total`. Every roster must load. Anything less is an error, not a smaller league.

### Caching

- Every upstream request is cached by Next for 6 hours.
- The finished league is also memoised in the server process for 6 hours, and concurrent requests share one in-flight build.
- Requests go out two at a time with a stagger. A `429 Too Many Requests` is waited out using the server's `Retry-After` header.
- `?refresh=1` skips the in-process memo.

---

## 4. How player ratings are calculated

All rating logic is in `src/lib/sim/ratings.js`. It works on season totals per player and treats forwards, defencemen and goalies as separate groups.

### 4.1 Which seasons count

Two seasons are combined: the current season at full weight and the previous season at **60% weight** (`PRIOR_WEIGHT`). A player's goals, games, shots and ice time are summed across both with those weights. Using two seasons steadies the numbers for depth players and for stars who missed time. In the offseason, "current" means the season that just finished.

### 4.2 Skaters

**Step 1: Turn totals into rates, pulled toward replacement level.** Raw per-60 rates reward tiny samples: a fourth-liner with 3 points in 40 minutes would look like a superstar. So every player gets a block of imaginary replacement-level ice time added before rates are calculated.

| | Forwards | Defence |
|---|---|---|
| Replacement points per 60 | 1.3 | 0.8 |
| Replacement shots per 60 | 6 | 4 |
| Replacement ice time per game | 12:00 | 15:00 |
| Imaginary ice time added (shrinkage) | 6 hours | 8 hours |

For example, points per 60 = (points + 6 h × 1.3) ÷ (hours played + 6 h) for a forward. A star with 1,500 minutes barely moves. A call-up with 40 minutes is pulled most of the way to 1.3.

The five inputs are:
- **p60**: points per 60 minutes
- **s60**: shots per 60 minutes
- **ppg**: points per game (games shrunk by 10)
- **toiPg**: ice time per game (shrunk toward replacement)
- **pmPg**: plus-minus per game (shrunk by 20 games)

**Step 2: Standardise and blend.** Each input is converted to a z-score within the player's group (how many standard deviations from the group average), then blended:

| Rating | Forwards | Defence |
|---|---|---|
| OFF | 0.45 p60 + 0.25 ppg + 0.15 s60 + 0.15 toiPg | 0.50 p60 + 0.30 ppg + 0.20 s60 |
| DEF | 0.70 toiPg + 0.30 pmPg | 0.75 toiPg + 0.25 pmPg |

**Step 3: Convert to a percentile, then to a rating.** Each player's blended score is ranked against his group and mapped linearly onto the rating scale:

- Forwards (OFF and DEF) and defence DEF: **58 to 96**
- Defence OFF: **54 to 88**

Percentiles are used instead of raw z-scores so that one outlier season (McDavid's 138 points) doesn't stretch the scale and squash everyone else. Defence offence sits on a lower scale because the engine reads OFF the same way for every skater on the ice. Without this, the best offensive defenceman rated the same as McDavid and defencemen led the league in simulated scoring. The best defencemen now peak around the level of a top-six forward.

**Step 4: Blend low-sample players toward a default.** A player with fewer than 40 weighted games is blended linearly toward the no-data rating of 64. A player with 20 weighted games gets half his computed rating and half 64.

**No NHL stats at all** (rookies, camp invites, AHL call-ups): OFF 64, DEF 64.

### 4.3 Goalies

Goalies get one rating, GK, from save percentage:

1. Add 600 imaginary shots at a replacement save percentage of .890, so a goalie with 150 shots faced can't rate as elite.
2. Rank the adjusted save percentage among all goalies and map it to **58 to 96**.
3. Blend toward the no-data rating of **62** below 40 weighted games, as with skaters.

### 4.4 What the ratings can and can't see

- **OFF is well grounded.** Points, shots and ice time track offensive value reasonably.
- **DEF is a proxy.** Box-score stats don't measure defence. DEF leans on ice time per game, which reflects a coach's judgement, plus a little plus-minus. Stars play the most minutes, so they tend to rate highly on both OFF and DEF.
- **Ratings top out at 96.** Elite players cluster near the top, so the simulated scoring leader lands around 105–110 points rather than a real outlier's 130+.

### 4.5 Team ratings

Team ratings (`teamRatings()` in `engine.js`) are shown in the UI and used by AI lineups. The engine itself works from individual players, not these summaries.

- **Line weights:** forward lines 1–4 count 36%, 30%, 22% and 12%. Defence pairs 1–3 count 42%, 34% and 24%. These are the same shares used for ice time in games.
- **Team OFF** = 82% weighted forward OFF + 18% weighted defence OFF
- **Team DEF** = 42% weighted forward DEF + 58% weighted defence DEF
- **Team G** = the starting goalie's GK
- **Team OVR** = 37% OFF + 33% DEF + 30% G

### 4.6 Lineups

Camp rosters can have 35+ players. `autoLines()` dresses the best 12 forwards (sorted by 0.7 OFF + 0.3 DEF), the best 6 defencemen (0.65 DEF + 0.35 OFF) and the best 2 goalies (by GK). Everyone else is a reserve. A club short at one position borrows from the other so it can always dress 18 skaters. The user can swap any two skaters, or any two goalies, on the Lines tab.

---

## 5. The game engine

All of this is in `src/lib/sim/engine.js`. Its tuning constants are in the `TUNING` object at the top of the file.

### 5.1 Time

A game advances in **ticks of 10 seconds**. A 20-minute period is 120 ticks and regulation is 360. Each tick runs through these steps in order:

1. **Goalie pull check** (3rd period only).
2. **Who's on the ice**, for both teams.
3. **Shot roll** for each team, in random order. At most one shot per tick.
4. **Penalty roll**, only if nobody shot.
5. **Penalty clocks tick down.**
6. **Period end check.**

### 5.2 Who's on the ice

Each tick, each team's skaters are drawn at random by ice-time share:
- **Even strength:** one forward line, weighted 36/30/22/12%, and one defence pair, weighted 42/34/24%.
- **Power play:** forwards from lines 1 and 2, plus defence pair 1.
- **Penalty kill:** forwards from line 3 (then line 2), plus defence pair 1.
- **3-on-3 overtime:** two forwards and one defenceman.
- **Goalie pulled:** an extra attacker is added.

Skater counts follow the real rules: 5 per side normally, 4 while serving a penalty, 3 per side in regular-season overtime (4 against 3 on an OT power play), and one more when the goalie is pulled.

### 5.3 Shots

The chance a team shoots in a given tick:

```
shot chance = 0.082
            × e^((average OFF of attackers on ice − average DEF of defenders on ice) / 60)
            × tactic multiplier
            × situation multiplier
```

| Situation | Multiplier |
|---|---|
| Power play | ×1.85 |
| Shorthanded | ×0.35 |
| Extra attacker (goalie pulled) | ×1.45 |
| 3-on-3 overtime | ×2.0 |

**Worked example.** Attackers averaging OFF 85 against defenders averaging DEF 80, at even strength: 0.082 × e^(5/60) = 0.082 × 1.087 = 0.089 per tick. Over 360 ticks that's about 32 shots.

The divisor of 60 is deliberately large. Real ratings span 58–96, and a small divisor makes rating gaps explode into lopsided games (see section 7).

**Who shoots.** Among the attacking skaters on the ice, the shooter is picked at random, weighted by e^(OFF / 10). Defencemen get half weight. An OFF 96 forward is about 2.5 times as likely to shoot as an OFF 87 linemate.

### 5.4 Goals

```
goal chance = 0.088 × e^((shooter OFF − goalie GK) / 60)
```

Adjustments:
- Power play: ×1.45
- 3-on-3 overtime: ×1.15
- Empty net: a flat 60% (a miss counts as a missed shot, not a save)
- Always clamped between 2.5% and 60%

**Worked example.** An OFF 90 shooter against a GK 85 goalie: 0.088 × e^(5/60) ≈ 9.6%.

**Assists.** On a goal there's a 90% chance of a primary assist and then a 72% chance of a secondary one. Assisters are picked from the scorer's linemates on the ice, weighted by e^(OFF / 12).

**Tags.** A goal scored while the other team is short-handed is a power-play goal, and it ends that penalty. Goals are also tagged shorthanded or empty-net.

### 5.5 Penalties

- Each team has a 1.05% chance per tick of taking a minor, but only if no shot happened that tick and the team isn't already serving one. That works out to about 3 penalties per team per game.
- The penalised player is picked at random from those on the ice and gets 2 PIM.
- A penalty lasts 2:00 (12 ticks) unless a power-play goal ends it early.
- Both teams can be short at once, which gives 4-on-4.

### 5.6 Late-game goalie pull

In the 3rd period, a team pulls its goalie when it trails by 1 with 2:00 or less left, or by 2 with 3:00 or less left, and isn't shorthanded. The goalie returns as soon as the condition stops being true, for example after a goal.

### 5.7 Tactics

The user picks a game plan on the Lines tab and can change it mid-game. AI clubs play Balanced, switch to Aggressive when trailing in the 3rd, and switch to Defensive when leading after 10 minutes of the 3rd.

| Plan | Your shot rate | Opponent's shot rate |
|---|---|---|
| Aggressive | ×1.15 | ×1.08 |
| Balanced | ×1.00 | ×1.00 |
| Defensive | ×0.87 | ×0.86 |

### 5.8 Overtime, shootouts and playoff OT

- **Regular season:** 5 minutes of 3-on-3 sudden death, then a shootout. The shootout is 3 rounds, then sudden death. Shooters go in OFF order. Each attempt scores with chance 0.33 × e^((shooter OFF − GK) / 15), clamped to 12–60%, and the round ends early once one side can't catch up. The winner gets one goal added to the score, as in the NHL, but shootout goals don't count toward player stats.
- **Playoffs:** full 20-minute 5-on-5 periods of sudden death until someone scores. The engine allows unlimited overtimes.

### 5.9 Starting goalies

The user's club starts whichever goalie the user chose. AI clubs start their better goalie 80% of the time in the regular season and every game in the playoffs.

### 5.10 Recording results

A game's stats are held in a temporary `delta` until the game is final. `commitGame()` then writes them all at once:

- **Skaters:** games played for all 18 dressed skaters; goals, assists, shots and PIM for those involved.
- **Goalies:** games played, shots against, goals against, W/L/OTL, and a shutout if he faced shots, allowed none, and the game didn't go to a shootout.
- **Standings** (regular season only): 2 points for a win, 1 for an overtime or shootout loss, plus goals for and against, regulation-plus-overtime wins (ROW) and streak.

Because nothing is written until the game is final, abandoning a live game partway leaves no half box score behind.

**Three stars.** Skaters score 3 per goal, 1.8 per assist and 0.25 per shot. Goalies score 0.16 per save, plus 1.5 for the win and 3 for a shutout. The top three are the stars.

---

## 6. The season

### 6.1 Schedule

`buildSchedule()` produces the real NHL format, 82 games per team:

- **26 against the division.** Four games against five rivals and three against the other two. The two three-game rivals are chosen by removing two non-overlapping sets of pairings inside each division, so every team loses exactly two games.
- **24 against the rest of the conference.** Three against each of the eight teams in the other division.
- **32 against the other conference.** Two against each of the 16 teams.

Home and away alternate within each pairing. Games are then packed into days: each day, games involving teams with the most games left are tried first, and a team can play at most once a day. This produces about 90–92 game days.

### 6.2 Standings order

Points, then fewer games played, then ROW, then goal differential, then goals for.

### 6.3 Playoffs

- The top 8 teams in each conference qualify, seeded 1–8 by the standings.
- Round 1 is 1v8, 4v5, 2v7 and 3v6. The bracket is fixed, not re-seeded.
- Later rounds pair adjacent winners. The conference champions meet in the Cup final.
- Every round is best of seven, with home ice in a 2-2-1-1-1 pattern for the team with the better regular season.

This is a simplification. The real NHL uses a division-based bracket with wild cards.

### 6.4 Next season

`newSeason()` ages every player a year and adjusts his ratings by age:

| Age | Rating change per season |
|---|---|
| 23 or younger | +1 to +5 |
| 24–27 | −1 to +3 |
| 28–31 | −2 to +1 |
| 32 or older | −1 to −5 |

Stats and standings reset, AI clubs re-set their lines, and a new schedule is built. Rosters otherwise carry over; there are no trades, signings or retirements yet.

---

## 7. How the engine was calibrated

The formulas above have free constants (base rates, spreads, multipliers). They were fitted by building the league from real 2024-26 stats and simulating full seasons in Node, then adjusting until league-wide rates matched the real NHL.

| Measure | Real NHL (approx.) | Simulated (3 seasons) |
|---|---|---|
| Goals per team per game | 3.0 | 3.01 |
| Shots per team per game | 28.5 | 28.5 |
| Save percentage | .900 | .894 |
| Power-play success | ~20% | 20.5% |
| Power-play chances per team per game | ~3.0 | 3.01 |
| Team points, worst to best | roughly 55–115 | about 45–125 |
| Top scorers | forwards | forwards (MacKinnon, Pastrnak, Celebrini, Kaprizov…) |

**What changed during calibration:**

- The first run used a spread of 16 and produced an .825 save percentage and a team with 2 points. With a spread of 16, the gap between a 10th-percentile and a 90th-percentile goalie meant 2.5 times the goals against; the real gap is about 1.35 times. The spreads were widened to 60.
- Shooter choice originally used OFF³, which barely separated a 96 from an 85. It now uses e^(OFF / 10).
- Defence OFF was moved to its own lower scale (section 4.2), after which the base shot rate was raised about 5% to restore league scoring.

**If you change how ratings are calculated, re-run a few full seasons and re-check the numbers in this table before trusting the simulator.**

---

## 8. "Predictions": what the simulator does and doesn't do

The simulator doesn't produce a single prediction for a game or a season. It's a **Monte Carlo simulation**: every result comes from chance rolls weighted by the ratings. Simulate the same season twice and you get different standings, just as the real season could have gone differently.

- **A single game** is a draw from a probability distribution. Better ratings raise the odds; they don't decide the result.
- **A single season** is one plausible outcome. Across 8 simulated seasons, teams rated OVR 89 or higher finished with 82–127 points (median 110), and teams rated 80 or lower with 40–74 (median 59). Rating sets the expectation; luck sets the spread.
- **Player stat lines** follow from ice time, OFF rating and linemates. A top-line star on the power play gets the most shots and chances.

**To turn this into real predictions**, you would simulate the same season hundreds of times and count outcomes: "Colorado made the playoffs in 87% of runs", "MacKinnon averaged 104 points", and so on. The engine is fast enough (a full 1,312-game season takes about a second) and has no DOM code, so this could run on the server. It hasn't been built yet.

**This is separate from `src/lib/predictions.js`.** That file powers the next-season projection on player pages. It uses a weighted average of a player's recent seasons (newest counts most), plus a dampened year-over-year trend and a small age adjustment, and it needs at least three seasons of 20+ games. It doesn't simulate anything, and the simulator doesn't use it.

---

## 9. The browser side

### 9.1 State

The whole league is **one plain JavaScript object**: teams, about 980 players with their stats, 1,312 games, standings, playoff bracket and history. `Simulator.js` keeps it in a React ref, not in React state.

Every action goes through `act(fn)`, which:
1. Lets `fn` change the league object directly.
2. Saves it to `localStorage` under `nhl-sim-league-v2`.
3. Re-renders the page.

Copying a league of this size on every click, as immutable updates would require, gains nothing here, because no component depends on the league object's identity. Long actions ("Sim to playoffs", "Sim to the Cup") first show a "Simulating…" overlay, then run on the next frame, because they briefly block the main thread.

A saved career is resumed on the next visit without any server request. "New career" clears it and fetches a fresh league.

### 9.2 Live games

`playNext(lg, true)` simulates every game up to the user's next game, plus every other game on that day, then returns the user's game instead of playing it. `LiveGame.js` then:

- Creates the game and calls `step()` from a `requestAnimationFrame` loop. At 1× speed that's 2 ticks per second, so a full game takes about 3 minutes; 4× and 16× are also available.
- Pauses briefly after each goal (1.6 s at 1×) while the scoreboard flashes.
- Draws the rink on a canvas every frame: shot locations (home in blue, away in white, goals larger) and a puck that slides to the net on each shot. Shot coordinates are generated by the engine for display only; they don't affect results.
- Lets the user pause, change speed, change tactics, or jump to the final.

The game is saved only when the user presses Continue, through `finishLive()`. If the page closes mid-game, the saved career still points at the start of that day, and the game is replayed next time.

**Code rule:** every component is defined at module scope, never inside another component. Defining one inside a render function makes React remount it on every update (see "Known landmines" in `CLAUDE.md`).

---

## 10. Keeping the data fresh

The simulator reads the same Postgres player mirror as the player pages (`player_profiles` and `player_stats`, filled by `npm run db:ingest`).

- **Migration 004** added `avg_toi_seconds` (for skaters and goalies), plus `shots_against`, `goals_against`, `wins`, `games_started` and `shutouts` for goalies. Save percentage and GAA are calculated from these, not stored.
- **Traded players** are summed across all their teams for a season. Before this fix, only the last team's numbers survived.
- **The ingest pages its player list sorted by `playerId`** and checks for unique IDs. Without the sort, the API's order shifted between pages, and some players were silently never mirrored.

**When a new season starts,** ingest both the new season and the one before it:

```bash
npm run db:ingest -- --force
```

```bash
npm run db:ingest -- --season 20252026
```

The default ingest only visits players with a game in the *current* season. Without the second command, anyone who played last year but not yet this year is missing, the completeness check fails, and the simulator falls back to the slower Stats API path. The server log says `mirror incomplete` when that happens.

---

## 11. Known limitations and ideas

**Limitations**
- DEF is a proxy based on ice time (section 4.4).
- Ratings cap at 96, so extreme outlier seasons are compressed.
- The playoff format is simplified (conference seeds 1–8, fixed bracket).
- No injuries, trades, free agency, salary cap or retirements.
- No fatigue or back-to-back effects. Every player is equally fresh every game.
- Shot locations on the rink are cosmetic.

**Natural next steps**
- Server-side Monte Carlo: simulate a season a few hundred times for playoff odds and projected standings (section 8).
- Better defence ratings from NHL Edge data (zone time, takeaways), which the project already fetches elsewhere.
- Injuries and a trade screen, which would make "New season" a real offseason.
- The real division and wild-card playoff format.

---

## 12. Glossary

| Term | Meaning |
|---|---|
| OFF / DEF / GK | Player ratings, 45–97. OFF drives shooting and scoring, DEF suppresses opponents' shots, GK stops shots. |
| OVR | Team overall: 37% offence, 33% defence, 30% goalie. |
| Tick | 10 seconds of game time; 360 per regulation game. |
| p60, s60 | Points or shots per 60 minutes of ice time. |
| Shrinkage | Adding imaginary replacement-level time or shots so small samples don't produce extreme rates. |
| Percentile mapping | Ranking a player within his position group and converting that rank to a rating. |
| Replacement level | A typical call-up or depth player, used as the "no information" baseline. |
| ROW | Regulation-plus-overtime wins; excludes shootout wins. A standings tiebreaker. |
| Mirror | The Postgres copy of NHL player data (`player_profiles` and `player_stats`). |
| `statsSource` | Field in the league response recording whether each season's stats came from the database or the Stats API. |
