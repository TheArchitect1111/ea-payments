import type { NextRequest } from 'next/server';
import { guardPortalApi, portalApiUnauthorized } from '@/lib/api/portal-route';
import { findOrganizationByPortalSlug } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { isModuleEnabled } from '@/lib/modules/portal-modules';
import { PLATFORM_ROLES, roleAtLeast, type PlatformRole } from '@/lib/rbac';
import type { ModuleId } from '@/lib/modules/registry';
import { authorizePortalRoute } from '@/lib/modules/portal-request-authorization';
export async function guardBrick(req: NextRequest, slug: string, moduleId: ModuleId, minimum: PlatformRole = 'guest') {
  const auth = await guardPortalApi(req, { slug });
  if (!auth.ok) return { ok: false as const, response: portalApiUnauthorized(auth) };
  const session = auth.session;
  const org = await findOrganizationByPortalSlug(slug);
  const member = session.email && org ? await findMembership(session.email, org.id) : null;
  const deny = () => ({ ok: false as const, response: Response.json({ error: 'Portal access denied.' }, { status: 403 }) });
  if (!org || !/^rec[a-zA-Z0-9]+$/.test(org.id) || !session.role || !PLATFORM_ROLES.includes(session.role)) return deny();
  const decision = authorizePortalRoute({ routeSlug: slug, sessionSlug: session.slug,
    sessionOrgId: session.orgId, sessionEmail: session.email, sessionRole: session.role,
    syntheticAllowed: false, organization: org, membership: member, requiredRole: minimum });
  if (!decision.ok) return deny();
  // A session may never retain privileges that a current membership has lost.
  // A promotion also requires a fresh session before it can grant extra privileges.
  const role = roleAtLeast(session.role, decision.role) ? decision.role : session.role;
  if (!roleAtLeast(role, minimum) || !await isModuleEnabled({ orgId: org.id, slug, moduleId, role })) return deny();
  return { ok: true as const, tenant: { organizationId: org.id, portalSlug: slug }, session: { ...session, role } };
}
export function requireSameOrigin(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) throw new Error('Same-origin request required');
}
