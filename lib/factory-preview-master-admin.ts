import type { AdminSessionUser } from '@/lib/ea-admin-auth';
import { getOrganizationById } from '@/lib/organizations';
import { findMembership } from '@/lib/memberships';
import { normalizeAdminRole, requireRole } from '@/lib/rbac';
import { FACTORY_PREVIEW_CERTIFICATION_TENANTS } from '@/lib/factory-preview-certification-tenants';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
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
  readPreviewAdminMembership?: typeof readPreviewAdminMembership;
};

async function readPreviewAdminMembership(organizationId: string, email: string) {
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    return await store.readAdminMembership({ organizationId, actor: { email } });
  } finally {
    await store.close();
  }
}

function certificationTenant(organizationId: string, env: NodeJS.ProcessEnv) {
  const branch = env.VERCEL_GIT_COMMIT_REF ?? '';
  const certificationBranch = ['ea/factory-preview-cert-20261202', 'ea/final-release-preview-20261205'].includes(branch);
  const principalBranch = branch === 'ea/principal-execution-20261207' && env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED === '1';
  if (!isFactoryPreviewStorageEnabled(env) || (!certificationBranch && !principalBranch)) return undefined;
  return Object.values(FACTORY_PREVIEW_CERTIFICATION_TENANTS).find((tenant) => tenant.organizationId === organizationId);
}

function previewMembershipLookups(dependencies: Dependencies, env: NodeJS.ProcessEnv) {
  const organizationLookup = dependencies.getOrganization ?? getOrganizationById;
  const membershipLookup = dependencies.findMembership ?? findMembership;
  const sandboxLookup = dependencies.readPreviewAdminMembership ?? readPreviewAdminMembership;
  const getOrganization: typeof getOrganizationById = async (organizationId) => {
    const tenant = certificationTenant(organizationId, env);
    if (!tenant) return organizationLookup(organizationId);
    if (resolveFactoryPreviewOrganizationId(organizationId, env) !== tenant.previewOrganizationId) {
      throw new FactoryMembershipError('Preview certification tenant mapping does not match its fixture.');
    }
    return { id: organizationId, name: tenant.name, slug: tenant.portalSlug, portalSlug: tenant.portalSlug, status: 'Active' };
  };
  const findTenantMembership: typeof findMembership = async (email, organizationId) => {
    const tenant = certificationTenant(organizationId, env);
    if (!tenant) return membershipLookup(email, organizationId);
    try {
      const row = await sandboxLookup(tenant.previewOrganizationId, email);
      if (row?.status !== 'active' || (row.role !== 'admin' && row.role !== 'owner')) return null;
      return { id: `${organizationId}:${email}`, userEmail: email, organizationId, role: row.role, status: 'active' };
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'status' in error && error.status === 403) return null;
      throw new FactoryMembershipError('Preview certification identity source is unavailable.', 503);
    }
  };
  return { getOrganization, findMembership: findTenantMembership };
}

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
        ...previewMembershipLookups(dependencies, env),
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
          ...previewMembershipLookups(dependencies, env),
        },
      );
      tenants.push({
        organizationId: mapping.organizationId,
        previewOrganizationId: mapping.previewOrganizationId,
        name: resolved.organization.name,
        portalSlug: resolved.organization.portalSlug,
      });
    } catch (error) {
      if (error instanceof FactoryMembershipError && error.status === 403) continue;
      if (error instanceof FactoryMembershipError) return { ok: false, status: error.status, error: error.message };
      throw error;
    }
  }

  return { ok: true, tenants };
}
