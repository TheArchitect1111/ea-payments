import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { requireFactoryPreviewAdminScope } from '@/lib/factory-preview-admin-scope';
import { getAdminPageUser, hasAdminPageAccess } from '@/lib/admin-page-auth';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import {
  eacpStoreContextForAdmin,
  EACPPreviewContextRequiredError,
  type EACPStoreContext,
  isFactoryPreviewEACPEnabled,
} from '@/lib/eacp-store';
import {
  FACTORY_PREVIEW_TENANT_COOKIE,
  resolveFactoryPreviewMasterAdmin,
} from '@/lib/factory-preview-master-admin';

type EACPAdminAccess =
  | { ok: true; context?: EACPStoreContext; actorEmail: string }
  | { ok: false; status: number; error: string };

export async function requireEACPAdminAction(request: NextRequest): Promise<EACPAdminAccess> {
  if (isFactoryPreviewEACPEnabled()) {
    const preview = await requireFactoryPreviewAdminScope(request);
    if (!preview.ok) return preview;
    return {
      ok: true,
      actorEmail: preview.scope.actor.email.trim().toLowerCase(),
      context: {
        organizationId: preview.scope.previewOrganizationId,
        actor: { email: preview.scope.actor.email },
      },
    };
  }

  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return auth;
  try {
    return {
      ok: true,
      actorEmail: auth.user.email?.trim().toLowerCase() ?? '',
      context: eacpStoreContextForAdmin(auth.user),
    };
  } catch (error) {
    if (error instanceof EACPPreviewContextRequiredError) {
      return { ok: false, status: error.status, error: error.message };
    }
    throw error;
  }
}

export async function eacpAdminPageContext(): Promise<EACPStoreContext | undefined | null> {
  if (isFactoryPreviewEACPEnabled()) {
    const user = await getAdminPageUser();
    if (!user) return null;
    const cookieJar = await cookies();
    const preview = await resolveFactoryPreviewMasterAdmin(user, {
      selectedOrganizationId: cookieJar.get(FACTORY_PREVIEW_TENANT_COOKIE)?.value,
    });
    if (!preview.ok) throw new Error(preview.error);
    return {
      organizationId: preview.scope.previewOrganizationId,
      actor: { email: preview.scope.actor.email },
    };
  }

  if (!(await hasAdminPageAccess())) return null;
  return eacpStoreContextForAdmin(await getAdminPageUser());
}
