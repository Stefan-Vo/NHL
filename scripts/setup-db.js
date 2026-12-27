/**
 * Database setup script — creates tables for historical player stats.
 * Run this once: `node scripts/setup-db.js`
 */

import fs from 'fs';
import path from 'path';
import pool from './_db.js';


async function runMigrations() {
  try {
    console.log('🗄️  Starting database setup...');

    // Run every migration file in order — CREATE TABLE IF NOT EXISTS makes
    // re-running already-applied ones a no-op, so this stays safe to run
    // again after adding a new migration file.
    const migrationsDir = path.join(process.cwd(), 'src/lib/migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await pool.query(sql);
      console.log(`✅ Ran ${file}`);
    }

    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    await pool.end();
    process.exit(1);
  }
}

runMigrations();
