import test from 'node:test';
import assert from 'node:assert/strict';
import {
  factoryProjectWorkflowMode,
  resolveFactoryWorkflowProjectId,
  resolveFactoryPreviewOrganizationId,
} from '../lib/factory-synthetic-project-access.mjs';

const previewEnv = {
  NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'preview', EA_FACTORY_PREVIEW_STORAGE: '1',
  EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ recFactoryAlpha: 'org_preview_alpha' }),
};

test('workflow mode selects local SQLite only for explicit loopback synthetic development', () => {
  assert.equal(factoryProjectWorkflowMode({ NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: 'x' }), 'development');
  assert.equal(factoryProjectWorkflowMode({ ...previewEnv, VERCEL_ENV: 'production' }), null);
  assert.equal(factoryProjectWorkflowMode({ NODE_ENV: 'development', HOSTNAME: '0.0.0.0', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: 'x' }), null);
});

test('Preview storage requires exact Vercel Preview enablement', () => {
  assert.equal(factoryProjectWorkflowMode(previewEnv), 'preview');
  assert.equal(factoryProjectWorkflowMode({ ...previewEnv, VERCEL: '' }), null);
  assert.equal(factoryProjectWorkflowMode({ ...previewEnv, EA_FACTORY_PREVIEW_STORAGE: '0' }), null);
});

test('portal project UI hint is accepted only in an enabled workflow mode and with a synthetic ID', () => {
  const keys = ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'VERCEL_ENV', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH', 'EA_FACTORY_PREVIEW_STORAGE'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: '.next/synthetic.sqlite' });
    delete process.env.EA_FACTORY_PREVIEW_STORAGE;
    assert.equal(resolveFactoryWorkflowProjectId('proj-syn-harbor-light'), 'proj-syn-harbor-light');
    assert.equal(resolveFactoryWorkflowProjectId('not-a-synthetic-project'), null);
    process.env.VERCEL = '1';
    process.env.VERCEL_ENV = 'production';
    assert.equal(resolveFactoryWorkflowProjectId('proj-syn-harbor-light'), null);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});

test('Preview tenant mapping is explicit, validated, and one-to-one', () => {
  assert.equal(resolveFactoryPreviewOrganizationId('recFactoryAlpha', previewEnv), 'org_preview_alpha');
  assert.throws(() => resolveFactoryPreviewOrganizationId('recUnknown', previewEnv), error => error.status === 503);
  assert.throws(() => resolveFactoryPreviewOrganizationId('org_preview_alpha', previewEnv), error => error.status === 403);
  assert.throws(() => resolveFactoryPreviewOrganizationId('recFactoryAlpha', { ...previewEnv, EA_FACTORY_PREVIEW_TENANT_MAP_JSON: '{' }), error => error.status === 503);
  assert.throws(() => resolveFactoryPreviewOrganizationId('recFactoryAlpha', {
    ...previewEnv,
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ recFactoryAlpha: 'org_preview_shared', recFactoryBravo: 'org_preview_shared' }),
  }), error => error.status === 503);
  assert.throws(() => resolveFactoryPreviewOrganizationId('recFactoryAlpha', {
    ...previewEnv,
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ recFactoryAlpha: 'recFactoryBravo' }),
  }), error => error.status === 503);
});

test('Preview profile fails closed on absent signing/database configuration without SQLite fallback', async () => {
  const keys = ['NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'EA_FACTORY_PREVIEW_STORAGE', 'EA_FACTORY_PREVIEW_TENANT_MAP_JSON', 'EA_FACTORY_PREVIEW_CONTEXT_SECRET', 'EA_FACTORY_PREVIEW_DATABASE_URL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, {
      NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'preview', EA_FACTORY_PREVIEW_STORAGE: '1',
      EA_FACTORY_PREVIEW_TENANT_MAP_JSON: previewEnv.EA_FACTORY_PREVIEW_TENANT_MAP_JSON,
      EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: '.next/should-not-fallback.sqlite',
    });
    delete process.env.EA_FACTORY_PREVIEW_CONTEXT_SECRET;
    delete process.env.EA_FACTORY_PREVIEW_DATABASE_URL;
    const { createFactoryProjectWorkflowProfile } = await import('../src/chassis/factoryProjectProfile.ts');
    await assert.rejects(createFactoryProjectWorkflowProfile(), /EA_FACTORY_PREVIEW_CONTEXT_SECRET/);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});
