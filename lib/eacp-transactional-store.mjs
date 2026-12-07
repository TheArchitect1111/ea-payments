// Production EACP store: one durable versioned snapshot, atomic CAS and immutable history.
export const READ_SQL = "select version, payload from ea_eacp.store where id = 1";
export const WRITE_SQL = `with changed as (
  update ea_eacp.store set version = $2, payload = $3::jsonb
  where id = 1 and version = $1 returning version, payload
) insert into ea_eacp.history(version, payload)
  select version, payload from changed returning version`;

export class TransactionalEACPConflict extends Error {
  constructor() { super('EACP store update conflict'); this.code = 'EACP_STORE_CONFLICT'; }
}

export function validateEACPSnapshot(value, version = value?.version) {
  if (!value || !Number.isInteger(version) || version < 0 || version > 2147483647 ||
      value.version !== version || typeof value.updatedAt !== 'string' ||
      !['launches', 'approvals', 'codexHandoffs', 'auditEvents'].every(key => Array.isArray(value[key]))) {
    throw new Error('EACP snapshot integrity failure');
  }
  return value;
}

export function createEACPTransactionalStore({pool} = {}) {
  let ownedPool;
  async function getPool() {
    if (pool) return pool;
    if (ownedPool) return ownedPool;
    const raw = process.env.EACP_PRODUCTION_DATABASE_URL;
    const host = process.env.EACP_PRODUCTION_DATABASE_HOST;
    const ca = process.env.EACP_PRODUCTION_DATABASE_CA_PEM?.replace(/\\n/g, '\n');
    if (!raw || !host || !ca?.includes('BEGIN CERTIFICATE')) throw new Error('EACP transactional database not configured');
    const url = new URL(raw);
    const user = decodeURIComponent(url.username);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== host ||
        !/^ea_eacp_runtime(?:\.[a-z0-9]+)?$/.test(user) || url.search || url.hash) {
      throw new Error('EACP transactional database identity refused');
    }
    const { Pool } = await import('pg');
    ownedPool = new Pool({connectionString: raw, ssl: {ca, rejectUnauthorized: true}, max: 2,
      connectionTimeoutMillis: 10000, statement_timeout: 15000, idleTimeoutMillis: 30000});
    return ownedPool;
  }
  async function withClient(fn) {
    const db = await getPool();
    const client = await db.connect();
    try {
      const identity = await client.query(`select current_user as name, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
        from pg_roles where rolname = current_user`);
      const role = identity.rows[0];
      if (!role || role.name !== 'ea_eacp_runtime' || role.rolsuper || role.rolbypassrls || role.rolcreaterole || role.rolcreatedb) {
        throw new Error('EACP runtime role boundary refused');
      }
      return await fn(client);
    } finally { client.release(); }
  }
  return {
    async read() {
      return withClient(async client => {
        const {rows} = await client.query(READ_SQL);
        if (rows.length !== 1) throw new Error('EACP migration seed missing');
        return validateEACPSnapshot(rows[0].payload, rows[0].version);
      });
    },
    async write(data, expectedVersion) {
      validateEACPSnapshot(data);
      if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || data.version !== expectedVersion + 1) {
        throw new Error('EACP expected version required');
      }
      return withClient(async client => {
        const result = await client.query(WRITE_SQL, [expectedVersion, data.version, JSON.stringify(data)]);
        if (result.rowCount !== 1) throw new TransactionalEACPConflict();
      });
    },
    async close() { if (ownedPool) { await ownedPool.end(); ownedPool = undefined; } }
  };
}
