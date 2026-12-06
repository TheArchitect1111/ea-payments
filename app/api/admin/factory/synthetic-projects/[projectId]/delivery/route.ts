import { NextRequest, NextResponse } from 'next/server';
import { buildFactoryDeliveryArtifact, FactoryDeliveryAction } from '@/lib/factory-preview-delivery-artifact';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';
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
    const delivery = await store.changeDelivery(projectId, {
      actor: auth.scope.actor,
      organizationId: auth.scope.previewOrganizationId,
    }, {
      action: input.action,
      artifact: input.action === 'prepare' ? buildFactoryDeliveryArtifact(auth.scope.organizationId, projectId, input) : undefined,
      sha256: input.action === 'prepare' ? undefined : input.sha256,
    });
    if (!delivery) return NextResponse.json({ error: 'Delivery is unavailable.' }, { status: 503 });
    if (delivery.error) {
      const status = delivery.error === 'not-found' ? 404 : delivery.error === 'invalid-artifact' ? 400 : 409;
      return NextResponse.json({ error: delivery.error }, { status });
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
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) return NextResponse.json({error:'Not found.'},{status:404});
  const auth = await resolveFactoryProjectAdminScope(request);
  if (!auth.ok) return NextResponse.json({error:auth.error},{status:auth.status});
  if (!('previewOrganizationId' in auth.scope)) return NextResponse.json({error:'Forbidden'},{status:403});
  let store;
  try {
    store = await factoryPreviewStoreFromEnvironment();
    const delivery = await store.reviewDelivery(projectId,{actor:auth.scope.actor,organizationId:auth.scope.previewOrganizationId});
    if (!delivery) return NextResponse.json({error:'Delivery not found.'},{status:404});
    return NextResponse.json({delivery,tenant:auth.scope.previewOrganizationId},{headers:{'Cache-Control':'no-store'}});
  } catch(error) {
    return NextResponse.json({error:'Review unavailable.'},{status:(error as {status?:number})?.status===403?403:503});
  } finally { await store?.close().catch(()=>{}); }
}
