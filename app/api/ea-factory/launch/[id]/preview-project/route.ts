import {reviewPackage} from '@/lib/ea-storefront/review';
import {factoryPreviewStoreFromEnvironment} from '@/lib/factory-synthetic-project-store-loader.mjs';
import { NextRequest, NextResponse } from 'next/server';
import { getEACPLaunch } from '@/lib/eacp-launch';
import { previewProjectIdForLaunch, previewProjectStateForLaunch, previewProjectIdForStorefrontOrder } from '@/lib/eacp-preview-project';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { createFactoryProjectWorkflowProfile } from '@/src/chassis/factoryProjectProfile';
import type { FactoryProjectWorkflowProfile } from '@/src/chassis/FactoryProjectInterface';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  if (!isFactoryPreviewStorageEnabled()) return NextResponse.json({ error: 'Preview project workflow is unavailable.' }, { status: 404 });
  if (!isFactorySyntheticSameOrigin(request)) return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });

  const auth = await resolveFactoryProjectAdminScope(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!('previewOrganizationId' in auth.scope)) {
    return NextResponse.json({ error: 'Preview admin authorization required.' }, { status: 403 });
  }

  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    const { id: launchId } = await params;
    const eacpContext = {
      organizationId: auth.scope.previewOrganizationId,
      actor: { email: auth.scope.actor.email },
    };
    const launch = await getEACPLaunch(launchId, eacpContext);
    if (!launch) return NextResponse.json({ error: 'EACP launch not found in this tenant.' }, { status: 404 });
    if (launch.status !== 'approved') {
      return NextResponse.json({ error: 'EACP approval is required before creating a Preview project.' }, { status: 409 });
    }
    if (!auth.scope.portalSlug) {
      return NextResponse.json({ error: 'Tenant portal identity is unavailable.' }, { status: 403 });
    }

    const projectId = launch.storefrontOrderId
      ? previewProjectIdForStorefrontOrder(
          launch.storefrontOrderId
        )
      : previewProjectIdForLaunch(launch.id);
    const context = {
      actor: auth.scope.actor,
      organizationId: auth.scope.organizationId,
      membership: auth.scope.membership,
    };
    profile = await createFactoryProjectWorkflowProfile();
    const existing = await profile.projects.get(context, projectId);
    if (existing) {
      if (existing.state.eacpLaunchId !== launch.id) {
        return NextResponse.json({ error: 'Preview project ID is already bound to another launch.' }, { status: 409 });
      }
      if(launch.storefrontOrderId){
        const store=await factoryPreviewStoreFromEnvironment();
        try{
          const raw=await store.getProject(projectId,eacpContext);
          const pack=await reviewPackage(raw,auth.scope);
          const delivery=await store.changeDelivery(projectId,eacpContext,{action:'prepare',artifact:pack.artifact});
          if(delivery?.sha256!==pack.sha256)throw Error('Delivery preparation not confirmed');
        }finally{await store.close()}
      }
      return NextResponse.json({ ok: true, project: existing }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if(launch.storefrontOrderId)return NextResponse.json({error:'Storefront dispatch must finish first.'},{status:409});
    const project = await profile.projects.create(context, {
      projectId,
      portalSlug: auth.scope.portalSlug,
      state: {
        ...previewProjectStateForLaunch(launch)
      },
    });
    return NextResponse.json({ ok: true, project }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number'
        ? error.status
        : error instanceof TypeError ? 400 : 503;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Preview project creation failed.' },
      { status },
    );
  } finally {
    await profile?.close();
  }
}
