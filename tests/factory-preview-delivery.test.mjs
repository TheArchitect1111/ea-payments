import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSyntheticProjectStore } from '../lib/factory-synthetic-project-store.mjs';
import { resolveFactoryAdminMembership } from '../lib/factory-synthetic-project-access.mjs';
import { evaluateSyntheticPreviewDelivery } from '../lib/factory-preview-delivery.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envKeys = ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH'];
const prior = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const buildDirectory = path.join(root, '.next');
mkdirSync(buildDirectory, { recursive: true });
const directory = mkdtempSync(path.join(buildDirectory, 'ea-factory-synthetic-'));
const databasePath = path.join(directory, 'projects.sqlite');
Object.assign(process.env, {
  NODE_ENV: 'development',
  HOSTNAME: '127.0.0.1',
  VERCEL: '',
  EA_FACTORY_SYNTHETIC_MODE: '1',
  EA_FACTORY_SYNTHETIC_SQLITE_PATH: databasePath,
});

const owner = {
  actor: { email: 'delivery-owner@example.invalid', name: 'Delivery Owner', role: 'admin' },
  organizationId: 'recDeliveryAlpha',
  membership: { userEmail: 'delivery-owner@example.invalid', organizationId: 'recDeliveryAlpha', role: 'admin', status: 'active' },
};

test('delivery automation validates durable lifecycle and maintenance checkpoints', () => {
  const store = createSyntheticProjectStore({ databasePath });
  try {
    const t0 = '2026-12-01T12:00:00.000Z';
    store.createProject({
      projectId: 'proj-syn-delivery-alpha',
      organizationId: owner.organizationId,
      portalSlug: 'delivery-alpha',
      actor: owner.actor,
      membership: owner.membership,
      state: { referenceAsset: 'synthetic://delivery-alpha/reference.png' },
      at: t0,
    });
    for (const [index, moduleId] of ['dashboard', 'amplifi', 'update-hub'].entries()) {
      const at = new Date(Date.parse(t0) + (index + 1) * 60_000).toISOString();
      store.updateModuleState('proj-syn-delivery-alpha', moduleId, { lastCheckpoint: at }, owner, at);
    }
    store.transition('proj-syn-delivery-alpha', 'pause', owner, '2026-12-01T12:04:00.000Z');
    store.transition('proj-syn-delivery-alpha', 'resume', owner, '2026-12-01T12:05:00.000Z');
    store.updateModuleState('proj-syn-delivery-alpha', 'update-hub', {
      lastCheckpoint: '2026-12-01T12:06:00.000Z',
      maintenance: 'verified',
    }, owner, '2026-12-01T12:06:00.000Z');

    const project = store.getProject('proj-syn-delivery-alpha', owner);
    const audit = store.listAudit('proj-syn-delivery-alpha', owner);
    const result = evaluateSyntheticPreviewDelivery(project, audit);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.checks, { durableLifecycle: true, moduleCheckpoints: true });
  } finally {
    store.close();
  }
});

test('delivery automation fails closed without approval lifecycle evidence', () => {
  const project = {
    projectId: 'proj-syn-delivery-missing',
    organizationId: owner.organizationId,
    status: 'ACTIVE',
    revision: 2,
    createdAt: '2026-12-01T12:00:00.000Z',
    state: { modules: { dashboard: { lastCheckpoint: '2026-12-01T12:01:00.000Z' } } },
  };
  const audit = [
    { projectId: project.projectId, organizationId: project.organizationId, revision: 1, action: 'created' },
    { projectId: project.projectId, organizationId: project.organizationId, revision: 2, action: 'module-updated' },
  ];
  const result = evaluateSyntheticPreviewDelivery(project, audit);
  assert.equal(result.ok, false);
  assert.equal(result.checks.durableLifecycle, false);
  assert.equal(result.checks.moduleCheckpoints, false);
});

test('preview admin approval resolves exactly one mapped tenant', async () => {
  const previewEnv = {
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    EA_FACTORY_PREVIEW_STORAGE: '1',
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({ recDeliveryAlpha: 'org_preview_delivery-alpha' }),
  };
  const input = {
    actor: { email: 'admin@example.invalid' },
    organizationId: undefined,
    minimumRole: 'admin',
    getOrganization: async (id) => ({ id, status: 'Active', portalSlug: 'preview' }),
    findMembership: async (email, id) => ({ userEmail: email, organizationId: id, role: 'admin', status: 'active' }),
  };
  const scope = await resolveFactoryAdminMembership(input, previewEnv);
  assert.equal(scope.organizationId, 'recDeliveryAlpha');
  assert.equal(scope.actor.role, 'admin');

  const ambiguous = {
    ...previewEnv,
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({
      recDeliveryAlpha: 'org_preview_delivery-alpha',
      recDeliveryBravo: 'org_preview_delivery-bravo',
    }),
  };
  await assert.rejects(resolveFactoryAdminMembership(input, ambiguous), /exactly one active, mapped/);
});

test('explicit persisted tenant bypasses unscoped admin ambiguity', async () => {
  const previewEnv = {
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    EA_FACTORY_PREVIEW_STORAGE: '1',
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({
      recDeliveryAlpha: 'org_preview_delivery-alpha',
      recDeliveryBravo: 'org_preview_delivery-bravo',
    }),
  };
  const scope = await resolveFactoryAdminMembership({
    actor: { email: 'admin@example.invalid' },
    organizationId: 'recDeliveryBravo',
    minimumRole: 'admin',
    getOrganization: async (id) => ({ id, status: 'Active', portalSlug: 'preview' }),
    findMembership: async (email, id) => ({ userEmail: email, organizationId: id, role: 'admin', status: 'active' }),
  }, previewEnv);
  assert.equal(scope.organizationId, 'recDeliveryBravo');
});

test.after(() => {
  rmSync(directory, { recursive: true, force: true });
  for (const [key, value] of Object.entries(prior)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
