// ---------------------------------------------------------------------------
// Real NHL stats -> simulator ratings (45-97 scale: OFF and DEF for skaters,
// GK for goalies).
//
// Inputs are per-player season totals from the stats REST `summary` reports,
// for the current season plus the one before (weighted PRIOR_WEIGHT). Two
// seasons, because one season of a depth player or an injured star is too
// noisy, and because in the offseason the "current" season is last year's.
//
// Method, per position group (forwards, defence, goalies separately):
//   1. Rate stats are shrunk toward replacement level by adding a fixed block
//      of replacement-level ice time (or shots, for goalies). A fourth-liner
//      with 3 points in 40 minutes does not get a first-liner's points/60.
//   2. Each input is z-scored within the group and blended into a raw score.
//   3. The raw score is turned into a percentile within the group and mapped
//      linearly onto the rating range. Percentiles, not z-scores, so one
//      McDavid season can't stretch the scale for everyone else.
//   4. Players with under TRUST_GP weighted games are blended toward the
//      no-data rating.
//
// What the box score can't see: DEF leans heavily on ice time per game (a
// coach's revealed opinion) plus a little +/-. That is a proxy, not a
// measurement — treat defensive ratings as the soft part of the model.
// ---------------------------------------------------------------------------

import { TUNING } from './engine.js';

export const PRIOR_WEIGHT = 0.6;
// The season before that, for players who missed most of the last one.
export const PRIOR2_WEIGHT = 0.35;

const RATING_MIN = 58;
const RATING_SPAN = 38; // top percentile lands at 96
// Percentiles are within position, but the engine reads OFF on one scale for
// everyone on the ice. Without this the best offensive defenceman rated 96
// OFF, same as McDavid, and D led the league in simulated scoring. The best
// D produce about what a top-six forward does, so D offence tops out at 88.
const D_OFF_MIN = 54;
const D_OFF_SPAN = 34;
const NO_DATA_SKATER = 64; // rookies, AHL call-ups, camp invites
const TRUST_GP = 40; // games at which stats are fully trusted (real games over the rated seasons); fewer blend toward NO_DATA

// Replacement level: what a fringe NHL player produces per 60 minutes. Small
// samples are shrunk toward these. replG60 + replA60 = replP60.
const GROUPS = {
  F: { replP60: 1.3, replS60: 6, replToi: 12 * 60, shrinkHours: 6, replG60: 0.45, replA60: 0.85, replShPct: 0.09, replHits60: 4, replBlk60: 1.3, replTake60: 1.2, replEv: 10.5 * 60, replSh: 0.15 * 60 },
  D: { replP60: 0.8, replS60: 4, replToi: 15 * 60, shrinkHours: 8, replG60: 0.12, replA60: 0.68, replShPct: 0.04, replHits60: 3.5, replBlk60: 4, replTake60: 0.9, replEv: 14 * 60, replSh: 0.8 * 60 },
};
const GOALIE_REPL_SV = 0.89;
const GOALIE_SHRINK_SHOTS = 600;

// GOALIES ARE RATED FROM SAVE %, NOT BY PERCENTILE.
//
// The engine turns a rating gap into goals with exp(gap / goalSpread). So if a
// goalie's rating is set by the log of the goals he allows per shot,
//
//   gk = 96 - goalSpread * ln((1 - sv) / (1 - 0.920))
//
// then the gap between two goalies in the sim reproduces the real gap in
// goals allowed exactly. A .920 goalie rates 96, league average (.896) about
// 80, a .870 goalie about 67.
//
// The previous version mapped percentiles onto 58-96 like the skaters. Save
// percentages are bunched so tightly that this stretched them badly: .896
// rated 82 but .898 rated 89, and Tristan Jarry at .882 rated 66, so the sim
// had him allowing 47% more goals than a .898 goalie against a real gap of
// 16%. Pittsburgh and Edmonton sank to the bottom of the league on that alone.
const GK_TOP_SV = 0.92;
const GK_TOP = 96;
export const gkFromSv = (sv) =>
  Math.round(Math.min(99, Math.max(50, GK_TOP - TUNING.goalSpread * Math.log((1 - sv) / (1 - GK_TOP_SV)))));
// No NHL data: a replacement-level goalie, not the worst one in the league.
const NO_DATA_GOALIE = gkFromSv(GOALIE_REPL_SV);

// Sum weighted season rows into one totals record per player.
export function combineSkaterRows(seasons) {
  const out = new Map();
  for (const { rows, weight } of seasons) {
    for (const r of rows) {
      const t = out.get(r.playerId) ?? { gp: 0, rawGp: 0, g: 0, a: 0, pts: 0, shots: 0, toi: 0, pm: 0, pos: r.positionCode };
      const gp = r.gamesPlayed ?? 0;
      t.gp += gp * weight;
      t.rawGp += gp;
      t.g += (r.goals ?? 0) * weight;
      t.a += (r.assists ?? 0) * weight;
      t.pts += (r.points ?? 0) * weight;
      t.shots += (r.shots ?? 0) * weight;
      t.toi += (r.timeOnIcePerGame ?? 0) * gp * weight;
      t.pm += (r.plusMinus ?? 0) * weight;
      out.set(r.playerId, t);
    }
  }
  // Weights set how much each season counts, not how big the sample is: scale
  // the weighted totals back up to the games he really played, so a player
  // whose only full season is the oldest one isn't shrunk as if he'd played a
  // third of a season. `scale` is kept for the realtime totals.
  for (const t of out.values()) {
    const k = t.gp > 0 ? t.rawGp / t.gp : 1;
    t.scale = k;
    for (const f of ['gp', 'g', 'a', 'pts', 'shots', 'toi', 'pm']) t[f] *= k;
  }
  return out;
}

export function combineGoalieRows(seasons) {
  const out = new Map();
  for (const { rows, weight } of seasons) {
    for (const r of rows) {
      const t = out.get(r.playerId) ?? { gp: 0, sa: 0, sv: 0, ga: 0, w: 0 };
      t.gp += (r.gamesPlayed ?? 0) * weight;
      t.sa += (r.shotsAgainst ?? 0) * weight;
      t.sv += (r.saves ?? 0) * weight;
      t.ga += (r.goalsAgainst ?? 0) * weight;
      t.w += (r.wins ?? 0) * weight;
      out.set(r.playerId, t);
    }
  }
  return out;
}

function zScorer(values) {
  const n = values.length || 1;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / n) || 1;
  return (v) => (v - mean) / sd;
}

// THE ELITE TAIL. Percentiles squash the top of the league: the 99th
// percentile is only one step above the 90th, so 45 forwards rated 94-96 and
// McDavid (1.68 points a game) rated the same as a 0.8 point-a-game forward.
// The sim could never produce a 130-point season. Above the 90th percentile
// the rating instead climbs with how many standard deviations a player is
// clear of that cut, so genuine outliers stand out by as much as they do in
// real life. Below the 90th percentile nothing changes.
export const ELITE_TAIL_PCT = 0.9;
export const ELITE_TAIL_SLOPE = 3.5; // rating points per standard deviation above the cut
// Separate caps: defence offence is held below elite forwards for the reason
// given at D_OFF_MIN above. Without its own cap the tail put Makar at 101.
const ELITE_CAP = { F: 103, D: 92 };

function withEliteTail(entries, rawKey, base, cap) {
  const vals = entries.map((e) => e[rawKey]).sort((a, b) => a - b);
  const n = vals.length;
  const mean = vals.reduce((a, v) => a + v, 0) / (n || 1);
  const sd = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / (n || 1)) || 1;
  const cut = vals[Math.floor(ELITE_TAIL_PCT * (n - 1))];
  const atCut = base(cut);
  return (v) => (v <= cut ? base(v) : Math.min(cap, atCut + (ELITE_TAIL_SLOPE * (v - cut)) / sd));
}

// THE RATING SCALE (league.scale 2). An attribute's percentile among NHL
// players at his position maps onto a bell curve: the 50th percentile is 80,
// an average NHLer; the 90th about 88, the 99th about 94; the weakest NHLers
// sit near 68, so a 60 is a prospect's number, not an NHLer's. Real outliers
// go higher through the elite tail. Faster steps above the middle than below
// it: the gap between good and great matters more than between fringe and
// fringer. OFF stays on the old linear scale: the engine's shot generation is
// calibrated on it.
export const CURVE_MID = 80;
const CURVE_BELOW = 5, CURVE_ABOVE = 6;
// Inverse of the standard normal CDF (Acklam's approximation).
function probit(p) {
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
export const curveOf = (pct, mid = CURVE_MID) => {
  const z = probit(Math.min(0.997, Math.max(0.003, pct)));
  return mid + z * (z < 0 ? CURVE_BELOW : CURVE_ABOVE);
};
function toCurve(entries, rawKey, mid = CURVE_MID) {
  const sorted = entries.map((e) => e[rawKey]).sort((a, b) => a - b);
  const n = sorted.length;
  return (v) => {
    // Ties take the middle of their run (players with no Edge data all share
    // the median skating score, and should sit on 80, not below it).
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
    let up = lo;
    while (up < n && sorted[up] === v) up++;
    const rank = up > lo ? (lo + up - 1) / 2 : lo;
    return curveOf(n > 1 ? rank / (n - 1) : 0.5, mid);
  };
}

// Percentile of each raw score within its group, mapped onto the rating range.
function toRatings(entries, rawKey, min = RATING_MIN, span = RATING_SPAN) {
  const sorted = entries.map((e) => e[rawKey]).sort((a, b) => a - b);
  const n = sorted.length;
  return (v) => {
    let lo = 0, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; }
    const pct = n > 1 ? lo / (n - 1) : 0.5;
    return min + span * pct;
  };
}

// Linear, not gp/(gp+k): an asymptotic blend also shaves a few points off
// every full-time star (McDavid came out at 92), compressing the top end.
const blendToward = (rating, gp, fallback) => {
  const w = Math.min(1, gp / TRUST_GP);
  return Math.round(w * rating + (1 - w) * fallback);
};

// Weighted totals from the stats REST `realtime` report: hits, blocked shots,
// takeaways and giveaways. Takeaways and giveaways changed definition in
// 2024-25 (research/league-evolution), so only seasons on the same side of that
// line may be combined; both seasons this reads are after it.
export function combineRealtimeRows(seasons) {
  const out = new Map();
  for (const { rows, weight } of seasons) {
    for (const r of rows) {
      const t = out.get(r.playerId) ?? { hits: 0, blocks: 0, take: 0, give: 0 };
      t.hits += (r.hits ?? 0) * weight;
      t.blocks += (r.blockedShots ?? 0) * weight;
      t.take += (r.takeaways ?? 0) * weight;
      t.give += (r.giveaways ?? 0) * weight;
      out.set(r.playerId, t);
    }
  }
  return out;
}

// Even-strength and shorthanded ice time, from the `timeonice` report. Defence
// needs these instead of total ice time: stars log heavy power-play minutes,
// which made Kucherov and Pastrnak rate 95 on defence. Penalty-kill time is the
// clearest public sign of a coach trusting a player defensively (Kucherov: 0.02
// shorthanded minutes a game; the league leaders: about 4).
export function combineToiRows(seasons) {
  const out = new Map();
  for (const { rows, weight } of seasons) {
    for (const r of rows) {
      const t = out.get(r.playerId) ?? { ev: 0, sh: 0, gp: 0 };
      t.ev += (r.evTimeOnIce ?? 0) * weight;
      t.sh += (r.shTimeOnIce ?? 0) * weight;
      t.gp += (r.gamesPlayed ?? 0) * weight;
      out.set(r.playerId, t);
    }
  }
  return out;
}

// Weighted faceoff wins and draws taken, from the `faceoffwins` report.
export function combineFaceoffRows(seasons) {
  const out = new Map();
  for (const { rows, weight } of seasons) {
    for (const r of rows) {
      const t = out.get(r.playerId) ?? { w: 0, n: 0 };
      t.w += (r.totalFaceoffWins ?? 0) * weight;
      t.n += (r.totalFaceoffs ?? 0) * weight;
      out.set(r.playerId, t);
    }
  }
  return out;
}

// Faceoffs are rated from the win rate itself, shrunk toward 50% by 100 draws
// so a winger who went 3-for-4 doesn't rate as the best centre in the league.
// 60% rates 96, 50% rates 77, 40% rates 58. No percentiles: they would rank
// every winger with ten draws against the centres who take a thousand.
const FO_SHRINK = 100;
const foRating = (fo, scale = 2) => {
  const mid = scale === 2 ? CURVE_MID : 77;
  if (!fo || fo.n <= 0) return mid;
  const pct = (fo.w + FO_SHRINK * 0.5) / (fo.n + FO_SHRINK);
  return Math.round(Math.min(99, Math.max(50, mid + (pct - 0.5) * (scale === 2 ? 170 : 190))));
};

// Map<playerId, totals> -> Map<playerId, { off, def, at, sktEst }>
//
// OFF is exactly what it was, because the engine's shot generation and the
// power-play picker are calibrated on it. The six attributes are new; DEF is
// now the defence attribute, which is the old ice-time + plus/minus proxy with
// real takeaways and blocked shots added.
//
// extras.realtime  Map from combineRealtimeRows
// extras.faceoffs  Map from combineFaceoffRows
// extras.toi       Map from combineToiRows
// extras.edge      { [playerId]: { toiMin, speedMax, bursts20, distance } }
//                  one season of NHL Edge (src/lib/sim/data/edge-snapshot.json)
// extras.ages      Map<playerId, age>, for hockey sense's experience part
// extras.best      Map<playerId, { pts82, g82 }>: his best recent full season,
//                  scaled to 82 games, for the scoring floors (scale 2)
// extras.scale     2 (the default): the bell-curve scale; 1: the old linear one
//
// Hockey sense (iq) has no stat of its own; it's read from four signs of a
// player who reads the game well:
//   takeaways against giveaways   what he does with and without the puck
//   coach trust                   even-strength and penalty-kill ice time
//   on-ice +/-                    the team does well while he's out there
//   experience                    age (peak 28-34), and games played
// plus vision (assists per 60), the offensive side of reading the play.
export function rateSkaters(totals, extras = {}) {
  const realtime = extras.realtime ?? new Map();
  const faceoffs = extras.faceoffs ?? new Map();
  const toiSplit = extras.toi ?? new Map();
  const edge = extras.edge ?? {};
  const ages = extras.ages ?? new Map();
  const best = extras.best ?? new Map();
  const scale = extras.scale ?? 2;
  const result = new Map();

  for (const groupKey of ['F', 'D']) {
    const cfg = GROUPS[groupKey];
    const sh = cfg.shrinkHours;
    const entries = [];
    for (const [id, t] of totals) {
      const isD = t.pos === 'D';
      if ((groupKey === 'D') !== isD || t.gp <= 0) continue;
      const hours = t.toi / 3600;
      const rt0 = realtime.get(id);
      const rt = rt0 && t.scale ? { hits: rt0.hits * t.scale, blocks: rt0.blocks * t.scale, take: rt0.take * t.scale, give: rt0.give * t.scale } : rt0;
      const ed = edge[id];
      const ts = toiSplit.get(id);
      const per60 = (count, repl) => ((count ?? 0) + sh * repl) / (hours + sh);
      entries.push({
        id,
        gp: t.gp,
        // --- existing OFF / DEF inputs, unchanged ---
        p60: (t.pts + sh * cfg.replP60) / (hours + sh),
        s60: (t.shots + sh * cfg.replS60) / (hours + sh),
        ppg: t.pts / (t.gp + 10),
        toiPg: (t.toi + 10 * cfg.replToi) / (t.gp + 10),
        pmPg: t.pm / (t.gp + 20),
        // --- attribute inputs ---
        g60: per60(t.g, cfg.replG60),
        a60: per60(t.a, cfg.replA60),
        gpg: t.g / (t.gp + 10),
        apg: t.a / (t.gp + 10),
        shPct: (t.g + 40 * cfg.replShPct) / (t.shots + 40),
        hits60: rt ? per60(rt.hits, cfg.replHits60) : cfg.replHits60,
        blk60: rt ? per60(rt.blocks, cfg.replBlk60) : cfg.replBlk60,
        take60: rt ? per60(rt.take, cfg.replTake60) : cfg.replTake60,
        // Blocks per game, shrunk toward replacement over 10 games: a
        // defenceman's shot-blocking load, not his rate.
        blkPg: rt ? (rt.blocks + 10 * cfg.replBlk60 * (cfg.replEv / 3600)) / (t.gp + 10) : cfg.replBlk60 * (cfg.replEv / 3600),
        // Takeaways per giveaway, shrunk toward even over 8 of each.
        tg: rt ? (rt.take + 8) / (rt.give + 8) : 1,
        // Experience: young players read the game less well; the peak runs
        // from 28 to 34 and fades gently after.
        expAge: -Math.min(10, Math.max(0, Math.abs((ages.get(id) ?? 27) - 31) - 3)),
        // Per game, shrunk toward replacement over 10 games.
        evPg: ts ? (ts.ev + 10 * cfg.replEv) / (ts.gp + 10) : cfg.replEv,
        shPg: ts ? (ts.sh + 10 * cfg.replSh) / (ts.gp + 10) : cfg.replSh,
        // Skating from Edge, rate-adjusted: season totals of bursts and
        // distance track games played (r = 0.69), not how a player skates.
        hasEdge: Boolean(ed?.toiMin),
        b60: ed?.toiMin ? (ed.bursts20 * 60) / ed.toiMin : null,
        d60: ed?.toiMin ? (ed.distance * 60) / ed.toiMin : null,
        vmax: ed?.speedMax ?? null,
      });
    }

    const keys = ['p60', 's60', 'ppg', 'toiPg', 'pmPg', 'g60', 'a60', 'gpg', 'apg', 'shPct', 'hits60', 'blk60', 'take60', 'evPg', 'shPg', 'tg', 'expAge', 'gp', 'blkPg'];
    const z = Object.fromEntries(keys.map((k) => [k, zScorer(entries.map((e) => e[k]))]));
    // Edge inputs are z-scored only among players who have them.
    const withEdge = entries.filter((e) => e.hasEdge);
    const ze = Object.fromEntries(['b60', 'd60', 'vmax'].map((k) => [k, zScorer(withEdge.map((e) => e[k]))]));

    for (const e of entries) {
      e.offRaw = groupKey === 'F'
        ? 0.45 * z.p60(e.p60) + 0.25 * z.ppg(e.ppg) + 0.15 * z.s60(e.s60) + 0.15 * z.toiPg(e.toiPg)
        : 0.5 * z.p60(e.p60) + 0.3 * z.ppg(e.ppg) + 0.2 * z.s60(e.s60);
      e.shtRaw = 0.4 * z.g60(e.g60) + 0.25 * z.gpg(e.gpg) + 0.2 * z.s60(e.s60) + 0.15 * z.shPct(e.shPct);
      e.plyRaw = 0.6 * z.a60(e.a60) + 0.4 * z.apg(e.apg);
      // Burst rate carries the most weight: it was the most repeatable skating
      // measure in the research (r = 0.92 year to year), top speed the least.
      e.sktRaw = e.hasEdge ? 0.5 * ze.b60(e.b60) + 0.3 * ze.d60(e.d60) + 0.2 * ze.vmax(e.vmax) : null;
      e.dfnRaw = groupKey === 'F'
        // Forwards: shorthanded time weighs most. Most forwards never kill
        // penalties, so it is what separates a two-way forward from a scorer
        // who simply plays a lot at even strength.
        ? 0.2 * z.evPg(e.evPg) + 0.4 * z.shPg(e.shPg) + 0.15 * z.pmPg(e.pmPg) + 0.15 * z.take60(e.take60) + 0.1 * z.blk60(e.blk60)
        // Defence: coaches give the most minutes to the defencemen they trust
        // in their own end; then the penalty kill, shot blocking, +/- and
        // takeaways.
        : scale === 2
          ? 0.2 * z.toiPg(e.toiPg) + 0.15 * z.evPg(e.evPg) + 0.25 * z.shPg(e.shPg) + 0.15 * z.blkPg(e.blkPg) + 0.15 * z.pmPg(e.pmPg) + 0.1 * z.take60(e.take60)
          : 0.3 * z.evPg(e.evPg) + 0.3 * z.shPg(e.shPg) + 0.15 * z.pmPg(e.pmPg) + 0.1 * z.take60(e.take60) + 0.15 * z.blk60(e.blk60);
      e.phyRaw = 0.75 * z.hits60(e.hits60) + 0.25 * z.blk60(e.blk60);
      // Coach trust: minutes at even strength and on the penalty kill.
      const trust = 0.5 * z.evPg(e.evPg) + 0.5 * z.shPg(e.shPg);
      // Vision: assists per 60, the offensive half of reading the play.
      e.iqRaw = 0.25 * z.tg(e.tg) + 0.25 * trust + 0.15 * z.pmPg(e.pmPg) + 0.15 * (0.6 * z.expAge(e.expAge) + 0.4 * z.gp(e.gp)) + 0.2 * z.a60(e.a60);
    }

    // No Edge data (mostly depth players and rookies): skating is unknown, so
    // it sits at the group median and the profile says it's an estimate.
    const sktKnown = withEdge.map((e) => e.sktRaw).sort((a, b) => a - b);
    const sktMedian = sktKnown.length ? sktKnown[sktKnown.length >> 1] : 0;
    for (const e of entries) if (e.sktRaw == null) e.sktRaw = sktMedian;

    // Scoring attributes use the same scale as OFF for each position, elite
    // tail included; the rest are plain percentiles within position.
    const scoringScale = (key) => {
      const base = groupKey === 'D' ? toRatings(entries, key, D_OFF_MIN, D_OFF_SPAN) : toRatings(entries, key);
      return withEliteTail(entries, key, base, ELITE_CAP[groupKey]);
    };
    // Scale 2: defencemen's shooting and playmaking centre lower than
    // forwards' (the best D produce like a top-six forward), still with the
    // elite tail.
    const curveScoring = (key) => withEliteTail(entries, key, toCurve(entries, key, groupKey === 'D' ? 76 : CURVE_MID), ELITE_CAP[groupKey]);
    const attr = (key) => (scale === 2 ? toCurve(entries, key) : toRatings(entries, key));
    const offOf = scoringScale('offRaw');
    const shtOf = scale === 2 ? curveScoring('shtRaw') : scoringScale('shtRaw');
    const plyOf = scale === 2 ? curveScoring('plyRaw') : scoringScale('plyRaw');
    const sktOf = attr('sktRaw');
    const dfnOf = attr('dfnRaw');
    const phyOf = attr('phyRaw');
    const iqOf = attr('iqRaw');

    for (const e of entries) {
      const b = (v) => blendToward(v, e.gp, scale === 2 ? NO_DATA_SKATER_2 : NO_DATA_SKATER);
      const at = {
        sht: b(shtOf(e.shtRaw)),
        ply: b(plyOf(e.plyRaw)),
        skt: b(sktOf(e.sktRaw)),
        dfn: b(dfnOf(e.dfnRaw)),
        iq: b(iqOf(e.iqRaw)),
        phy: b(phyOf(e.phyRaw)),
        fo: foRating(faceoffs.get(e.id), scale),
      };
      let off = b(offOf(e.offRaw));
      // Scoring floors (scale 2): a big recent season says more than a rate
      // stat diluted by an injury. A 100-point forward (per 82 games) is
      // elite; a 50-point defenceman is a real threat from the back end.
      const bs = scale === 2 ? best.get(e.id) : null;
      if (bs) {
        if (groupKey === 'F') {
          const fl = Math.min(97, 80 + (bs.pts82 - 50) * 0.34);
          at.ply = Math.max(at.ply, Math.round(fl));
          at.sht = Math.max(at.sht, Math.round(fl - 3 + Math.min(4, (bs.g82 - 30) * 0.12)));
          at.iq = Math.max(at.iq, Math.round(fl - 6));
          off = Math.max(off, Math.round(Math.min(100, 77 + (bs.pts82 - 50) * 0.38)));
        } else {
          const fl = Math.min(92, 78 + (bs.pts82 - 30) * 0.4);
          at.ply = Math.max(at.ply, Math.round(fl));
          at.sht = Math.max(at.sht, Math.round(fl - 5));
          off = Math.max(off, Math.round(Math.min(90, 72 + (bs.pts82 - 30) * 0.4)));
        }
      }
      result.set(e.id, { off, def: at.dfn, at, sktEst: !e.hasEdge });
    }
  }
  return result;
}

// What a skater with no NHL data at all gets: replacement level everywhere.
export const NO_DATA_ATTRS = { sht: NO_DATA_SKATER, ply: NO_DATA_SKATER, skt: NO_DATA_SKATER, dfn: NO_DATA_SKATER, iq: NO_DATA_SKATER, phy: NO_DATA_SKATER, fo: 77 };
// Scale 2: an NHL camp invite or call-up with no record sits below the NHL
// average but above most prospects.
export const NO_DATA_SKATER_2 = 72;
export const NO_DATA_ATTRS_2 = { sht: 72, ply: 72, skt: 72, dfn: 72, iq: 70, phy: 72, fo: 80 };

// Map<playerId, totals> -> Map<playerId, { gk }>
export function rateGoalies(totals) {
  const entries = [];
  for (const [id, t] of totals) {
    if (t.sa <= 0) continue;
    entries.push({ id, gp: t.gp, raw: (t.sv + GOALIE_SHRINK_SHOTS * GOALIE_REPL_SV) / (t.sa + GOALIE_SHRINK_SHOTS) });
  }
  // No games-based blend here, unlike skaters: the shrink toward replacement
  // save % above already discounts a small sample, and blending on top of it
  // punished young goalies twice (Sergei Murashov, .897 in five games, rated 64).
  return new Map(entries.map((e) => [e.id, { gk: gkFromSv(e.raw) }]));
}

export const NO_DATA = { skater: NO_DATA_SKATER, goalie: NO_DATA_GOALIE };
