import { allowed } from './ea-storefront/access';
import { createHash } from 'node:crypto';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export async function readFactoryPreviewClientDelivery(
  projectId: string,
  principal: {
    organizationId?: string;
    actor: { email: string };
    portalSlug: string;
    previewOrganizationId: string;
  },
) {
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    const context = { actor: principal.actor, organizationId: principal.previewOrganizationId };
    const project = await store.getProject(projectId, context);
    if (!project || project.portalSlug !== principal.portalSlug) return null;
    if (project.state.storefrontOrderId) {
      const org = principal.organizationId;
      if (!org || !(await allowed(org, principal.portalSlug, project.state.storefrontOffering))) return null;
    }
    const delivery = await store.readDelivery(projectId, principal.portalSlug, {
      actor: principal.actor,
      organizationId: principal.previewOrganizationId,
    });
    if (
      project.state.storefrontOrderId &&
      (!delivery ||
        delivery.status !== 'published' ||
        delivery.sha256 !== project.state.packageDigest ||
        createHash('sha256').update(delivery.artifact).digest('hex') !== delivery.sha256)
    )
      return null;
    return delivery;
  } finally {
    await store.close().catch(() => {});
  }
}
