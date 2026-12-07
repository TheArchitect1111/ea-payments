import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST as previewSessionPost } from '../app/api/factory-preview/session/route';
import { resolveFactoryProjectAdminScope } from '../lib/factory-project-admin-scope';
import {
  listFactoryPreviewAdminTenants,
  resolveFactoryPreviewMasterAdmin,
} from '../lib/factory-preview-master-admin';
import type { Membership } from '../lib/memberships';
import type { Organization } from '../lib/organizations';

const alphaId = 'recPreviewAlpha';
const betaId = 'recPreviewBeta';
const internalId = 'recEAInternal';
const email = 'admin@example.test';
const previewEnv = {
  NODE_ENV: 'test' as const,
  VERCEL: '1',
  VERCEL_ENV: 'preview',
  EA_FACTORY_PREVIEW_STORAGE: '1',
  EA_INTERNAL_ORG_ID: internalId,
  EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({
    [alphaId]: 'org_preview_alpha',
    [betaId]: 'org_preview_beta',
  }),
};

function organization(id: string): Organization {
  return {
    id,
    name: id,
    slug: id,
    status: 'Active',
    portalSlug: id,
  };
}

function membership(organizationId: string, role: Membership['role'] = 'admin'): Membership {
  return {
    id: `membership-${organizationId}`,
    userEmail: email,
    organizationId,
    role,
    status: 'active',
  };
}

function installPreviewEnvironment(t: { after(callback: () => void): void }) {
  const keys = Object.keys(previewEnv);
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, previewEnv);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test('Preview admin uses Master Portal identity and a unique active tenant membership', async (t) => {
  installPreviewEnvironment(t);

  await t.test('redirects admin mode to the passwordless Master Portal', async () => {
    const pageModule = await import('../app/factory-preview/sign-in/page');
    const page =
      typeof pageModule.default === 'function'
        ? pageModule.default
        : Reflect.get(pageModule.default, 'default');
    assert.equal(typeof page, 'function');
    await assert.rejects(
      () => Reflect.apply(page, undefined, [{ searchParams: Promise.resolve({ mode: 'admin' }) }]),
      (error: unknown) => {
        if (!(error instanceof Error) || !('digest' in error) || typeof error.digest !== 'string') {
          return false;
        }
        return error.digest.includes('/admin/login?next=%2Fadmin%2Fea-factory%2Flaunches');
      },
    );
  });

  await t.test('does not issue Preview admin credentials through the legacy endpoint', async () => {
    const request = new NextRequest('https://preview.example/api/factory-preview/session', {
      method: 'POST',
      headers: { origin: 'https://preview.example', 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'start',
        realm: 'admin',
        email,
        password: 'not-used',
      }),
    });
    const response = await previewSessionPost(request);
    assert.equal(response.status, 403);
  });

  await t.test('a legacy Preview cookie cannot authorize admin operations', async () => {
    const request = new NextRequest('https://preview.example/api/admin/factory/synthetic-projects', {
      headers: { cookie: '__Host-ea_factory_preview_session=legacy-token' },
    });
    const result = await resolveFactoryProjectAdminScope(request);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 401);
  });

  await t.test('maps the Master Portal internal org to its sole mapped membership', async () => {
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Admin', role: 'admin', orgId: internalId },
      {
        env: process.env,
        getOrganization: async (id) => organization(id),
        findMembership: async (_email, id) => id === alphaId ? membership(alphaId) : null,
      },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.scope.organizationId, alphaId);
      assert.equal(result.scope.previewOrganizationId, 'org_preview_alpha');
    }
  });

  await t.test('denies insufficient platform role before tenant lookup', async () => {
    let membershipLookups = 0;
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Staff', role: 'staff', orgId: internalId },
      {
        env: process.env,
        getOrganization: async (id) => organization(id),
        findMembership: async () => {
          membershipLookups += 1;
          return membership(alphaId);
        },
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 403);
    assert.equal(membershipLookups, 0);
  });

  await t.test('denies membership in another explicitly scoped tenant', async () => {
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Admin', role: 'admin', orgId: alphaId },
      {
        env: process.env,
        getOrganization: async (id) => organization(id),
        findMembership: async (_email, id) => id === betaId ? membership(betaId) : null,
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 403);
  });

  await t.test('fails closed when the Master Portal admin has multiple mapped memberships', async () => {
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Admin', role: 'owner', orgId: internalId },
      {
        env: process.env,
        getOrganization: async (id) => organization(id),
        findMembership: async (_email, id) => membership(id),
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 403);
  });

  await t.test('lists eligible memberships and requires explicit tenant selection', async () => {
    const user = { email, name: 'Preview Admin', role: 'owner', orgId: internalId };
    const tenants = await listFactoryPreviewAdminTenants(user, {
      env: process.env,
      getOrganization: async (id) => organization(id),
      findMembership: async (_email, id) => id === alphaId || id === betaId ? membership(id) : null,
    });
    assert.equal(tenants.ok, true);
    if (tenants.ok) {
      assert.deepEqual(tenants.tenants.map((tenant) => tenant.organizationId), [alphaId, betaId]);
    }

    const alpha = await resolveFactoryPreviewMasterAdmin(user, {
      env: process.env,
      selectedOrganizationId: alphaId,
      getOrganization: async (id) => organization(id),
      findMembership: async (_email, id) => id === alphaId ? membership(alphaId) : null,
    });
    assert.equal(alpha.ok, true);
    if (alpha.ok) assert.equal(alpha.scope.organizationId, alphaId);

    const beta = await resolveFactoryPreviewMasterAdmin(user, {
      env: process.env,
      selectedOrganizationId: betaId,
      getOrganization: async (id) => organization(id),
      findMembership: async (_email, id) => id === betaId ? membership(betaId) : null,
    });
    assert.equal(beta.ok, true);
    if (beta.ok) assert.equal(beta.scope.organizationId, betaId);
  });

  await t.test('rejects selecting an unmapped tenant before membership lookup', async () => {
    let membershipLookups = 0;
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Admin', role: 'admin', orgId: internalId },
      {
        env: process.env,
        selectedOrganizationId: 'recOtherTenant',
        getOrganization: async (id) => organization(id),
        findMembership: async () => {
          membershipLookups += 1;
          return membership(alphaId);
        },
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 403);
    assert.equal(membershipLookups, 0);
  });

  await t.test('does not allow tenant selection to override an explicitly scoped identity', async () => {
    let membershipLookups = 0;
    const result = await resolveFactoryPreviewMasterAdmin(
      { email, name: 'Preview Admin', role: 'admin', orgId: alphaId },
      {
        env: process.env,
        selectedOrganizationId: betaId,
        getOrganization: async (id) => organization(id),
        findMembership: async () => {
          membershipLookups += 1;
          return membership(betaId);
        },
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 403);
    assert.equal(membershipLookups, 0);
  });
});

test('certification branch uses Sandbox authority only for fixed mapped fixture tenants', async () => {
  const id = 'recEaFactoryPreviewAlpha';
  const sandboxId = 'org_preview_ea-factory-alpha';
  const env = {
    ...previewEnv,
    VERCEL_GIT_COMMIT_REF: 'ea/factory-preview-cert-20261202',
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ [id]: sandboxId }),
  };
  const user = { email, name: 'Preview Admin', role: 'admin', orgId: internalId };
  let sandboxReads = 0;
  const dependencies = {
    env,
    selectedOrganizationId: id,
    getOrganization: async () => { throw new Error('Fixture must never access Airtable'); },
    findMembership: async () => { throw new Error('Fixture must never access Airtable'); },
    readPreviewAdminMembership: async (organizationId: string, actorEmail: string) => {
      sandboxReads += 1;
      assert.equal(organizationId, sandboxId);
      assert.equal(actorEmail, email);
      return { role: 'admin', status: 'active' };
    },
  };

  const selected = await resolveFactoryPreviewMasterAdmin(user, dependencies);
  assert.equal(selected.ok, true);
  if (selected.ok) assert.equal(selected.scope.portalSlug, 'ea-factory-preview-alpha');

  const listed = await listFactoryPreviewAdminTenants(user, dependencies);
  assert.equal(listed.ok, true);
  if (listed.ok) assert.deepEqual(listed.tenants.map((tenant) => tenant.organizationId), [id]);

  const noMember = await resolveFactoryPreviewMasterAdmin(user, {
    ...dependencies,
    readPreviewAdminMembership: async () => ({ role: 'staff', status: 'active' }),
  });
  assert.equal(noMember.ok, false);
  if (!noMember.ok) assert.equal(noMember.status, 403);

  const mismapped = await resolveFactoryPreviewMasterAdmin(user, {
    ...dependencies,
    env: { ...env, EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ [id]: 'org_preview_ea-factory-beta' }) },
  });
  assert.equal(mismapped.ok, false);
  assert.equal(sandboxReads, 2);

  const production = await listFactoryPreviewAdminTenants(user, {
    ...dependencies,
    env: { ...env, VERCEL_ENV: 'production' },
  });
  assert.equal(production.ok, false);
  if (!production.ok) assert.equal(production.status, 404);
  assert.equal(sandboxReads, 2);
});

test('Principal certification tenant lookup requires exact Preview branch and assembly flag', async () => {
  const id='recEaFactoryPreviewAlpha', sandboxId='org_preview_ea-factory-alpha';
  const user={email,name:'Preview Admin',role:'admin',orgId:internalId};
  const env={...previewEnv,VERCEL_GIT_COMMIT_REF:'ea/principal-execution-20261207',EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED:'1',EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify({[id]:sandboxId})};
  let sandboxReads=0;
  const dependencies={env,selectedOrganizationId:id,getOrganization:async()=>null,findMembership:async()=>null,
    readPreviewAdminMembership:async(organizationId:string,actorEmail:string)=>{sandboxReads++;assert.equal(organizationId,sandboxId);assert.equal(actorEmail,email);return {role:'admin',status:'active'};}};
  const allowed=await resolveFactoryPreviewMasterAdmin(user,dependencies);
  assert.equal(allowed.ok,true);
  assert.equal(sandboxReads,1);
  for(const patch of [{EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED:'0'},{VERCEL_GIT_COMMIT_REF:'unrelated'},{VERCEL_ENV:'production'}]){
    const denied=await resolveFactoryPreviewMasterAdmin(user,{...dependencies,env:{...env,...patch}});
    assert.equal(denied.ok,false);
  }
  assert.equal(sandboxReads,1);
  const denied=await resolveFactoryPreviewMasterAdmin(user,{...dependencies,readPreviewAdminMembership:async()=>({role:'viewer',status:'active'})});
  assert.equal(denied.ok,false);
});
