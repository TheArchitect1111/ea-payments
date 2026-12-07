import { NextRequest, NextResponse } from 'next/server';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import { isFactoryPreviewStorageEnabled, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
import { evaluateSyntheticPreviewDelivery } from '@/lib/factory-preview-delivery.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  const auth = await resolveFactoryProjectAdminScope(request);
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  if (!('previewOrganizationId' in auth.scope)) {
    return NextResponse.json({ ok: false, error: 'Preview admin authorization required.' }, { status: 403 });
  }
  let store;
  try {
    const context = { actor: auth.scope.actor, organizationId: auth.scope.previewOrganizationId };
    store = await factoryPreviewStoreFromEnvironment();
    const project = await store.getProject(projectId, context);
    if (!project) return NextResponse.json({ ok: false }, { status: 404 });
    const audit = await store.listAudit(projectId, context);
    const result = evaluateSyntheticPreviewDelivery(project, audit);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status === 403 ? 403 : 503;
    return NextResponse.json({ ok: false, error: 'Project verification is unavailable.' }, { status });
  } finally {
    await store?.close().catch(() => {});
  }
}
