import { Pool } from 'pg';

let pool: Pool | undefined;

export async function legalDatabase() {
  if (process.env.VERCEL_ENV === 'production') {
    throw new Error('Native agreements not production certified');
  }

  const connectionString = process.env.EA_LEGAL_DATABASE_URL;
  const ca = process.env.EA_LEGAL_DATABASE_CA_PEM;

  if (!connectionString || !ca) {
    throw new Error('Legal database unavailable');
  }

  const url = new URL(connectionString);

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    decodeURIComponent(url.username).split('.')[0] !==
      'ea_legal_runtime' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid legal database configuration');
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: { ca, rejectUnauthorized: true },
      max: 2,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      idleTimeoutMillis: 10000
    });
  }

  const result = await pool.query(`
    select session_user as role,
      rolsuper,
      rolbypassrls
    from pg_roles
    where rolname = session_user
  `);

  const role = result.rows[0];

  if (
    !role ||
    role.role !== 'ea_legal_runtime' ||
    role.rolsuper ||
    role.rolbypassrls
  ) {
    throw new Error('Legal database role rejected');
  }

  return pool;
}
