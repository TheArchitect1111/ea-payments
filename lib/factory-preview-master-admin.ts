import type { AdminSessionUser } from '@/lib/ea-admin-auth';
import { getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { normalizeAdminRole, requireRole } from '@/lib/rbac';
import {
  FactoryMembershipError,
  isFactoryPreviewStorageEnabled,
  resolveFactoryAdminMembership,
  resolveFactoryMembership,
  listFactoryPreviewOrganizationMappings,
  resolveFactoryPreviewOrganizationId,
} from '@/lib/factory-synthetic-project-access.mjs';

export const FACTORY_PREVIEW_TENANT_COOKIE = '__Host-ea_factory_preview_tenant';

type Dependencies = {
  env?: NodeJS.ProcessEnv;
  getOrganization?: typeof getOrganizationById;
  findMembership?: typeof findMembership;
  selectedOrganizationId?: string;
};

export type FactoryPreviewAdminTenant = {
  organizationId: string;
  previewOrganizationId: string;
  name: string;
  portalSlug?: string;
};

export type FactoryPreviewAdminTenantsResult =
  | { ok: true; tenants: FactoryPreviewAdminTenant[] }
  | { ok: false; status: number; error: string };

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
  const sessionOrganizationId = user.orgId?.trim();
  const selectedOrganizationId = dependencies.selectedOrganizationId?.trim();
  if (selectedOrganizationId) {
    let mappings;
    try {
      mappings = listFactoryPreviewOrganizationMappings(env);
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
        return { ok: false, status: error.status, error: error instanceof Error ? error.message : 'Preview tenant map is unavailable.' };
      }
      throw error;
    }
    if (!mappings.some((mapping) => mapping.organizationId === selectedOrganizationId)) {
      return { ok: false, status: 403, error: 'Selected organization is not a mapped Factory Preview tenant.' };
    }
    if (
      sessionOrganizationId &&
      sessionOrganizationId !== internalOrganizationId &&
      sessionOrganizationId !== selectedOrganizationId
    ) {
      return { ok: false, status: 403, error: 'Selected Preview tenant does not match the authenticated organization.' };
    }
  }
  const organizationId = selectedOrganizationId ||
    (sessionOrganizationId === internalOrganizationId ? undefined : sessionOrganizationId);

  try {
    const resolved = await resolveFactoryAdminMembership(
      {
        actor: user,
        organizationId,
        minimumRole: 'admin',
        getOrganization: dependencies.getOrganization ?? getOrganizationById,
        findMembership: dependencies.findMembership ?? findMembership,
      },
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

export async function listFactoryPreviewAdminTenants(
  user: AdminSessionUser,
  dependencies: Dependencies = {},
): Promise<FactoryPreviewAdminTenantsResult> {
  const env = dependencies.env ?? process.env;
  if (!isFactoryPreviewStorageEnabled(env)) {
    return { ok: false, status: 404, error: 'Factory Preview admin scope is unavailable.' };
  }

  const roleGate = requireRole(normalizeAdminRole(user.role), 'admin:manage');
  if (!roleGate.ok) return { ok: false, status: 403, error: roleGate.error };

  let mappings;
  try {
    mappings = listFactoryPreviewOrganizationMappings(env);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
      return { ok: false, status: error.status, error: error instanceof Error ? error.message : 'Preview tenant map is unavailable.' };
    }
    throw error;
  }

  const internalOrganizationId = env.EA_INTERNAL_ORG_ID?.trim() || 'ea';
  const sessionOrganizationId = user.orgId?.trim();
  const candidates = sessionOrganizationId && sessionOrganizationId !== internalOrganizationId
    ? mappings.filter((mapping) => mapping.organizationId === sessionOrganizationId)
    : mappings;
  const tenants: FactoryPreviewAdminTenant[] = [];

  for (const mapping of candidates) {
    try {
      const resolved = await resolveFactoryMembership(
        {
          actor: user,
          organizationId: mapping.organizationId,
          minimumRole: 'admin',
          getOrganization: dependencies.getOrganization ?? getOrganizationById,
          findMembership: dependencies.findMembership ?? findMembership,
        },
      );
      tenants.push({
        organizationId: mapping.organizationId,
        previewOrganizationId: mapping.previewOrganizationId,
        name: resolved.organization.name,
        portalSlug: resolved.organization.portalSlug,
      });
    } catch (error) {
      if (error instanceof FactoryMembershipError) continue;
      throw error;
    }
  }

  return { ok: true, tenants };
}
