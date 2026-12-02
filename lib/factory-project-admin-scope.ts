import type { NextRequest } from 'next/server';
import { requireAdminActionFromRequest } from '@/lib/admin-session-guard';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import { isFactoryPreviewStorageEnabled, resolveFactoryAdminMembership } from '@/lib/factory-synthetic-project-access.mjs';
import { findMembership } from '@/lib/memberships';
import { getOrganizationById } from '@/lib/organizations';

export async function resolveFactoryProjectAdminScope(request: NextRequest) {
  if (isFactoryPreviewStorageEnabled()) {
    const principal = resolveFactoryPreviewPrincipal(request, undefined, 'admin');
    if (!principal) return { ok: false as const, error: 'Preview admin authentication required.', status: 401 };
    return { ok: true as const, scope: principal };
  }
  const auth = await requireAdminActionFromRequest(request, 'admin:manage');
  if (!auth.ok) return auth;
  const resolved = await resolveFactoryAdminMembership({
    actor: auth.user, organizationId: auth.user.orgId, minimumRole: 'admin',
    getOrganization: getOrganizationById, findMembership,
  });
  return { ok: true as const, scope: { ...resolved, portalSlug: resolved.organization.portalSlug } };
}
