const ROLE_RANK = { guest: 10, viewer: 20, staff: 30, manager: 40, admin: 50, owner: 60 };
const PERSISTED_ORG_ID = /^rec[A-Za-z0-9]{3,}$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const SYNTHETIC_PROJECT_ID = /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/;

export function isFactorySyntheticDevelopmentEnabled() {
  return process.env.NODE_ENV === 'development' && !process.env.VERCEL &&
    process.env.EA_FACTORY_SYNTHETIC_MODE === '1' && Boolean(process.env.EA_FACTORY_SYNTHETIC_SQLITE_PATH) &&
    LOOPBACK_HOSTS.has(String(process.env.HOSTNAME ?? '').toLowerCase());
}

/**
 * Preview storage is available only in an explicitly configured Vercel Preview
 * deployment. Production, local builds, and ordinary development stay closed.
 */
export function isFactoryPreviewStorageEnabled(env = process.env) {
  return env.VERCEL === '1' && env.VERCEL_ENV === 'preview' && env.EA_FACTORY_PREVIEW_STORAGE === '1';
}

export function factoryProjectWorkflowMode(env = process.env) {
  if (isFactorySyntheticDevelopmentEnabledFor(env)) return 'development';
  if (isFactoryPreviewStorageEnabled(env)) return 'preview';
  return null;
}

function isFactorySyntheticDevelopmentEnabledFor(env) {
  return env.NODE_ENV === 'development' && !env.VERCEL && env.EA_FACTORY_SYNTHETIC_MODE === '1' &&
    Boolean(env.EA_FACTORY_SYNTHETIC_SQLITE_PATH) && LOOPBACK_HOSTS.has(String(env.HOSTNAME ?? '').toLowerCase());
}

function factoryPreviewTenantMap(env) {
  if (!isFactoryPreviewStorageEnabled(env)) throw new Error('Factory Preview storage is not explicitly enabled.');
  let mapping;
  try { mapping = JSON.parse(env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON ?? ''); }
  catch { throw Object.assign(new Error('EA_FACTORY_PREVIEW_TENANT_MAP_JSON must be valid JSON.'), { status: 503 }); }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) || Object.getPrototypeOf(mapping) !== Object.prototype) {
    throw Object.assign(new Error('EA_FACTORY_PREVIEW_TENANT_MAP_JSON must be a JSON object.'), { status: 503 });
  }
  const mappedValues = [];
  for (const [organizationId, previewOrganizationId] of Object.entries(mapping)) {
    if (!PERSISTED_ORG_ID.test(organizationId) || typeof previewOrganizationId !== 'string' ||
        !/^org_preview_[a-z0-9][a-z0-9-]{1,60}$/.test(previewOrganizationId)) {
      throw Object.assign(new Error('Preview tenant map contains an invalid organization mapping.'), { status: 503 });
    }
    mappedValues.push(previewOrganizationId);
  }
  if (new Set(mappedValues).size !== mappedValues.length) {
    throw Object.assign(new Error('Preview tenant map must not map multiple organizations to one Preview tenant.'), { status: 503 });
  }
  return mapping;
}

export function listFactoryPreviewOrganizationMappings(env = process.env) {
  const mapping = factoryPreviewTenantMap(env);
  return Object.entries(mapping).map(([organizationId, previewOrganizationId]) => ({
    organizationId,
    previewOrganizationId,
  }));
}

/** Resolve an authenticated repository tenant to its separately provisioned Preview tenant. */
export function resolveFactoryPreviewOrganizationId(repositoryOrganizationId, env = process.env) {
  if (typeof repositoryOrganizationId !== 'string' || !PERSISTED_ORG_ID.test(repositoryOrganizationId)) {
    throw new FactoryMembershipError('Authenticated persisted organization ID is required for Preview mapping.', 403);
  }
  const mapping = factoryPreviewTenantMap(env);
  const result = mapping[repositoryOrganizationId];
  if (!result) throw Object.assign(new Error('Authenticated organization has no provisioned Preview tenant mapping.'), { status: 503 });
  return result;
}

export function resolveFactorySyntheticProjectId(candidate) {
  if (!isFactorySyntheticDevelopmentEnabled()) return null;
  const requested = typeof candidate === 'string' ? candidate : '';
  const configured = typeof process.env.EA_FACTORY_SYNTHETIC_PROJECT_ID === 'string'
    ? process.env.EA_FACTORY_SYNTHETIC_PROJECT_ID : '';
  const projectId = requested || configured;
  return SYNTHETIC_PROJECT_ID.test(projectId) ? projectId : null;
}

/** Project IDs are UI hints only; rendering is enabled solely in a permitted workflow mode. */
export function resolveFactoryWorkflowProjectId(candidate) {
  if (!factoryProjectWorkflowMode()) return null;
  const requested = typeof candidate === 'string' ? candidate : '';
  return SYNTHETIC_PROJECT_ID.test(requested) ? requested : null;
}

export class FactoryMembershipError extends Error {
  constructor(message = 'Active tenant membership required.', status = 403) {
    super(message);
    this.name = 'FactoryMembershipError';
    this.status = status;
  }
}

/** Resolve real persisted organization and active membership; no synthetic org fallback. */
export async function resolveFactoryMembership(input) {
  const email = typeof input.actor?.email === 'string' ? input.actor.email.trim().toLowerCase() : '';
  const organizationId = typeof input.organizationId === 'string' ? input.organizationId.trim() : '';
  if (!email || !PERSISTED_ORG_ID.test(organizationId)) {
    throw new FactoryMembershipError('Authenticated actor and persisted organization ID are required.', 403);
  }

  const organization = await input.getOrganization(organizationId);
  if (!organization || organization.id !== organizationId || organization.status !== 'Active') {
    throw new FactoryMembershipError('Active persisted organization required.', 403);
  }
  const membership = await input.findMembership(email, organizationId);
  if (!membership || membership.status !== 'active' ||
      membership.organizationId !== organizationId ||
      String(membership.userEmail ?? '').trim().toLowerCase() !== email) {
    throw new FactoryMembershipError('Active organization membership required.', 403);
  }
  const role = String(membership.role ?? 'guest').toLowerCase();
  if ((ROLE_RANK[role] ?? 0) < (ROLE_RANK[input.minimumRole ?? 'viewer'] ?? Infinity)) {
    throw new FactoryMembershipError('Organization membership role is insufficient.', 403);
  }
  return { actor: { email, role }, organization, membership, organizationId };
}

/** An unscoped platform admin must have exactly one active mapped tenant membership. */
export async function resolveFactoryAdminMembership(input, env = process.env) {
  if (!isFactoryPreviewStorageEnabled(env) || PERSISTED_ORG_ID.test(input.organizationId ?? '')) {
    return resolveFactoryMembership(input);
  }
  if (typeof input.actor?.email !== 'string' || !input.actor.email.includes('@')) {
    throw new FactoryMembershipError('A named admin account is required for Preview.');
  }

  const matches = [];
  for (const organizationId of Object.keys(factoryPreviewTenantMap(env))) {
    try {
      matches.push(await resolveFactoryMembership({ ...input, organizationId }));
    } catch (error) {
      if (!(error instanceof FactoryMembershipError)) throw error;
    }
  }
  if (matches.length !== 1) {
    throw new FactoryMembershipError('This admin needs exactly one active, mapped Factory Preview membership.');
  }
  return matches[0];
}

/** Strict CSRF origin check that accounts for the trusted host headers Next uses. */
export function isFactorySyntheticSameOrigin(request) {
  const origin = request?.headers?.get?.('origin');
  if (!origin) return false;
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = forwardedHost || request.headers.get('host');
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const protocol = forwardedProto || request.nextUrl?.protocol?.replace(/:$/, '');
  if (!host || !protocol || host.includes(',') || protocol.includes(',')) return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === `${protocol}://${host}` && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
