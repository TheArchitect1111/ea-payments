import { NextRequest, NextResponse } from 'next/server';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import { factoryProjectWorkflowMode, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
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
  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    const auth = await resolveFactoryProjectAdminScope(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { scope } = auth;
    const body = await request.json().catch(() => null) as { projectId?: string; initialState?: unknown } | null;
    if (!body?.projectId) return NextResponse.json({ error: 'A synthetic project ID is required.' }, { status: 400 });
    if (!scope.portalSlug) return NextResponse.json({ error: 'Tenant portal identity is unavailable.' }, { status: 403 });
    profile = await createFactoryProjectWorkflowProfile();
    const context = { actor: scope.actor, organizationId: scope.organizationId, membership: scope.membership };
    const project = await profile.projects.create(context, {
      projectId: body.projectId,
      portalSlug: scope.portalSlug,
      state: body.initialState as Record<string, unknown> | undefined,
    });
    const previews = profile.preview.routes(project);
    return NextResponse.json({ ok: true, project, previews }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Synthetic project creation failed.' }, { status });
  } finally { await profile?.close(); }
}
