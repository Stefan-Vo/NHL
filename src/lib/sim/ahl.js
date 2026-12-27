// ---------------------------------------------------------------------------
// The AHL: every NHL club's farm team, played as a league of its own beside
// the NHL season.
//
// A club's affiliate roster is its minor leaguers (t.pros): drafted
// prospects, players sent down, and AHL depth players on AHL-only contracts
// (gm.js fills each roster to a playable size). The affiliates are the real
// 2026-27 ones, in the AHL's four divisions.
//
// The season is 72 games, played on 72 of the NHL's slates (one round each:
// every team plays once). Games are a quick statistical model, not the
// engine's tick-by-tick simulation, so a sim day costs little more than
// before: each side's shots come from its dressed lineup's offence against
// the other's defence, goals from its shooting against the goalie, then the
// goals, assists, shots, hits, blocks and penalties are handed out by ice
// time and skill. Each player's AHL line is p.ah (playoffs p.ahp), with
// `toi` summing his share of ice time, which development reads (gm.js).
// The farm team's coach (staff.js role 'ahl', as t.cm.ahl) tilts its games.
//
// The Calder Cup is simplified: the top four in each division, best-of-five
// division semifinals and finals, then best-of-seven conference finals and
// final, all played the day the NHL regular season ends.
//
// State is lg.ahl = { rec, days, po, hist, log }: standings by parent club,
// the slates with AHL games, this season's Calder Cup, past champions, and
// the user's affiliate's results. Pure JS on the JSON league, like engine.js.
// ---------------------------------------------------------------------------

import { clamp, FW, DW } from './engine.js';

const R = Math.random;
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const noise = (sd) => ((R() + R() + R() - 1.5) / 0.5) * sd;
const wpick = (items, wf) => {
  const w = items.map(wf);
  let x = R() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((x -= w[i]) <= 0) return items[i];
  return items[items.length - 1];
};

export const AHL_GAMES = 72;
// Dressed for a game: 12 forwards, 6 defencemen, a goalie (and a backup).
export const AHL_DRESS = { F: 12, D: 6, G: 2 };

// The 2026-27 affiliates, by parent club: name, a short code, division.
export const AFFILIATES = {
  BOS: ['Providence Bruins', 'PRO', 'Atlantic'],
  FLA: ['Charlotte Checkers', 'CLT', 'Atlantic'],
  NYR: ['Hartford Wolf Pack', 'HFD', 'Atlantic'],
  PHI: ['Lehigh Valley Phantoms', 'LV', 'Atlantic'],
  PIT: ['Wilkes-Barre/Scranton Penguins', 'WBS', 'Atlantic'],
  STL: ['Springfield Thunderbirds', 'SPR', 'Atlantic'],
  WSH: ['Hershey Bears', 'HER', 'Atlantic'],
  BUF: ['Rochester Americans', 'ROC', 'North'],
  CBJ: ['Cleveland Monsters', 'CLE', 'North'],
  MTL: ['Laval Rocket', 'LAV', 'North'],
  NJD: ['Utica Comets', 'UTI', 'North'],
  NYI: ['Hamilton Hammers', 'HAM', 'North'],
  OTT: ['Belleville Senators', 'BEL', 'North'],
  TBL: ['Syracuse Crunch', 'SYR', 'North'],
  TOR: ['Toronto Marlies', 'TOR', 'North'],
  CAR: ['Chicago Wolves', 'CHI', 'Central'],
  CHI: ['Rockford IceHogs', 'RFD', 'Central'],
  DAL: ['Texas Stars', 'TEX', 'Central'],
  DET: ['Grand Rapids Griffins', 'GR', 'Central'],
  MIN: ['Iowa Wild', 'IA', 'Central'],
  NSH: ['Milwaukee Admirals', 'MIL', 'Central'],
  WPG: ['Manitoba Moose', 'MB', 'Central'],
  ANA: ['San Diego Gulls', 'SD', 'Pacific'],
  CGY: ['Calgary Wranglers', 'CGY', 'Pacific'],
  COL: ['Colorado Eagles', 'COL', 'Pacific'],
  EDM: ['Bakersfield Condors', 'BAK', 'Pacific'],
  LAK: ['Ontario Reign', 'ONT', 'Pacific'],
  SJS: ['San Jose Barracuda', 'SJ', 'Pacific'],
  SEA: ['Coachella Valley Firebirds', 'CV', 'Pacific'],
  UTA: ['Tucson Roadrunners', 'TUC', 'Pacific'],
  VAN: ['Abbotsford Canucks', 'ABB', 'Pacific'],
  VGK: ['Henderson Silver Knights', 'HSK', 'Pacific'],
};
export const AHL_DIVS = { Atlantic: 'Eastern', North: 'Eastern', Central: 'Western', Pacific: 'Western' };
export const AHL_DIV_ORDER = ['Atlantic', 'North', 'Central', 'Pacific'];

// A club's affiliate. A club without a real one (a league from data this
// table doesn't know) gets a farm team named for it in the smallest division.
export function affiliateOf(lg, ab) {
  const a = AFFILIATES[ab];
  if (a) return { ab, name: a[0], code: a[1], div: a[2], conf: AHL_DIVS[a[2]] };
  const t = lg.teams[ab];
  return { ab, name: `${t?.name ?? ab} AHL`, code: ab, div: 'Central', conf: 'Western' };
}
export const affiliates = (lg) => Object.keys(lg.teams).map((ab) => affiliateOf(lg, ab));

const blankRec = () => ({ gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0 });
export const ahlPts = (r) => r.w * 2 + r.otl;
const blankSk = () => ({ gp: 0, g: 0, a: 0, sog: 0, pim: 0, hit: 0, blk: 0, toi: 0 });
const blankG = () => ({ gp: 0, w: 0, l: 0, otl: 0, sa: 0, ga: 0, so: 0 });
const line = (p, key) => (p[key] ??= p.pos === 'G' ? blankG() : blankSk());

// ---------------------------------------------------------------------------
// The season: which slates have AHL games
// ---------------------------------------------------------------------------

// The AHL's 72 rounds spread evenly over the NHL slates from `from` on (a
// career joined mid-season plays the rest of a shorter season).
function scheduleDays(nDays, from = 0) {
  const left = Math.max(0, nDays - from);
  const n = Math.min(AHL_GAMES, left);
  return Array.from({ length: n }, (_, k) => from + Math.floor((k * left) / n));
}

// A new AHL season (at the NHL's season start), or a league that's never had
// one. Returns whether anything changed.
export function ensureAhl(lg) {
  if (lg.ahl && lg.ahl.season === lg.season) return false;
  const fresh = !lg.ahl;
  lg.ahl = {
    v: 1, season: lg.season,
    rec: Object.fromEntries(Object.keys(lg.teams).map((ab) => [ab, blankRec()])),
    days: scheduleDays(lg.nDays ?? 0, fresh && lg.phase === 'regular' ? lg.day ?? 0 : 0),
    po: null, hist: lg.ahl?.hist ?? [], log: {},
  };
  return true;
}

// Archive each player's AHL regular season (p.ahh, the last AHL_HIST of
// them) and clear his lines, before a new season. AHL depth players (gm.js,
// p.ahlc) keep none: they're over half of every roster and come and go.
// Rows are compact arrays: a skater's [season, club, gp,
// g, a, pim], a goalie's [season, club, gp, w, l, otl, sa, ga, so].
export const AHL_HIST = 10;
export function closeAhlSeason(lg) {
  for (const p of Object.values(lg.players)) {
    if (!p.ah && !p.ahp) continue;
    const s = p.ah;
    if (s?.gp && !p.ahlc) {
      const row = p.pos === 'G' ? [lg.season, p.t, s.gp, s.w, s.l, s.otl, s.sa, s.ga, s.so] : [lg.season, p.t, s.gp, s.g, s.a, s.pim];
      p.ahh = [...(p.ahh ?? []), row].slice(-AHL_HIST);
    }
    delete p.ah;
    delete p.ahp;
  }
}
// A row of p.ahh as an object.
export const ahlHistRow = (p, r) => (p.pos === 'G'
  ? { season: r[0], t: r[1], gp: r[2], w: r[3], l: r[4], otl: r[5], sa: r[6], ga: r[7], so: r[8] }
  : { season: r[0], t: r[1], gp: r[2], g: r[3], a: r[4], pim: r[5] });

// ---------------------------------------------------------------------------
// Lineups and the game model
// ---------------------------------------------------------------------------

const groupOf = (p) => (p.pos === 'G' ? 'G' : p.pos === 'D' ? 'D' : 'F');
const ovrOf = (p) => p.ovr ?? 70;
const sht = (p) => p.at?.sht ?? p.off ?? 65;
const ply = (p) => p.at?.ply ?? p.off ?? 65;
const phy = (p) => p.at?.phy ?? 70;
const dfn = (p) => p.def ?? p.at?.dfn ?? 65;
const offOf = (p) => p.off ?? 65;

// Who dresses for the affiliate: the best 12 forwards and 6 defencemen by
// overall, and the better goalie most nights. Each skater carries his share
// of ice time (`w`): the NHL's line and pair shares (engine FW, DW), so a
// first-liner plays three times a fourth-liner's minutes. Players on waivers
// still play while they wait.
export function ahlLineup(lg, ab) {
  const P = lg.players;
  const ps = (lg.teams[ab]?.pros ?? []).map((id) => P[id]).filter(Boolean);
  const by = (g) => ps.filter((p) => groupOf(p) === g);
  const F = by('F').sort((a, b) => ovrOf(b) - ovrOf(a)).slice(0, AHL_DRESS.F);
  const D = by('D').sort((a, b) => ovrOf(b) - ovrOf(a)).slice(0, AHL_DRESS.D);
  const Gs = by('G').sort((a, b) => (b.gk ?? 60) - (a.gk ?? 60));
  const G = Gs.length > 1 && R() < 0.3 ? Gs[1] : Gs[0] ?? null;
  const sk = [
    ...F.map((p, i) => ({ p, w: (FW[Math.floor(i / 3)] ?? 0.1) / 3, d: false })),
    ...D.map((p, i) => ({ p, w: (DW[Math.floor(i / 2)] ?? 0.2) / 2, d: true })),
  ];
  return { sk, G };
}

// A side's strength from its lineup: offence mostly from the forwards,
// defence mostly from the defence. A short-handed lineup plays with
// replacement-level ghosts in the gaps.
function strength(lu, coach) {
  const fw = lu.sk.filter((s) => !s.d), dw = lu.sk.filter((s) => s.d);
  // A full group's shares sum to 1 (engine FW and DW).
  const wavg = (xs, f, fill) => {
    const tot = xs.reduce((t, s) => t + s.w, 0);
    const v = xs.reduce((t, s) => t + s.w * f(s.p), 0);
    return (v + Math.max(0, 1 - tot) * fill) / Math.max(tot, 1);
  };
  return {
    off: 0.78 * wavg(fw, offOf, 55) + 0.22 * wavg(dw, offOf, 50) + (coach?.off ?? 0),
    def: 0.35 * wavg(fw, dfn, 55) + 0.65 * wavg(dw, dfn, 55) + (coach?.def ?? 0),
    sht: 0.8 * wavg(fw, sht, 55) + 0.2 * wavg(dw, sht, 50),
    gk: lu.G?.gk ?? 55,
  };
}

// Tuned against the AHL by simming full seasons on the real-rosters league:
// about 30 shots, 3.0-3.1 goals, 23 hits and 13 blocks a side, a .898-.900
// save percentage. Re-check if ratings are rescaled or AHL depth levels move.
export const AHL_TUNING = { shots: 29, shotSpread: 26, goal: 0.099, goalSpread: 34, hits: 19, blocks: 13, pens: 4.2 };

function shotsFor(a, b) {
  const mean = AHL_TUNING.shots * Math.exp((a.off - b.def) / AHL_TUNING.shotSpread);
  return Math.max(12, Math.round(mean + noise(mean * 0.12)));
}
function goalsOn(shots, a, b) {
  const p = clamp(AHL_TUNING.goal * Math.exp((a.sht - b.gk) / AHL_TUNING.goalSpread), 0.05, 0.17);
  let g = 0;
  for (let i = 0; i < shots; i++) if (R() < p) g++;
  return g;
}

// Hand out one side's stats to its players.
function credit(lu, key, { shots, goals, oppShots, oppGoals, result }) {
  const sk = lu.sk;
  for (const s of sk) { const L = line(s.p, key); L.gp++; L.toi += s.w; }
  if (!sk.length) return;
  const shotW = (s) => s.w * Math.exp(sht(s.p) / 15) * (s.d ? 0.5 : 1);
  for (let i = 0; i < shots; i++) line(wpick(sk, shotW).p, key).sog++;
  for (let i = 0; i < goals; i++) {
    const scorer = wpick(sk, (s) => s.w * Math.exp(sht(s.p) / 10) * (s.d ? 0.3 : 1));
    const L = line(scorer.p, key);
    L.g++;
    L.sog = Math.max(L.sog, L.g);
    const mates = sk.filter((s) => s !== scorer);
    // A defenceman's minutes are long but less of them are spent setting up
    // goals: his share is discounted, as for goals.
    const assistW = (s) => s.w * Math.exp(ply(s.p) / 12) * (s.d ? 0.5 : 1);
    if (mates.length && R() < 0.9) {
      const a1 = wpick(mates, assistW);
      line(a1.p, key).a++;
      const rest = mates.filter((s) => s !== a1);
      if (rest.length && R() < 0.7) line(wpick(rest, assistW).p, key).a++;
    }
  }
  const avgPhy = sk.reduce((t, s) => t + phy(s.p), 0) / sk.length;
  const hits = Math.max(0, Math.round(AHL_TUNING.hits * Math.exp((avgPhy - 70) / 15) + noise(3)));
  for (let i = 0; i < hits; i++) line(wpick(sk, (s) => s.w * Math.exp(phy(s.p) / 12)).p, key).hit++;
  const blocks = Math.max(0, Math.round(AHL_TUNING.blocks * (oppShots / AHL_TUNING.shots) + noise(2.5)));
  for (let i = 0; i < blocks; i++) line(wpick(sk, (s) => s.w * (s.d ? 2.6 : 1) * Math.exp(dfn(s.p) / 18)).p, key).blk++;
  const pens = Math.max(0, Math.round(AHL_TUNING.pens + noise(1.5)));
  for (let i = 0; i < pens; i++) line(wpick(sk, (s) => Math.exp(phy(s.p) / 25)).p, key).pim += 2;
  if (lu.G) {
    const G = line(lu.G, key);
    G.gp++;
    G.sa += oppShots;
    G.ga += oppGoals;
    if (result === 'w') G.w++;
    else if (result === 'otl') G.otl++;
    else G.l++;
    if (oppGoals === 0) G.so++;
  }
}

// One AHL game between two clubs' affiliates. Returns { hg, ag, ot } where
// ot is '', 'OT' or 'SO'. Stats go to the players under `key` ('ah' or 'ahp').
export function playAhlGame(lg, h, a, key = 'ah') {
  const lh = ahlLineup(lg, h), la = ahlLineup(lg, a);
  const sh = strength(lh, lg.teams[h]?.cm?.ahl), sa = strength(la, lg.teams[a]?.cm?.ahl);
  // A little home ice.
  sh.off += 1;
  const hs = shotsFor(sh, sa), as = shotsFor(sa, sh);
  let hg = goalsOn(hs, sh, sa), ag = goalsOn(as, sa, sh);
  let ot = '';
  // Tied after regulation: overtime decides most, a shootout the rest (the
  // winner gets one goal, which isn't credited to anyone or against a goalie).
  let hgC = hg, agC = ag;
  if (hg === ag) {
    const edge = clamp(0.5 + (sh.off + sh.def - sa.off - sa.def) / 120, 0.3, 0.7);
    const homeWins = R() < edge;
    ot = R() < 0.62 ? 'OT' : 'SO';
    if (homeWins) hg++; else ag++;
    if (ot === 'OT') { if (homeWins) hgC++; else agC++; }
  }
  const hw = hg > ag;
  credit(lh, key, { shots: hs, goals: hgC, oppShots: as, oppGoals: agC, result: hw ? 'w' : ot ? 'otl' : 'l' });
  credit(la, key, { shots: as, goals: agC, oppShots: hs, oppGoals: hgC, result: hw ? (ot ? 'otl' : 'l') : 'w' });
  return { hg, ag, ot };
}

// ---------------------------------------------------------------------------
// A round of games, standings, the Calder Cup
// ---------------------------------------------------------------------------

// Everyone plays once: most rounds within divisions, the rest within the
// conference, with an odd team out paired across.
function pairings(lg) {
  const all = affiliates(lg);
  const pairs = [];
  let left = [];
  if (R() < 0.6) {
    for (const div of AHL_DIV_ORDER) {
      const xs = shuffle(all.filter((x) => x.div === div).map((x) => x.ab));
      while (xs.length > 1) pairs.push([xs.pop(), xs.pop()]);
      left.push(...xs);
    }
  } else left = all.map((x) => x.ab);
  for (const conf of ['Eastern', 'Western']) {
    const xs = shuffle(left.filter((ab) => affiliateOf(lg, ab).conf === conf));
    while (xs.length > 1) pairs.push([xs.pop(), xs.pop()]);
    left = left.filter((ab) => affiliateOf(lg, ab).conf !== conf).concat(xs);
  }
  const xs = shuffle(left);
  while (xs.length > 1) pairs.push([xs.pop(), xs.pop()]);
  return pairs.map(([x, y]) => (R() < 0.5 ? [x, y] : [y, x]));
}

function record(lg, h, a, res) {
  const rh = lg.ahl.rec[h] ??= blankRec(), ra = lg.ahl.rec[a] ??= blankRec();
  rh.gp++; ra.gp++;
  rh.gf += res.hg; rh.ga += res.ag; ra.gf += res.ag; ra.ga += res.hg;
  const hw = res.hg > res.ag;
  const win = hw ? rh : ra, lose = hw ? ra : rh;
  win.w++;
  if (res.ot) lose.otl++; else lose.l++;
  for (const [me, opp, gf, ga] of [[h, a, res.hg, res.ag], [a, h, res.ag, res.hg]]) {
    if (me !== lg.user) continue;
    (lg.ahl.log[me] ??= []).push({ d: lg.day - 1, opp, home: me === h, gf, ga, ot: res.ot });
  }
}

// Called after each NHL regular-season slate (gm.js day hook): the AHL plays
// its round if this slate has one, and on the last slate the Calder Cup.
// `beforeRound` lets gm.js top rosters up first.
export function ahlDay(lg, beforeRound) {
  ensureAhl(lg);
  const slate = lg.day - 1;
  if (lg.ahl.days.includes(slate)) {
    beforeRound?.(lg);
    for (const [h, a] of pairings(lg)) record(lg, h, a, playAhlGame(lg, h, a));
  }
  if (lg.day >= lg.nDays && !lg.ahl.po) {
    beforeRound?.(lg);
    playCalderCup(lg);
  }
}

// Standings within a division (or any list of clubs): points, then wins,
// then goal difference.
export function ahlStandings(lg, abs) {
  const rec = (ab) => lg.ahl?.rec?.[ab] ?? blankRec();
  return abs.slice().sort((x, y) => ahlPts(rec(y)) - ahlPts(rec(x)) || rec(y).w - rec(x).w || (rec(y).gf - rec(y).ga) - (rec(x).gf - rec(x).ga));
}
export const divisionOf = (lg, div) => ahlStandings(lg, affiliates(lg).filter((x) => x.div === div).map((x) => x.ab));

function series(lg, hi, lo, best) {
  const need = Math.ceil(best / 2);
  const se = { hi, lo, hw: 0, lw: 0, w: null };
  // Home ice to the higher seed in the odd games.
  while (!se.w) {
    const n = se.hw + se.lw;
    const [h, a] = n % 2 === 0 ? [hi, lo] : [lo, hi];
    const res = playAhlGame(lg, h, a, 'ahp');
    const hiWon = (res.hg > res.ag) === (h === hi);
    if (hiWon) se.hw++; else se.lw++;
    if (se.hw === need) se.w = hi;
    else if (se.lw === need) se.w = lo;
  }
  return se;
}

// The Calder Cup, start to finish.
function playCalderCup(lg) {
  const rounds = [];
  const divWinners = {};
  const r1 = [], r2 = [];
  for (const div of AHL_DIV_ORDER) {
    const top = divisionOf(lg, div).slice(0, 4);
    if (top.length < 4) { divWinners[div] = top[0] ?? null; continue; }
    const a = series(lg, top[0], top[3], 5), b = series(lg, top[1], top[2], 5);
    r1.push(a, b);
    const [hi, lo] = ahlStandings(lg, [a.w, b.w]);
    const f = series(lg, hi, lo, 5);
    r2.push(f);
    divWinners[div] = f.w;
  }
  rounds.push(r1, r2);
  const conf = [];
  for (const [d1, d2] of [['Atlantic', 'North'], ['Central', 'Pacific']]) {
    const xs = [divWinners[d1], divWinners[d2]].filter(Boolean);
    if (xs.length === 2) { const [hi, lo] = ahlStandings(lg, xs); conf.push(series(lg, hi, lo, 7)); } else if (xs.length) conf.push({ hi: xs[0], lo: null, hw: 0, lw: 0, w: xs[0] });
  }
  rounds.push(conf);
  let champ = conf[0]?.w ?? null, ru = null;
  if (conf.length === 2) {
    const [hi, lo] = ahlStandings(lg, [conf[0].w, conf[1].w]);
    const f = series(lg, hi, lo, 7);
    rounds.push([f]);
    champ = f.w;
    ru = f.w === hi ? lo : hi;
  }
  lg.ahl.po = { rounds, champ };
  if (champ) lg.ahl.hist.unshift({ season: lg.season, champ, ru });
}
export const ROUND_NAMES_AHL = ['Division semifinals', 'Division finals', 'Conference finals', 'Calder Cup Final'];

// League leaders this season among skaters with a line (`by`: 'p', 'g', 'a').
export function ahlLeaders(lg, by = 'p', n = 10) {
  const val = (s) => (by === 'p' ? s.g + s.a : s[by]);
  return Object.values(lg.players).filter((p) => p.pos !== 'G' && p.ah?.gp).sort((x, y) => val(y.ah) - val(x.ah) || x.ah.gp - y.ah.gp).slice(0, n);
}
export function ahlGoalies(lg, n = 10) {
  const gs = Object.values(lg.players).filter((p) => p.pos === 'G' && p.ah?.gp);
  const most = Math.max(1, ...gs.map((p) => p.ah.gp));
  return gs.filter((p) => p.ah.gp >= most / 3).sort((x, y) => (y.ah.sa ? (y.ah.sa - y.ah.ga) / y.ah.sa : 0) - (x.ah.sa ? (x.ah.sa - x.ah.ga) / x.ah.sa : 0)).slice(0, n);
}

// How much a player played in the AHL this season, 0 (never) to about 1.5
// (a full season on the top line or pair), for development (gm.js). A
// typical regular (middle six, second pair, 60+ games) is about 1.
export function iceTime(p) {
  const s = p.ah;
  if (!s?.gp) return 0;
  if (p.pos === 'G') return Math.min(1.4, s.gp / 45);
  const per = s.toi / s.gp;
  const mid = p.pos === 'D' ? 0.17 : 0.087;
  return clamp(Math.min(1, s.gp / 60) * (per / mid), 0, 1.5);
}
