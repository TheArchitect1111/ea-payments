import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BRICK_IDS } from '../src/chassis/BrickInterface.ts';
import { createFactoryProjectDevelopmentProfile } from '../src/chassis/factoryProjectProfile.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const environmentKeys = ['NODE_ENV', 'HOSTNAME', 'VERCEL', 'EA_FACTORY_SYNTHETIC_MODE', 'EA_FACTORY_SYNTHETIC_SQLITE_PATH'];
const alpha = { actor: { email: 'alpha-admin@example.invalid', role: 'admin' }, organizationId: 'recFactoryAlpha', membership: { userEmail: 'alpha-admin@example.invalid', organizationId: 'recFactoryAlpha', role: 'admin', status: 'active' } };
const bravo = { actor: { email: 'bravo-admin@example.invalid', role: 'admin' }, organizationId: 'recFactoryBravo', membership: { userEmail: 'bravo-admin@example.invalid', organizationId: 'recFactoryBravo', role: 'admin', status: 'active' } };

function fixture() {
  const buildDirectory = path.join(root, '.next');
  mkdirSync(buildDirectory, { recursive: true });
  const directory = mkdtempSync(path.join(buildDirectory, 'ea-factory-synthetic-chassis-test-'));
  const databasePath = path.join(directory, 'projects.sqlite');
  const previous = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: databasePath });
  return { directory, databasePath, restore() {
    rmSync(directory, { recursive: true, force: true });
    for (const key of environmentKeys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  } };
}

test('development Chassis profile exposes only project, preview, and lifecycle adapters', () => {
  const f = fixture();
  try {
    const profile = createFactoryProjectDevelopmentProfile();
    assert.equal(profile.id, 'ea-factory-project-development');
    assert.equal(profile.mode, 'development-only');
    assert.deepEqual(profile.adapters.map(adapter => adapter.id), ['factory-projects', 'factory-project-previews', 'factory-project-lifecycle']);
    assert.ok(profile.adapters.every(adapter => !BRICK_IDS.includes(adapter.id)));
    profile.close();
  } finally { f.restore(); }
});

test('Chassis creates, previews, scopes, pauses, resumes, and recovers the same durable project', () => {
  const f = fixture();
  try {
    let profile = createFactoryProjectDevelopmentProfile();
    const project = profile.projects.create(alpha, {
      projectId: 'proj-syn-chassis-harbor', portalSlug: 'rt-chassis-alpha',
      state: { referenceAsset: 'synthetic://chassis/reference.png', designContract: { palette: ['#183b40', '#e9b86a'] } },
    });
    assert.equal(project.organizationId, alpha.organizationId);
    assert.deepEqual(profile.preview.routes(project), {
      dashboard: '/portal/rt-chassis-alpha?factoryProjectId=proj-syn-chassis-harbor',
      amplifi: '/portal/rt-chassis-alpha/amplifi?factoryProjectId=proj-syn-chassis-harbor',
      'update-hub': '/portal/rt-chassis-alpha/updates?factoryProjectId=proj-syn-chassis-harbor',
    });
    assert.equal(profile.preview.resolve(alpha, project.projectId, 'dashboard', 'rt-chassis-alpha').project.projectId, project.projectId);
    assert.equal(profile.preview.resolve(bravo, project.projectId, 'dashboard', 'rt-chassis-alpha'), null);
    assert.equal(profile.projects.get(bravo, project.projectId), null);
    assert.equal(profile.lifecycle.pause(bravo, project.projectId), null);
    assert.equal(profile.projects.updateModuleState(bravo, project.projectId, 'dashboard', { denied: true }), null);

    const updated = profile.projects.updateModuleState(alpha, project.projectId, 'dashboard', { checkpoint: 'created-and-previewed' });
    assert.equal(updated.state.modules.dashboard.checkpoint, 'created-and-previewed');
    const paused = profile.lifecycle.pause(alpha, project.projectId);
    assert.equal(paused.status, 'PAUSED');
    assert.throws(() => profile.projects.updateModuleState(alpha, project.projectId, 'dashboard', { shouldNotPersist: true }), /Paused synthetic projects/);
    profile.close();

    const moduleUrl = pathToFileURL(path.join(root, 'src/chassis/factoryProjectProfile.ts')).href;
    const code = `import {createFactoryProjectDevelopmentProfile} from ${JSON.stringify(moduleUrl)}; const p=createFactoryProjectDevelopmentProfile(); const c=${JSON.stringify(alpha)}; const r=p.projects.recover(c,'proj-syn-chassis-harbor'); if(!r || r.source!=='local-sqlite' || r.project.status!=='PAUSED' || r.project.state.modules.dashboard.checkpoint!=='created-and-previewed' || r.audit.map(e=>e.action).join(',')!=='created,module-updated,paused') process.exit(19); console.log(JSON.stringify({status:r.project.status,audit:r.audit.map(e=>e.action),source:r.source})); p.close();`;
    const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
      cwd: root, encoding: 'utf8', timeout: 20000,
      env: { ...process.env, NODE_ENV: 'development', HOSTNAME: '127.0.0.1', VERCEL: '', EA_FACTORY_SYNTHETIC_MODE: '1', EA_FACTORY_SYNTHETIC_SQLITE_PATH: f.databasePath },
    });
    assert.equal(child.status, 0, `${child.stderr}\n${child.stdout}`);
    assert.match(child.stdout, /"status":"PAUSED"/);

    profile = createFactoryProjectDevelopmentProfile();
    const recovered = profile.projects.recover(alpha, project.projectId);
    assert.equal(recovered.project.revision, paused.revision);
    const resumed = profile.lifecycle.resume(alpha, project.projectId);
    assert.equal(resumed.status, 'ACTIVE');
    assert.deepEqual(profile.projects.recover(alpha, project.projectId).audit.map(event => event.action), ['created', 'module-updated', 'paused', 'resumed']);
    profile.close();
  } finally { f.restore(); }
});

test('Chassis profile fails closed outside explicit loopback synthetic development', () => {
  const f = fixture();
  try {
    process.env.HOSTNAME = '0.0.0.0';
    assert.throws(() => createFactoryProjectDevelopmentProfile(), /loopback-only/);
    process.env.HOSTNAME = '127.0.0.1';
    process.env.EA_FACTORY_SYNTHETIC_MODE = '0';
    assert.throws(() => createFactoryProjectDevelopmentProfile(), /loopback-only/);
  } finally { f.restore(); }
});
