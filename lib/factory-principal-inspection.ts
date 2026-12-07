import { bootstrapCapabilityRegistry, discoverNextFromRegistry } from '@/lib/factory-capabilities';
import type { ProjectContext } from '@/lib/factory-project-context';
import { evaluateFactoryPrincipal } from '@/lib/factory-principal-policy.mjs';

export type FactoryPrincipalInspectionGrant = {
  principal: 'factory';
  mode: 'inspect';
  synthetic: true;
  projectId: string;
  capabilities: string[];
};

/**
 * Phase 1 server-side inspection only. Callers must resolve authenticated
 * ownership and synthetic-project eligibility before supplying context/grant.
 * No route is exposed; this function is not an authorization issuer.
 */
export function inspectFactoryPrincipal(
  context: ProjectContext,
  grant: FactoryPrincipalInspectionGrant,
) {
  const environment = process.env.VERCEL_ENV;
  const baseline = evaluateFactoryPrincipal({ environment, grant, context, capabilityId: null });
  if (baseline.status === 'blocked') return baseline;
  bootstrapCapabilityRegistry();
  const capability = discoverNextFromRegistry(context);
  return evaluateFactoryPrincipal({
    environment, grant, context, capabilityId: capability?.id ?? null,
  });
}
