import type { NextRequest } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import { EA_ADMIN_COOKIE, inspectAdminSession } from '@/lib/ea-admin-auth';
import {
  FACTORY_PREVIEW_TENANT_COOKIE,
  resolveFactoryPreviewMasterAdmin,
} from '@/lib/factory-preview-master-admin';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';

export async function requireFactoryPreviewAdminScope(request: NextRequest) {
  if (!isFactoryPreviewStorageEnabled()) {
    return { ok: false as const, status: 404, error: 'Factory Preview admin scope is unavailable.' };
  }

  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) {
    let reason: string = 'admin_role_denied';
    if (auth.status === 401) {
      const cookie = inspectAdminSession(request.cookies.get(EA_ADMIN_COOKIE)?.value);
      reason = cookie.ok ? 'request_session_rejected' : `admin_cookie_${cookie.reason}`;
    }
    console.warn('[factory-preview-admin]', { reason, status: auth.status });
    return auth;
  }

  const preview = await resolveFactoryPreviewMasterAdmin(auth.user, {
    selectedOrganizationId: request.cookies.get(FACTORY_PREVIEW_TENANT_COOKIE)?.value,
  });
  if (!preview.ok) {
    console.warn('[factory-preview-admin]', {
      reason: preview.status >= 500 ? 'tenant_resolution_unavailable' : 'tenant_authorization_denied',
      status: preview.status,
    });
  }
  return preview;
}
