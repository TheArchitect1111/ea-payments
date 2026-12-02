import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import { getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { factoryProjectWorkflowMode, isFactorySyntheticSameOrigin, resolveFactoryAdminMembership } from '@/lib/factory-synthetic-project-access.mjs';
import { createFactoryProjectWorkflowProfile } from '@/src/chassis/factoryProjectProfile';
import type { FactoryProjectWorkflowProfile } from '@/src/chassis/FactoryProjectInterface';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
type Params = { params: Promise<{ projectId: string }> };

function enabled() {
  return factoryProjectWorkflowMode() !== null;
}

export async function POST(request: NextRequest, { params }: Params) {
  if (!enabled()) return NextResponse.json({ error: 'Synthetic Factory store is unavailable.' }, { status: 404 });
  if (!isFactorySyntheticSameOrigin(request)) return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null) as { action?: string } | null;
  if (!body || (body.action !== 'pause' && body.action !== 'resume')) {
    return NextResponse.json({ error: 'Choose pause or resume.' }, { status: 400 });
  }
  const { projectId } = await params;
  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    const scope = await resolveFactoryAdminMembership({
      actor: auth.user,
      organizationId: auth.user.orgId,
      minimumRole: 'admin',
      getOrganization: getOrganizationById,
      findMembership,
    });
    profile = await createFactoryProjectWorkflowProfile();
    const context = { actor: scope.actor, organizationId: scope.organizationId, membership: scope.membership };
    if (!await profile.projects.get(context, projectId)) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
    const project = body.action === 'pause'
      ? await profile.lifecycle.pause(context, projectId)
      : await profile.lifecycle.resume(context, projectId);
    return NextResponse.json({ ok: true, project }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Synthetic lifecycle update failed.' }, { status });
  } finally { await profile?.close(); }
}
