import pkg from 'pg';
const { Pool } = pkg;

const pool = new Pool({
  user: 'postgres',
  host: 'localhost',
  database: 'first_nhl',
  password: 'clarkson',
  port: 5432,
});

export default pool;
