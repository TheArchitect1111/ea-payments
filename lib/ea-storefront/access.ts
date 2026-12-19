import { listEntitlementsForOrg } from '../entitlements';
import { resolveOfferingWorkflow } from './workflow';
export async function allowed(org: string, slug: string, offering: string) {
  const w = resolveOfferingWorkflow(offering);
  if (!w || !slug || !/^rec[a-zA-Z0-9]+$/.test(org)) return false;
  if (offering === 'digital-card') {
    const { cardFeatureEnabled } = await import('@/src/bricks/ea-connect-digital-cards/runtime.mjs');
    if (!cardFeatureEnabled(slug)) return false;
  }
  const grants = await listEntitlementsForOrg(org);
  const modules = [
    'documents',
    ...w.capabilities.filter((c) => ['connect', 'resources', 'amplifi', 'landing'].includes(c)),
  ];
  return modules.every((id) => {
    const matches = grants.filter((g) => g.organizationId === org && g.moduleId === id);
    return matches.length > 0 && matches.every((g) => ['active', 'trial'].includes(g.status));
  });
}
