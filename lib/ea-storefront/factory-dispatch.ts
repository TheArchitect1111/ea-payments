import { renderOrder } from './render';
import { seal } from './package';
import { createEACPLaunch, listEACPLaunches } from '@/lib/eacp-launch';
import { resolveFactoryPreviewOrganizationId } from '@/lib/factory-synthetic-project-access.mjs';
import { previewProjectIdForStorefrontOrder } from '@/lib/eacp-preview-project';
import { manufactureStorefrontDraft } from './manufacturing';
import { prepareStorefrontStudioPlan } from './studio-plan';
import { createFactoryProjectWorkflowProfile } from '@/src/chassis/factoryProjectProfile';
import type { FactoryProjectAccessContext } from '@/src/chassis/FactoryProjectInterface';
import { resolveOfferingWorkflow } from './workflow';

export async function dispatchStorefrontFactoryOrder(
  context: FactoryProjectAccessContext,
  portalSlug: string,
  order: {
    id: string;
    offering: string;
    inputs: unknown;
  },
) {
  const workflow = resolveOfferingWorkflow(order.offering);

  if (!workflow || workflow.mode === 'instant') throw new Error('Unsupported manufacturing offering');

  if (!/^[a-f0-9-]{36}$/i.test(order.id)) throw new Error('Invalid order identity');

  const projectId = previewProjectIdForStorefrontOrder(order.id);

  const tenant =
    process.env.VERCEL_ENV === 'preview'
      ? resolveFactoryPreviewOrganizationId(context.organizationId)
      : context.organizationId;
  const { bundle, files } = await renderOrder(tenant, projectId, order);
  const sealedPackage =
    process.env.VERCEL_ENV === 'preview' ? seal(tenant, projectId, bundle.artifact) : undefined;
  let eacpLaunchId: string | undefined;

  if (process.env.VERCEL_ENV === 'preview') {
    const launchContext = {
      organizationId: resolveFactoryPreviewOrganizationId(context.organizationId),
      actor: { email: context.actor.email },
    };

    const launchInput = {
      client: portalSlug,
      goal: workflow.title,
      deliverable: workflow.delivery,
      notes: 'Storefront request ' + order.id,
      storefrontOrderId: order.id,
    };

    try {
      const launch = await createEACPLaunch(launchInput, launchContext);
      if (launch.client !== portalSlug || launch.goal !== workflow.title) throw Error('Launch conflict');
      eacpLaunchId = launch.id;
    } catch (error) {
      const launches = await listEACPLaunches(launchContext);

      const existing = launches.find((launch) => launch.storefrontOrderId === order.id);

      if (!existing || existing.client !== portalSlug || existing.goal !== workflow.title) throw error;

      eacpLaunchId = existing.id;
    }
  }

  const profile = await createFactoryProjectWorkflowProfile();

  try {
    const existing = await profile.projects.get(context, projectId);

    if (existing) {
      if (
        existing.portalSlug !== portalSlug ||
        existing.state.storefrontOrderId !== order.id ||
        existing.state.packageDigest !== bundle.sha256 ||
        existing.state.eacpLaunchId !== eacpLaunchId
      )
        throw new Error('Project identity conflict');

      return { projectId, replayed: true };
    }

    try {
      const project = await profile.projects.create(context, {
        projectId,
        portalSlug,
        state: {
          storefrontOrderId: order.id,
          ...(eacpLaunchId
            ? {
                eacpLaunchId,
                client: portalSlug,
                approvalRequired: true,
              }
            : {}),
          storefrontOffering: order.offering,
          packageDigest: bundle.sha256,
          ...(sealedPackage ? { sealedPackage } : {}),
          storefrontInputReference: order.id,
          storefrontEngine: workflow.engine,
          requiredCapabilities: workflow.capabilities,
          expectedDelivery: workflow.delivery,
          manufacturingStatus: 'rendered-for-review',
          manufacturingDraft: manufactureStorefrontDraft(projectId, order),
          studioPlan: prepareStorefrontStudioPlan(
            order.offering,
            order.inputs,
            files.map((file) => file.name),
          ),
          productionAuthorized: false,
          commercialAuthorized: false,
        },
      });

      if (
        project.projectId !== projectId ||
        project.organizationId !== context.organizationId ||
        project.portalSlug !== portalSlug
      )
        throw new Error('Project identity mismatch');
    } catch (error) {
      const recovered = await profile.projects.get(context, projectId);

      if (!recovered || recovered.portalSlug !== portalSlug || recovered.state.storefrontOrderId !== order.id)
        throw error;
    }

    const confirmed = await profile.projects.get(context, projectId);

    if (
      !confirmed ||
      confirmed.organizationId !== context.organizationId ||
      confirmed.portalSlug !== portalSlug ||
      confirmed.state.storefrontOrderId !== order.id ||
      confirmed.state.packageDigest !== bundle.sha256 ||
      confirmed.state.eacpLaunchId !== eacpLaunchId
    )
      throw new Error('Project persistence not verified');

    return { projectId, replayed: false };
  } finally {
    await profile.close();
  }
}
