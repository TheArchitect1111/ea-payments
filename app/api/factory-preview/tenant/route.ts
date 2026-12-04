import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import {
  FACTORY_PREVIEW_TENANT_COOKIE,
  resolveFactoryPreviewMasterAdmin,
} from '@/lib/factory-preview-master-admin';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!isFactoryPreviewStorageEnabled()) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (!isFactorySyntheticSameOrigin(request)) {
    return NextResponse.json({ error: 'Same-origin request required.' }, { status: 403 });
  }

  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null);
  const organizationId = typeof body?.organizationId === 'string' ? body.organizationId.trim() : '';
  if (!organizationId) return NextResponse.json({ error: 'Select a Preview tenant.' }, { status: 400 });

  const preview = await resolveFactoryPreviewMasterAdmin(auth.user, {
    selectedOrganizationId: organizationId,
  });
  if (!preview.ok) return NextResponse.json({ error: preview.error }, { status: preview.status });

  const response = NextResponse.json({ ok: true, portalSlug: preview.scope.portalSlug });
  response.cookies.set({
    name: FACTORY_PREVIEW_TENANT_COOKIE,
    value: organizationId,
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return response;
}
