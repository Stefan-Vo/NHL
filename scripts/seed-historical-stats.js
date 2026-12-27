/**
 * Seed script — fetches historical season data and populates player_stats table.
 *
 * Usage:
 *   node scripts/seed-historical-stats.js                 # Seeds default player list, last 5 seasons
 *   node scripts/seed-historical-stats.js 8478402 8477492 # Specific player IDs
 *
 * Fetches from NHL API and stores in PostgreSQL.
 * Safe to run multiple times (uses UNIQUE constraints).
 */

import { getPlayerLanding } from '../src/lib/nhl.js';
import pool from './_db.js';

// Popular players to seed if none specified
const POPULAR_PLAYER_IDS = [
  // Original batch
  8478402, // Connor McDavid
  8477492, // Nathan MacKinnon
  8476453, // Nikita Kucherov
  8479318, // Auston Matthews
  8476883, // Andrei Vasilevskiy
  8477934, // Leon Draisaitl
  8481557, // Matt Boldy
  8482661, // Jesper Wallstedt

  // Second batch — 20 more, mix of forwards/defense/goalies
  8471675, // Sidney Crosby
  8478483, // Mitch Marner
  8477939, // William Nylander
  8478420, // Mikko Rantanen
  8481559, // Jack Hughes
  8478403, // Jack Eichel
  8478864, // Kirill Kaprizov
  8478048, // Igor Shesterkin
  8480069, // Cale Makar
  8480800, // Quinn Hughes
  8479323, // Adam Fox
  8475167, // Victor Hedman
  8474600, // Roman Josi
  8479979, // Jake Oettinger
  8477424, // Juuse Saros
  8480012, // Elias Pettersson
  8482116, // Tim Stützle
  8476887, // Filip Forsberg
  8479314, // Matthew Tkachuk
  8477493, // Aleksander Barkov
];

// Historical seasons to fetch (e.g., 20242025, 20232024, ...)
const SEASONS = [
  '20242025',
  '20232024',
  '20222023',
  '20212022',
  '20202021',
];

const INSERT_QUERY = `
  INSERT INTO player_stats (
    player_id, player_name, season, position, team_abbrev,
    games_played, goals, assists, points, plus_minus,
    power_play_goals, power_play_points, short_handed_goals, shots
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
  ON CONFLICT (player_id, season) DO NOTHING
`;

async function getPlayerLandingWithRetry(playerId, retries = 5) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await getPlayerLanding(playerId);
    } catch (err) {
      const is429 = /\(429\)/.test(err.message);
      if (!is429 || attempt === retries) throw err;
      const backoff = 1000 * 2 ** attempt; // 1s, 2s, 4s, 8s, 16s
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
}

// One landing-page fetch already contains seasonTotals for every season a
// player has played — pull it once per player instead of once per season.
async function seedPlayer(playerId) {
  const landing = await getPlayerLandingWithRetry(playerId);
  if (!landing) return { inserted: 0, skipped: SEASONS.length };

  const playerName = `${landing.firstName?.default || ''} ${landing.lastName?.default || ''}`.trim();
  let inserted = 0;
  let skipped = 0;

  for (const season of SEASONS) {
    const seasonStats = landing.seasonTotals?.find(
      (s) => s.season === Number(season) && s.leagueAbbrev === 'NHL' && s.gameTypeId === 2
    );
    if (!seasonStats) {
      process.stdout.write('·');
      skipped++;
      continue;
    }

    const values = [
      playerId,
      playerName,
      season,
      landing.position || null,
      landing.currentTeamAbbrev || null,
      seasonStats.gamesPlayed ?? null,
      seasonStats.goals ?? null,
      seasonStats.assists ?? null,
      seasonStats.points ?? null,
      seasonStats.plusMinus ?? null,
      seasonStats.powerPlayGoals ?? null,
      seasonStats.powerPlayPoints ?? null,
      seasonStats.shorthandedGoals ?? null,
      seasonStats.shots ?? null,
    ];
    await pool.query(INSERT_QUERY, values);
    process.stdout.write('✓');
    inserted++;
  }

  return { inserted, skipped };
}

async function seed() {
  try {
    console.log('🌱 Seeding historical player stats...\n');

    const playerIds = process.argv.slice(2).length > 0
      ? process.argv.slice(2).map(Number)
      : POPULAR_PLAYER_IDS;

    console.log(`Players: ${playerIds.length}`);
    console.log(`Seasons per player: ${SEASONS.length}`);
    console.log(`NHL API requests: ${playerIds.length} (one landing fetch per player)\n`);

    let inserted = 0;
    let skipped = 0;

    for (const playerId of playerIds) {
      process.stdout.write(`  ${playerId}: `);
      try {
        const result = await seedPlayer(playerId);
        inserted += result.inserted;
        skipped += result.skipped;
      } catch (err) {
        process.stdout.write(`FAILED (${err.message})`);
        skipped += SEASONS.length;
      }
      console.log();
      // Delay between players to stay well under the NHL API's rate limit.
      await new Promise((r) => setTimeout(r, 400));
    }

    console.log(`\n✅ Seeding complete!`);
    console.log(`   Inserted: ${inserted} records`);
    console.log(`   Skipped:  ${skipped} (no data for that season, or fetch failed)`);

    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err);
    await pool.end();
    process.exit(1);
  }
}

seed();
