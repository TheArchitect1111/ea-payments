import { NextRequest, NextResponse } from 'next/server';
import { resolveFactoryProjectAdminScope } from '@/lib/factory-project-admin-scope';
import { publishFactoryWebsite, type PreviewWebsitePublisherContext } from '@/lib/factory-publish-website';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { publicPortalLoginUrl, publicPortalUrl } from '@/lib/ctp-portal-host';

export const dynamic = 'force-dynamic';

/**
 * Admin: Publish Future Website from a Factory project (OIB brand → /sites/{slug}).
 * POST { projectId, portalSlug?, themeId?, force? }
 */
export async function POST(req: NextRequest) {
  const previewMode = isFactoryPreviewStorageEnabled();
  if (previewMode && !isFactorySyntheticSameOrigin(req)) {
    return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  }
  const auth = await resolveFactoryProjectAdminScope(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  let previewContext: PreviewWebsitePublisherContext | undefined;
  if (previewMode) {
    if (!('previewOrganizationId' in auth.scope) ||
        !['admin', 'owner'].includes(auth.scope.actor.role)) {
      return NextResponse.json({ error: 'Preview admin authorization required.' }, { status: 403 });
    }
    previewContext = {
      organizationId: auth.scope.previewOrganizationId,
      actor: { email: auth.scope.actor.email, role: auth.scope.actor.role },
    };
  }

  let body: { projectId?: string; portalSlug?: string; themeId?: string; force?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const projectId = String(body.projectId || '').trim();
  if (!projectId) {
    return NextResponse.json({ error: 'projectId is required.' }, { status: 400 });
  }

  const result = await publishFactoryWebsite({
    projectId,
    portalSlug: body.portalSlug?.trim() || undefined,
    themeId: body.themeId?.trim() || undefined,
    force: body.force !== false,
    previewContext,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error || 'Publish failed.',
        gate: result.gate,
        directorGate: result.directorGate,
        portalSlug: result.portalSlug,
      },
      { status: result.gate && !result.gate.ok ? 400 : result.directorGate && !result.directorGate.ok ? 403 : 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    portalSlug: result.portalSlug,
    pageId: result.pageId,
    siteUrl: result.siteUrl,
    previewPath: result.previewPath,
    portalLoginUrl: result.portalSlug
      ? previewMode
        ? `${new URL(req.url).origin}/factory-preview/sign-in?mode=client&next=${encodeURIComponent(`/factory-preview/delivery/${result.portalSlug}/${projectId}`)}`
        : publicPortalLoginUrl(result.portalSlug)
      : undefined,
    portalUrl: result.portalSlug
      ? previewMode
        ? `${new URL(req.url).origin}/factory-preview/delivery/${result.portalSlug}/${projectId}`
        : publicPortalUrl(result.portalSlug)
      : undefined,
    adminUrl: `${new URL(req.url).origin}/admin/login?next=${encodeURIComponent('/admin/capability-marketplace')}`,
  });
}
