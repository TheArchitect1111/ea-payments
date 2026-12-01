import { Client } from 'pg';

import { factoryPreviewPoolerHost, validateFactoryPreviewDatabaseUrl } from './factory-preview-supabase-store.mjs';

export function factoryPreviewClaimConnection(environment = process.env) {
  const ca = environment.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;
  const connectionString = validateFactoryPreviewDatabaseUrl(
    environment.EA_FACTORY_PREVIEW_DATABASE_URL,
    factoryPreviewPoolerHost(environment),
  );
  const pooled = new URL(connectionString).hostname.endsWith('.pooler.supabase.com');
  if (!pooled && !ca?.includes('-----BEGIN CERTIFICATE-----')) {
    throw new Error('Factory Preview direct database connection requires its Sandbox CA');
  }
  return {
    connectionString,
    ssl: pooled ? { rejectUnauthorized: true } : { ca, rejectUnauthorized: true },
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
