import { randomUUID } from 'node:crypto';
import { isProductionDeploy } from '@/lib/integration-env';
import { withFactoryPreviewWorkerClaim } from '@/lib/factory-preview-worker-claim.mjs';
import { supabaseRest } from '@/lib/simplifi-os/supabase';

type ClaimResult<T> = { acquired: true; result: T } | { acquired: false };
const localClaims = new Set<string>();

export async function withFactoryProjectClaim<T>(
  projectId: string,
  run: () => Promise<T>,
): Promise<ClaimResult<T>> {
  if (process.env.VERCEL_ENV === 'preview') {
    return (await withFactoryPreviewWorkerClaim(projectId, randomUUID(), run)) as ClaimResult<T>;
  }

  const url = process.env.EA_FACTORY_CLAIM_SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = process.env.EA_FACTORY_CLAIM_SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) {
    if (isProductionDeploy()) {
      throw new Error('Factory project claim storage is unavailable');
    }
    if (localClaims.has(projectId)) return { acquired: false };
    localClaims.add(projectId);
    try {
      return { acquired: true, result: await run() };
    } finally {
      localClaims.delete(projectId);
    }
  }

  const config = { url, key };
  const token = randomUUID();
  const body = JSON.stringify({ project_key: projectId, claim_token: token });
  const claim = await supabaseRest<boolean>('rpc/ea_factory_claim_project', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(10_000),
  }, config);
  if (!claim.ok) throw new Error('Factory project claim storage is unavailable');
  if (claim.data === false) return { acquired: false };
  if (claim.data !== true) throw new Error('Factory claim storage returned an invalid response');

  try {
    return { acquired: true, result: await run() };
  } finally {
    const release = await supabaseRest<boolean>('rpc/ea_factory_release_project', {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(10_000),
    }, config);
    if (!release.ok || release.data !== true) {
      console.error('[factory-claim] release failed', { projectId });
    }
  }
}
