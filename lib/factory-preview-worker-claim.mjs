import { Client } from 'pg';

const sandboxHost = 'db.yhixbqotpdoxiiosvrrs.supabase.co';
const runtimeRole = 'ea_factory_preview_runtime';

export function factoryPreviewClaimConnection(environment = process.env) {
  const ca = environment.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;
  let url;
  try {
    url = new URL(environment.EA_FACTORY_PREVIEW_DATABASE_URL ?? '');
  } catch {
    throw new Error('Factory Preview database connection URL is unavailable or invalid');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.hostname !== sandboxHost || url.port !== '5432' ||
      url.username !== runtimeRole || url.pathname !== '/postgres' ||
      !url.password || url.search || url.hash || !ca?.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('Factory Preview worker requires its dedicated Sandbox runtime and CA');
  }
  return {
    connectionString: url.toString(),
    ssl: { ca, rejectUnauthorized: true },
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
    application_name: 'ea_factory_preview_worker',
  };
}

export async function withFactoryPreviewWorkerClaim(projectId, ownerToken, run, createClient = config => new Client(config)) {
  const client = createClient(factoryPreviewClaimConnection());
  client.on('error', () => {
    console.error('[factory-preview-claim] database connection lost', { projectId });
  });
  try {
    await client.connect();
    await client.query('set role ea_factory_preview_app');
    const args = [projectId, ownerToken];
    const { rows } = await client.query(
      'select ea_factory_preview.ea_factory_claim_project($1, $2) as acquired',
      args,
    );
    if (rows[0]?.acquired === false) return { acquired: false };
    if (rows[0]?.acquired !== true) throw new Error('Factory Preview claim returned an invalid response');
    try {
      return { acquired: true, result: await run() };
    } finally {
      try {
        await client.query('select ea_factory_preview.ea_factory_release_project($1, $2)', args);
      } catch {
        console.error('[factory-preview-claim] release failed', { projectId });
      }
    }
  } finally {
    await client.end().catch(() => {});
  }
}
