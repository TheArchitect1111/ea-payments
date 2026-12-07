import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHASSIS_STANDARD_MODULE_IDS,
  MODULE_IDS,
  MODULE_REGISTRY,
  getModuleDefinition,
} from '../lib/modules/registry.ts';
import { createSyntheticProjectStore } from '../lib/factory-synthetic-project-store.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const validRoles = new Set(['guest', 'viewer', 'staff', 'manager', 'admin', 'owner']);

assert.equal(MODULE_IDS.length, 23, 'Canonical brick inventory must contain exactly 23 modules');
assert.equal(new Set(MODULE_IDS).size, 23, 'Canonical brick ids must be unique');
assert.equal(MODULE_REGISTRY.length, 23, 'Every canonical brick must have a registry definition');

const brickResults = [];
for (const moduleId of MODULE_IDS) {
  const definition = getModuleDefinition(moduleId);
  assert.ok(definition, `Brick ${moduleId} is missing a registry definition`);
  assert.equal(definition.id, moduleId, `Brick ${moduleId} registry identity mismatch`);
  assert.ok(definition.name?.trim(), `Brick ${moduleId} is missing a display name`);
  assert.ok(definition.title?.trim(), `Brick ${moduleId} is missing a title`);
  assert.ok(definition.description?.trim(), `Brick ${moduleId} is missing a description`);
  assert.ok(validRoles.has(definition.requiredRole), `Brick ${moduleId} has an invalid access role`);
  assert.equal(typeof definition.pathSegment, 'string', `Brick ${moduleId} has no route segment`);
  assert.ok(
    CHASSIS_STANDARD_MODULE_IDS.includes(moduleId) || definition.navGroup,
    `Brick ${moduleId} is not reachable from chassis navigation`,
  );
  brickResults.push({ moduleId, name: definition.name, navGroup: definition.navGroup, role: definition.requiredRole });
}

const previous = Object.fromEntries(
  ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH']
    .map((key) => [key, process.env[key]]),
);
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

const alpha = {
  actor: { email: 'alpha-owner@example.invalid', name: 'Alpha Owner', role: 'admin' },
  organizationId: 'recCertAlpha',
  membership: { userEmail: 'alpha-owner@example.invalid', organizationId: 'recCertAlpha', role: 'admin', status: 'active' },
  portalSlug: 'cert-alpha',
};
const bravo = {
  actor: { email: 'bravo-owner@example.invalid', name: 'Bravo Owner', role: 'admin' },
  organizationId: 'recCertBravo',
  membership: { userEmail: 'bravo-owner@example.invalid', organizationId: 'recCertBravo', role: 'admin', status: 'active' },
  portalSlug: 'cert-bravo',
};

let store = createSyntheticProjectStore({ databasePath });
try {
  const projects = [];
  for (const [id, owner] of [['proj-syn-cert-alpha', alpha], ['proj-syn-cert-bravo', bravo]]) {
    const created = store.createProject({
      projectId: id,
      organizationId: owner.organizationId,
      portalSlug: owner.portalSlug,
      actor: owner.actor,
      membership: owner.membership,
      state: { referenceAsset: `synthetic://${id}/reference.png` },
    });
    assert.equal(created.status, 'ACTIVE');
    assert.equal(created.state.synthetic, true);
    assert.equal(created.state.organizationId, owner.organizationId);

    for (const moduleId of CHASSIS_STANDARD_MODULE_IDS) {
      const updated = store.updateModuleState(id, moduleId, { checkpoint: `${moduleId}-ready` }, owner);
      assert.equal(updated.state.modules[moduleId].checkpoint, `${moduleId}-ready`);
    }

    const paused = store.transition(id, 'pause', owner);
    assert.equal(paused.status, 'PAUSED');
    assert.throws(
      () => store.updateModuleState(id, CHASSIS_STANDARD_MODULE_IDS[0], { checkpoint: 'blocked' }, owner),
      /Paused synthetic projects/,
    );
    const resumed = store.transition(id, 'resume', owner);
    assert.equal(resumed.status, 'ACTIVE');
    const delivered = store.updateModuleState(id, 'update-hub', { maintenance: 'delivered' }, owner);
    assert.equal(delivered.state.modules['update-hub'].maintenance, 'delivered');
    projects.push({ projectId: id, organizationId: owner.organizationId, revision: delivered.revision });
  }

  assert.equal(store.getProject('proj-syn-cert-alpha', bravo), null, 'cross-tenant read must fail closed');
  assert.equal(store.updateModuleState('proj-syn-cert-bravo', 'dashboard', { leak: true }, alpha), null);
  assert.equal(store.transition('proj-syn-cert-bravo', 'pause', alpha), null);

  const alphaAudit = store.listAudit('proj-syn-cert-alpha', alpha).map((event) => event.action);
  assert.deepEqual(alphaAudit, [
    'created',
    'module-updated',
    'module-updated',
    'module-updated',
    'paused',
    'resumed',
    'module-updated',
  ]);
  store.close();

  store = createSyntheticProjectStore({ databasePath });
  for (const [id, owner] of [['proj-syn-cert-alpha', alpha], ['proj-syn-cert-bravo', bravo]]) {
    const recovered = store.getProject(id, owner);
    assert.ok(recovered, `${id} must survive a process restart`);
    assert.equal(recovered.status, 'ACTIVE');
    assert.equal(recovered.state.modules['update-hub'].maintenance, 'delivered');
  }
  store.close();

  console.log(JSON.stringify({
    status: 'PASS',
    scope: 'deterministic-local-synthetic',
    bricks: { canonical: MODULE_IDS.length, certified: brickResults.length, results: brickResults },
    syntheticProjects: {
      count: projects.length,
      lifecycle: ['created', 'configured', 'approval-gated (pause/resume)', 'delivered', 'maintained', 'restart-recovered'],
      projects,
      crossTenant: 'read/write denied',
    },
  }, null, 2));
} finally {
  try { store.close(); } catch {}
  rmSync(directory, { recursive: true, force: true });
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
