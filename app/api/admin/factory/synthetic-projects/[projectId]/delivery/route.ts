import { reviewPackage, downloadable } from '@/lib/ea-storefront/review';
import { NextRequest, NextResponse } from 'next/server';
import { buildFactoryDeliveryArtifact, FactoryDeliveryAction } from '@/lib/factory-preview-delivery-artifact';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import {
  isFactoryPreviewStorageEnabled,
  isFactorySyntheticSameOrigin,
  resolveFactoryWorkflowProjectId,
} from '@/lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) {
    return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
  }
  if (!isFactorySyntheticSameOrigin(request)) {
    return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await resolveFactoryProjectAdminScope(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!('previewOrganizationId' in auth.scope)) {
    return NextResponse.json({ error: 'Preview admin authorization required.' }, { status: 403 });
  }
  const parsed = FactoryDeliveryAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid delivery action.' }, { status: 400 });

  const input = parsed.data;
  let store;
  try {
    store = await factoryPreviewStoreFromEnvironment();
    const context = { actor: auth.scope.actor, organizationId: auth.scope.previewOrganizationId };
    const project = await store.getProject(projectId, context);
    if (!project) return NextResponse.json({ error: 'Missing project' }, { status: 404 });
    const pack = project.state.storefrontOrderId ? await reviewPackage(project, auth.scope) : null;
    if (
      pack?.slug === 'headshots' &&
      input.action === 'approve' &&
      request.headers.get('x-ea-identity-verified') !== pack.sha256
    )
      return NextResponse.json({ error: 'Independent portrait verification required.' }, { status: 409 });
    if (pack && input.action === 'approve' && request.headers.get('x-ea-reviewed-files') !== pack.sha256)
      return NextResponse.json({ error: 'Independent file review is required.' }, { status: 409 });
    if (
      pack &&
      (pack.studioBlocked ||
        input.action === 'prepare' ||
        input.sha256 !== pack.sha256 ||
        !downloadable(pack.slug))
    )
      return NextResponse.json(
        { error: 'Use the approved project package. Outstanding checks block release.' },
        { status: 409 },
      );
    if (pack?.slug === 'websites' && input.action === 'publish')
      return NextResponse.json({ error: 'Use independent website review.' }, { status: 409 });
    let delivery = await store.changeDelivery(
      projectId,
      {
        actor: auth.scope.actor,
        organizationId: auth.scope.previewOrganizationId,
      },
      {
        action: input.action,
        artifact:
          input.action === 'prepare'
            ? buildFactoryDeliveryArtifact(auth.scope.organizationId, projectId, input)
            : undefined,
        sha256: input.action === 'prepare' ? undefined : input.sha256,
      },
    );
    if (!delivery) return NextResponse.json({ error: 'Delivery is unavailable.' }, { status: 503 });
    if (delivery.error) {
      const status = delivery.error === 'not-found' ? 404 : delivery.error === 'invalid-artifact' ? 400 : 409;
      return NextResponse.json({ error: delivery.error }, { status });
    }
    if (
      pack &&
      input.action === 'approve' &&
      delivery.status === 'approved' &&
      delivery.sha256 === pack.sha256
    ) {
      await reviewPackage(project, auth.scope);
      if (pack.slug === 'websites') {
        const { activateSite } = await import('@/lib/ea-storefront/site');
        await activateSite({
          projectId,
          slug: project.portalSlug,
          tenant: context.organizationId,
          actor: context.actor,
          files: pack.files,
        });
        const page = await store.readPublishedWebsitePageForProject(projectId, context);
        if (!page || page.portalSlug !== project.portalSlug || page.status !== 'published')
          throw Error('Website readback failed');
      }
      delivery = await store.changeDelivery(projectId, context, { action: 'publish', sha256: pack.sha256 });
      if (delivery?.status !== 'published' || delivery.sha256 !== pack.sha256)
        throw Error('Publication not confirmed');
    }
    return NextResponse.json({ delivery }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status === 403 ? 403 : 503;
    return NextResponse.json({ error: 'Delivery is unavailable.' }, { status });
  } finally {
    await store?.close().catch(() => {});
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId))
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const auth = await resolveFactoryProjectAdminScope(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!('previewOrganizationId' in auth.scope))
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  let store;
  try {
    store = await factoryPreviewStoreFromEnvironment();
    const delivery = await store.reviewDelivery(projectId, {
      actor: auth.scope.actor,
      organizationId: auth.scope.previewOrganizationId,
    });
    if (!delivery) return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
    return NextResponse.json(
      { delivery, tenant: auth.scope.previewOrganizationId },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Review unavailable.' },
      { status: (error as { status?: number })?.status === 403 ? 403 : 503 },
    );
  } finally {
    await store?.close().catch(() => {});
  }
}
