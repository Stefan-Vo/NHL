// Playing style, 2005-06 to 2025-26, from the realtime report.
//
// Script 2 found the puzzle: shots on goal per game are at a 25-year low while
// scoring is at a 30-year high. The realtime report carries total shot ATTEMPTS
// alongside shots on goal, so the attempt can be followed all the way through:
//
//   attempts = on goal + missed + blocked
//
// If attempts held up while shots on goal fell, the shots didn't disappear —
// they were blocked or missed. If attempts fell too, teams really are shooting
// less by choice. Those are very different leagues, and the data can tell them
// apart.
//
// Also here: hits, blocks, takeaways and giveaways per 60, which is the closest
// thing the public data has to a measure of how physical the game is.
//
// Usage: node research/league-evolution/scripts/5-style-trends.js

import fs from 'node:fs';
import path from 'node:path';
import * as S from './stats.js';

const DATA = path.join(process.cwd(), 'research', 'league-evolution', 'data');
const realtime = JSON.parse(fs.readFileSync(path.join(DATA, 'realtime.json'), 'utf8'));
const skaters = JSON.parse(fs.readFileSync(path.join(DATA, 'skaters.json'), 'utf8'));

const label = (s) => `${String(s).slice(0, 4)}-${String(s).slice(6)}`;

// Join the two reports on (season, playerId) so attempts and shots on goal come
// from the same player-season.
const key = (r) => `${r.season}:${r.id}`;
const shotsById = new Map(skaters.map((r) => [key(r), r]));
const rows = realtime
  .map((r) => ({ ...r, sum: shotsById.get(key(r)) }))
  .filter((r) => r.sum && r.toi && r.gp >= 20);

console.log(`${rows.length} joined player-seasons\n`);

// null * 3600 is 0 in JS, so a missing stat would silently become a real
// zero and drag every average down. Guard the numerator explicitly.
const per60 = (total, r) =>
  Number.isFinite(total) && r.toi && r.gp ? (total * 3600) / (r.toi * r.gp) : null;
const agg = (arr, f) => {
  const v = arr.map(f).filter(Number.isFinite);
  return v.length ? S.mean(v) : null;
};

const bySeason = new Map();
for (const r of rows) {
  if (!bySeason.has(r.season)) bySeason.set(r.season, []);
  bySeason.get(r.season).push(r);
}
const seasons = [...bySeason.keys()].sort();

// ---------------------------------------------------------------------------
// 1. Where did the shots go?
// ---------------------------------------------------------------------------
// DATA GAP, verified against the live API and not an artefact of this harvest:
// totalShotAttempts and shotAttemptsBlocked are null for 2005-06..2008-09 AND
// for 2017-18..2021-22. The second hole sits in the MIDDLE of the range, so a
// trend line drawn straight through it would connect two eras across five
// missing seasons and invent a slope. The series is reported in its two intact
// windows instead. Shots on goal and missed shots are complete throughout.
const HAS_ATTEMPTS = (s) =>
  (s >= 20092010 && s <= 20162017) || s >= 20222023;

console.log('=== The fate of a shot attempt (per 60, qualified skaters) ===\n');
console.log('season     attempts   on goal   missed   blocked   on-goal share');
const fate = [];
for (const s of seasons) {
  const b = bySeason.get(s);
  const att = agg(b, (r) => per60(r.attempts, r));
  const on = agg(b, (r) => per60(r.sum.shots, r));
  const miss = agg(b, (r) => per60(r.missed, r));
  const blk = agg(b, (r) => per60(r.attemptsBlocked, r));
  if (on == null) continue;
  const hasAtt = HAS_ATTEMPTS(s) && att != null;
  const row = { season: s, att: hasAtt ? att : null, on, miss, blk: hasAtt ? blk : null, share: hasAtt ? on / att : null };
  fate.push(row);
  const yr = Number(String(s).slice(0, 4));
  if (yr % 3 === 0 || yr >= 2022) {
    console.log(
      `${label(s)}     ${S.padL(row.att ? row.att.toFixed(2) : '--', 6)}    ${S.padL(on.toFixed(2), 5)}    ` +
        `${S.padL(miss?.toFixed(2) ?? '-', 5)}    ${S.padL(row.blk ? row.blk.toFixed(2) : '--', 5)}      ` +
        `${row.share ? (row.share * 100).toFixed(1) + '%' : '--'}`
    );
  }
}

const withAtt = fate.filter((r) => r.att != null);
const f0 = fate[0];
const fNow = fate.at(-1);

// Compare the two intact windows directly rather than trending across the gap.
const w1 = withAtt.filter((r) => r.season <= 20162017);
const w2 = withAtt.filter((r) => r.season >= 20222023);
const m = (arr, k) => S.mean(arr.map((r) => r[k]));
console.log('\n  window              attempts/60   on goal/60   missed/60   blocked/60   on-goal share');
for (const [name, w] of [['2009-10..2016-17', w1], ['2022-23..2025-26', w2]]) {
  console.log(
    `  ${S.pad(name, 18)}  ${S.padL(m(w, 'att').toFixed(2), 8)}      ${S.padL(m(w, 'on').toFixed(2), 6)}      ` +
      `${S.padL(m(w, 'miss').toFixed(2), 5)}       ${S.padL(m(w, 'blk').toFixed(2), 5)}        ${(m(w, 'share') * 100).toFixed(1)}%`
  );
}
console.log(
  `  change              ${S.padL((((m(w2, 'att') - m(w1, 'att')) / m(w1, 'att')) * 100).toFixed(1) + '%', 8)}      ` +
    `${S.padL((((m(w2, 'on') - m(w1, 'on')) / m(w1, 'on')) * 100).toFixed(1) + '%', 6)}      ` +
    `${S.padL((((m(w2, 'miss') - m(w1, 'miss')) / m(w1, 'miss')) * 100).toFixed(1) + '%', 5)}       ` +
    `${S.padL((((m(w2, 'blk') - m(w1, 'blk')) / m(w1, 'blk')) * 100).toFixed(1) + '%', 5)}`
);

// Shots on goal and missed shots ARE complete across all 21 seasons.
const onTrend = S.pearson(fate.map((r) => [r.season, r.on]));
const missTrend = S.pearson(fate.filter((r) => r.miss != null).map((r) => [r.season, r.miss]));
console.log(
  `\nComplete series (all ${fate.length} seasons) — on goal/60: r=${onTrend.r.toFixed(3)} p${S.fmtP(onTrend.p)} ` +
    `(${f0.on.toFixed(2)} -> ${fNow.on.toFixed(2)})`
);
console.log(
  `                                    missed/60:  r=${missTrend.r.toFixed(3)} p${S.fmtP(missTrend.p)} ` +
    `(${f0.miss.toFixed(2)} -> ${fNow.miss.toFixed(2)})`
);

// ---------------------------------------------------------------------------
// 2. Is the league less physical?
// ---------------------------------------------------------------------------
console.log('\n=== Physical and puck-event rates (per 60) ===\n');
console.log('season     hits    blocks   takeaways   giveaways   take:give');
const style = [];
for (const s of seasons) {
  const b = bySeason.get(s);
  const row = {
    season: s,
    hits: agg(b, (r) => per60(r.hits, r)),
    blocks: agg(b, (r) => per60(r.blocks, r)),
    take: agg(b, (r) => per60(r.takeaways, r)),
    give: agg(b, (r) => per60(r.giveaways, r)),
  };
  row.ratio = row.give ? row.take / row.give : null;
  style.push(row);
  const yr = Number(String(s).slice(0, 4));
  if (yr % 3 === 0 || yr >= 2022) {
    console.log(
      `${label(s)}     ${S.padL(row.hits.toFixed(2), 5)}   ${S.padL(row.blocks.toFixed(2), 5)}    ` +
        `${S.padL(row.take.toFixed(2), 5)}       ${S.padL(row.give.toFixed(2), 5)}       ${row.ratio.toFixed(2)}`
    );
  }
}
console.log('\ntrend across all seasons:');
for (const k of ['hits', 'blocks', 'take', 'give', 'ratio']) {
  const c = S.pearson(style.filter((r) => Number.isFinite(r[k])).map((r) => [r.season, r[k]]));
  const first = style[0][k];
  const last = style.at(-1)[k];
  console.log(
    `  ${S.pad(k, 8)} ${first.toFixed(2)} -> ${last.toFixed(2)} ` +
      `(${(((last - first) / first) * 100).toFixed(0)}%)   r=${S.padL(c.r.toFixed(3), 6)} p${S.fmtP(c.p)}`
  );
}

// ---------------------------------------------------------------------------
// 3. Do the physical stats mean anything for scoring?
// ---------------------------------------------------------------------------
// Split by position — a defenceman's block is a different act from a winger's.
console.log('\n=== Correlation with points/60, by position (2015-16 onward) ===\n');
console.log('metric            forwards              defence');
const recent = rows.filter((r) => r.season >= 20152016);
const F = recent.filter((r) => r.pos !== 'D');
const D = recent.filter((r) => r.pos === 'D');

for (const [name, f] of [
  ['hits/60', (r) => per60(r.hits, r)],
  ['blocks/60', (r) => per60(r.blocks, r)],
  ['takeaways/60', (r) => per60(r.takeaways, r)],
  ['giveaways/60', (r) => per60(r.giveaways, r)],
  ['attempts/60', (r) => per60(r.attempts, r)],
]) {
  const cF = S.pearson(S.pairs(F, f, (r) => per60(r.sum.p, r)));
  const cD = S.pearson(S.pairs(D, f, (r) => per60(r.sum.p, r)));
  console.log(
    `${S.pad(name, 16)}  r=${S.padL(cF.r.toFixed(3), 6)} p${S.pad(S.fmtP(cF.p), 9)}  ` +
      `r=${S.padL(cD.r.toFixed(3), 6)} p${S.fmtP(cD.p)}`
  );
}

// Giveaways look like a "bad" stat but should rise with puck possession. Check
// whether the relationship is really about how much a player has the puck.
const giveXy = S.pairs(F, (r) => per60(r.giveaways, r), (r) => per60(r.sum.p, r));
const giveSpear = S.spearman(giveXy);
const giveQuad = S.quadraticGain(giveXy);
console.log(
  `\nGiveaways/60 vs points/60 (forwards): pearson ${S.pearson(giveXy).r.toFixed(3)}, ` +
    `spearman ${giveSpear.r.toFixed(3)}, quadratic R^2 gain ${giveQuad.gain.toFixed(4)}`
);
console.log('  bucket profile (giveaway rate -> mean points/60):');
for (const b of S.bucketProfile(giveXy, 6)) {
  console.log(
    `    ${S.padL(b.xMin.toFixed(2), 5)}-${S.padL(b.xMax.toFixed(2), 5)}  n=${S.padL(b.n, 5)}  P/60 ${b.yMean.toFixed(2)}`
  );
}

fs.writeFileSync(path.join(DATA, 'style-trends.json'), JSON.stringify({ fate, style }, null, 1));
console.log('\nWrote data/style-trends.json');
