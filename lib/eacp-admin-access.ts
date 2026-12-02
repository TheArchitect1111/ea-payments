import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { getAdminPageUser, hasAdminPageAccess } from '@/lib/admin-page-auth';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import {
  eacpStoreContextForAdmin,
  EACPPreviewContextRequiredError,
  type EACPStoreContext,
  isFactoryPreviewEACPEnabled,
} from '@/lib/eacp-store';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';

type EACPAdminAccess =
  | { ok: true; context?: EACPStoreContext }
  | { ok: false; status: number; error: string };

export async function requireEACPAdminAction(request: NextRequest): Promise<EACPAdminAccess> {
  if (isFactoryPreviewEACPEnabled()) {
    const principal = resolveFactoryPreviewPrincipal(request, undefined, 'admin');
    if (!principal) return { ok: false, status: 401, error: 'Preview admin authentication required.' };
    return {
      ok: true,
      context: {
        organizationId: principal.previewOrganizationId,
        actor: { email: principal.actor.email },
      },
    };
  }

  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return auth;
  try {
    return { ok: true, context: eacpStoreContextForAdmin(auth.user) };
  } catch (error) {
    if (error instanceof EACPPreviewContextRequiredError) {
      return { ok: false, status: error.status, error: error.message };
    }
    throw error;
  }
}

export async function eacpAdminPageContext(): Promise<EACPStoreContext | undefined | null> {
  if (isFactoryPreviewEACPEnabled()) {
    const principal = resolveFactoryPreviewPrincipal({ cookies: await cookies() }, undefined, 'admin');
    if (!principal) return null;
    return {
      organizationId: principal.previewOrganizationId,
      actor: { email: principal.actor.email },
    };
  }

  if (!(await hasAdminPageAccess())) return null;
  return eacpStoreContextForAdmin(await getAdminPageUser());
}
