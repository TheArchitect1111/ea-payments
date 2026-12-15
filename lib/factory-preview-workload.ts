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
const integrationBranch = 'ea/dual-launch-integration-20261215';
const ref = `refs/heads/${branch}`;
const workflow = `${repository}/.github/workflows/ea-factory-preview-acceptance.yml@${ref}`;

const readbackProjects = {
  alpha: 'proj-syn-alpha-bricks-20261212-e886edb4',
  beta: 'proj-syn-beta-bricks-20261212-e886edb4',
} as const;
const maximumLifetimeSeconds = 300;

export async function resolveFactoryPreviewClientWorkload(request: Request) {
  const env = process.env;
  const readOnly=env.VERCEL_GIT_COMMIT_REF===integrationBranch;
  const expectedRef=readOnly?'refs/heads/'+integrationBranch:ref;
  const reject = (stage: string) => {
    if (readOnly) console.warn('[ea-run5-readback] ' + stage);
    return null;
  };
  const readbackWorkflow=`${repository}/.github/workflows/ea-factory-preview-readback.yml@${expectedRef}`;
  const token = request.headers.get(FACTORY_PREVIEW_WORKLOAD_HEADER);
  const deploymentHost = env.VERCEL_URL;
  const revision = env.VERCEL_GIT_COMMIT_SHA;
  if (
    !token || token.length > 8192 || !['GET', 'POST'].includes(request.method) ||
    !isFactoryPreviewStorageEnabled(env) || (!readOnly && env.VERCEL_GIT_COMMIT_REF !== branch) || (readOnly && request.method!=='GET') ||
    (!env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS && !env.EA_FACTORY_PREVIEW_READBACK_CLIENTS) ||
    !deploymentHost || !/^[a-z0-9][a-z0-9-]+\.vercel\.app$/.test(deploymentHost) ||
    !revision || !/^[0-9a-f]{40}$/.test(revision) ||
    new URL(request.url).origin !== `https://${deploymentHost}`
  ) return reject('request-preconditions');

  try {
    const response = await fetch(`${issuer}/.well-known/jwks`, {
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 60 },
    });
    if (!response.ok) return reject('issuer-key-response');
    const keys = createLocalJWKSet(await response.json());
    const audience = `https://${deploymentHost}/factory-preview/workload/${revision}`;
    const readbackAudience = `https://${deploymentHost}/factory-preview/readback/${revision}`;
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: [audience, readbackAudience],
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'nbf', 'exp', 'jti'],
      maxTokenAge: maximumLifetimeSeconds,
    });
    const readback = payload.aud === readbackAudience && payload.workflow_ref === readbackWorkflow;
    const preparation = !readOnly && payload.aud === audience && payload.workflow_ref === workflow;
    if (
      (!readback && !preparation) || (readback && request.method !== 'GET') ||
      payload.repository !== repository || payload.repository_id !== '1270398262' ||
      payload.repository_owner_id !== '282250447' ||
      payload.ref !== expectedRef || payload.ref_protected !== 'true' ||
      payload.sha !== revision || payload.event_name !== 'push' ||
      typeof payload.jti !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.jti) ||
      typeof payload.iat !== 'number' || typeof payload.exp !== 'number' ||
      payload.exp <= payload.iat || payload.exp - payload.iat > maximumLifetimeSeconds
    ) return reject('signed-claim-mismatch');

    const selected = Object.entries(FACTORY_PREVIEW_CERTIFICATION_TENANTS).find(([name]) => (
      payload.environment === `ea-factory-preview-${name}` &&
      payload.sub === `repo:${repository}:environment:ea-factory-preview-${name}`
    ));
    if (!selected) return reject('tenant-claim-mismatch');
    const [name, tenant] = selected;
    const admitted = readback ? env.EA_FACTORY_PREVIEW_READBACK_CLIENTS : env.EA_FACTORY_PREVIEW_WORKLOAD_CLIENTS;
    if (!admitted?.split(',').includes(name)) return reject('tenant-not-admitted');
    if (resolveFactoryPreviewOrganizationId(tenant.organizationId, env) !== tenant.previewOrganizationId) return reject('tenant-mapping-mismatch');

    // Distinct least-privilege identities. The store independently requires an active
    // viewer membership for readback and a preparer membership for preparation.
    // The readback workflow cannot obtain a human cookie or issue a write request.
    return {
      portalSlug: tenant.portalSlug,
      previewOrganizationId: tenant.previewOrganizationId,
      actor: readback
        ? { email: `ea-factory-preview-${name}-readback@ea.invalid`, role: 'viewer' as const }
        : { email: `ea-factory-preview-${name}-workload@ea.invalid`, role: 'preparer' as const },
      readbackProjectId: readback ? readbackProjects[name as keyof typeof readbackProjects] : undefined,
      // Store only a digest of the signed token ID, not the bearer token.
      workloadReceipt: { digest: createHash('sha256').update(`${issuer}\n${payload.jti}`).digest('hex'), expiresAt: payload.exp },
    };
  } catch {
    return reject('token-verification-or-issuer-error');
  }
}
