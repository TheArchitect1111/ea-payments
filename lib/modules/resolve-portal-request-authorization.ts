import { findMembership } from '@/lib/memberships';
import { findOrganizationByPortalSlug } from '@/lib/organizations';
import { authorizePortalRoute } from '@/lib/modules/portal-request-authorization';
import type { PlatformRole } from '@/lib/rbac';

export async function resolvePortalRequestAuthorization(input: {
  routeSlug: string;
  session: { slug: string; orgId?: string; email?: string; role?: PlatformRole };
  requiredRole?: PlatformRole;
}) {
  const organization = input.session.orgId?.startsWith('org_')
    ? null
    : await findOrganizationByPortalSlug(input.routeSlug);
  const membership = organization && input.session.email
    ? await findMembership(input.session.email, organization.id)
    : null;
  return authorizePortalRoute({
    routeSlug: input.routeSlug,
    sessionSlug: input.session.slug,
    sessionOrgId: input.session.orgId,
    sessionEmail: input.session.email,
    sessionRole: input.session.role,
    syntheticAllowed: process.env.NODE_ENV !== 'production',
    organization,
    membership,
    requiredRole: input.requiredRole,
  });
}