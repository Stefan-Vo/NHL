# NHL API — Notes for AI Agents

This file exists so a fresh session (or a human) doesn't have to rediscover
things the hard way. Read this before making changes.

## Tech stack

- **Next.js 15** (App Router), **React 19**, **Tailwind CSS v4**, **Framer Motion**
- **PostgreSQL** (`pg`) — caches historical player season stats only
- **Recharts** — trend charts, radar chart
- **Python 3.11** (separate runtime, invoked as a subprocess) — the highlight
  clipper. Needs `ffmpeg` on PATH and several pip packages (see
  `python/highlightclipper.py`'s docstring).

Dev server: `npm run dev`. If you install anything new to PATH (ffmpeg,
etc.) mid-session, **restart the dev server** — it inherits PATH only at
process start, and a spawned Python subprocess inherits *its* env from Node.

## Data sources — three different NHL API hosts, each with different rules

1. **`api-web.nhle.com/v1/...`** — the primary API. Player landing pages,
   rosters, standings, search results, team info. Reasonably stable.
   - `standings/now` gives current season info dynamically — never hardcode
     a `seasonId`; fetch it (see `getCurrentSeasonId()` patterns in the
     codebase).
   - Next.js 15 dynamic routes: `params` is a Promise — always
     `const { id } = await params`.

2. **`api.nhle.com/stats/rest/en/...`** — a separate, more powerful stats
   REST API. Supports arbitrary sort/filter via `cayenneExp` and
   `factCayenneExp` query params, full per-player rows (not just curated
   leader categories). Used for: league averages (`src/lib/leagueAverages.js`),
   the custom leaderboard builder (`/api/nhl/custom-leaderboard`). Caps at
   **100 rows per request** — paginate with `start`/`limit` if you need more.

   **Old seasons answer for stats they never recorded.** Asking for hits in
   2003-04 returns 200 OK with ~880 rows, every `hits` value `0` — not an
   error, not nulls. Sort by it and you get a plausible-looking leaderboard
   of players tied at zero in arbitrary order. Measured floors:
   **2005-06** for hits/blocks/takeaways/giveaways (and so anything per-60),
   **1997-98** for faceoffs and time on ice. Box-score stats go back to
   1917-18; goalie stats were spot-checked to 1967-68. These live as `since`
   in `src/lib/leaderboardStats.js` — add one whenever you add a stat that
   hasn't always existed.

   Rate stats also need a games-played minimum or a one-game player wins:
   sorting save % with `minGames=1` puts a goalie who stopped all 12 shots he
   faced on top at 1.000. The cutoff is **season-specific** (25 GP in an
   82-game year, 17 in the 56-game 2020-21), so don't hardcode it — the
   season record's `minimumRegularGamesForGoalieStatsLeaders` has it.

   `/stats/rest/en/season` lists every season, but runs **ahead of reality**:
   it currently includes 20262027, which hasn't been played. Cap any season
   list at the current id from `standings/now`. It correctly omits 2004-05
   (the lockout) — don't "fix" that.

3. **`api-web.nhle.com/v1/edge/...`** — NHL Edge (puck/player tracking:
   skating speed, shot speed, distance, zone time, shot location).
   **Completely undocumented/unofficial** — found via community reverse-
   engineering (github.com/Zmalski/NHL-API-Reference), not NHL's docs. Could
   change or break without notice. Two quirks already discovered:
   - Skaters and goalies have different report shapes
     (`skater-detail` vs `goalie-detail`). Don't trust a `position` field
     passed in from the caller to decide which to call — try skater first,
     it 404s cleanly for a goalie ID, fall back to goalie.
   - The `*-top-10` reports do **not** include a `player.id` field, only a
     `slug` (e.g. `"connor-mcdavid-8478402"`). Parse the ID off the end with
     `/-(\d+)$/`.

   `search.d3.nhle.com` (player name search) also ranks fuzzy/inactive
   matches ahead of the right person sometimes — verify against the
   landing page's `active` field rather than trusting the top search hit.

## PostgreSQL: the player mirror

`player_profiles` + `player_stats` are a **mirror of the NHL landing
endpoint**, covering every player with a game this season (~1,030), current
season included. `src/lib/playerMirror.js` owns the read-through logic and
`/api/player/[id]/stats` is the reference consumer:

    hit           -> Postgres only, no upstream request (~20ms warm)
    miss or stale -> fetch once, upsert, serve
    upstream down -> serve the stale row rather than erroring

The response carries a `source` field (`db` / `api` / `db-stale`) — check it
when something looks out of date. `?refresh=1` forces a re-sync.

Staleness is **time-based** (`PLAYER_MIRROR_TTL_MS`, default 6h) because
there's no feed telling us a player's numbers changed. So a player page can
trail last night's box score by part of a day; that's the deliberate trade
for not being rate-limited. Lower the TTL if freshness matters more.

Warm or refresh the mirror with `npm run db:ingest` (see the script header for
flags — `--limit` for a smoke test, `--force` to ignore the TTL). It's
resume-safe: fresh rows are skipped, so an interrupted run picks up where it
stopped. Takes ~6 minutes for the full league.

**Traded players:** the landing endpoint lists one `seasonTotals` row per
team stint. `upsertSeasons()` sums them into one row per season (ice time
games-weighted). Before migration 004 it upserted stint by stint, so a traded
player's season held only his last team's numbers (Panarin 2025-26 read 26 GP
instead of 78). Rows synced before that fix stay wrong until re-synced.

**This predates the mirror:** `scripts/seed-historical-stats.js` seeded 5
seasons for a curated `POPULAR_PLAYER_IDS` list. The ingest supersedes it —
same table, same upsert, whole league. Both fetch each player's landing page
**once** (it contains every season via `seasonTotals`); do not loop
per-season, that's what caused a real rate-limiting failure previously.

Other routes (`/api/player/[id]/edge`, `/api/nhl/standings`) still call the
API on every request. Extending the same pattern to them is the obvious next
step.

## Known landmines already hit once

- **Never define a component inside another component's render body if it
  participates in drag-and-drop or any state that changes rapidly.** React
  treats a redefined function as a new component type and remounts the DOM
  node, which cancels native HTML5 drag operations mid-gesture. (This broke
  `LineupBoard`'s drag-and-drop; fixed by hoisting `Slot`/`BenchChip`/
  `BenchSection` to module scope.)
- **Whisper's CUDA fallback must wrap the whole attempt, not just
  `WhisperModel(...)` construction.** A machine can have just enough CUDA
  for the model to *construct* while missing the actual runtime library
  (cuBLAS) needed to run inference — that failure only surfaces inside
  `transcribe()`. See `_transcribe()` in `python/highlightclipper.py`.
- **The clip scorer's `MIN_CLIP_SCORE` is a weighted average, not additive
  to 100.** Three signals agreeing with good confidence tops out around
  ~50. It shipped at 55 (unreachable) and is now 25 — if clip counts seem
  wrong, check the actual score distribution (logged to stderr) before
  assuming a threshold change is safe.
- **`<video>`/`<img>` default `object-fit` is `fill`**, which stretches/
  distorts unless you explicitly set `object-cover`.

## Architecture decisions worth knowing (not bugs, deliberate tradeoffs)

- **The highlight clipper runs synchronously and 100% locally.** No queue,
  no concurrency limit, no external API cost (YAMNet/Whisper are free
  models downloaded once and cached). This is fine for local/single-user
  use. If this app is ever made public, it needs either a concurrency cap
  or a real async job + worker split — a public server with no limit would
  try to run multiple heavy ML jobs simultaneously and likely fall over.
  See `src/app/api/analyze-clip/route.js` header comment for the full
  reasoning.
- **`generated-clips/`** holds uploaded videos (deleted after processing)
  and cut clips/thumbnails (kept). It's gitignored. Files are served to the
  browser via `/api/clip/[...segments]`, which has a path-traversal guard —
  don't bypass it when adding new file-serving code.
- **Design system**: dark theme only, background family `#070b12`/`#0f1117`/
  `#0d0f14`, a single accent color (blue-500/600) used everywhere — resist
  the urge to add more accent colors for "variety." Surfaces `rounded-2xl`,
  controls `rounded-full`. All scroll/entrance animation is gated behind
  `useReducedMotion()`.
  The one sanctioned exception is **team identity colour**: `src/lib/teams.js`
  carries each club's official primary plus a derived `accent`. Use it only to
  identify a club (row spines, hover washes on /teams) — blue-500 stays the
  interactive accent everywhere. **Do not lighten a dark brand colour by
  raising HSL lightness**: a near-black navy like Toronto's `#00205B` is
  mathematically fully saturated, so that yields a neon `#0a60ff`.
  `teamAccent()` tints toward white instead; read its comment before touching it.
- **Team list** (`NHL_TEAMS`/`DIVISIONS`) lives in `src/lib/teams.js` —
  single source of truth, don't recreate it in a component.

## Where things live

- `src/app/api/nhl/*` — general NHL data routes (leaders, custom
  leaderboard, standings, prospects, edge-top10)
- `src/app/api/player/[id]/*` — per-player routes (stats+history+
  projection, edge stats)
- `src/lib/nhl.js` — normalization helpers for the primary NHL API
- `src/lib/predictions.js` — next-season stat projection model
- `src/lib/teams.js` — the 32-team/division list
- `src/lib/leagueAverages.js` — hardcoded per-season league averages
  (recompute manually each season; deliberately not fetched live — it's an
  expensive full-league aggregation)
- `src/lib/edgeStats.js` — shared Edge formatters + the goals-above-expected
  calculation (read its comments before touching that stat)
- `python/highlightclipper.py` — the clip pipeline; run with `--help` for
  CLI args
- `src/lib/playerMirror.js` — read-through Postgres mirror of the player
  landing endpoint (see the PostgreSQL section above)
- `src/lib/teamLines.js` — actual line combinations for the team page's Lines
  tab, derived from shift charts (`api.nhle.com/stats/rest/en/shiftcharts`)
  by shared **5-on-5** ice time over the last 5 regular-season games. The NHL
  publishes no line combinations, so this is the only source. Things to know:
  positions and dressed players come from each game's **boxscore**, not the
  season roster (the roster misses call-ups and trades, which silently broke
  the first prototype); preseason is excluded (split squads and tryouts); with
  fewer than 5 games this season it tops up from last season and drops anyone
  not on the current roster, so off-season boards legitimately have open
  slots. Cached in two layers: `game_line_data` per (game, team) forever,
  since finished games never change, and each game is stored for both teams;
  `team_lines` per team for 6 hours. Cold ≈ 2-4s, cached ≈ 60ms.
- `scripts/` — Node maintenance scripts (DB setup/list/clear, player ingest).
  They share one pool via `scripts/_db.js`, which loads `.env.local` through
  `@next/env` — plain `node` does not read it on its own. Never inline
  credentials in a script.
- `src/lib/sim/`, `src/components/sim/` — the season simulator (see below)
- `research/` — **completed data analyses.** Read `research/README.md` before
  doing any new stats work or NHL data harvesting; it records findings that
  are expensive to rediscover and API traps that fail silently. See below.

## Season simulator (`/simulator`)

Full write-up (ratings formulas, engine, calibration): `docs/simulator.md`.

Real current rosters, players rated from real stats, seasons simulated in the
browser. Four pieces:

- Saved rosters (`src/lib/sim/rosterStore.js`, table `sim_rosters`,
  migration 006; UI `RosterBar.js` on the team picker): each is a finished
  league as the route would build it, frozen when made, so ratings only
  change when the user makes a new roster (POST `/api/sim/rosters`, a live
  build saved as the next "Roster N"; DELETE `?id=`, never the last; both
  dev-only unless `SIM_ADMIN_TOKEN` is set and sent as `x-sim-admin`).
  `/api/sim/league` serves the latest (or `?roster=<id>`) straight from
  Postgres (~30 ms; the body comes back as text with `roster: { id, label,
  createdAt }` folded in, kept as `lg.source.roster`); with no saved roster
  it builds live and saves that as Roster 1; with no database it just
  builds live; `?refresh=1` forces an unsaved live build. Careers keep the
  roster they started with. The build itself is `src/lib/sim/buildLeague.js`
  (shared by both routes).
  Ratings can be edited by hand per roster (`RosterEditor.js`, from Edit
  ratings on the roster bar; PATCH `/api/sim/rosters?id=` with `{ edits: {
  id: { at } | { gk } | { revert: true } } }`, saved in a locked
  transaction; migration 007 adds `edited_at`, `edited_players`). The rules
  are `src/lib/sim/rosterEdit.js`, shared by the editor's preview and the
  server: an overall is set by shifting every attribute equally (style
  kept), OFF moves with shooting/playmaking, attributes allow the elite tail
  to 103, and the pre-edit ratings live in `p.orig` (revert, "was N"; an edit
  back to the original drops it). Each batch reverts then applies the final
  values, so resending it is harmless.
- `src/lib/sim/buildLeague.js` (via the league route) — (also real AHL
  rosters, optional; see the AHL entry below) rosters from the NHL API (32 requests;
  the mirror lacks rookies and camp invites), stats from the Postgres mirror
  via `src/lib/sim/dbStats.js`. Each season's mirror rows are checked against
  the stats REST report's row count (one 1-row request per report); a season
  the mirror can't cover is downloaded from REST instead, and the response's
  `statsSource` says which happened. Needs migration 004 applied and both
  seasons ingested (`db:ingest -- --force`, then `-- --season <previous>`),
  otherwise it silently takes the slow REST path — check the server log for
  `mirror incomplete`. Never returns partial data: ratings are percentiles, so
  missing rows re-scale the whole league. Memoised in-process and in the
  fetch cache for 6h.
- `src/lib/sim/assembleLeague.js` + `ratings.js` — raw payloads -> rated
  players. Pure, so an offline script can build the identical league. Skaters
  get OFF plus six attributes (shooting, playmaking, skating, defence,
  physical, faceoffs) and an OVR; goalies get GK, rated from **save %, not
  percentile** (percentiles stretched a .002 save-% gap into 7 rating points).
  The top 10% of scorers get an elite tail above 96 so McDavid isn't tied with
  the 40th-best forward. Defence uses **even-strength + shorthanded** ice time,
  not total (power-play minutes made Kucherov a 95 defender). D offence sits on
  a lower scale than forwards on purpose — read the comments. The route pulls
  the `realtime`, `faceoffwins` and `timeonice` reports on top of the mirror
  (~60 more requests on a cold build).
- **Skating comes from a frozen Edge snapshot**
  (`src/lib/sim/data/edge-snapshot.json`), because Edge is one request per
  player. **Refresh it each season** or skating ratings go stale: re-run the
  `research/speed-vs-offense` harvest, then `node scripts/build-sim-edge-snapshot.js`.
- `src/lib/sim/engine.js` — the game/season engine, pure JS on one plain,
  JSON-serialisable league object. `TUNING` was calibrated by simulating full
  seasons against real league rates (numbers in its header). **If you change
  how ratings are derived, re-simulate a season and re-check goals/shots/SV%/PP
  before trusting it** — the first uncalibrated run had a .825 save %.
  Hits and blocked shots (`hit`/`blk` on season stats, game deltas, `g.hit`/
  `g.blk` and box-score rows `[id, g, a, sog, pim, hit, blk]`) are recorded
  only: `hitCheck` rolls per side per tick (weighted by `phy`, itself built
  from real hits/60) and `blockShot` per shot on goal (D-weighted, by `def`).
  Nothing reads them, so goals and shots are unaffected. Tuned to ~22 hits
  and ~14 blocks per team-game (`TUNING.hit*`/`block*`). Seasons and box
  scores from before them lack the fields; read with `?? 0` or show a dash.
- `src/lib/sim/gm.js` — the front office: contracts and the cap, trades (user
  and AI-to-AI), the draft and prospects, retirements, re-signing, free agency.
  Same rules as engine.js; its state lives in `lg.fo` and `ensureFrontOffice()`
  upgrades any save, so old careers get it. The offseason is a sequence of
  phases after the Cup (`done -> draft -> resign -> fa -> regular`). AI clubs
  trade during the season through `engine.setDayHook`, which gm.js registers on
  import, so the tuning lab and calibration scripts (which don't import it) sim
  exactly as before. Picks trade on draft day too (`tradeUpAsk`,
  `draftOffers`; AI clubs occasionally trade down among themselves), and
  picks-only deals use a near-even 3% premium instead of the usual 10%.
- `GmOffice.js` — the GM's office at the top of Home: a flat, straight-on
  illustration (one 960 x 540 SVG, no perspective) seen from the GM's chair.
  Each object is a button into a tab and shows live data (window: Facilities,
  with the club's arena drawn front-on; calendar: next game; TV: the next
  game with Game Day and the sim buttons, an HTML overlay (`TvScreen`) sized
  in container units over the drawn frame; whiteboard: top line, pair and
  starter; phone: trade offers;
  laptop: Scouting; folders: Roster; clipboard: Game Day; shelf: Cups from
  `t.fac.hist`; door: Staff).
  Decor (`src/lib/sim/office.js`, edited in `OfficeDecorator.js` from the
  Decorate button): walls, floor, desk, wall art, plant, lamp, mug and window
  view, stored as `t.office` on the user's club and read through
  `officeStyle` (defaults fill gaps, so old saves need nothing). Cosmetic
  only. Locked pieces (`UNLOCKS`: the championship banner needs a Cup, the
  executive desk 3 playoff trips or a Cup) read `t.fac.hist`.
- `src/lib/sim/midseason.js` + `DeadlineDay.js` — mid-season events. Trade
  Deadline Day: on the deadline slate (`lg.fo.deadline`) every sim stops
  before playing it (engine `setStopHook`; `playNext`, `simToDate`,
  `simDays`, `simRegularSeason` return `{ stop: true }` and Simulator.js
  navigates to the `deadline` tab). The day runs 8:00 AM to 3:00 PM in 28
  fifteen-minute ticks (`deadlineTick`): AI `tryAiTrade` (about 16 trades a
  day), rumours, and `aiOffer` calls for the user. Every executed trade reaches
  the feed via gm's `setTradeHook`. At 3:00 PM `lg.fo.dl.closed` shuts
  `tradeWindow` and clears offers, and the sim resumes. State is `lg.fo.dl`,
  one per season. Importing midseason.js installs the hooks, so the tuning lab
  and calibration scripts never stop.
- `src/lib/sim/offseason.js` + `OffseasonHub.js` — the offseason as events
  on a timeline, layered over those phases (`EVENTS`, `currentEvent`):
  season over, awards night, Scouting Combine (phase done); draft lottery,
  Draft Day (draft); development camp, re-signing (resign); free agency,
  training camp (fa). State is `lg.fo.off`, keyed by year (`offState`
  resets it each summer); `seen[key]` moves the user along. The hub is a
  full-screen mode like DraftMode. Simulator shows it for the Offseason
  tab (and the Draft tab in phase draft until the lottery has been seen;
  DraftDay after), and forces it over any tab when the season has just
  ended (`phase done && !seen.announce`). Other tabs show
  `OffseasonBanner`. Awards are computed once and stored. The combine
  tests the top 80 *skaters* (true ratings + noise; VO2 reads work ethic)
  and nudges `kn`. Interviews are picked questions (`askQuestion`, 3 per
  prospect, first one uses a `gm.interview` slot); each reveals one trait
  (`p.ivq`), and `traitsKnown` honours that; `p.tr.coach`/`comp` are drawn
  lazily on first ask. The board's one-click Interview is
  `quickInterview` (work ethic + off-ice). Dev camp can bump young
  players +1-2 once; training camp battles are near-equals only, the
  winner gets +1 and a lineup swap; preseason games use `runQuick` and
  are never committed. `draftOrder` now also returns the pre-lottery
  order (`lg.fo.draft.lotPool`) for the lottery show.
- `src/lib/sim/potential.js` — the player evaluation: current ability tier,
  potential (the scouts' projection, `pot`) and likelihood (`lik`), plus a
  hidden true ceiling (`ceil`) drawn per career that development moves toward.
  Scouts revise `pot`/`lik` every summer (`rescout`). Real young players are
  projected from their real draft slot (the league route pulls the last nine
  drafts) blended with performance; top picks with no NHL games are rated from
  pedigree instead of the flat no-data 64. Older saves pick this up on load
  (`mergePedigree` + `ensurePotential`). Tier cut-offs are set from the
  league's OVR spread; revisit them if ratings are rescaled.
- Draft Day (`src/components/sim/DraftDay.js`) drives the draft one pick at a
  time (`GM.aiPickOne`) on a pick clock; the unpredictability (team needs,
  hidden risers/red flags in `draft.buzz`, clubs "falling for" a player) and
  the announcement quotes live in gm.js. Reaches and slides are measured
  against `draft.rank`, the consensus board set when the class is generated.
- `src/lib/sim/data/draft-classes.json` holds real projected draft classes
  by year (2027: Daily Faceoff's top 32, July 2026). A draft for a listed
  year puts those players at the top of the class in order; the rest is
  generated. Update it as rankings change, and add a year to extend it.
- `src/lib/sim/staff.js` — coaches and scouts: four departments (`DEPTS`),
  each a head (head coach, head of player development, goalie coach,
  director of scouting). Coaching heads have one associate and two assistants
  (support roles `hcA`/`hcB` etc., `ROLES[r].dept`/`.tier`, lists in
  `t.staff[role]`); scouting has two regional heads instead (`scNA`, `scEU`,
  tier R, `ROLES[r].area` -> `AREAS`), who count only for prospects from their
  regions (`deptRating(..., reg)`; area share of the class when no prospect is
  given) and speed up their area's amateur scouts (`dayKnowledge`). Saves with
  the old scouting associate/assistants migrate via `regionalScouting`
  (`lg.staff.supv` 2). `replaceSupport` swaps a seat in one step. An $8.5M
  staff budget, hiring market and AI firings.
  Effects are measured from a 70 rating, so average staff change nothing;
  everything reads a department through `deptRating` (head, or 55 vacant,
  plus `supportLift`: associate 0.2 x, assistants 0.1 x and regional heads
  0.3 x their rating - 70, an empty seat as 62). StaffView.js shows one
  department at a time with a hiring drawer per seat. gm.js writes each club's effects to `t.cm` and the
  engine reads that plus `t.morale` (absent in the tuning lab, which is
  unaffected). Saves from before support staff get a full average set once
  (`ensureSupport`, `lg.staff.supv`). Real 2026-27 head coaches start with
  their clubs; their ratings are estimates.
  The Staff tab opens with `StaffRoom.js` (display only): the coaches' room
  (the four heads at desks with advice computed from the season), an org
  chart, and a radar of each department's `deptRating` against the league.
- Campus setting (facilities.js `SETTINGS`: river, bridge, lake, mountains;
  `t.fac.setting`, read by `settingOf`): cosmetic surroundings drawn by
  CampusScenery.js (`buildCity(layout, setting)`: per-setting water and
  crossing in `WATER`, a suspension bridge, a pier and lighthouse, a low
  pine town with a screen-space mountain range). Picked under Campus design.
- `src/lib/sim/facilities.js` — the club campus: plots at levels 0-5 (0 is
  empty; some plots need unlocking), four layouts (mirrors of one plan), rooms inside the
  Arena and Practice Facility (capped at the building's level), and club
  history (real Stanley Cups through 2026 in `REAL_CUPS`, plus Cups, finals,
  Presidents' Trophies, division titles and retired numbers recorded each
  season). Level 3 of a standard building is neutral; effects merge into
  `t.cm` via staff.js `applyStaff`. Drawn by `FacilitiesView.js` (campus) and
  `BuildingInterior.js` (rooms, Trophy Room) with helpers in `iso.js`.
  The city around the campus (land, river, bridge, boats, streets and traffic,
  parks, and city blocks: a skyline behind, low buildings in front) is
  `CampusScenery.js`, generated per layout from a fixed seed.
  The plan is 46 x 20 in two areas (`AREAS`, mirrored by `areasOf`): the
  Team Campus (x 0-17.6: HQ and wings, practice, training, medical, lounge,
  academy round a campus green, South Field below) and, down a boulevard
  through a green stretch (x 17.6-24), the Arena District (x 24-46: the Arena
  on a forecourt, Fan Plaza, Hall of Fame, Community Rink, then the East Lot
  and Riverside Corner). Three parcels of expansion land (`LAND`) are bought
  once with club funds (`buyLand`; gm.js `purchaseLand` also logs it) to open
  plots for five bonus buildings (`LAND_OF` maps each to its parcel): South
  Field holds the Goalie Center and Residences, the East Lot Parking and
  Broadcast, the Corner the Stadium. Saves at `fac.v` 2 migrate to 3 with
  `land: {}`; `fac.v` 4 (the old one-area 24 x 20 plan) migrates to 5: build
  edits dropped, Lakeside (old layout 4) becomes 0, and a club that built a
  bonus building whose parcel changed is given that parcel.
  The map renders headless for checks: server-render `FacilitiesView` with
  react-dom/server (esbuild bundle, jsconfig's '@/' alias) and screenshot the
  map's SVG with headless Edge or Chrome.
  Arena design is cosmetic: `fac.arenaStyle` (facilities.js `ARENA_STYLES`:
  bowl, barn, saddle, box, crown, dome; grander ones gated by Arena level) and
  `fac.arenaTrim`, set with `setArenaDesign`. `Arena` in FacilitiesView.js
  draws every style and is shared with Game Day's `ArenaScene.js`.
  Campus design (Facilities mode's Design view, `CampusDesign`) is cosmetic
  too: `fac.styles` picks a design for `hq`, `practice` and `fanzone`
  (`BUILDING_STYLES`, read with `buildingStyle`, set with `setBuildingStyle`;
  the first of each is the original look, drawn by `Building`'s switch, the
  rest by `STYLE_DRAW` in FacilitiesView.js, with `topOf` taking the style).
  `fac.palette` (`PALETTES`, `setPalette`) tints every building but the Arena
  through iso.js `TintContext`, which `Box`, `GableRoof` and `BarrelRoof` read
  (`useCampusTint` builds the function). `setLayout` picks any of the four
  `campusPlan` variants, mirrors of the base plan (x swaps which area comes
  first, y which side the river runs).
  The boulevard is campus.js road 0 (`isBoulevard`): drawn wider with a
  planted median (`Median`), the team bus and traffic drive it, and the
  map's top-left buttons fly between the two areas (`regionBox`). Area names
  are painted on the ground (`GroundText`, an SVG matrix into the iso plane).
  Build mode (the cube button on the Facilities map; rules in
  `src/lib/sim/campus.js`) is cosmetic and free: the user moves buildings by
  whole tiles (Headquarters takes its wings, the academy its rink), paints
  ground (`GROUND`: road and crosswalk join up as road; sidewalk, plaza,
  parking and lawn take decorations; water takes nothing), places
  decorations (`DECOR`, some with `turns`, stored as 'key' or 'key/turn'),
  places custom buildings (`PROPS`: store, bar, cafe, hotel, apartments, food
  trucks, transit, big screen; `placeProp`/`moveProp`, footprint `propRect`
  swaps w and d when turned), turns pieces (`turnAt`), recolours buildings
  and custom buildings (`COLORS`, `setColor`; HQ by unit with its wings,
  never the Arena, which has its trim), and bulldozes their own pieces or the
  original trees and streets (streets a tile at a time). The build bar has
  tabs (Tools, Ground, Decorations, Buildings); R turns the piece in hand.
  Real buildings don't turn: their drawings assume one orientation.
  Around the plan on the sides away from the water is a parkland belt
  (`BELT` = 3 tiles; `grounds(layout)` gives the paintable area, mirrored
  with the layout), open to buildings as well as roads, paving and
  decorations (only unbought parcels are off limits), with the city's
  streets carried across it (`BELT_ROADS`) and a few starter trees. The map's
  default view (`BASE`) and the scenery's `VIEW` are sized to fit it. Edits
  live per layout in `fac.camp[layout]` (`move`, `ground`, `objects`, `props`,
  `colors`, `cut`; `editsOf` fills the two newer ones for older edits);
  every change replaces that object, so undo/redo in FacilitiesView is a stack
  of old objects. Everything that draws the campus reads `campusOf(f)` (the
  moved plan, standing roads, painted road pieces, surviving trees), never
  `campusPlan` directly. Buildings must stay on owned ground (plan or
  parkland) and off each other and custom buildings; a moved building clears road, paving and decorations under it.
  Clubs with no edits (all AI clubs) get `campusPlan` unchanged. On the map,
  buildings, trees and decorations are drawn back to front by `drawOrder`.
  Headquarters (`hq`, `core: true`) has wings joined to it: `analytics`,
  `scouting` and `office` (Front Office, revenue), each flagged
  `wing: 'hq'` and upgraded on its own, but never past the HQ's level
  (`levelCap`, checked by `startUpgrade` and `aiFacilities`). Wing levels stay
  in `f.lv` under their own keys, so `facilityMods` is unchanged. On the map
  each wing's plan rect is its largest footprint, touching the HQ on one
  edge. The HQ cluster and the academy are placed by `campusPlan`
  (`HQ_BLOCKS`, `hqCluster`): the HQ always takes the block on the campus's
  west in the final layout, so the Front Office faces into the campus and
  the camera even in mirrored layouts; `wingRect` in FacilitiesView grows it out from that edge by level,
  and higher levels add rooftop features. Saves at `fac.v` 3 migrate to 4:
  wings keep their levels and the HQ starts at max(2-3, analytics,
  scouting), counting a wing under construction.
- Live-game coach mode (engine.js "Coach mode"; UI `CoachPanel` in LiveGame.js):
  line deployment (`g.coach[s].deploy`: top / balanced / roll, with fatigue
  `g.fat`, which partly recovers each intermission), manual goalie pull
  (`pull`, reset by a goal), one timeout (`g.boost`; the UI pauses play),
  goalie swaps (goalies credited per `g.gd[id].s`), and in intermissions a
  pep talk (`pepTalk`) and line changes (`refreshLines` after editing). Only
  set in live games, so quick sims are unchanged. `gameStats` feeds the live box score.
- Contract negotiation (gm.js `negotiateContract`, UI in `NegotiationModal.js`):
  the user signs free agents and re-signs their own through talks. A player's
  hidden floor sits 2-18% under `requiredPrice` depending on
  `contractInterest` (team status, recent Cups, facilities `fa` effect, role,
  head coach, history, rival clubs). Offers get accept / counter / reject;
  lowballs cost patience and can close talks until the next FA day (a week in
  season). State is `p.neg`, cleared on signing. AI clubs still sign at the ask.
- Amateur scouts (staff.js `scoutsOf`, `hireScout`; `t.staff.am` is a list):
  seats come from the Scouting Wing (facilities.js `SCOUT_SEATS`). Each scout
  covers a region (`REGIONS`; prospects' regions via `regionOf`, from `p.reg`
  or a real prospect's club). The network adds to `scoutInsight` (scaled by
  the director), and a scout covering a prospect's region sharpens
  `scoutRead` (records `sv.by`) and `gemChance(lg, ab, p)`. AI clubs staff
  theirs in the offseason; `lg.staff.amv` marks saves that have scouts.
  Scouts can be moved (`sendScout`): each keeps a `home` region and a
  familiarity `fam` (30% on arrival, 60% back home, +0.035 a game day via
  `tickScouts`, capped at 85% away from home) that scales his coverage. The
  Scouting tab (`ScoutingView.js`) is the map, drawn from
  `lib/sim/data/scout-map.json`: real Natural Earth borders (public domain),
  projected once by a throwaway script (world-atlas + d3-geo, not project
  dependencies) into two insets, with region label and pin positions; the amateur-scout market is the
  shared `HiringMarket` from StaffView.js.
- The next draft class exists all season (gm.js `ensureNextClass` at season
  start and on load; `lg.fo.next = { y, pool, rank, buzz, watch, readBy }`,
  made by `makeClass`). The user's scouts read it early (`readClass`, again
  if the user changes clubs) and finally when `makeDraft` takes it over at the
  offseason; the watch list carries to Draft Day. Shown by DraftMode.js's big
  board and in the Scouting map's region panels.
- Scouting regions (staff.js `REGIONS`): Canada and the US by league (whl, ohl,
  qmjhl, ushl, ncaa, ntdp, prep), Europe by country (swe, fin, rus, eur).
  `regionOf` reads a prospect's club league; saves from before the split
  (`chl`/`usa`) migrate via `splitRegions` (`lg.staff.amv` 2). The map shows
  provinces and states grouped by league (Natural Earth admin-1).
- What the user knows about each prospect in the class: `p.kn` (0-1),
  started by `startKnowledge`, grown daily by `dayKnowledge` where scouts
  cover him (gm.js `scoutingDay`), and by events. Reads use stable per-prospect
  noise (`stableU`) so they settle as knowledge grows; they refresh weekly.
  Ratings show as `knownRange`s (and `seenOvr`) until he's drafted. Hidden
  traits `p.tr = { eth, flag }` (work ethic nudges development in
  engine.developPlayer; red flags go with the draft-day sliders), revealed by
  interviews (`interview`, 12 a year once the regular season ends) or deep
  knowledge (`traitsKnown`). Events (`SCOUT_EVENTS`: World Juniors, Top
  Prospects Game, U18 Worlds) take a few scouts each (`sendToEvent`).
  reports.js writes the scouting report (type, strengths, concerns, NHL
  comparables) from the ratings as known.
- Boom-or-bust prospects (`p.raw = { hi, lo, done }`, made in gm.js makeDraft,
  4-6 a class from consensus ranks 65-220): Elite hidden upside, low
  likelihood, a modest consensus projection so they go late. Their ceiling
  stays at `lo` until a breakthrough roll in engine `developPlayer` (each
  summer through `RAW_LAST_AGE` 22; odds `breakthroughChance` from `cm.devY`
  and `cm.scoutDev`), then jumps to `hi`. staff.js `scoutRead` sees the
  upside (`sv.raw`) with sharp scouting or regional coverage; potential.js
  `rescout` leaves them alone until settled. News logs as type `dev`.
- AI general managers (gm.js `GM_TRAITS`, `lg.fo.gms`): the real 2026-27 GMs
  (`REAL_GMS`, checked October 2026; update it as front offices change, and
  keep about 8 `aggressive`, since that trait sets AI trade volume), with
  tendencies read from their reputations; careers from before get them once
  (`lg.fo.realGms`), keeping relationships. Each has 1-2
  tendencies that tilt `sideValue` and the acceptance bar in `evaluateTrade`,
  plus a relationship with the user (`rel`, moved by trades and lowballs,
  doubled for loyal GMs) and patience. `negotiate` returns accept / counter /
  reject / closed; `aiOffer` sends the user offers (`lg.fo.offers`).
  The trade screen shows each asset's `assetValue` (one piece with the GM's
  tilts, without sideValue's roster-fit adjustments) as a `valueFill` bar (log scale, full at a prime 90+ star)
  and a `valueTier` word, so the estimates won't sum exactly to the verdict.
- **Contracts are generated unless real ones are imported.** The NHL API has no
  salary data and the cap sites forbid scraping, so
  `src/lib/sim/data/contracts.json` is empty by default. To use real cap hits,
  get a CSV you're allowed to use and run
  `node scripts/import-sim-contracts.js file.csv` (columns documented in the
  script), then start a New career.
- Long-run health was checked by simming 10 full seasons with every club run by
  the AI: dressed players stay ~28 years old and ~80 OVR, 12-41 trades a
  season, nobody over the cap, saves ~1.1MB after 10 years. Re-run that check
  (all-AI league through `beginOffseason`/`finishDraft`/`finishResign`/
  `startSeason`) if you change values, the draft or development.
- `src/components/sim/*` — the UI. The league lives in a ref and is mutated in
  place, then saved to localStorage (`nhl-sim-league-v2`); a live game is only
  committed when the user presses Continue. `Sidebar.js` is the navigation;
  front-office pages are `RosterView`, `TradeView`, `TeamsView`,
  `FreeAgentsView`, `DraftView`, `OffseasonView`, `TransactionsView`.
- Two pages are full-screen modes that `Simulator.js` early-returns instead
  of the sidebar layout: Draft Day (`DraftDay.js`, while the draft is on) and
  Facilities (`FacilitiesMode.js`, whenever the `facilities` tab is chosen).
  Draft Day is checked first. Facilities mode has its own top bar (club,
  funds, current project, views: map / buildings / land / Trophy room) and
  exits to the tab the user came from via the Exit button or Escape (Escape
  leaves a building interior first). There are no sim controls inside it.
  `FacilitiesView.js`'s page component is driven by the mode (`view`,
  `inside`); the map stays mounted, hidden, under the list views so picking
  from a list flies the camera there.
- Calendar days vs slates: the engine plays ~91 slates spread over Oct-Apr
  (calendar.js `dayDate`), so most calendar days are off days. Today is
  `currentDate(lg)`: the next slate's date, or an off day stored in `lg.cal`
  by `E.simToDate(lg, date)` (sims every slate dated before `date`). `lg.cal`
  is never cleared; it just stops counting once a sim passes it. Use
  `isToday(lg, d)`, not `d === lg.day`, for "tonight". Simulator's `run`
  takes 'simDay' / 'sim7' (calendar days) and 'simTo' with a UTC ms target;
  Clicking a future date on Home's calendar opens `SimPopover` ("Sim to this
  date", and "Sim through this game" on a game day); `DayPanel` below the
  calendar shows the clicked day's game and the league's slate.
- Draft tab outside Draft Day is a full-screen mode (`DraftMode.js`, like
  Facilities; Simulator early-returns it for tab 'draft' when the phase isn't
  'draft', and Draft Day wins during the draft). Views: Big board (the next
  class by consensus rank with tier dividers, your projected picks marked,
  filters, and a detail panel: scouting report, rating ranges, character,
  interview), Mock draft (two rounds), Your picks and History (past first
  rounds, everyone the club drafted). Projections use "if the season ended
  today" order (`orderToday`, worst points % first), not `projectedSlot`.
  DraftView.js is now only a stub for OffseasonView. The club's prospects are
  on the Roster & Cap page (`RosterView` `YourProspects`), a `ui.js`
  `Collapsible` (remembers open/closed per id in localStorage,
  `nhl-sim-open:<id>`).
- Live game extras (`LiveGame.js`): `step` records `g.ice` (ids on the ice
  per side) and each shot's `pid` and `tt` (ticks into the game). The canvas
  draws jersey numbers (`p.no`; generated players have none), a name tag on
  the puck carrier, and a goal burst (`anim.burst`); it records `anim.hits`
  so the pointer can show `HoverCard`. Around it: `ScoreSide` and `Momentum`
  in the scoreboard, `GoalItem` cards in the play-by-play, one `TeamBench`
  on the left behind an away/home switch (lines with numbers, on-ice players
  lit), the play-by-play in the right column as tall as the rink, a `LeagueTicker` of the
  night's other games, and a once-a-period "Rally the crowd" for home games
  (cosmetic). LiveGame renders itself as a full-screen fixed overlay (z-60,
  body scroll locked) with a browser Fullscreen API toggle; the rink is sized
  to the viewport height, capped at 1060px wide
  (`min(1060px, max(560px, calc((100dvh - 300px) * 280 / 165)))`).
- Staff photos: `staff.js` `staffPhoto(p)` is the one place they're chosen.
  Real coaches by name (`COACH_PHOTOS`, public/PlayerImages/coaches); scouts
  (roles `am` and `sc`) get one of `SCOUT_PHOTOS` (public/PlayerImages/scouts/
  scout-1..8.png), picked by a hash of their id; everyone else Default.jpg.
- Forward lines are LW-C-RW in threes (`t.fwd` slot i plays `E.slotPos(i)`;
  data positions are C, L, R). `autoLines` dresses the 12 best forwards (a
  natural C within 8 points dresses ahead of the weakest winger, up to four
  Cs) and `arrangeForwards` puts centres in the middle and wingers on their
  side. Removing a player goes through gm.js `removeFromTeam`: his column
  moves up a line and the best reserve for that position takes the bottom
  slot, so the list never shifts sideways. The Lines page flags "Playing C"
  and "Off wing". Cards colour the OVR by `currentTier` (`OVR_TONE`); each line
  and pair label (`LineLabel`) shows avg OVR, league rank for that line
  slot and `chemistry` notes; `MiniRink` (sticky, right of the lineup) draws the chosen
  line + pair lined up for a centre-ice faceoff (`CentreIce`, an SVG) and
  its players are clickable for swaps.
- Rating scale 2 (new careers; `lg.scale`, engine `SCALE` / `useScale`, set by
  newLeague, gm.ensureFrontOffice and assembleLeague). ratings.js maps each
  attribute's NHL percentile onto a bell curve (`curveOf`: 50th = 80, 90th
  ~88, 99th ~94, weakest ~68; ties take the middle rank), D shooting and
  playmaking centred at 76; OFF stays on the old linear scale (the engine is
  calibrated on it). Three seasons (weights 1 / 0.6 / 0.35), totals scaled to
  the real games played, trust by real games (Barkov, injured 2025-26, rates
  from 2024-25). Scoring floors from the best 40+ game season of the three
  (per 82): 100-point forwards are elite, 50-point D strong. D defence leans
  on total ice time, PK time, blocks per game, +/- and takeaways. Tiers use
  `CUTS_2` (Impact 84, NHL Regular 79) and pedigree ceilings go through
  `toScale2`; prospects' current ratings stay on the old, lower numbers.
  Engine: `TUNING.scale2Shot` (shot volume) and `scale2Spread` (stars' share
  of shots and assists) apply only on scale 2; systems use `mid2`. Old
  careers stay on scale 1 and play exactly as before. Aging now holds to 32
  (`AGE_CURVES`, both scales).
- Hockey sense (`at.iq`, "Hockey sense", the 7th attribute): ratings.js builds
  it from takeaways/giveaways (25%), coach trust = EV + PK ice time (25%),
  on-ice +/- (15%), experience = age peaking 28-34 plus games (15%) and
  vision = assists/60 (20%), as a percentile like the others. It counts
  ~9-10% of OVR and drives the 1-2-2, 1-3-1 and zone fits. Late-bloomer
  aging curve (`AGE_CURVES.iq`). Players without it (saves, cached data)
  get `estimateIq` (defence/playmaking blend, age-nudged, minus 4 to match
  the real median) via `ensureHockeySense` in gm.js ensureFrontOffice, which
  also recomputes every OVR; `iqOf` reads it with that fallback. The
  league route caches built leagues: use /api/sim/league?refresh=1 after
  changing ratings.js. System `mid`s are calibrated on the real-stats
  league.
- Forechecking (engine.js `FORECHECKS`: 1-2-2, 2-1-2, 1-3-1, lwl): each has
  attribute weights `w`, a league-average fit `mid` and `good`/`poor` effects
  [own shot rate, shots allowed]; `fcFit` scores the forwards on the ice,
  `fcEff` puts it on -1..1 (6 points either side of `mid`). Applied in `step`
  at even strength only (`fcMul`). The user's club plays `t.forecheck`
  (default 1-2-2; Lines page `ForecheckPicker`, and the live coach panel);
  AI clubs play `bestForecheck`, memoised per game on `g.fc`. Calibrated so
  league scoring stays about 6 goals a game.
- Defensive coverage (engine.js `COVERAGES`: man, zone): same shape as the
  forecheck, but all five skaters count (`covFit`) and the effects are on
  the other side's attack: [shots against, goal chance against] at even
  strength, plus `pim` on the club's own penalty rate. Man is high-risk
  high-reward, zone steady; calibrated so an average club is about even and
  AI clubs (`bestCoverage`, memoised on `g.cov`) split between them. The
  user's `t.coverage` defaults to zone. Game plan, forecheck and coverage
  live on the Lines tab's Strategy section (a strip on the lineup links to
  it) and in the live coach panel.
- Line identities and chemistry (engine.js `unitProfile`, `LINE_IDENTITIES`,
  `PAIR_IDENTITIES`): each forward line gets an identity (scoring, shutdown,
  rush, energy, two-way) from its players' attribute z-scores against the
  league's dressed forwards (`styleNorms`, memoised per sim day); each pair one
  of puck mover + shutdown, shutdown, offensive. Chemistry notes (off wing,
  winger at centre, playmaker + finisher, no finisher, D handedness) add
  effects. Effects are [shots, allow, q, qa, pim, draw] fractions, summed per
  forward line x pair and capped at +/-20% (`linesOf` -> `L.UX`), applied at
  5-on-5 only; a rush line loses half its edge against a 1-3-1. Every identity
  trades something. `TUNING.unitWeight` scales them all (0 = off). Adding them
  moved base rates (see engine.js header); re-check calibration after changing
  any effect. Handedness is `p.sh` from the roster feed; `handOf` falls back to
  a hash of the id; old saves backfill once via `mergeHandedness` (`lg.shv`).
  `autoLines` puts each D on his forehand side (`sidePairs`).
- Power-play and penalty-kill strategies (engine.js `PP_SYSTEMS`
  1-3-1 / umbrella / overload, `PK_SYSTEMS` box / diamond / pressure): like
  the forecheck, each is scored on the skaters on the ice (`stFit`, weights
  `w`, -1..1 around the league-average `mid2`) and lerps between `poor` and
  `good` effects: PP shots and goal chance; PK shots against, chance against
  and shorthanded shots. Applied in `step`/`shot` only during a real power
  play. The user plays `t.ppSys` / `t.pkSys`; AI clubs `bestPp` / `bestPk` on
  their first unit (memoised on `g.pps` / `g.pks`). `TUNING.stWeight` scales
  them (0 = off); adding them moved ppGoalMult (engine.js header). The editor
  picks them (StrategyPicker) and each has its own formation of spots.
- Power play / penalty kill editor (`SpecialTeamsRink.js`, used by LinesView):
  each unit on public/rinkPNG.png with named spots (1-3-1 on the PP, a box
  on the PK). Unit index j is spot j (`SPOTS`). Drag and drop (HTML5, payload
  {id} from the bench or {slot} from a spot) or click-then-click. Each spot
  has a `fit` from the player's attributes; guidance only, the engine
  doesn't read spots. "Arrange by fit" tries every ordering of the unit.
- League Stats tab (sidebar key still 'leaders'; `LeadersView.js`): one
  sortable table of every skater or goalie, filtered by period, team,
  position and name, with a team strip when one club is picked. Rate stats
  (SV%, GAA, P/GP, SH%) rank only players with a third of the most games.
- The AHL (`src/lib/sim/ahl.js`, UI `AhlView.js`, the Farm team tab): every
  club's real 2026-27 affiliate (`AFFILIATES`, four divisions) plays a
  72-game season on 72 of the NHL's slates, from gm.js's day hook (`ahlDay`).
  The affiliate's roster is the club's minor leaguers, `t.pros`. Games are a
  quick statistical model (`playAhlGame`, `AHL_TUNING`), not the engine, so
  they cost little; each player's line is `p.ah` (playoffs `p.ahp`, with
  `toi`, his summed ice-time share), archived to compact rows in `p.ahh`
  (`ahlHistRow` reads them) by `closeAhlSeason` in gm.js `startSeason`. The
  Calder Cup (simplified: top four per division, best-of-five then
  best-of-seven) is played whole the day the NHL regular season ends.
  State: `lg.ahl` (`rec`, `days`, `po`, `hist`, `log` for the user's games).
  Real rosters: the league route pulls the AHL's own feed (HockeyTech
  "modulekit" at lscluster.hockeytech.com, the feed theahl.com runs on:
  undocumented, public key from the AHL's site, may change without notice):
  views `seasons`, `teamsbyseason`, `roster` (x32; `status` NHL / AHL / PTO
  is the contract type; join to stats on roster `id` = stats `player_id`)
  and `statviewtype` `topscorers` / `topgoalies` for last season. It's
  fetched before `assembleLeague` so AHL players with NHL games (matched by
  name via `wanted` -> `nhlByName`, which dbStats.js supports by joining
  `player_profiles.full_name`) keep their NHL ratings. `assembleAhl.js`
  rates the rest against each other (shrunk points per game or save %,
  percentile -> curve around the same anchor as `depthLevel`, `AHL_RATING`)
  because a straight NHLe conversion inflates AHL veterans; drops anyone on
  an NHL roster (name + birth year). newLeague keeps them as `lg.ahlSeed`;
  gm.js `seedAffiliates` places them (NHL status: an ELC if young and
  drafted, else a deal at most the buried allowance; else `p.ahlc`), and
  `fillAffiliates` only fills gaps (~26 players league-wide). `p.ar` is the
  real AHL line, shown on the profile. The feed failing is never fatal: the
  league builds without it and depth is generated (`ahlSource` says which).
  Rosters are kept playable by gm.js `fillAffiliates` (to `AHL_MIN` per
  position) with AHL depth players: `p.ahlc`, no NHL contract, not
  tradeable (`tradable`), not counted in the trade body check, status 'AHL',
  rated from the league's own NHL depth (`depthLevel`, so either rating
  scale works); called up they sign one year at the minimum (`ensureElc`);
  each summer the older ones and a fifth of the rest are replaced. Young
  players develop by AHL ice time (`iceTime`) plus the AHL coach (staff.js
  role `ahl`, tier H, in Player development; `t.cm.ahl`, weight 0 on the
  department, so the NHL side is unchanged).
  Waivers (gm.js): in the regular season, sending down a player who isn't
  `waiverExempt` (21 and under, goalies 22; ELC with under 80 NHL games, 60
  for goalies, counting `p.real.gp` and sim seasons; AHL deals and unsigned
  prospects) puts him on the wire for a day (`p.wv`, `lg.fo.waivers`); the
  worst club by points % that wants him (`aiWants`, at most `AI_CLAIMS` a
  season per club, or the user via `claimOffWaivers`) gets him at
  `resolveWaivers`. AI clubs' own roster trims go through it too. Not during
  career setup (`waiversApply` needs `lg.ahl`). Measured on three all-AI
  seasons: 20-35 claims a season, AI trades unchanged (25-34), save about
  0.2 MB bigger (depth players), AHL history a few KB a season.
- Box scores: `applyResult` stores `engine.boxScore(lg, g)` on each of the user's
  regular-season schedule entries (`gr.box`, ~2.3 KB; gone when `lg.games` is
  rebuilt next season), for quick-simmed and live games alike. `BoxScore.js`
  shows it; clicking a played game on the Home calendar opens it. Games
  played before this existed have no `box` and the modal says so.
- Home (`HomeView.js`): the next-game card (`HomeGameCard`) sends the user to
  the Game Day tab to play live (it doesn't start a live game itself) and
  holds the sim buttons. The GM desk has the Assistant GM
  (`src/lib/sim/assistant.js`): a fixed helper with no rating or salary whose
  name is derived from the club. `assistantTasks` returns the jobs it can do
  now (cap, resign, build, scouts, events) with a pitch each; `delegate` /
  `delegateAll` run them through the ordinary gm/staff/facilities functions
  and store the report on `lg.fo.asst`, shown by `assistantReport` for the
  rest of that day. It never trades or accepts offers. `facilities.js`
  `bestProject` is shared with the AI clubs.

## Before running a bulk NHL data harvest

The NHL API rate-limits hard: **429 with `Retry-After: ~42s`**. This already
bit us — ~140 requests at concurrency 6 tripped it partway through, and the
harvest returned *partial* data whose surviving rows were the early (top of
list) ones. That biased sample produced a plausible but wrong correlation
(0.064 vs the true 0.207). **A throttled-out harvest fails into bad
statistics, not an obvious error** — always check your row count and the
range of the returned sample before trusting it.

Use `research/speed-vs-shots/scripts/1-fetch-edge.js` as the template:
concurrency 2, ~400ms stagger, retries honouring `Retry-After`, and a disk
cache so re-runs don't re-request.

Two findings worth knowing before proposing analysis on Edge data:

- Top skating speed is a weak predictor of almost everything — it's an
  extreme-value stat (one fastest burst per season). `burstsOver20` and
  distance-per-game are far more useful. See `research/speed-vs-shots/`.
- Edge season totals (distance, bursts) must be rate-adjusted before being
  compared against per-game rates; distance-as-total correlates with games
  played at r=0.69.
