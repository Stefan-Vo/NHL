import pkg from 'pg';

const { Pool } = pkg;

// ---------------------------------------------------------------------------
// Postgres connection.
//
// Credentials come from the environment, never from source. They used to be
// inline here, which meant the password was committed to git and the host was
// pinned to localhost, so the app could not be deployed anywhere.
//
// Two supported shapes, because managed providers differ:
//   DATABASE_URL=postgresql://user:pass@host:5432/dbname   (Neon, Supabase,
//                                                           Railway, Heroku)
//   or the discrete PG* variables below, which is easier locally.
//
// SSL is on whenever a DATABASE_URL is used or PGSSL=true, since every hosted
// provider requires it and local Postgres generally does not.
// ---------------------------------------------------------------------------

const connectionString = process.env.DATABASE_URL;

function buildConfig() {
  if (connectionString) {
    return {
      connectionString,
      // Managed providers terminate TLS at their proxy with certificates that
      // do not chain to a root the container trusts. This is the standard
      // setting for them; drop it if your provider supplies a verifiable chain.
      ssl: process.env.PGSSL_DISABLE === 'true' ? false : { rejectUnauthorized: false },
    };
  }

  const missing = ['PGUSER', 'PGHOST', 'PGDATABASE', 'PGPASSWORD'].filter((k) => !process.env[k]);
  if (missing.length) {
    // Fail at startup with a readable message rather than at the first query
    // with a confusing auth error.
    throw new Error(
      `Database is not configured. Set DATABASE_URL, or all of PGUSER/PGHOST/PGDATABASE/PGPASSWORD. Missing: ${missing.join(', ')}`
    );
  }

  return {
    user: process.env.PGUSER,
    host: process.env.PGHOST,
    database: process.env.PGDATABASE,
    password: process.env.PGPASSWORD,
    port: Number(process.env.PGPORT) || 5432,
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
  };
}

// Next's dev server re-evaluates modules on hot reload. Without this the pool
// is recreated on every edit and Postgres runs out of connections.
const globalForPg = globalThis;

const pool = globalForPg.__nhlPgPool ?? new Pool({ ...buildConfig(), max: 10, idleTimeoutMillis: 30_000 });

if (process.env.NODE_ENV !== 'production') {
  globalForPg.__nhlPgPool = pool;
}

export default pool;
