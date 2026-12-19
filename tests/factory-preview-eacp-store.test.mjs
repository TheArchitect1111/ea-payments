import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFactoryPreviewSupabaseStore,
  FACTORY_PREVIEW_RUNTIME_ROLE,
} from '../lib/factory-preview-supabase-store.mjs';
import {
  EACPPersistenceConfigurationError,
  EACPPreviewContextRequiredError,
  eacpStoreContextForAdmin,
  readEACPStore,
} from '../lib/eacp-store.ts';

const secret = Buffer.alloc(32, 0x37).toString('base64url');
const contextA = { organizationId: 'org_preview_tenant-a', actor: { email: 'a@example.invalid' } };
const contextB = { organizationId: 'org_preview_tenant-b', actor: { email: 'a@example.invalid' } };

function fakePool({ membership = { role: 'admin', status: 'active' } } = {}) {
  const rows = new Map();
  const calls = [];
  return {
    rows,
    calls,
    async connect() {
      return {
        async query(sql, values = []) {
          const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
          calls.push({ sql: normalized, values });
          if (['begin', 'commit', 'rollback'].includes(normalized) || normalized.startsWith('set local role')) return { rows: [] };
          if (normalized.includes('session_user as login_role')) return { rows: [{
            login_role: FACTORY_PREVIEW_RUNTIME_ROLE,
            is_superuser: false,
            bypasses_rls: false,
            has_ayf_private_schema_access: false,
            has_ayf_private_table_access: false,
          }] };
          if (normalized.startsWith("select set_config('ea_factory_preview.organization_id'")) return { rows: [] };
          if (normalized.startsWith('select role, status from ea_factory_preview.memberships')) {
            return { rows: membership ? [membership] : [] };
          }
          if (normalized.startsWith('select organization_id, version, updated_at, state_json from ea_factory_preview.eacp_store')) {
            const row = rows.get(values[0]);
            return { rows: row ? [row] : [] };
          }
          if (normalized.startsWith('insert into ea_factory_preview.eacp_store')) {
            const [organizationId, version, updatedAt, stateJson] = values;
            if (rows.has(organizationId)) return { rows: [] };
            const row = { organization_id: organizationId, version, updated_at: updatedAt, state_json: JSON.parse(stateJson) };
            rows.set(organizationId, row);
            return { rows: [row] };
          }
          if (normalized.startsWith('update ea_factory_preview.eacp_store')) {
            const [version, updatedAt, stateJson, organizationId, expectedVersion] = values;
            const current = rows.get(organizationId);
            if (!current || current.version !== expectedVersion) return { rows: [] };
            const row = { organization_id: organizationId, version, updated_at: updatedAt, state_json: JSON.parse(stateJson) };
            rows.set(organizationId, row);
            return { rows: [row] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
}

function makeStore(pool) {
  return createFactoryPreviewSupabaseStore({ pool, contextSecret: secret });
}

function state(version, launchIds) {
  return {
    version,
    updatedAt: `2026-12-02T10:00:0${version}.000Z`,
    launches: launchIds.map(id => ({ id })),
    approvals: [],
    codexHandoffs: [],
    auditEvents: [],
  };
}

test('EACP state reads and writes remain isolated by authenticated organization', async () => {
  const pool = fakePool();
  const store = makeStore(pool);
  await store.writeEACPStore(state(1, ['launch-a']), 0, contextA);
  await store.writeEACPStore(state(1, ['launch-b']), 0, contextB);

  assert.deepEqual((await store.readEACPStore(contextA)).launches, [{ id: 'launch-a' }]);
  assert.deepEqual((await store.readEACPStore(contextB)).launches, [{ id: 'launch-b' }]);
  assert.deepEqual([...pool.rows.keys()].sort(), [contextA.organizationId, contextB.organizationId].sort());
  assert.ok(pool.calls.every(({ sql }) => !sql.includes('public.') && !sql.includes('airtable')));
});

test('EACP reads require active membership and writes require staff-level role', async () => {
  const viewerStore = makeStore(fakePool({ membership: { role: 'viewer', status: 'active' } }));
  assert.equal(await viewerStore.readEACPStore(contextA), null);
  await assert.rejects(viewerStore.writeEACPStore(state(1, []), 0, contextA), error => error.status === 403);

  const inactiveStore = makeStore(fakePool({ membership: { role: 'admin', status: 'inactive' } }));
  await assert.rejects(inactiveStore.readEACPStore(contextA), error => error.status === 403);
});

test('EACP writes use atomic expected-version checks and report conflicts', async () => {
  const store = makeStore(fakePool());
  await store.writeEACPStore(state(1, ['launch-a']), 0, contextA);
  await assert.rejects(
    store.writeEACPStore(state(1, ['stale-write']), 0, contextA),
    error => error.status === 409 && /conflict/i.test(error.message),
  );
  await assert.rejects(store.writeEACPStore(state(2, []), undefined, contextA), /expected version/);
});

test('enabled Vercel Preview persistence fails closed without authenticated context or private-store configuration', async () => {
  const keys = ['VERCEL', 'VERCEL_ENV', 'EA_FACTORY_PREVIEW_STORAGE', 'EA_FACTORY_PREVIEW_CONTEXT_SECRET',
    'EA_FACTORY_PREVIEW_DATABASE_URL', 'EA_FACTORY_PREVIEW_DATABASE_CA_PEM'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  try {
    process.env.VERCEL = '1';
    process.env.VERCEL_ENV = 'preview';
    process.env.EA_FACTORY_PREVIEW_STORAGE = '1';
    delete process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET;
    delete process.env.EA_FACTORY_PREVIEW_DATABASE_URL;
    delete process.env.EA_FACTORY_PREVIEW_DATABASE_CA_PEM;

    await assert.rejects(readEACPStore(), EACPPreviewContextRequiredError);
    await assert.rejects(readEACPStore(contextA), /EA_FACTORY_PREVIEW_CONTEXT_SECRET/);
    process.env.EA_FACTORY_PREVIEW_STORAGE = '0';
    await assert.rejects(readEACPStore(contextA), EACPPersistenceConfigurationError);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('admin persistence context maps the authenticated persisted tenant and normalized actor', () => {
  const keys = ['VERCEL', 'VERCEL_ENV', 'EA_FACTORY_PREVIEW_STORAGE', 'EA_FACTORY_PREVIEW_TENANT_MAP_JSON'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  try {
    process.env.VERCEL = '1';
    process.env.VERCEL_ENV = 'preview';
    process.env.EA_FACTORY_PREVIEW_STORAGE = '1';
    process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON = JSON.stringify({
      recPreviewTenantA: 'org_preview_tenant-a',
    });

    assert.deepEqual(eacpStoreContextForAdmin({ email: ' ADMIN@example.invalid ', orgId: 'recPreviewTenantA' }), {
      organizationId: 'org_preview_tenant-a',
      actor: { email: 'admin@example.invalid' },
    });
    assert.throws(() => eacpStoreContextForAdmin({ email: 'admin@example.invalid' }), EACPPreviewContextRequiredError);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
