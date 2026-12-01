import { isFactoryPreviewStorageEnabled, resolveFactoryMembership, resolveFactoryPreviewOrganizationId } from '@/lib/factory-synthetic-project-access.mjs';
import { findOrganizationByPortalSlug, getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { PLATFORM_ROLES, type PlatformRole } from '@/lib/rbac';

const slug = 'ea-factory-preview-synthetic';
const path = `/portal/${slug}`;

export function isFactoryPreviewPortalTarget(next?: string): boolean {
  return isFactoryPreviewStorageEnabled() && next?.split('?')[0] === path;
}

export async function resolveFactoryPreviewPortalLogin(email: string) {
  try {
    const organization = await findOrganizationByPortalSlug(slug);
    if (!organization || organization.portalSlug !== slug) return null;
    resolveFactoryPreviewOrganizationId(organization.id);
    const scope = await resolveFactoryMembership({
      actor: { email },
      organizationId: organization.id,
      minimumRole: 'viewer',
      getOrganization: getOrganizationById,
      findMembership,
    });
    const role = scope.actor.role as PlatformRole;
    if (!PLATFORM_ROLES.includes(role)) return null;
    return { slug, orgId: scope.organizationId, email: scope.actor.email, role };
  } catch {
    return null;
  }
}
