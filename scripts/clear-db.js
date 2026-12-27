import pool from './_db.js';

try {
  await pool.query('DELETE FROM player_stats');
  console.log('✓ Cleared player_stats table');
  await pool.end();
  process.exit(0);
} catch (err) {
  console.error('❌ Failed:', err);
  await pool.end();
  process.exit(1);
}
