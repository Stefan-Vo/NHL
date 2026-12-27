// Shared Postgres connection for CLI scripts.
//
// Next loads .env.local automatically; a plain `node scripts/foo.js` does not,
// so this loads it first and then hands back the same pool the app uses. That
// keeps one place where connection config lives.
//
// Before this existed, every script built its own Pool with the password
// inlined as a literal fallback, using DB_* variable names while the app used
// PG* names. Four copies of a committed secret, and two conventions.
//
// @next/env is CommonJS, so it has to come in via the default export.

import nextEnv from '@next/env';

nextEnv.loadEnvConfig(process.cwd());

const { default: pool } = await import('../src/lib/db.js');

export default pool;
