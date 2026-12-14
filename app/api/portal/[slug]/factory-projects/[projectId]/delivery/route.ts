import { NextRequest, NextResponse } from 'next/server';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import { isFactoryPreviewStorageEnabled, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';
import { readFactoryPreviewClientDelivery } from '@/lib/factory-preview-client-delivery';
import { FACTORY_PREVIEW_WORKLOAD_HEADER, resolveFactoryPreviewClientWorkload } from '@/lib/factory-preview-workload';
import { buildFactoryDeliveryArtifact, FactoryDeliveryAction } from '@/lib/factory-preview-delivery-artifact';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  const { slug, projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) {
    return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
  }
  const workload = request.headers.has(FACTORY_PREVIEW_WORKLOAD_HEADER);
  const principal = workload
    ? await resolveFactoryPreviewClientWorkload(request)
    : resolveFactoryPreviewPrincipal(request, undefined, 'client');
  if (!principal) {
    return NextResponse.json({
      error: workload ? 'Preview workload authentication required.' : 'Preview MFA sign-in required.',
    }, { status: 401 });
  }
  if (principal.portalSlug !== slug ||
      ('readbackProjectId' in principal && principal.readbackProjectId && principal.readbackProjectId !== projectId)) {
    return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
  }

  try {
    const delivery = await readFactoryPreviewClientDelivery(projectId, principal);
    if (!delivery) return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
    return NextResponse.json({ delivery }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status === 403 ? 403 : 503;
    return NextResponse.json({ error: 'Delivery is unavailable.' }, { status });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string; projectId: string }> }) {
  const { slug, projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) {
    return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
  }
  if (!request.headers.has(FACTORY_PREVIEW_WORKLOAD_HEADER)) {
    return NextResponse.json({ error: 'Preview MFA sign-in required.' }, { status: 401 });
  }
  const principal = await resolveFactoryPreviewClientWorkload(request);
  if (!principal) return NextResponse.json({ error: 'Preview workload authentication required.' }, { status: 401 });
  if (principal.portalSlug !== slug || principal.actor.role !== 'preparer') {
    return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
  }
  const parsed = FactoryDeliveryAction.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.action !== 'prepare') {
    return NextResponse.json({ error: 'Preparation identities may only prepare deliveries.' }, { status: 403 });
  }
  let store;
  try {
    store = await factoryPreviewStoreFromEnvironment();
    const delivery = await store.changeDelivery(projectId, {
      actor: principal.actor,
      organizationId: principal.previewOrganizationId,
    }, {
      action: 'prepare',
      artifact: buildFactoryDeliveryArtifact(principal.previewOrganizationId, projectId, parsed.data),
      sha256: undefined,
      workloadReceipt: principal.workloadReceipt,
    });
    if (!delivery) return NextResponse.json({ error: 'Delivery is unavailable.' }, { status: 503 });
    if (delivery.error) return NextResponse.json({ error: delivery.error }, { status: 409 });
    return NextResponse.json({ delivery }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status === 403 ? 403 : 503;
    return NextResponse.json({ error: 'Delivery is unavailable.' }, { status });
  } finally {
    await store?.close().catch(() => {});
  }
}
