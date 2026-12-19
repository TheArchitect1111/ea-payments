import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  assertActiveSyntheticMembership,
  createSyntheticProjectStore,
  SyntheticProjectAccessError,
} from '../lib/factory-synthetic-project-store.mjs';
import { resolveFactoryMembership, FactoryMembershipError, isFactorySyntheticSameOrigin, isFactorySyntheticDevelopmentEnabled } from '../lib/factory-synthetic-project-access.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const userA = { email: 'staff-a@example.invalid', name: 'Synthetic Staff A', role: 'admin' };
const userB = { email: 'staff-b@example.invalid', name: 'Synthetic Staff B', role: 'admin' };
const memberA = { userEmail: userA.email, organizationId: 'recSyntheticAlpha', role: 'admin', status: 'active' };
const memberB = { userEmail: userB.email, organizationId: 'recSyntheticBravo', role: 'admin', status: 'active' };
const userContextA = { actor: userA, organizationId: memberA.organizationId, membership: memberA };
const userContextB = { actor: userB, organizationId: memberB.organizationId, membership: memberB };

function fixture() {
  const buildDirectory = path.join(root, '.next');
  mkdirSync(buildDirectory, { recursive: true });
  const directory = mkdtempSync(path.join(buildDirectory, 'ea-factory-synthetic-test-'));
  const databasePath = path.join(directory, 'projects.sqlite');
  const envKeys = ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH'];
  const priorEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: databasePath });
  return { directory, databasePath, cleanup: () => {
    rmSync(directory, { recursive: true, force: true });
    for (const key of envKeys) {
      if (priorEnv[key] === undefined) delete process.env[key];
      else process.env[key] = priorEnv[key];
    }
  } };
}

test('authenticated actor requires an active matching persisted organization membership', () => {
  assert.throws(() => assertActiveSyntheticMembership(null, memberA, memberA.organizationId), SyntheticProjectAccessError);
  assert.throws(() => assertActiveSyntheticMembership(userA, null, memberA.organizationId), /Active organization membership/);
  assert.throws(() => assertActiveSyntheticMembership(userA, { ...memberA, status: 'suspended' }, memberA.organizationId), /Active organization membership/);
  assert.throws(() => assertActiveSyntheticMembership(userA, memberB, memberA.organizationId), /Active organization membership/);
  assert.throws(() => assertActiveSyntheticMembership(userA, memberA, 'org_synthetic-alpha'), /Persisted organization/);
  assert.deepEqual(assertActiveSyntheticMembership(userA, memberA, memberA.organizationId), {
    email: userA.email, role: 'admin', organizationId: memberA.organizationId,
  });
});

test('membership resolution requires active persisted organization, active membership, and sufficient role', async () => {
  const base = {
    actor: userA, organizationId: memberA.organizationId,
    getOrganization: async id => ({ id, status: 'Active', portalSlug: 'synthetic-alpha' }),
    findMembership: async () => memberA,
  };
  assert.equal((await resolveFactoryMembership({ ...base, minimumRole: 'admin' })).membership.status, 'active');
  await assert.rejects(resolveFactoryMembership({ ...base, getOrganization: async id => ({ id, status: 'Suspended' }) }), FactoryMembershipError);
  await assert.rejects(resolveFactoryMembership({ ...base, findMembership: async () => ({ ...memberA, status: 'invited' }) }), /Active organization membership/);
  await assert.rejects(resolveFactoryMembership({ ...base, findMembership: async () => memberB }), /Active organization membership/);
  await assert.rejects(resolveFactoryMembership({ ...base, minimumRole: 'admin', findMembership: async () => ({ ...memberA, role: 'viewer' }) }), /role is insufficient/);
});

test('synthetic mutation origin check uses exact trusted forwarded host and protocol', () => {
  const request = ({ origin, host = 'localhost:3000', forwardedHost, forwardedProto = 'https', nextProtocol = 'http:' }) => ({
    headers: new Headers({ ...(origin ? { origin } : {}), host, ...(forwardedHost ? { 'x-forwarded-host': forwardedHost } : {}), 'x-forwarded-proto': forwardedProto }),
    nextUrl: { protocol: nextProtocol },
  });
  assert.equal(isFactorySyntheticSameOrigin(request({ origin: 'http://127.0.0.1:5050', host: '127.0.0.1:5050', forwardedHost: '127.0.0.1:5050', forwardedProto: 'http' })), true);
  assert.equal(isFactorySyntheticSameOrigin(request({ origin: 'https://tenant.example', host: 'internal:3000', forwardedHost: 'tenant.example', forwardedProto: 'https' })), true);
  assert.equal(isFactorySyntheticSameOrigin(request({ origin: 'https://attacker.example', host: 'internal:3000', forwardedHost: 'tenant.example', forwardedProto: 'https' })), false);
  assert.equal(isFactorySyntheticSameOrigin(request({ host: 'tenant.example' })), false);
  assert.equal(isFactorySyntheticSameOrigin(request({ origin: 'https://tenant.example', host: 'internal:3000', forwardedHost: 'tenant.example, attacker.example', forwardedProto: 'https' })), false);
});

test('synthetic runtime requires explicit loopback development configuration', () => {
  const envKeys = ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH'];
  const prior = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: '.next/ea-factory-synthetic-check/projects.sqlite' });
    assert.equal(isFactorySyntheticDevelopmentEnabled(), true);
    process.env.HOSTNAME = '0.0.0.0';
    assert.equal(isFactorySyntheticDevelopmentEnabled(), false);
    process.env.HOSTNAME = '127.0.0.1';
    delete process.env.EA_FACTORY_SYNTHETIC_MODE;
    assert.equal(isFactorySyntheticDevelopmentEnabled(), false);
    process.env.EA_FACTORY_SYNTHETIC_MODE = '1';
    process.env.NODE_ENV = 'production';
    assert.equal(isFactorySyntheticDevelopmentEnabled(), false);
  } finally {
    for (const key of envKeys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});

test('SQLite workflow shares identity across modules, audits pause/resume, and survives a process restart', () => {
  const f = fixture();
  try {
    let store = createSyntheticProjectStore({ databasePath: f.databasePath });
    const created = store.createProject({
      projectId: 'proj-syn-harbor-light', organizationId: memberA.organizationId,
      portalSlug: 'synthetic-alpha', actor: userA, membership: memberA,
      state: { imageAsset: 'synthetic://harbor-light/reference.png', designContract: { palette: ['#183b40', '#e9b86a'] } },
      at: '2026-11-28T15:00:00.000Z',
    });
    assert.equal(created.status, 'ACTIVE');
    assert.equal(created.state.projectId, created.projectId);
    assert.equal(created.state.organizationId, memberA.organizationId);
    assert.equal(created.state.synthetic, true);
    assert.throws(() => store.createProject({ projectId: 'proj-syn-sensitive', organizationId: memberA.organizationId,
      portalSlug: 'synthetic-alpha', actor: userA, membership: memberA, state: { report: { email: 'not-allowed@example.invalid' } } }), /cannot contain sensitive field/);

    for (const moduleId of ['dashboard', 'amplifi', 'update-hub']) {
      const updated = store.updateModuleState(created.projectId, moduleId, { checkpoint: `${moduleId}-ready` }, userContextA);
      assert.equal(updated.projectId, created.projectId);
      assert.equal(updated.state.projectId, created.projectId);
      assert.equal(updated.state.modules[moduleId].checkpoint, `${moduleId}-ready`);
    }
    const paused = store.transition(created.projectId, 'pause', userContextA);
    assert.equal(paused.status, 'PAUSED');
    assert.throws(() => store.updateModuleState(created.projectId, 'dashboard', { checkpoint: 'should-not-write' }, userContextA), /Paused synthetic projects/);
    store.close();

    const moduleUrl = pathToFileURL(path.join(root, 'lib', 'factory-synthetic-project-store.mjs')).href;
    const childCode = `import {createSyntheticProjectStore} from ${JSON.stringify(moduleUrl)}; const store=createSyntheticProjectStore(); const context=${JSON.stringify(userContextA)}; const p=store.getProject('proj-syn-harbor-light',context); if (!p || p.status !== 'PAUSED' || p.state.modules.dashboard.checkpoint !== 'dashboard-ready' || p.state.modules.amplifi.checkpoint !== 'amplifi-ready' || p.state.modules['update-hub'].checkpoint !== 'update-hub-ready') process.exit(7); console.log(JSON.stringify({projectId:p.projectId,status:p.status,revision:p.revision,modules:Object.keys(p.state.modules)})); store.close();`;
    const restarted = spawnSync(process.execPath, ['--input-type=module', '-e', childCode], {
      cwd: root, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'development', EA_FACTORY_SYNTHETIC_SQLITE_PATH: f.databasePath, VERCEL: '' }, timeout: 15000,
    });
    assert.equal(restarted.status, 0, `${restarted.stderr}\n${restarted.stdout}`);
    assert.match(restarted.stdout, /"status":"PAUSED"/);

    store = createSyntheticProjectStore({ databasePath: f.databasePath });
    assert.equal(store.getProject(created.projectId, userContextB), null, 'other tenant cannot read project');
    assert.equal(store.listAudit(created.projectId, userContextB).length, 0, 'other tenant cannot read audit history');
    assert.equal(store.updateModuleState(created.projectId, 'dashboard', { leak: true }, userContextB), null);
    assert.equal(store.transition(created.projectId, 'resume', userContextB), null, 'other tenant cannot mutate lifecycle');
    assert.throws(() => store.getProject(created.projectId, { ...userContextA, membership: { ...memberA, status: 'suspended' } }), /Active organization membership/);
    assert.throws(() => store.getProject(created.projectId, { ...userContextA, actor: null }), /authenticated actor/i);
    assert.throws(() => store.createProject({ projectId: 'proj-syn-denied', organizationId: memberA.organizationId,
      portalSlug: 'synthetic-alpha', actor: userA, membership: { ...memberA, role: 'viewer' } }), /not authorized/);
    const resumed = store.transition(created.projectId, 'resume', userContextA);
    assert.equal(resumed.status, 'ACTIVE');
    const viewer = { actor: { ...userA, role: 'viewer' }, organizationId: memberA.organizationId, membership: { ...memberA, role: 'viewer' } };
    assert.ok(store.getProject(created.projectId, viewer), 'an authorized viewer can read its tenant project');
    assert.throws(() => store.updateModuleState(created.projectId, 'dashboard', { checkpoint: 'viewer-write' }, viewer), /not authorized/);
    const final = store.updateModuleState(created.projectId, 'update-hub', { report: 'fictional-report-1' }, userContextA);
    assert.equal(final.state.modules['update-hub'].report, 'fictional-report-1');
    const audit = store.listAudit(created.projectId, userContextA);
    assert.deepEqual(audit.map(event => event.action), ['created', 'module-updated', 'module-updated', 'module-updated', 'paused', 'resumed', 'module-updated']);
    assert.ok(audit.every(event => event.organizationId === memberA.organizationId));
    assert.ok(audit.every(event => event.actorEmail === userA.email));
    store.close();
  } finally { f.cleanup(); }
});

test('SQLite path is confined to development .next, and production mode is rejected', () => {
  const f = fixture();
  try {
    assert.throws(() => createSyntheticProjectStore({ databasePath: path.join(tmpdir(), 'outside.sqlite') }), /must be .next/);
    const prior = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try { assert.throws(() => createSyntheticProjectStore({ databasePath: f.databasePath }), /disabled in production/); }
    finally { if (prior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior; }
  } finally { f.cleanup(); }
});
