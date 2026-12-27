// The offseason as a run of events (OffseasonHub.js shows them), around the
// phases gm.js already runs (done -> draft -> resign -> fa -> new season):
//
//   phase 'done'    season over (announcement), awards night, the Scouting
//                   Combine (fitness testing, then boardroom interviews)
//   phase 'draft'   the draft lottery show, then Draft Day (DraftDay.js)
//   phase 'resign'  development camp, then re-signing
//   phase 'fa'      free agency (with the frenzy feed), then training camp
//
// State lives in lg.fo.off, reset each offseason: which events the user has
// seen, and what happened at them. Pure functions over lg; the UI calls them
// through act().

import * as E from './engine.js';
import * as GM from './gm.js';

const R = Math.random;
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ovrOf = (p) => p.ovr ?? E.playerOvr(p);
const pts = (s) => (s?.g ?? 0) + (s?.a ?? 0);

// The events in order, with the phase each belongs to.
export const EVENTS = [
  { key: 'announce', label: 'Season over', phase: 'done' },
  { key: 'awards', label: 'Awards night', phase: 'done' },
  { key: 'combine', label: 'Scouting Combine', phase: 'done' },
  { key: 'lottery', label: 'Draft lottery', phase: 'draft' },
  { key: 'draft', label: 'Draft Day', phase: 'draft' },
  { key: 'camp', label: 'Development camp', phase: 'resign' },
  { key: 'resign', label: 'Re-signing', phase: 'resign' },
  { key: 'fa', label: 'Free agency', phase: 'fa' },
  { key: 'tc', label: 'Training camp', phase: 'fa' },
];

export function offState(lg) {
  const y = lg.season + 1;
  if (!lg.fo.off || lg.fo.off.y !== y) lg.fo.off = { y, seen: {}, awards: null, combine: null, ivq: {}, camp: null, tc: null };
  return lg.fo.off;
}
export const seen = (lg, key) => !!lg.fo?.off && lg.fo.off.y === lg.season + 1 && !!lg.fo.off.seen[key];
export function markSeen(lg, key) { offState(lg).seen[key] = true; return null; }

// The event the user should be at now.
export function currentEvent(lg) {
  const s = (k) => seen(lg, k);
  if (lg.phase === 'done') return !s('announce') ? 'announce' : !s('awards') ? 'awards' : 'combine';
  if (lg.phase === 'draft') return !s('lottery') && !lg.fo.draft?.started ? 'lottery' : 'draft';
  if (lg.phase === 'resign') return !s('camp') ? 'camp' : 'resign';
  if (lg.phase === 'fa') return !s('tc') ? 'fa' : 'tc';
  return null;
}

// ---------------------------------------------------------------------------
// Awards night
// ---------------------------------------------------------------------------

// Each award's three finalists, winner first. Built once from the season just
// played and kept, so the ceremony reads the same every time it's opened.
export function awards(lg) {
  const off = offState(lg);
  if (off.awards) return off.awards;
  const P = lg.players;
  const onClub = Object.values(P).filter((p) => lg.teams[p.t] && !p.ret);
  const sk = onClub.filter((p) => p.pos !== 'G' && (p.s?.gp ?? 0) >= 20);
  const gs = onClub.filter((p) => p.pos === 'G' && (p.s?.sa ?? 0) >= 700);
  const teamPct = (ab) => { const r = lg.rec[ab]; const gp = E.gpOf(r); return gp ? E.pts(r) / (gp * 2) : 0.5; };
  const top3 = (list, score) => list.slice().sort((a, b) => score(b) - score(a)).slice(0, 3);
  const line = (p) => (p.pos === 'G' ? `${p.s.w} W · ${E.svp(p.s)} · ${E.gaa(p.s)} GAA` : `${p.s.g} G · ${p.s.a} A · ${pts(p.s)} P`);
  const pack = (list) => list.map((p) => ({ id: p.id, n: p.n, t: p.t, line: line(p) }));
  const rookie = (p) => (p.age ?? 30) <= 21 || (p.dr && p.dr.y >= lg.season - 1 && (p.hist ?? []).length === 0);
  const svp = (p) => (p.s.sa ? (p.s.sa - p.s.ga) / p.s.sa : 0);
  const out = [
    { key: 'hart', name: 'Hart Trophy', for: 'Most valuable player', list: pack(top3(sk, (p) => pts(p.s) + teamPct(p.t) * 40 + ovrOf(p) * 0.3)) },
    { key: 'artross', name: 'Art Ross Trophy', for: 'Most points', list: pack(top3(sk, (p) => pts(p.s) + p.s.g * 0.01)) },
    { key: 'richard', name: 'Rocket Richard Trophy', for: 'Most goals', list: pack(top3(sk, (p) => p.s.g + pts(p.s) * 0.001)) },
    { key: 'vezina', name: 'Vezina Trophy', for: 'Best goaltender', list: pack(top3(gs, (p) => svp(p) * 1000 + p.s.w * 0.5)) },
    { key: 'norris', name: 'James Norris Trophy', for: 'Best defenceman', list: pack(top3(sk.filter((p) => p.pos === 'D'), (p) => pts(p.s) * 0.8 + E.iqOf(p) * 0.3 + (p.at?.dfn ?? p.def) * 0.6)) },
    { key: 'selke', name: 'Frank J. Selke Trophy', for: 'Best defensive forward', list: pack(top3(sk.filter((p) => p.pos !== 'D'), (p) => (p.at?.dfn ?? p.def) + E.iqOf(p) * 0.6 + pts(p.s) * 0.1)) },
    { key: 'calder', name: 'Calder Trophy', for: 'Rookie of the year', list: pack(top3(sk.filter(rookie), (p) => pts(p.s) + ovrOf(p) * 0.2)) },
  ].filter((a) => a.list.length);
  // The Conn Smythe: the champion's best playoff performer.
  const champ = lg.po?.champ;
  if (champ) {
    const po = onClub.filter((p) => p.t === champ && (p.ps?.gp ?? 0) > 0);
    const best = top3(po, (p) => (p.pos === 'G' ? (p.ps.w ?? 0) * 3 + ((p.ps.sa - p.ps.ga) / Math.max(1, p.ps.sa)) * 10 : pts(p.ps) + p.ps.g * 0.5));
    if (best.length) out.push({ key: 'smythe', name: 'Conn Smythe Trophy', for: 'Playoff MVP', list: best.map((p) => ({ id: p.id, n: p.n, t: p.t, line: p.pos === 'G' ? `${p.ps.w ?? 0} W in the playoffs` : `${p.ps.g} G · ${p.ps.a} A in the playoffs` })) });
  }
  off.awards = out;
  return out;
}

// The club's season in review, and the owner's verdict.
export function seasonReview(lg) {
  const ab = lg.user;
  const r = lg.rec[ab];
  const gp = E.gpOf(r);
  const pct = gp ? E.pts(r) / (gp * 2) : 0;
  const div = E.sortTeams(lg, E.teamsWhere(lg, (x) => x.div === lg.teams[ab].div));
  const leag = E.sortTeams(lg, Object.keys(lg.teams));
  let round = -1; // -1 missed, 0..3 lost in that round, 4 champion
  if (lg.po) {
    if (lg.po.champ === ab) round = 4;
    else lg.po.rounds.forEach((rd, i) => { if (rd.some((se) => se.hi === ab || se.lo === ab)) round = i; });
  }
  const grade = round === 4 ? 'A+' : round === 3 ? 'A' : round >= 1 ? 'B' : round === 0 ? (pct >= 0.6 ? 'B' : 'C+') : pct >= 0.52 ? 'C' : pct >= 0.45 ? 'D' : 'F';
  const verdict = {
    'A+': 'A championship. The owner is already planning the parade route and wants to do it again.',
    A: 'A run to the Final. The owner is thrilled and expects to be back.',
    B: 'Playoff hockey and a series win or a strong season. Good work; the owner wants more.',
    'C+': 'Made the playoffs, went out early. Fine, but the owner expected more from this group.',
    C: 'Just short of the playoffs. The owner wants the postseason next year.',
    D: 'A disappointing season. The owner expects real improvement.',
    F: 'A lost year. The owner wants a plan, and patience is thin.',
  }[grade];
  // One step past last year's result.
  const goal = ['Make the playoffs', 'Win a playoff round', 'Reach the conference final', 'Reach the Stanley Cup Final', 'Win the Stanley Cup', 'Win it again'][round + 1];
  const leaders = Object.values(lg.players).filter((p) => p.t === ab && p.pos !== 'G' && p.s?.gp).sort((a, b) => pts(b.s) - pts(a.s)).slice(0, 3).map((p) => ({ id: p.id, n: p.n, line: `${p.s.g} G · ${p.s.a} A` }));
  return { rec: E.recStr(lg, ab), pts: E.pts(r), divRank: div.indexOf(ab) + 1, divName: lg.teams[ab].div, leagueRank: leag.indexOf(ab) + 1, round, grade, verdict, goal, leaders };
}
export const ROUND_OUT = ['Lost in the first round', 'Lost in the second round', 'Lost in the conference final', 'Lost in the Cup Final', 'Stanley Cup champions'];

// ---------------------------------------------------------------------------
// The Scouting Combine
// ---------------------------------------------------------------------------

// Fitness stations: each reads a prospect's true ratings (and conditioning,
// his work ethic) with a little noise, so results sharpen what the scouts
// see and sometimes surprise them. `better` is which way is good.
export const STATIONS = [
  { key: 'sprint', label: 'On-ice sprint', unit: 's', better: 'low', blurb: '30 metres from a standing start.', v: (p) => 4.55 - (E.sktOf(p) - 60) * 0.013 + noise(0.05) },
  { key: 'bench', label: 'Bench press', unit: 'reps', better: 'high', blurb: 'Reps at 70% of body weight.', v: (p) => Math.max(1, Math.round(5 + ((p.at?.phy ?? 70) - 55) * 0.3 + noise(1.6))) },
  { key: 'vo2', label: 'VO2 max', unit: 'ml/kg/min', better: 'high', blurb: 'Conditioning on the bike: work ethic shows here.', v: (p) => 47 + (p.tr?.eth ?? 0) * 1.8 + (E.sktOf(p) - 60) * 0.06 + noise(1.3) },
  { key: 'vert', label: 'Vertical jump', unit: 'in', better: 'high', blurb: 'Lower-body power.', v: (p) => 18 + ((E.sktOf(p) + (p.at?.phy ?? 70)) / 2 - 60) * 0.18 + noise(1.2) },
];
const ATTENDEES = 80;

// Run the combine's testing once: results for the top of the board, a small
// boost to how well your staff knows everyone there, and a few headlines.
export function runCombine(lg) {
  const off = offState(lg);
  if (off.combine) return null;
  const cls = GM.nextClass(lg);
  if (!cls) return 'There is no draft class to test.';
  const P = lg.players;
  // Skaters only: goalies are tested separately, and the stations say little
  // about them.
  const ids = cls.pool.filter((id) => P[id] && P[id].pos !== 'G').sort((a, b) => (cls.rank[a] ?? 999) - (cls.rank[b] ?? 999)).slice(0, ATTENDEES);
  const results = {};
  for (const id of ids) {
    const p = P[id];
    results[id] = Object.fromEntries(STATIONS.map((s) => [s.key, Math.round(s.v(p) * 100) / 100]));
    p.kn = Math.min(0.95, (p.kn ?? 0.2) + 0.06);
  }
  // Percentile of each result among the attendees (1 = best).
  const pctOf = {};
  for (const s of STATIONS) {
    const vals = ids.map((id) => results[id][s.key]).sort((a, b) => (s.better === 'low' ? b - a : a - b));
    for (const id of ids) pctOf[`${id}:${s.key}`] = vals.indexOf(results[id][s.key]) / Math.max(1, vals.length - 1);
  }
  const avgPct = (id) => STATIONS.reduce((t, s) => t + pctOf[`${id}:${s.key}`], 0) / STATIONS.length;
  const ranked = ids.slice().sort((a, b) => avgPct(b) - avgPct(a));
  // A prospect whose conditioning is well below the rest raises a flag about
  // his work.
  const vo2Low = ids.filter((id) => pctOf[`${id}:vo2`] <= 0.05);
  off.combine = {
    ids, results, pct: pctOf,
    stars: ranked.slice(0, 5),
    flops: ranked.slice(-4).reverse(),
    conditioning: vo2Low,
  };
  GM.readClass(lg, ids);
  GM.log(lg, 'draft', `The Scouting Combine: ${ids.length} prospects tested. ${P[ranked[0]].n} led the fitness testing.`, [lg.user]);
  return null;
}

// Interview questions: what each probes, and how prospects answer it by the
// trait underneath. Work ethic (tr.eth) and red flags (tr.flag) already exist;
// coachability and compete are drawn when first asked.
export const QUESTIONS = [
  { key: 'train', probes: 'eth', q: 'Walk us through your off-season training.' },
  { key: 'improve', probes: 'eth', q: 'What part of your game are you working hardest on?' },
  { key: 'office', probes: 'flag', q: 'Is there anything off the ice we should know about?' },
  { key: 'free', probes: 'flag', q: 'What do you do with your free time during the season?' },
  { key: 'bench', probes: 'coach', q: 'Tell us about a time a coach benched you. How did you respond?' },
  { key: 'loss', probes: 'comp', q: 'What would your teammates say about you after a tough loss?' },
  { key: 'weak', probes: 'weak', q: 'What is the biggest weakness in your game?' },
];
export const MAX_QUESTIONS = 3;
const ATTR_WORDS = { sht: 'my shot', ply: 'my passing and vision', skt: 'my skating', dfn: 'my defensive game', iq: 'reading the play', phy: 'my strength and physical game' };

function answerFor(lg, p, qk) {
  const tr = (p.tr ??= { eth: Math.round(clamp(noise(0.9), -2, 2)), flag: false });
  tr.coach ??= Math.round(clamp(noise(0.9) + tr.eth * 0.3, -2, 2));
  tr.comp ??= Math.round(clamp(noise(0.9), -2, 2));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const q = QUESTIONS.find((x) => x.key === qk);
  if (q.probes === 'eth') {
    const e = tr.eth;
    const text = e >= 2 ? pick(['Six days a week, two sessions a day. I track everything: sleep, food, recovery. I don\'t take summers off.', 'I\'m first on the ice and last off it. My trainer had to tell me to take a rest day.'])
      : e >= 1 ? pick(['I work with a skating coach and hit the gym five days a week. I want to show up to camp in the best shape of my life.', 'I put in the work. I know I have to get stronger to play at the next level.'])
      : e >= 0 ? pick(['I train most days, work on my shot, the usual stuff.', 'Gym in the mornings, skate a few times a week. Same as everyone.'])
      : e >= -1 ? pick(['I mean, I take some time off after the season, then get going in July or so.', 'I skate when I can. Summers are pretty busy back home.'])
      : pick(['Honestly, I rely on my talent. I\'ll get in shape when camp starts.', 'I don\'t really like the gym. I play my best when I\'m fresh.']);
    const read = e >= 2 ? ['Excellent work ethic', 'good'] : e >= 1 ? ['Good work ethic', 'good'] : e >= 0 ? ['Average work ethic', 'neutral'] : e >= -1 ? ['Questionable work ethic', 'bad'] : ['Poor work ethic', 'bad'];
    return { text, read, reveals: 'eth' };
  }
  if (q.probes === 'flag') {
    if (tr.flag) {
      return { text: pick(['(Long pause.) No. Nothing. Why, what have you heard?', 'I\'d rather not get into that. It\'s handled.', 'People talk. I\'ve made mistakes but that\'s behind me.']), read: ['Red flag: evasive about off-ice issues', 'bad'], reveals: 'flag' };
    }
    return { text: pick(['School, family, my billet family. I keep it pretty simple.', 'Nothing to hide. I volunteer at a rink back home in the summer.', 'Video games with the guys, honestly. And sleep.']), read: ['No off-ice concerns', 'good'], reveals: 'flag' };
  }
  if (q.probes === 'coach') {
    const c = tr.coach;
    const text = c >= 1 ? pick(['I was mad for a night, then I went and asked him what I needed to fix. Next game I was back on the second line.', 'He was right. I was cheating on the backcheck. I learned more that night than all season.'])
      : c >= 0 ? pick(['It stung. I just kept working and got my spot back.', 'You don\'t like it, but it happens. I moved on.'])
      : pick(['That coach never liked me. It was politics.', 'I didn\'t really agree with it, and I told him. We didn\'t talk much after.']);
    return { text, read: c >= 1 ? ['Very coachable', 'good'] : c >= 0 ? ['Coachable', 'neutral'] : ['Hard to coach', 'bad'], reveals: 'coach' };
  }
  if (q.probes === 'comp') {
    const c = tr.comp;
    const text = c >= 1 ? pick(['That I hate losing more than I like winning. I\'m the guy re-watching the tape on the bus.', 'That I take it personally. I want the puck when the game is on the line.'])
      : c >= 0 ? pick(['That I\'m a good teammate. I try to keep the room loose.', 'That I bounce back. Next game is what matters.'])
      : pick(['I don\'t let it get to me. It\'s just one game.', 'Probably that I\'m pretty laid back about it.']);
    return { text, read: c >= 1 ? ['Fierce competitor', 'good'] : c >= 0 ? ['Steady competitor', 'neutral'] : ['Low compete level', 'bad'], reveals: 'comp' };
  }
  // His honest weakness: his lowest true skill.
  const keys = ['sht', 'ply', 'skt', 'dfn', 'iq', 'phy'];
  const low = keys.slice().sort((a, b) => (a === 'iq' ? E.iqOf(p) : p.at?.[a] ?? 70) - (b === 'iq' ? E.iqOf(p) : p.at?.[b] ?? 70))[0];
  const honest = (tr.coach ?? 0) >= 0;
  return honest
    ? { text: `${ATTR_WORDS[low][0].toUpperCase()}${ATTR_WORDS[low].slice(1)}. I know I need to get better there, and I\'m working on it.`, read: [`Named his weakness: ${E.ATTR_LABELS[low].toLowerCase()}`, 'neutral'], reveals: 'weak', weak: low }
    : { text: 'I don\'t really have one. I can do a bit of everything.', read: ['Wouldn\'t name a weakness', 'bad'], reveals: 'weak' };
}

// Ask a prospect a question in the boardroom. The first question uses one of
// the class's interview slots (gm.js interview); up to three per prospect.
export function askQuestion(lg, id, qk) {
  const off = offState(lg);
  const p = lg.players[id];
  if (!p) return { error: 'No such prospect.' };
  const asked = (off.ivq[id] ??= []);
  if (asked.some((x) => x.q === qk)) return { error: 'Already asked.' };
  if (asked.length >= MAX_QUESTIONS) return { error: `Three questions per prospect.` };
  if (!asked.length) {
    const err = GM.interview(lg, id);
    if (err && err !== 'Already interviewed.') { delete off.ivq[id]; return { error: err }; }
  }
  const a = answerFor(lg, p, qk);
  asked.push({ q: qk, ...a });
  // What the club now knows: the traits this interview has uncovered.
  p.ivq ??= {};
  p.ivq[a.reveals] = true;
  if (a.weak) p.ivq.weakKey = a.weak;
  p.kn = Math.min(0.95, (p.kn ?? 0.2) + 0.04);
  return { answer: a };
}

// ---------------------------------------------------------------------------
// Development camp
// ---------------------------------------------------------------------------

// The club's young players at summer camp: a report on each, and a small
// jump for the ones who stand out (once per summer).
export function runCamp(lg) {
  const off = offState(lg);
  if (off.camp) return null;
  const t = lg.teams[lg.user];
  const P = lg.players;
  const young = [...new Set([...t.pros, ...GM.rosterIds(t)])].filter((id) => P[id] && P[id].pos !== 'G' ? (P[id].age ?? 30) <= 22 : P[id] && (P[id].age ?? 30) <= 23);
  const cm = t.cm;
  const reports = [];
  for (const id of young) {
    const p = P[id];
    const room = Math.max(0, (p.ceil ?? p.pot ?? ovrOf(p)) - ovrOf(p));
    const score = Math.min(room, 15) * 0.12 + (p.tr?.eth ?? 0) * 1.2 + (cm?.devY ?? 0) * 3 + noise(2.2);
    let grade, gain = {};
    if (score >= 2.8) {
      grade = 'Stood out';
      const keys = p.pos === 'G' ? [] : ['sht', 'ply', 'skt', 'iq'].sort(() => R() - 0.5).slice(0, 2);
      for (const k of keys) { const d = R() < 0.4 ? 2 : 1; p.at[k] = Math.min(99, p.at[k] + d); gain[k] = d; }
      if (p.pos === 'G') { p.gk = Math.min(99, p.gk + 1); gain.gk = 1; }
      p.ovr = E.playerOvr(p);
    } else if (score >= 0) grade = 'Solid';
    else grade = 'Struggled';
    const note = grade === 'Stood out'
      ? `Was one of the best players at camp${Object.keys(gain).length ? `: improved ${Object.keys(gain).map((k) => (k === 'gk' ? 'goaltending' : E.ATTR_LABELS[k].toLowerCase())).join(' and ')}` : ''}.`
      : grade === 'Solid' ? 'Held his own and did what the coaches asked.' : (p.tr?.eth ?? 0) < 0 ? 'Showed up out of shape and faded in the scrimmages.' : 'Looked a step behind the pace. Needs time.';
    reports.push({ id, grade, gain, note });
  }
  const order = { 'Stood out': 0, Solid: 1, Struggled: 2 };
  reports.sort((a, b) => order[a.grade] - order[b.grade] || ovrOf(P[b.id]) - ovrOf(P[a.id]));
  off.camp = { reports };
  const standouts = reports.filter((r) => r.grade === 'Stood out');
  GM.log(lg, 'dev', standouts.length ? `Development camp: ${standouts.map((r) => P[r.id].n).join(', ')} stood out.` : 'Development camp wraps up with no real standouts.', [lg.user]);
  return null;
}

// ---------------------------------------------------------------------------
// Free agency: rumours
// ---------------------------------------------------------------------------

// Where the best unsigned players are said to be leaning: one of the clubs
// (with the cap room to fit him) he likes most, drawn by how much he likes
// each. A club already linked to a bigger name is less likely to come up
// again: it can't sign everyone.
export function faRumours(lg, n = 5) {
  const top = GM.freeAgents(lg).slice(0, n);
  const linked = {};
  return top.map((p) => {
    const opts = [];
    for (const ab of Object.keys(lg.teams)) {
      const room = GM.payroll(lg, ab).space;
      if (room < GM.askingPrice(lg, p, GM.preferredTerm(p), ab) * 0.8) continue;
      opts.push({ ab, s: GM.contractInterest(lg, p, ab).score - (linked[ab] ?? 0) * 20 });
    }
    opts.sort((a, b) => b.s - a.s);
    const pool = opts.slice(0, 4);
    if (!pool.length) return { id: p.id, ab: null };
    const w = pool.map((o) => Math.exp((o.s - pool[0].s) / 8));
    let r = R() * w.reduce((t, x) => t + x, 0), ab = pool[0].ab;
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) { ab = pool[i].ab; break; } }
    linked[ab] = (linked[ab] ?? 0) + 1;
    return { id: p.id, ab };
  });
}

// ---------------------------------------------------------------------------
// Training camp
// ---------------------------------------------------------------------------

// Position battles: the last spots in your lineup against the best
// challengers from the reserves and minors, then three preseason games.
export function campBattles(lg) {
  const t = lg.teams[lg.user];
  const P = lg.players;
  const battles = [];
  const groups = [['F', t.fwd, (p) => p.pos !== 'D' && p.pos !== 'G'], ['D', t.def, (p) => p.pos === 'D']];
  for (const [g, lineup, is] of groups) {
    const holders = lineup.filter((id) => P[id]).sort((a, b) => ovrOf(P[a]) - ovrOf(P[b])).slice(0, 2);
    // A real battle is between near-equals: a clearly better player just
    // takes the spot (lineups are set as usual), a clearly worse one isn't
    // pushing anybody.
    const used = new Set();
    for (const h of holders) {
      const c = [...t.res, ...t.pros].filter((id) => P[id] && is(P[id]) && !used.has(id))
        .filter((id) => Math.abs(ovrOf(P[id]) - ovrOf(P[h]) + 1.5) <= 4.5)
        .sort((a, b) => ovrOf(P[b]) - ovrOf(P[a]))[0];
      if (c) { used.add(c); battles.push({ g, holder: h, challenger: c }); }
    }
  }
  return battles;
}
export function runTrainingCamp(lg) {
  const off = offState(lg);
  if (off.tc) return null;
  const t = lg.teams[lg.user];
  const P = lg.players;
  const results = [];
  for (const b of campBattles(lg)) {
    const camp = (id) => ovrOf(P[id]) + (P[id].tr?.eth ?? 0) + noise(2.5) + ((P[id].age ?? 25) <= 22 ? 1 : 0);
    const hs = camp(b.holder), cs = camp(b.challenger);
    const winner = cs > hs ? b.challenger : b.holder;
    const loser = winner === b.holder ? b.challenger : b.holder;
    // The winner earned it: a small bump to one skill.
    const w = P[winner];
    if (w.at) { const k = ['sht', 'ply', 'skt', 'dfn', 'iq'][Math.floor(R() * 5)]; w.at[k] = Math.min(99, w.at[k] + 1); w.ovr = E.playerOvr(w); }
    // A challenger who wins takes the lineup spot.
    if (winner === b.challenger) {
      const list = b.g === 'F' ? t.fwd : t.def;
      const i = list.indexOf(b.holder);
      const fromPros = t.pros.includes(winner);
      if (fromPros) {
        const err = GM.callUp(lg, winner);
        if (err) { results.push({ ...b, winner: b.holder, loser: b.challenger, note: `${P[b.challenger].n} won the battle, but ${err.toLowerCase()}` }); continue; }
      }
      t.res = t.res.filter((x) => x !== winner);
      list[i] = winner;
      t.res.push(b.holder);
    }
    results.push({ ...b, winner, loser, note: winner === b.challenger ? `${P[winner].n} beat out ${P[loser].n} for a spot in the lineup.` : `${P[winner].n} held off ${P[loser].n} and keeps his spot.` });
  }
  E.syncSpecialTeams(lg, lg.user);
  // Preseason: three exhibitions against random clubs. Nothing counts.
  const others = Object.keys(lg.teams).filter((ab) => ab !== lg.user).sort(() => R() - 0.5).slice(0, 3);
  const pre = others.map((o, i) => {
    const home = i % 2 === 0;
    const g = E.runQuick(lg, home ? lg.user : o, home ? o : lg.user, false);
    const us = home ? g.score.h : g.score.a, them = home ? g.score.a : g.score.h;
    return { opp: o, home, us, them, ot: g.ot };
  });
  off.tc = { results, pre };
  GM.log(lg, 'move', `Training camp is done. ${results.filter((r) => r.winner === r.challenger).length} lineup spots changed hands.`, [lg.user]);
  return null;
}

// The big board's one-click interview: the two standard questions, work
// ethic and off-ice.
export function quickInterview(lg, id) {
  for (const q of ['train', 'office']) {
    if ((offState(lg).ivq[id] ?? []).some((x) => x.q === q)) continue;
    const r = askQuestion(lg, id, q);
    if (r.error) return r.error;
  }
  return null;
}
