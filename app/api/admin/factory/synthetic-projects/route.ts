import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import { getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { factoryProjectWorkflowMode, isFactorySyntheticSameOrigin, resolveFactoryAdminMembership } from '@/lib/factory-synthetic-project-access.mjs';
import { createFactoryProjectWorkflowProfile } from '@/src/chassis/factoryProjectProfile';
import type { FactoryProjectWorkflowProfile } from '@/src/chassis/FactoryProjectInterface';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function enabled() {
  return factoryProjectWorkflowMode() !== null;
}

export async function POST(request: NextRequest) {
  if (!enabled()) return NextResponse.json({ error: 'Synthetic Factory store is unavailable.' }, { status: 404 });
  if (!isFactorySyntheticSameOrigin(request)) return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  let body: { projectId?: string; initialState?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }); }

  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    const scope = await resolveFactoryAdminMembership({
      actor: auth.user,
      organizationId: auth.user.orgId,
      minimumRole: 'admin',
      getOrganization: getOrganizationById,
      findMembership,
    });
    if (!scope.organization.portalSlug) return NextResponse.json({ error: 'Tenant portal identity is unavailable.' }, { status: 403 });
    profile = await createFactoryProjectWorkflowProfile();
    const context = { actor: scope.actor, organizationId: scope.organizationId, membership: scope.membership };
    const project = await profile.projects.create(context, {
      projectId: body.projectId as string,
      portalSlug: scope.organization.portalSlug,
      state: body.initialState as Record<string, unknown> | undefined,
    });
    const previews = profile.preview.routes(project);
    return NextResponse.json({ ok: true, project, previews }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Synthetic project creation failed.' }, { status });
  } finally { await profile?.close(); }
}
