import type { NextRequest } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import { resolveFactoryPreviewMasterAdmin } from '@/lib/factory-preview-master-admin';
import { isFactoryPreviewStorageEnabled, resolveFactoryAdminMembership } from '@/lib/factory-synthetic-project-access.mjs';
import { findMembership } from '@/lib/memberships';
import { getOrganizationById } from '@/lib/organizations';

export async function resolveFactoryProjectAdminScope(request: NextRequest) {
  if (isFactoryPreviewStorageEnabled()) {
    const auth = await requireAdminActionFromRequest(request, 'admin:manage');
    if (!auth.ok) return auth;
    const preview = await resolveFactoryPreviewMasterAdmin(auth.user);
    if (!preview.ok) return preview;
    return { ok: true as const, scope: preview.scope };
  }
  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return auth;
  const resolved = await resolveFactoryAdminMembership({
    actor: auth.user, organizationId: auth.user.orgId, minimumRole: 'admin',
    getOrganization: getOrganizationById, findMembership,
  });
  return { ok: true as const, scope: { ...resolved, portalSlug: resolved.organization.portalSlug } };
}
