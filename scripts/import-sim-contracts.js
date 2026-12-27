// Import real cap hits for the season simulator's front office.
//
// The NHL API publishes no salary data, and the sites that do (PuckPedia,
// CapWages, Spotrac) either forbid scraping or sell access. So this script
// reads a CSV you supply and matches it to NHL player ids. Players it can't
// match, or who aren't in the file, get a generated contract in the sim.
//
// CSV columns (header row required, any order, extra columns ignored):
//   name      Player name, e.g. "Connor McDavid"
//   team      Team abbreviation, e.g. EDM. Used to tell namesakes apart.
//   cap_hit   Cap hit in dollars or millions: "12,500,000", "$12.5M" or "12.5"
//   end       Last season of the deal: "2028" or "2028-29" (= through 2028-29)
//   elc       Optional: "y" for entry-level deals
//   id        Optional: NHL player id; skips name matching for that row
//
// Usage: node scripts/import-sim-contracts.js contracts.csv
// Writes src/lib/sim/data/contracts.json. Restart the dev server and start a
// New career in the simulator to use it.

import fs from 'node:fs';
import path from 'node:path';
import { NHL_TEAMS } from '../src/lib/teams.js';

const OUT = path.join(process.cwd(), 'src', 'lib', 'sim', 'data', 'contracts.json');
const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/import-sim-contracts.js <contracts.csv>');
  process.exit(1);
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

function money(v) {
  const n = Number(String(v).replace(/[$,\sM]/gi, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 1000 ? n / 1e6 : n;
}
function endYear(v) {
  const m = /(\d{4})/.exec(String(v));
  return m ? Number(m[1]) : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function roster(slug) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://api-web.nhle.com/v1/roster/${slug}/current`);
    if (res.status === 429) { await sleep(45000); continue; }
    if (!res.ok) throw new Error(`roster ${slug}: ${res.status}`);
    return res.json();
  }
  throw new Error(`roster ${slug}: rate limited`);
}

const rows = parseCsv(fs.readFileSync(file, 'utf8'));
const head = rows.shift().map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
const col = (name, ...alts) => [name, ...alts].map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
const iName = col('name', 'player'), iTeam = col('team'), iCap = col('cap_hit', 'caphit', 'aav'), iEnd = col('end', 'expiry', 'expires', 'end_season'), iElc = col('elc'), iId = col('id', 'player_id');
if (iCap < 0 || iEnd < 0 || (iName < 0 && iId < 0)) throw new Error('CSV needs cap_hit, end, and name (or id) columns');

// Name -> [{ id, team }] from the 32 current rosters, one request a second.
const byName = new Map();
for (const t of NHL_TEAMS) {
  const data = await roster(t.slug);
  for (const p of [...(data.forwards ?? []), ...(data.defensemen ?? []), ...(data.goalies ?? [])]) {
    const key = norm(`${p.firstName?.default ?? ''}${p.lastName?.default ?? ''}`);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push({ id: p.id, team: t.slug });
  }
  await sleep(1000);
}

const players = {};
const unmatched = [];
for (const r of rows) {
  const cap = money(r[iCap]);
  const end = endYear(r[iEnd]);
  if (!cap || !end) { unmatched.push(`${r[iName] ?? r[iId]}: bad cap_hit or end`); continue; }
  let id = iId >= 0 && r[iId] ? Number(r[iId]) : null;
  if (!id) {
    const hits = byName.get(norm(r[iName] ?? '')) ?? [];
    const team = (r[iTeam] ?? '').trim().toUpperCase();
    const hit = hits.length === 1 ? hits[0] : hits.find((h) => h.team === team);
    id = hit?.id ?? null;
  }
  if (!id) { unmatched.push(`${r[iName]} (${r[iTeam] ?? '?'})`); continue; }
  players[id] = { cap: Math.round(cap * 1000) / 1000, end, ...(iElc >= 0 && /^y/i.test(r[iElc] ?? '') ? { elc: true } : {}) };
}

fs.writeFileSync(OUT, `${JSON.stringify({ source: path.basename(file), note: 'Real cap hits keyed by NHL player id.', importedAt: new Date().toISOString(), players }, null, 1)}\n`);
console.log(`Wrote ${Object.keys(players).length} contracts to ${path.relative(process.cwd(), OUT)}`);
if (unmatched.length) console.log(`Unmatched (${unmatched.length}):\n  ${unmatched.slice(0, 50).join('\n  ')}${unmatched.length > 50 ? '\n  ...' : ''}`);
