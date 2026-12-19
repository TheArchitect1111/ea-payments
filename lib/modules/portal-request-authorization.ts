import { normalizeRole, roleAtLeast, type PlatformRole } from '@/lib/rbac';

export type PortalAuthorizationMembership = {
  organizationId: string;
  userEmail: string;
  role: PlatformRole;
  status: string;
};

export type PortalAuthorizationInput = {
  routeSlug: string;
  sessionSlug: string;
  sessionOrgId?: string;
  sessionEmail?: string;
  sessionRole?: PlatformRole;
  syntheticAllowed: boolean;
  organization?: { id: string; status: string } | null;
  membership?: PortalAuthorizationMembership | null;
  requiredRole?: PlatformRole;
};

export type PortalAuthorizationDecision =
  | { ok: true; role: PlatformRole }
  | { ok: false; reason: 'route-tenant-mismatch' | 'missing-organization' | 'organization-mismatch' | 'organization-inactive' | 'inactive-membership' | 'membership-mismatch' | 'role-insufficient' };

/** Fail-closed policy shared by portal route guards and its focused tests. */
export function authorizePortalRoute(input: PortalAuthorizationInput): PortalAuthorizationDecision {
  if (!input.routeSlug || input.sessionSlug !== input.routeSlug) {
    return { ok: false, reason: 'route-tenant-mismatch' };
  }
  const organizationId = input.sessionOrgId?.trim();
  if (!organizationId) return { ok: false, reason: 'missing-organization' };

  let role: PlatformRole;
  if (organizationId.startsWith('org_')) {
    if (!input.syntheticAllowed || organizationId !== `org_${input.routeSlug}`) {
      return { ok: false, reason: 'organization-mismatch' };
    }
    role = normalizeRole(input.sessionRole);
  } else {
    if (!input.organization) return { ok: false, reason: 'missing-organization' };
    if (input.organization.id !== organizationId) return { ok: false, reason: 'organization-mismatch' };
    if (input.organization.status !== 'Active') return { ok: false, reason: 'organization-inactive' };
    const membership = input.membership;
    if (!membership || membership.status !== 'active') return { ok: false, reason: 'inactive-membership' };
    if (membership.organizationId !== organizationId || !input.sessionEmail || membership.userEmail.toLowerCase() !== input.sessionEmail.toLowerCase()) {
      return { ok: false, reason: 'membership-mismatch' };
    }
    role = normalizeRole(membership.role);
  }

  if (input.requiredRole && !roleAtLeast(role, input.requiredRole)) {
    return { ok: false, reason: 'role-insufficient' };
  }
  return { ok: true, role };
}