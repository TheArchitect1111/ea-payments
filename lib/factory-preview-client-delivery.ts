import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export async function readFactoryPreviewClientDelivery(
  projectId: string,
  principal: { actor: { email: string }; portalSlug: string; previewOrganizationId: string },
) {
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    return await store.readDelivery(projectId, principal.portalSlug, {
      actor: principal.actor,
      organizationId: principal.previewOrganizationId,
    });
  } finally {
    await store.close().catch(() => {});
  }
}
