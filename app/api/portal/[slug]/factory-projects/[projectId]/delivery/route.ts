import { NextRequest, NextResponse } from 'next/server';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import { isFactoryPreviewStorageEnabled, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';
import { readFactoryPreviewClientDelivery } from '@/lib/factory-preview-client-delivery';
import { FACTORY_PREVIEW_WORKLOAD_HEADER, resolveFactoryPreviewClientWorkload } from '@/lib/factory-preview-workload';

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
  if (principal.portalSlug !== slug) return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });

  try {
    const delivery = await readFactoryPreviewClientDelivery(projectId, principal);
    if (!delivery) return NextResponse.json({ error: 'Delivery not found.' }, { status: 404 });
    return NextResponse.json({ delivery }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status === 403 ? 403 : 503;
    return NextResponse.json({ error: 'Delivery is unavailable.' }, { status });
  }
}
