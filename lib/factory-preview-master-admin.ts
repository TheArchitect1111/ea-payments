import type { AdminSessionUser } from '@/lib/ea-admin-auth';
import { getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { normalizeAdminRole, requireRole } from '@/lib/rbac';
import {
  FactoryMembershipError,
  isFactoryPreviewStorageEnabled,
  resolveFactoryAdminMembership,
  resolveFactoryPreviewOrganizationId,
} from '@/lib/factory-synthetic-project-access.mjs';

type Dependencies = {
  env?: NodeJS.ProcessEnv;
  getOrganization?: typeof getOrganizationById;
  findMembership?: typeof findMembership;
};

export type FactoryPreviewMasterAdminResult =
  | {
      ok: true;
      scope: {
        actor: { email: string; role: string };
        organizationId: string;
        previewOrganizationId: string;
        membership: Awaited<ReturnType<typeof findMembership>> & {};
        organization: Awaited<ReturnType<typeof getOrganizationById>> & {};
        portalSlug?: string;
      };
    }
  | { ok: false; status: number; error: string };

export async function resolveFactoryPreviewMasterAdmin(
  user: AdminSessionUser,
  dependencies: Dependencies = {},
): Promise<FactoryPreviewMasterAdminResult> {
  const env = dependencies.env ?? process.env;
  if (!isFactoryPreviewStorageEnabled(env)) {
    return { ok: false, status: 404, error: 'Factory Preview admin scope is unavailable.' };
  }

  const roleGate = requireRole(normalizeAdminRole(user.role), 'admin:manage');
  if (!roleGate.ok) return { ok: false, status: 403, error: roleGate.error };

  const internalOrganizationId = env.EA_INTERNAL_ORG_ID?.trim() || 'ea';
  const organizationId =
    user.orgId?.trim() === internalOrganizationId ? undefined : user.orgId?.trim();

  try {
    const resolved = await resolveFactoryAdminMembership(
      {
        actor: user,
        organizationId,
        minimumRole: 'admin',
        getOrganization: dependencies.getOrganization ?? getOrganizationById,
        findMembership: dependencies.findMembership ?? findMembership,
      },
      env,
    );
    return {
      ok: true,
      scope: {
        ...resolved,
        previewOrganizationId: resolveFactoryPreviewOrganizationId(resolved.organizationId, env),
        portalSlug: resolved.organization.portalSlug,
      },
    };
  } catch (error) {
    if (error instanceof FactoryMembershipError) {
      return { ok: false, status: error.status, error: error.message };
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      typeof error.status === 'number'
    ) {
      return {
        ok: false,
        status: error.status,
        error: error instanceof Error ? error.message : 'Factory Preview membership resolution failed.',
      };
    }
    throw error;
  }
}
