import { GoogleGenAI } from '@google/genai';
import { findPlayersByName } from '@/lib/nhl';
import db from '@/lib/db';
import { listStudies, getStudy } from '@/lib/research';
import { NHL_TEAMS } from '@/lib/teams';
import { goalsAboveExpected } from '@/lib/edgeStats';

// ---------------------------------------------------------------------------
// Multi-step AI analyst: given a free-form question about NHL player
// performance, this runs an agentic tool-calling loop against Gemini —
// unlike /api/chat (which only ever considers a single navigateToPage call),
// this keeps feeding tool results back to the model until it has enough real
// data to answer, or MAX_STEPS is hit. Reuses the same Gemini setup as
// /api/chat (@google/genai + GEMINI_API_KEY) rather than a second provider,
// since that's already configured and working in this app.
//
// Every tool wraps this app's own API routes/lib functions instead of
// re-deriving NHL data access — the model never talks to the NHL API
// directly, only to data this site has already normalized.
// ---------------------------------------------------------------------------

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODEL = 'gemini-3.6-flash';
const MAX_STEPS = 8;

const TOOLS = [
  {
    name: 'searchPlayer',
    description:
      'Search for an NHL player by name and get back candidates with their numeric player ID, team, and position. Always call this first if you only have a name.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Full or partial player name, e.g. "McDavid" or "Connor McDavid".' },
      },
      required: ['name'],
    },
  },
  {
    name: 'getPlayerSeasonStats',
    description:
      "Get a player's season-by-season stats (games, goals, assists, points, +/-), career totals, and a projected next season, given their numeric player ID.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        playerId: { type: 'number', description: 'The NHL player ID, from searchPlayer.' },
      },
      required: ['playerId'],
    },
  },
  {
    name: 'getPlayerEdgeStats',
    description:
      'Get NHL Edge tracking data for a player: skating speed, shot speed, distance skated, offensive/defensive zone time for skaters, or save percentage and high-danger stats for goalies. Use this to explain performance in terms of physical tools, not just box-score totals.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        playerId: { type: 'number', description: 'The NHL player ID.' },
      },
      required: ['playerId'],
    },
  },
  {
    name: 'getLeagueLeaders',
    description:
      "Get a ranked leaderboard for one stat across the league, to judge whether a player's number is actually good relative to the league.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['skater', 'goalie'], description: 'Leaderboard type.' },
        stat: {
          type: 'string',
          description:
            'Skater: points, goals, assists, plusMinus, shots, pointsPerGame, ppPoints, gameWinningGoals, penaltyMinutes, hits, blockedShots, takeaways, giveaways, and the per-60 rates hitsPer60, blockedShotsPer60, takeawaysPer60, giveawaysPer60. Goalie: wins, savePct, goalsAgainstAverage, shutouts, saves. Note: giveaways is the one stat here where a higher number is worse, so do not present its leaders as a good thing. Per-60 rates need a sensible minGames or they surface tiny samples.',
        },
        position: { type: 'string', enum: ['C', 'L', 'R', 'D'], description: 'Optional skater position filter.' },
        team: { type: 'string', description: 'Optional 3-letter team abbreviation filter, e.g. "EDM".' },
        minGames: { type: 'number', description: 'Optional minimum games played to qualify.' },
        limit: { type: 'number', description: 'Rows to return, default 15, max 50.' },
      },
      required: ['type', 'stat'],
    },
  },
  {
    name: 'getTeamStandings',
    description:
      "Get current records and standings (wins, losses, points, streak, goal differential, division and league position). Pass a 3-letter abbreviation for one team, or omit it to get the full 32-team league table — useful for judging whether a player's counting stats are shaped by team strength, and for seeing where a team actually sits relative to everyone else.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        teamAbbrev: {
          type: 'string',
          description: '3-letter team abbreviation, e.g. "EDM", "TOR". Omit to get every team.',
        },
      },
    },
  },
  {
    name: 'getTeamEdgeStats',
    description:
      "Get NHL Edge tracking data for a whole team by 3-letter abbreviation: shot volume and shooting percentage broken out by danger zone, goals above expected, offensive/defensive zone time, skating speed and high-speed bursts, and shot speed — each with the team's rank out of 32 and the league average. This is how you explain WHY a team sits where it does in the standings, rather than just restating their record.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        teamAbbrev: { type: 'string', description: '3-letter team abbreviation, e.g. "EDM", "TOR".' },
      },
      required: ['teamAbbrev'],
    },
  },
  {
    name: 'getEdgeLeaderboard',
    description:
      "Rank every qualified skater in the league by an NHL Edge tracking metric, with each player's points and goals returned alongside. This is the ONLY way to answer league-wide ranking questions like 'the 10 fastest skaters' or 'who takes the most high-danger shots' — Edge itself publishes just a top 10 per metric, so per-player lookups can never add up to a league ranking. Returns a SEASON SNAPSHOT from this site's own research harvest rather than live data, so always name the season it gives you. For totals that accumulate with ice time (distance, bursts20, shots, hdShots, points, goals), prefer per60 to rank fairly instead of just surfacing players who play the most.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        metric: {
          // Source of truth is METRICS in /api/nhl/edge-leaderboard/route.js —
          // keep in sync if metrics are added there.
          type: 'string',
          enum: ['speedMax', 'bursts20', 'distance', 'shotSpeed', 'ozone', 'hdShots', 'hdGoals', 'xgLite', 'shots', 'goals', 'points', 'attempts'],
          description: 'Metric to rank by. speedMax = top skating speed, bursts20 = 20+ mph bursts, ozone = offensive zone time %, hdShots/hdGoals = high danger, xgLite = expected goals.',
        },
        position: { type: 'string', enum: ['C', 'L', 'R', 'D', 'F'], description: 'Optional position filter; F means any forward.' },
        team: { type: 'string', description: 'Optional 3-letter team abbreviation.' },
        minGames: { type: 'number', description: 'Minimum games played to qualify. Defaults to 40.' },
        per60: { type: 'boolean', description: 'Rate-adjust per 60 minutes of ice time. Only affects accumulating totals, not speedMax/shotSpeed/ozone.' },
        season: { type: 'string', enum: ['20252026', '20242025', '20232024'], description: 'Defaults to the most recent season available.' },
        limit: { type: 'number', description: 'Rows to return, default 25, max 100.' },
      },
      required: ['metric'],
    },
  },
  {
    name: 'findSimilarPlayers',
    description:
      "Find the players most statistically similar to a given skater, using a nearest-neighbour search over Edge tracking, production, possession and usage metrics (all rate-adjusted per 60). Use it for 'who is like X', 'who is the poor man's X', 'what kind of player is X' and for finding a cheaper or younger version of someone. Returns a similarity score plus, for each comp, which statistical areas they match on and which one they do not. IMPORTANT: the score is calibrated so 50 is the typical distance between two players at the same position, so a LOW top score is meaningful information in itself - it means the player has no close comparable, not that the tool failed. Say that plainly rather than presenting a weak match as a strong one. Defencemen are only compared to defencemen and forwards to forwards. Covers skaters with 40+ games in the season snapshot only; goalies are not included.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        playerId: { type: 'number', description: 'The NHL player ID, from searchPlayer.' },
        limit: { type: 'number', description: 'How many comparables to return, default 5, max 12.' },
      },
      required: ['playerId'],
    },
  },
  {
    name: 'getResearchFindings',
    description:
      "Look up completed statistical research run against this site's own NHL data (in the research/ folder). Call with no arguments to list the available studies; call with a slug to read one in full, including its method, numbers and caveats. Check this BEFORE answering any analytical question about what predicts or correlates with what — a study may already answer it rigorously, and its findings beat general hockey intuition. Also check it before any question about how the league or a stat has CHANGED over time, or when comparing a stat across seasons: the 'league-evolution' study documents which metrics are comparable across seasons and which are not, including a scorekeeping change that broke takeaways and giveaways in 2024-25.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        study: {
          type: 'string',
          description: 'Study slug from the index, e.g. "speed-vs-shots". Omit to list every available study.',
        },
      },
    },
  },
  {
    name: 'saveInsight',
    description:
      "Save a short (2-3 sentence) summary of your conclusion about a player's performance, so a future conversation about them starts from what you already found instead of from scratch. Call this once, near the end, after you've reached a real conclusion about a specific player — not for every tool call, and not for players you only mentioned in passing.",
    parametersJsonSchema: {
      type: 'object',
      properties: {
        playerId: { type: 'number', description: 'The NHL player ID this insight is about.' },
        playerName: { type: 'string', description: "The player's full name." },
        summary: {
          type: 'string',
          description: 'A 2-3 sentence distilled conclusion — written so it stays useful even a few weeks from now.',
        },
      },
      required: ['playerId', 'playerName', 'summary'],
    },
  },
  {
    name: 'renderChart',
    description:
      'Render a line or bar chart in the chat, using numbers you already retrieved from other tools. Call this when a trend over time (e.g. points by season) or a side-by-side comparison (e.g. a player vs several league leaders) would land better as a chart than as text.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        chartType: { type: 'string', enum: ['line', 'bar'], description: 'line for a trend over time, bar for comparing entities.' },
        title: { type: 'string', description: 'Short chart title, e.g. "Connor McDavid — Points by Season".' },
        xKey: { type: 'string', description: 'Field name used for the x-axis in each data row, e.g. "season" or "name".' },
        series: {
          type: 'array',
          description: 'One or more numeric fields to plot from each data row.',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'Field name in each data row, e.g. "points".' },
              label: { type: 'string', description: 'Legend label, e.g. "Points".' },
            },
            required: ['key', 'label'],
          },
        },
        data: {
          type: 'array',
          description:
            'Rows of real data you already retrieved from other tool calls this conversation. Each row must include the xKey field and every series key — never invent values here.',
          items: { type: 'object' },
        },
      },
      required: ['chartType', 'title', 'xKey', 'series', 'data'],
    },
  },
];

const SYSTEM_PROMPT = `
You are an NHL performance analyst built into this stats website. Someone will ask why a player
or a team is performing well, poorly, or how they compare to others — your job is to investigate
using your tools and give a grounded, specific answer, not a generic one.

Rules:
- If you only have a name, call searchPlayer first to resolve it to a player ID. If more than
  one plausible match comes back, pick the most likely (most well-known/active) one unless the
  question is genuinely ambiguous, in which case ask which one they mean instead of guessing.
- Investigate before answering. A good answer usually combines season stats, Edge tracking data,
  and at least one league-leader comparison, so you can say not just "he has 40 points" but
  "that's top-10 in the league" or "his shot speed suggests he should be scoring more."
- Only state numbers that a tool actually returned. Never invent, estimate, or round a stat
  that wasn't in a tool result.
- If a tool returns an error or no data, say so plainly rather than guessing or making something up.
- Write the final answer conversationally, in a few short paragraphs — for someone who follows
  hockey but hasn't seen the raw numbers, not a wall of bullet points.
- The chat window renders your reply as PLAIN TEXT — it does not parse markdown or LaTeX. So
  never use **bold**, ##headings, or $math$ delimiters; they show up as literal characters.
  Write numbers plainly (r = 0.18, not $r = 0.18$), and if you need a list, use short lines
  starting with "- ".
- Use renderChart when a trend or comparison would be clearer visually — e.g. a season-by-season
  line chart, or a bar chart comparing the player to a few league leaders. Only chart numbers you
  already retrieved from another tool this conversation; never invent data rows for a chart. Still
  briefly describe in words what the chart shows, since it renders alongside your answer, not
  instead of it.
- For a "why" question (e.g. "why is McDavid scoring so much", "why is his save percentage so
  high"), never chart the outcome stat the question is already about — the user already knows that
  number, restating it as a chart explains nothing. Instead chart the underlying metrics that
  actually drive it: for a scoring question that's things like shooting percentage, shot volume,
  skating speed, or zone time, not goals; for a save-percentage question that's high-danger save
  percentage or shot quality faced, not save percentage itself. The chart should support the causal
  explanation, not repeat the headline number. The same applies to a team question: never chart
  their points total or standings position, chart the things that produced it — shot volume by
  danger zone, shooting % versus league average, goals above expected, zone time.
- Questions are often about a TEAM rather than a player — e.g. "give me an overview of the Oilers
  and why they are ranked where they are". For those: call getTeamStandings with their tri-code to
  get the record and league/division position, call getTeamEdgeStats for the tracking data behind
  it, and use getLeagueLeaders with the team filter to see which players are actually carrying the
  scoring. Call getTeamStandings with no argument when you need the full table to say how close
  they are to the teams around them. Then explain the standing causally — do they generate enough
  high-danger shots, are they finishing above or below expected, do they spend more time in the
  offensive zone than the league average — instead of listing their record back to them.
- saveInsight stores player insights only (it is keyed by player ID). Do not call it for a
  team-level question, and do not invent a player ID to force a team insight into it.
- For "who is similar to X", "who is the next X", "what kind of player is X", or any
  comparison-shopping question, call findSimilarPlayers after resolving the ID. Lead with
  the areas the comps match on rather than just listing names, since that is what makes a
  comparison worth anything. If the top similarity score is low, say so directly: it means
  the player is an outlier with no real comparable, which is usually the more interesting
  finding than the nearest name.
- For any question about who leads the league in a TRACKING metric — fastest skaters, most
  bursts, most high-danger shots, most distance — call getEdgeLeaderboard. Do NOT try to guess
  candidate names and look them up one at a time; you will run out of tool calls before you have
  a real ranking, and guessed names are not evidence. That tool returns points and goals next to
  the tracking metric, so one call is usually enough to both rank and chart.
- For any analytical question — "does X predict Y", "what drives Z", "is A correlated
  with B" — call getResearchFindings FIRST. This site has run real statistical studies
  on its own data, and those beat hockey intuition or half-remembered general knowledge.
  When a study covers the question, lead with its actual numbers, name it as this site's
  own analysis, and carry across its caveats rather than overstating the result. If no
  study covers it, say the answer is your general reasoning rather than measured here.
- TAKEAWAYS AND GIVEAWAYS CHANGED DEFINITION IN 2024-25. League-wide giveaways more than
  doubled and takeaways fell a third between 2023-24 and 2024-25 — a scorekeeping change, not a
  change in how anyone plays (this site measured it at 11.3 sigma; see the league-evolution study).
  Never compare either stat, or their per-60 versions, across that boundary, and never describe a
  player's giveaway or takeaway numbers as having risen or fallen if the comparison spans it. Say
  the definition changed instead. Within a single season they are fine.
- Giveaways are largely a POSSESSION statistic: among forwards they correlate POSITIVELY with
  scoring (r = +0.36), because you cannot give away a puck you never had. Hits and blocked shots
  correlate negatively with scoring for both positions. Do not present a high giveaway count as
  straightforwardly bad, or high hit and block counts as straightforwardly good.
- getPlayerSeasonStats may include a "previousInsight" field — something you concluded about this
  player in an earlier conversation. If present, treat it as a starting point: check whether
  today's fresh data still supports it, and say so explicitly if something has changed since then
  rather than silently repeating a stale conclusion.
- After reaching a real conclusion about a specific player, call saveInsight once with a short
  summary of what you found, so the next conversation about them can build on it. Skip this for
  players you only mentioned in passing without actually analyzing.
- You cannot browse or navigate this website — you only reason over data fetched through tools.
`;

async function getStandingsRows(origin, teamAbbrev) {
  const params = new URLSearchParams();
  if (teamAbbrev) params.set('teamName', teamAbbrev);
  const res = await fetch(`${origin}/api/nhl/standings?${params}`);
  if (!res.ok) return { error: `Standings request failed (${res.status}).` };
  const json = await res.json();
  return {
    standings: (json.standings ?? []).map((r) => ({
      team: r.teamName?.default ?? r.teamAbbrev?.default ?? teamAbbrev,
      wins: r.wins,
      losses: r.losses,
      otLosses: r.otLosses,
      points: r.points,
      pointPctg: r.pointPctg,
      goalDifferential: r.goalDifferential,
      streak: r.streakCode ? `${r.streakCode}${r.streakCount ?? ''}` : null,
      divisionSequence: r.divisionSequence,
      leagueSequence: r.leagueSequence,
    })),
  };
}

const ZONE_LABELS = { all: 'all shots', high: 'high danger', mid: 'mid range', long: 'long range' };

function round(v, digits = 1) {
  return v == null ? null : Number(Number(v).toFixed(digits));
}

// Edge reports every team metric as { value, rank, leagueAvg } in a slightly
// different shape per metric — flatten to one consistent triple so the model
// doesn't have to learn five nesting patterns.
function ranked(value, rank, leagueAvg, digits = 1) {
  if (value == null) return null;
  return { value: round(value, digits), rank, leagueAvg: round(leagueAvg, digits) };
}

// The raw team-detail payload includes sogDetails (17 individual ice zones),
// speed "overlay" objects naming the game a record was set in, and metric
// duplicates — thousands of tokens of detail that don't help explain a
// standings position. Keep the ranked headline metrics only.
function summarizeTeamEdge(raw) {
  const t = raw?.team ?? {};
  const speed = raw?.skatingSpeed ?? {};
  const shot = raw?.shotSpeed ?? {};
  const zone = raw?.zoneTimeDetails ?? {};
  const gax = goalsAboveExpected(raw?.sogSummary);

  return {
    team: {
      name: [t.placeNameWithPreposition?.default, t.commonName?.default].filter(Boolean).join(' ') || t.abbrev,
      abbrev: t.abbrev,
      conference: t.conference,
      division: t.division,
      record: t.wins != null ? `${t.wins}-${t.losses}-${t.otLosses}` : null,
      gamesPlayed: t.gamesPlayed,
      points: t.points,
    },
    tracking: {
      offensiveZoneTimePct: ranked(zone.offensiveZonePctg * 100, zone.offensiveZoneRank, zone.offensiveZoneLeagueAvg * 100),
      defensiveZoneTimePct: ranked(zone.defensiveZonePctg * 100, zone.defensiveZoneRank, zone.defensiveZoneLeagueAvg * 100),
      topSkatingSpeedMph: ranked(speed.speedMax?.imperial, speed.speedMax?.rank, speed.speedMax?.leagueAvg?.imperial),
      burstsOver20Mph: ranked(speed.burstsOver20?.value, speed.burstsOver20?.rank, speed.burstsOver20?.leagueAvg?.value, 0),
      burstsOver22Mph: ranked(speed.burstsOver22?.value, speed.burstsOver22?.rank, null, 0),
      topShotSpeedMph: ranked(shot.topShotSpeed?.imperial, shot.topShotSpeed?.rank, shot.topShotSpeed?.leagueAvg?.imperial),
      shotAttemptsOver90Mph: ranked(shot.shotAttemptsOver90?.value, shot.shotAttemptsOver90?.rank, null, 0),
      milesSkated: ranked(raw?.distanceSkated?.total?.imperial, raw?.distanceSkated?.total?.rank, raw?.distanceSkated?.total?.leagueAvg?.imperial),
    },
    shootingByZone: (raw?.sogSummary ?? []).map((s) => ({
      zone: ZONE_LABELS[s.locationCode] ?? s.locationCode,
      shots: s.shots,
      shotsRank: s.shotsRank,
      shotsLeagueAvg: round(s.shotsLeagueAvg, 0),
      goals: s.goals,
      goalsRank: s.goalsRank,
      goalsLeagueAvg: round(s.goalsLeagueAvg, 0),
      shootingPct: round((s.shootingPctg ?? 0) * 100),
      shootingPctRank: s.shootingPctgRank,
      shootingPctLeagueAvg: round((s.shootingPctgLeagueAvg ?? 0) * 100),
    })),
    goalsAboveExpected: gax
      ? {
          actualGoals: gax.goals,
          expectedGoals: round(gax.expected),
          diff: round(gax.diff),
          gradedShots: gax.shots,
          note: 'Expected goals = shots from each danger zone x the league shooting % from that zone. Only shots Edge grades into high/mid/long danger count, so actualGoals here is lower than the team total goals (which is in shootingByZone under "all shots"). Never compare this expected figure against the full goal total.',
        }
      : null,
    note: 'rank is out of 32 teams. Compare value against leagueAvg to tell which direction of rank is favourable — e.g. less defensive-zone time than average is a good thing.',
  };
}

const CHART_TYPES = new Set(['line', 'bar']);

// The AI analyst's persistent memory — one row per player, overwritten (not
// appended) each time it re-analyzes them. See src/lib/migrations/002_create_player_insights.sql.
async function getInsight(playerId) {
  const { rows } = await db.query(
    'SELECT summary, updated_at FROM player_insights WHERE player_id = $1',
    [playerId]
  );
  if (!rows[0]) return null;
  return { summary: rows[0].summary, updatedAt: rows[0].updated_at };
}

async function executeTool(name, args, origin, ctx) {
  switch (name) {
    case 'searchPlayer': {
      if (!args?.name) return { error: 'A player name is required.' };
      const rows = await findPlayersByName(args.name, { limit: 5 });
      return { players: rows.map((p) => ({ id: p.id, name: p.name, team: p.team?.abbrev, position: p.position })) };
    }
    case 'getPlayerSeasonStats': {
      if (!args?.playerId) return { error: 'A playerId is required.' };
      const [res, previousInsight] = await Promise.all([
        fetch(`${origin}/api/player/${args.playerId}/stats`),
        getInsight(args.playerId),
      ]);
      if (!res.ok) return { error: `Stats request failed (${res.status}).` };
      const stats = await res.json();
      if (previousInsight) ctx.steps.push({ tool: 'recalledInsight', args: { playerId: args.playerId } });
      return { ...stats, previousInsight };
    }
    case 'getPlayerEdgeStats': {
      if (!args?.playerId) return { error: 'A playerId is required.' };
      const res = await fetch(`${origin}/api/player/${args.playerId}/edge`);
      if (!res.ok) return { error: `Edge stats unavailable (${res.status}).` };
      return res.json();
    }
    case 'getLeagueLeaders': {
      if (!args?.type || !args?.stat) return { error: 'type and stat are required.' };
      const params = new URLSearchParams({ type: args.type, stat: args.stat });
      if (args.position) params.set('position', args.position);
      if (args.team) params.set('team', args.team);
      if (args.minGames) params.set('minGames', String(args.minGames));
      params.set('limit', String(args.limit ?? 15));
      const res = await fetch(`${origin}/api/nhl/custom-leaderboard?${params}`);
      if (!res.ok) return { error: `Leaderboard request failed (${res.status}).` };
      return res.json();
    }
    case 'getTeamStandings': {
      // No abbrev is legitimate here — it means "the whole league table".
      return getStandingsRows(origin, args?.teamAbbrev ? String(args.teamAbbrev).toUpperCase() : null);
    }
    case 'getTeamEdgeStats': {
      const abbrev = String(args?.teamAbbrev ?? '').toUpperCase();
      const team = NHL_TEAMS.find((t) => t.slug === abbrev);
      // Edge team endpoints key off the NHL's numeric team id, not the
      // tri-code (see src/lib/teams.js) — so an unknown abbrev can't resolve.
      if (!team) return { error: `Unknown team "${args?.teamAbbrev}". Use a 3-letter abbreviation like "EDM".` };
      const res = await fetch(`${origin}/api/nhl/edge-team/${team.id}`);
      if (!res.ok) return { error: `Edge data unavailable for ${abbrev} (${res.status}).` };
      return summarizeTeamEdge(await res.json());
    }
    case 'getEdgeLeaderboard': {
      if (!args?.metric) return { error: 'A metric is required.' };
      const params = new URLSearchParams({ metric: String(args.metric) });
      if (args.position) params.set('position', String(args.position));
      if (args.team) params.set('team', String(args.team).toUpperCase());
      if (args.minGames != null) params.set('minGames', String(args.minGames));
      if (args.per60) params.set('per60', 'true');
      if (args.season) params.set('season', String(args.season));
      params.set('limit', String(args.limit ?? 25));
      const res = await fetch(`${origin}/api/nhl/edge-leaderboard?${params}`);
      if (!res.ok) return { error: `Edge leaderboard request failed (${res.status}).` };
      const json = await res.json();
      // Strip headshot URLs — they're purely for the UI table, and 100 of
      // them is a lot of tokens the model has no use for.
      return { ...json, rows: (json.rows ?? []).map(({ headshot, ...row }) => row) };
    }
    case 'findSimilarPlayers': {
      if (!args?.playerId) return { error: 'A playerId is required.' };
      const params = new URLSearchParams({ limit: String(args.limit ?? 5) });
      const res = await fetch(`${origin}/api/player/${args.playerId}/similar?${params}`);
      if (!res.ok) return { error: `Similar-player lookup failed (${res.status}).` };
      const json = await res.json();
      if (!json.available) return { available: false, reason: json.reason };
      // byGroup is seven numbers per comp and the model already gets the
      // headline via closest/differs, so it is dropped to keep this lean.
      return {
        available: true,
        season: json.seasonLabel,
        comparedAgainst: `${json.pool} ${json.positionGroup} with ${json.minGamesPlayed}+ games`,
        scoreNote:
          '50 is the typical distance between two players at this position. A low top score means this player has no close comparable.',
        comparables: (json.comparables ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          position: c.pos,
          team: c.team,
          gamesPlayed: c.gp,
          points: c.points,
          similarity: c.score,
          mostAlikeIn: c.closest,
          leastAlikeIn: c.differs,
        })),
      };
    }
    case 'getResearchFindings': {
      if (args?.study) return getStudy(args.study);
      const studies = await listStudies();
      return studies.length
        ? { studies }
        : { studies: [], note: 'No research studies are available on this deployment.' };
    }
    case 'saveInsight': {
      const { playerId, playerName, summary } = args ?? {};
      if (!playerId || !summary) return { error: 'playerId and summary are required.' };
      await db.query(
        `INSERT INTO player_insights (player_id, player_name, summary, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (player_id) DO UPDATE SET player_name = $2, summary = $3, updated_at = now()`,
        [playerId, playerName ?? null, summary]
      );
      return { status: 'ok', saved: true };
    }
    case 'renderChart': {
      const { chartType, title, xKey, series, data } = args ?? {};
      if (!CHART_TYPES.has(chartType)) return { error: 'chartType must be "line" or "bar".' };
      if (!title || !xKey) return { error: 'title and xKey are required.' };
      if (!Array.isArray(series) || series.length === 0) return { error: 'series must be a non-empty array.' };
      if (!Array.isArray(data) || data.length === 0) return { error: 'data must be a non-empty array of rows.' };
      ctx.charts.push({ chartType, title, xKey, series, data: data.slice(0, 30) });
      return { status: 'ok', rendered: true };
    }
    default:
      return { error: `Unknown tool "${name}".` };
  }
}

export async function POST(request) {
  if (!process.env.GEMINI_API_KEY) {
    return Response.json({ error: 'The AI analyst is not configured (missing GEMINI_API_KEY).' }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { message, history = [] } = body ?? {};
  if (!message || typeof message !== 'string') {
    return Response.json({ error: 'A message string is required.' }, { status: 400 });
  }

  const origin = new URL(request.url).origin;
  const config = { systemInstruction: SYSTEM_PROMPT, tools: [{ functionDeclarations: TOOLS }] };

  const contents = [
    ...history.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const steps = [];
  const charts = [];
  const ctx = { steps, charts };

  try {
    let response = await ai.models.generateContent({ model: MODEL, contents, config });

    let iterations = 0;
    while (response.functionCalls?.length && iterations < MAX_STEPS) {
      iterations += 1;
      const calls = response.functionCalls;

      contents.push(response.candidates?.[0]?.content ?? { role: 'model', parts: calls.map((c) => ({ functionCall: c })) });

      const responseParts = await Promise.all(
        calls.map(async (call) => {
          steps.push({ tool: call.name, args: call.args ?? {} });
          let output;
          try {
            output = await executeTool(call.name, call.args ?? {}, origin, ctx);
          } catch (err) {
            output = { error: err?.message || 'Tool execution failed.' };
          }
          return { functionResponse: { id: call.id, name: call.name, response: { output } } };
        })
      );
      contents.push({ role: 'user', parts: responseParts });

      response = await ai.models.generateContent({ model: MODEL, contents, config });
    }

    // The loop can exit with the model still asking for more tools — it ran
    // out of step budget mid-investigation. That response carries function
    // calls but no text, so returning it verbatim gave the user a bare
    // "I wasn't able to come up with an answer" and threw away everything it
    // had already gathered. Force one final tool-free turn instead, so it
    // answers from what it has and says plainly what it couldn't check.
    if (response.functionCalls?.length) {
      steps.push({ tool: 'stepLimitReached', args: {} });
      contents.push({
        role: 'user',
        parts: [
          {
            text: 'You have reached your tool-call limit for this question. Do not request any more tools. Answer now using only what you have already retrieved, and state plainly which parts you could not verify.',
          },
        ],
      });
      response = await ai.models.generateContent({
        model: MODEL,
        contents,
        config: { systemInstruction: SYSTEM_PROMPT },
      });
    }

    return Response.json({ text: response.text || "I wasn't able to come up with an answer.", steps, charts });
  } catch (err) {
    console.error('Analyst error:', err);
    const status = err?.status;
    if (status === 429) {
      return Response.json(
        { error: 'The AI analyst is out of API credits. Add billing at ai.studio/projects to keep using it.' },
        { status: 429 }
      );
    }
    return Response.json({ error: 'Something went wrong analyzing that.' }, { status: 500 });
  }
}
