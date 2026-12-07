import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { requireFactoryPreviewAdminScope } from '@/lib/factory-preview-admin-scope';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { createFactoryPreviewSupabaseStore } from '@/lib/factory-preview-supabase-store.mjs';
import { withFactoryProjectClaim } from '@/lib/factory-project-claim';
import { MODULE_IDS, CHASSIS_STANDARD_MODULE_IDS } from '@/lib/modules/registry';
import { compileFactoryPlan } from '@/lib/factory-principal-plan.mjs';

export const runtime = 'nodejs';
const response = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Explicit administrator request; draft planning only, never dispatch or publish. */
export async function POST(request: NextRequest) {
  if (!isFactoryPreviewStorageEnabled() || process.env.EA_FACTORY_PRINCIPAL_DRAFT_ENABLED !== '1') {
    return response({ error: 'Unavailable' }, 404);
  }
  if (!isFactorySyntheticSameOrigin(request)) return response({ error: 'Origin denied' }, 403);
  const auth = await requireFactoryPreviewAdminScope(request);
  if (!auth.ok) return response({ error: auth.error }, auth.status);
  const projectId = request.nextUrl.searchParams.get('projectId') ?? '';
  if (!/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(projectId)) return response({ error: 'Invalid synthetic project' }, 400);
  let raw: unknown;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, 'utf8') > 16000) return response({ error: 'Request too large' }, 413);
    raw = JSON.parse(body);
  } catch { return response({ error: 'Invalid JSON' }, 400); }
  const result = compileFactoryPlan(raw, [...MODULE_IDS], [...CHASSIS_STANDARD_MODULE_IDS]);
  if (!result.ok || !result.plan) return response({ error: result.reason }, 400);
  const plan = result.plan;
  const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const scope = { organizationId: auth.scope.previewOrganizationId, actor: auth.scope.actor };
  let store: ReturnType<typeof createFactoryPreviewSupabaseStore> | undefined;
  try {
    store = createFactoryPreviewSupabaseStore();
    const scopedStore = store;
    const eligible = (project: Awaited<ReturnType<typeof scopedStore.getProject>>) =>
      project && project.projectId === projectId && project.organizationId === scope.organizationId && project.state?.synthetic === true;
    const initial = await scopedStore.getProject(projectId, scope);
    if (!eligible(initial)) return response({ error: 'Project unavailable' }, 404);
    const claimed = await withFactoryProjectClaim(projectId, async () => {
      const project = await scopedStore.getProject(projectId, scope);
      if (!project || !eligible(project)) return response({ error: 'Project unavailable' }, 404);
      if (project.status !== 'ACTIVE') return response({ error: 'Project is paused or inactive' }, 409);
      const prior = project.state?.modules?.dashboard?.principalDraft;
      if (prior?.digest === digest) return response({ ok: true, replay: true, digest, plan, revision: project.revision });
      // Do not overwrite a different draft without a separate future approval flow.
      if (prior) return response({ error: 'Existing draft requires review before replacement' }, 409);
      const saved = await scopedStore.updateModuleState(projectId, 'dashboard', { principalDraft: { digest, plan } }, scope);
      if (!saved || !eligible(saved)) return response({ error: 'Project unavailable' }, 404);
      return response({ ok: true, replay: false, digest, plan, revision: saved.revision }, 201);
    });
    return claimed.acquired ? claimed.result : response({ error: 'Project busy; retry after reload' }, 409);
  } catch (error) {
    console.error('[factory-principal-draft] scoped planning failed', { projectId, name: error instanceof Error ? error.name : 'Unknown' });
    return response({ error: 'Scoped planning unavailable' }, 503);
  } finally {
    if (store) await store.close().catch(() => {});
  }
}
