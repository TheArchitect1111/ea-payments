import { createHash } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { FACTORY_PREVIEW_CERTIFICATION_TENANTS } from '@/lib/factory-preview-certification-tenants';
import {
  isFactoryPreviewStorageEnabled,
  resolveFactoryPreviewOrganizationId,
} from '@/lib/factory-synthetic-project-access.mjs';

export const FACTORY_PREVIEW_WORKLOAD_HEADER = 'x-ea-factory-workload-token';

const issuer = 'https://token.actions.githubusercontent.com';
const repository = 'TheArchitect1111/ea-payments';
const branch = 'ea/final-release-preview-20261205';
const ref = `refs/heads/${branch}`;
const workflow = `${repository}/.github/workflows/ea-factory-preview-acceptance.yml@${ref}`;
const maximumLifetimeSeconds = 300;

export async function resolveFactoryPreviewClientWorkload(request: Request) {
  const env = process.env;
  const token = request.headers.get(FACTORY_PREVIEW_WORKLOAD_HEADER);
  const deploymentHost = env.VERCEL_URL;
  const revision = env.VERCEL_GIT_COMMIT_SHA;
  if (
    !token || token.length > 8192 || !['GET', 'POST'].includes(request.method) ||
    !isFactoryPreviewStorageEnabled(env) || env.VERCEL_GIT_COMMIT_REF !== branch ||
    !env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS ||
    !deploymentHost || !/^[a-z0-9][a-z0-9-]+\.vercel\.app$/.test(deploymentHost) ||
    !revision || !/^[0-9a-f]{40}$/.test(revision) ||
    new URL(request.url).origin !== `https://${deploymentHost}`
  ) return null;

  try {
    const response = await fetch(`${issuer}/.well-known/jwks`, {
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 60 },
    });
    if (!response.ok) return null;
    const keys = createLocalJWKSet(await response.json());
    const audience = `https://${deploymentHost}/factory-preview/workload/${revision}`;
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'nbf', 'exp', 'jti'],
      maxTokenAge: maximumLifetimeSeconds,
    });
    if (
      payload.aud !== audience ||
      payload.repository !== repository || payload.repository_id !== '1270398262' ||
      payload.repository_owner_id !== '282250447' || payload.workflow_ref !== workflow ||
      payload.ref !== ref || payload.ref_protected !== 'true' ||
      payload.sha !== revision || payload.event_name !== 'push' ||
      typeof payload.jti !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.jti) ||
      typeof payload.iat !== 'number' || typeof payload.exp !== 'number' ||
      payload.exp <= payload.iat || payload.exp - payload.iat > maximumLifetimeSeconds
    ) return null;

    const selected = Object.entries(FACTORY_PREVIEW_CERTIFICATION_TENANTS).find(([name]) => (
      payload.environment === `ea-factory-preview-${name}` &&
      payload.sub === `repo:${repository}:environment:ea-factory-preview-${name}`
    ));
    if (!selected) return null;
    const [name, tenant] = selected;
    if (!env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS.split(',').includes(name)) return null;
    if (resolveFactoryPreviewOrganizationId(tenant.organizationId, env) !== tenant.previewOrganizationId) return null;

    // The existing Preview store independently requires an active Sandbox viewer grant for this dedicated actor.
    return {
      portalSlug: tenant.portalSlug,
      previewOrganizationId: tenant.previewOrganizationId,
      actor: { email: `ea-factory-preview-${name}-workload@ea.invalid`, role: 'preparer' },
      // Store only a digest of the signed token ID, not the bearer token.
      workloadReceipt: { digest: createHash('sha256').update(`${issuer}\n${payload.jti}`).digest('hex'), expiresAt: payload.exp },
    };
  } catch {
    return null;
  }
}
