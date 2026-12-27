import pool from './_db.js';

try {
  const result = await pool.query(
    'SELECT DISTINCT player_id, player_name, COUNT(*) as season_count FROM player_stats GROUP BY player_id, player_name ORDER BY player_name'
  );

  console.log('\n📊 Players in Database:\n');
  result.rows.forEach((row, i) => {
    console.log(`${i + 1}. ${row.player_name} (ID: ${row.player_id}) - ${row.season_count} seasons`);
  });

  console.log(`\n✅ Total: ${result.rows.length} players\n`);

  await pool.end();
  process.exit(0);
} catch (err) {
  console.error('❌ Failed:', err);
  await pool.end();
  process.exit(1);
}
