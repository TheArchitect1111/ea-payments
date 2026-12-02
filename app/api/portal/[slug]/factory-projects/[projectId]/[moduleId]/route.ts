import { NextRequest, NextResponse } from 'next/server';
import { guardBrick } from '@/lib/bricks/access';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import { findMembership } from '@/lib/memberships';
import { factoryProjectWorkflowMode, isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { createFactoryProjectWorkflowProfile } from '@/src/chassis/factoryProjectProfile';
import type { FactoryProjectAccessContext, FactoryProjectModuleId, FactoryProjectWorkflowProfile } from '@/src/chassis/FactoryProjectInterface';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
type Params = { params: Promise<{ slug: string; projectId: string; moduleId: string }> };
const MODULES = new Set(['dashboard', 'amplifi', 'update-hub']);

function enabled() {
  return factoryProjectWorkflowMode() !== null;
}

async function authorize(
  request: NextRequest,
  params: Awaited<Params['params']>,
  write = false,
): Promise<{ context: FactoryProjectAccessContext } | { response: Response }> {
  if (!MODULES.has(params.moduleId)) return { response: NextResponse.json({ error: 'Unknown Factory module.' }, { status: 404 }) };
  if (isFactoryPreviewStorageEnabled()) {
    const principal = resolveFactoryPreviewPrincipal(request);
    if (!principal) return { response: NextResponse.json({ error: 'Preview sign-in required.' }, { status: 401 }) };
    if (principal.portalSlug !== params.slug) return { response: NextResponse.json({ error: 'Project not found.' }, { status: 404 }) };
    if (principal.realm !== 'admin') return { response: NextResponse.json({ error: 'Preview admin access required.' }, { status: 403 }) };
    return { context: principal };
  }
  const auth = await guardBrick(request, params.slug, params.moduleId as 'dashboard' | 'amplifi' | 'update-hub', write ? 'staff' : 'guest');
  if (!auth.ok) return { response: auth.response };
  const email = auth.session.email;
  const organizationId = auth.tenant.organizationId;
  const membership = email ? await findMembership(email, organizationId) : null;
  if (!email || !membership || membership.status !== 'active' || membership.organizationId !== organizationId ||
      membership.userEmail.trim().toLowerCase() !== email.trim().toLowerCase()) {
    return { response: NextResponse.json({ error: 'Active tenant membership required.' }, { status: 403 }) };
  }
  return { context: { actor: { email, name: auth.session.name, role: auth.session.role }, organizationId, membership } };
}

export async function GET(request: NextRequest, { params }: Params) {
  if (!enabled()) return NextResponse.json({ error: 'Synthetic Factory store is unavailable.' }, { status: 404 });
  const resolved = await params;
  const access = await authorize(request, resolved);
  if ('response' in access) return access.response;
  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    profile = await createFactoryProjectWorkflowProfile();
    const result = await profile.preview.resolve(access.context, resolved.projectId,
      resolved.moduleId as FactoryProjectModuleId, resolved.slug);
    if (!result) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
    return NextResponse.json({ ok: true, project: result.project, previewHref: result.href }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Synthetic project read failed.' }, { status });
  } finally { await profile?.close(); }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  if (!enabled()) return NextResponse.json({ error: 'Synthetic Factory store is unavailable.' }, { status: 404 });
  if (!isFactorySyntheticSameOrigin(request)) return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  const resolved = await params;
  const access = await authorize(request, resolved, true);
  if ('response' in access) return access.response;
  const body = await request.json().catch(() => null) as { patch?: unknown } | null;
  if (!body?.patch || typeof body.patch !== 'object' || Array.isArray(body.patch)) {
    return NextResponse.json({ error: 'Project module patch must be an object.' }, { status: 400 });
  }
  let profile: FactoryProjectWorkflowProfile | undefined;
  try {
    profile = await createFactoryProjectWorkflowProfile();
    const { context } = access;
    const existing = await profile.projects.get(context, resolved.projectId);
    if (!existing || existing.portalSlug !== resolved.slug) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
    const project = await profile.projects.updateModuleState(context, resolved.projectId,
      resolved.moduleId as FactoryProjectModuleId, body.patch as Record<string, unknown>);
    return NextResponse.json({ ok: true, project }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Synthetic project update failed.' }, { status });
  } finally { await profile?.close(); }
}
