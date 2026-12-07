import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { copyFileSync, createWriteStream, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { signAdminSession, EA_ADMIN_COOKIE } from '../lib/ea-admin-auth.ts';
import { signSession, EA_PORTAL_COOKIE } from '../lib/ea-portal-auth.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nonce = randomUUID().replace(/-/g, '');
const runDir = path.join(root, '.next', `ea-factory-synthetic-${nonce}`);
const temporaryTsconfig = path.join(root, `tsconfig.ea-factory-synthetic-${nonce}.json`);
const sqlitePath = path.join(runDir, 'projects.sqlite');
const syntheticDbPath = path.join(runDir, 'synthetic-airtable.json');
const auditPath = path.join(runDir, 'synthetic-services.jsonl');
// Next config validates a portable project-relative POSIX path on every host.
const buildDir = `.next/ea-factory-synthetic-build-${nonce}`;
mkdirSync(runDir, { recursive: true });
copyFileSync(path.join(root, 'tsconfig.json'), temporaryTsconfig);
writeFileSync(auditPath, '', { flag: 'wx' });
const modules = ['dashboard', 'amplifi', 'update-hub'];
const orgs = [
  { id: 'recRTOrgA', fields: { Name: 'Synthetic Alpha', Slug: 'synthetic-alpha', 'Portal Slug': 'rt-fictional-a', Status: 'Active' } },
  { id: 'recRTOrgB', fields: { Name: 'Synthetic Bravo', Slug: 'synthetic-bravo', 'Portal Slug': 'rt-fictional-b', Status: 'Active' } },
];
const memberships = [
  { id: 'recRTMemberA', fields: { 'User Email': 'staff-a@example.invalid', 'Organization Id': 'recRTOrgA', Role: 'admin', Status: 'active' } },
  { id: 'recRTMemberB', fields: { 'User Email': 'staff-b@example.invalid', 'Organization Id': 'recRTOrgB', Role: 'admin', Status: 'active' } },
  { id: 'recRTMemberInactiveA', fields: { 'User Email': 'inactive-a@example.invalid', 'Organization Id': 'recRTOrgA', Role: 'admin', Status: 'suspended' } },
];
const clients = [
  { id: 'recRTClientA', fields: { 'Client Name': 'Fictional Client A', Email: 'staff-a@example.invalid', Organization: 'Synthetic Alpha', 'Package Purchased': 'Implementation Package', 'Amount Paid': 0, 'Payment Date': '2026-11-28', 'Portal Access Status': 'Active', 'Portal Slug': 'rt-fictional-a', 'Password Changed': true } },
  { id: 'recRTClientB', fields: { 'Client Name': 'Fictional Client B', Email: 'staff-b@example.invalid', Organization: 'Synthetic Bravo', 'Package Purchased': 'Implementation Package', 'Amount Paid': 0, 'Payment Date': '2026-11-28', 'Portal Access Status': 'Active', 'Portal Slug': 'rt-fictional-b', 'Password Changed': true } },
];
const entitlements = orgs.flatMap(org => modules.map(moduleId => ({
  id: `recRTEnt-${org.id}-${moduleId}`, fields: { 'Organization Id': org.id, 'Module Id': moduleId, Status: 'active', Source: 'manual' },
})));
writeFileSync(syntheticDbPath, JSON.stringify({
  schemaVersion: 1, records: {}, disabledTables: [], disabledTenants: [],
  tables: {
    Organizations: orgs, Memberships: memberships, 'Client Records': clients, Entitlements: entitlements,
    'Capture Records': [], 'Content Requests': [],
  },
}, null, 2), { flag: 'wx' });

const portProbe = createServer();
await new Promise((resolve, reject) => { portProbe.once('error', reject); portProbe.listen(0, '127.0.0.1', resolve); });
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const secret = randomBytes(32).toString('hex');
process.env.ADMIN_SESSION_SECRET = secret;
process.env.SESSION_SECRET = secret;
process.env.NODE_ENV = 'development';
process.env.HOSTNAME = '127.0.0.1';
process.env.EA_FACTORY_SYNTHETIC_MODE = '1';
process.env.EA_FACTORY_SYNTHETIC_SQLITE_PATH = sqlitePath;
const adminToken = signAdminSession({ email: 'staff-a@example.invalid', name: 'Synthetic Staff A', role: 'admin', orgId: 'recRTOrgA' });
const adminTokenB = signAdminSession({ email: 'staff-b@example.invalid', name: 'Synthetic Staff B', role: 'admin', orgId: 'recRTOrgB' });
const portalTokenA = await signSession({ slug: 'rt-fictional-a', orgId: 'recRTOrgA', email: 'staff-a@example.invalid', role: 'staff' });
const portalTokenB = await signSession({ slug: 'rt-fictional-b', orgId: 'recRTOrgB', email: 'staff-b@example.invalid', role: 'staff' });
const inactiveToken = await signSession({ slug: 'rt-fictional-a', orgId: 'recRTOrgA', email: 'inactive-a@example.invalid', role: 'staff' });
assert.ok(portalTokenA && portalTokenB && inactiveToken);
const syntheticKey = `ea-local-synthetic-${nonce.slice(0, 12)}`;
const env = {
  ...process.env,
  NODE_ENV: 'development', PORT: String(port), HOSTNAME: '127.0.0.1',
  ADMIN_SESSION_SECRET: secret, SESSION_SECRET: secret,
  AIRTABLE_API_KEY: syntheticKey, AIRTABLE_PAYMENTS_BASE_ID: 'appEAIntegratedRuntimeSynthetic',
  EA_RUNTIME_DB_PATH: syntheticDbPath, EA_RUNTIME_AUDIT_PATH: auditPath,
  EA_RUNTIME_AIRTABLE_BASE: 'appEAIntegratedRuntimeSynthetic',
  EA_FACTORY_SYNTHETIC_SQLITE_PATH: sqlitePath,
  EA_FACTORY_SYNTHETIC_MODE: '1',
  EA_FACTORY_SYNTHETIC_PROJECT_ID: '',
  EA_FACTORY_SYNTHETIC_NEXT_DIST_DIR: buildDir,
  EA_FACTORY_SYNTHETIC_TSCONFIG_PATH: path.basename(temporaryTsconfig),
  EA_RUNTIME_LOCAL_ONLY: '1', NEXT_TELEMETRY_DISABLED: '1',
  NODE_OPTIONS: `--require=${path.join(root, 'scripts', 'integrated-runtime', 'local-services.cjs')}`,
};
const worker = path.join(root, 'scripts', 'integrated-runtime', 'synthetic-project-next-worker.mjs');
let child;
let serverLog = '';
let browser;
const browserApiResults = [];
const logPath = path.join(runDir, 'next-server.log');
const logStream = createWriteStream(logPath, { flags: 'wx' });

async function startServer() {
  if (child) throw new Error('Synthetic Next server is already running.');
  let attemptLog = '';
  child = spawn(process.execPath, ['--import', 'tsx', worker, root], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let ready = false;
  let timer;
  await new Promise((resolve, reject) => {
    const inspect = chunk => {
      const text = chunk.toString();
      serverLog = (serverLog + text).slice(-50000);
      attemptLog = (attemptLog + text).slice(-50000);
      logStream.write(text);
      if (attemptLog.includes('"event":"factory-synthetic-next-ready"') && !ready) { ready = true; clearTimeout(timer); resolve(); }
    };
    child.stdout.on('data', inspect); child.stderr.on('data', inspect);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', (code, signal) => { if (!ready) { clearTimeout(timer); reject(new Error(`Next exited before readiness code=${code} signal=${signal}\n${attemptLog}`)); } });
    timer = setTimeout(() => reject(new Error(`Next readiness timeout.\n${attemptLog}`)), 120000);
  });
  const health = await fetch(`${origin}/api/health`).catch(() => null);
  if (health && health.status >= 500) throw new Error(`Next health returned ${health.status}.`);
}

async function stopServer() {
  if (!child) return;
  const target = child; child = undefined;
  const exited = new Promise(resolve => target.once('exit', resolve));
  target.kill('SIGTERM');
  const done = await Promise.race([exited.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 12000))]);
  if (!done) { target.kill('SIGKILL'); await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 5000))]); }
}

async function requestJson(route, { method = 'GET', token, realm = 'portal', body } = {}) {
  const cookieName = realm === 'admin' ? EA_ADMIN_COOKIE : EA_PORTAL_COOKIE;
  const response = await fetch(`${origin}${route}`, {
    method,
    headers: {
      Cookie: `${cookieName}=${encodeURIComponent(token ?? '')}`,
      Origin: origin,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = { unparsed: text.slice(0, 300) }; }
  return { response, payload };
}

async function completeFirstSuccessFlow(page) {
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (await dialog.count() === 0) return;
  await dialog.getByRole('button', { name: 'Get Started' }).click();
  const intents = dialog.locator('.gfs-intent-grid button');
  if (await intents.count()) await intents.first().click();
  const continueButton = dialog.getByRole('button', { name: 'Continue' });
  if (await continueButton.count()) await continueButton.click();
  const skipButton = dialog.getByRole('button', { name: 'Skip to overview' });
  if (await skipButton.count()) await skipButton.click();
  await dialog.getByRole('button', { name: /Done.*open workspace/i }).click();
  await dialog.waitFor({ state: 'detached' });
}

const projectRoute = moduleId => `/api/portal/rt-fictional-a/factory-projects/proj-syn-harbor-light/${moduleId}`;
const projectRouteB = moduleId => `/api/portal/rt-fictional-b/factory-projects/proj-syn-bravo-studio/${moduleId}`;
let failure;
try {
  await startServer();
  const created = await requestJson('/api/admin/factory/synthetic-projects', {
    method: 'POST', realm: 'admin', token: adminToken,
    body: { projectId: 'proj-syn-harbor-light', initialState: { designContract: { palette: ['#183b40', '#e9b86a'], source: 'fictional-reference-fixture' }, referenceAsset: 'synthetic://harbor-light/reference.png' } },
  });
  assert.equal(created.response.status, 201, JSON.stringify(created.payload));
  assert.equal(created.payload.project.state.organizationId, 'recRTOrgA');
  assert.equal(created.payload.project.state.synthetic, true);
  assert.deepEqual(Object.keys(created.payload.previews).sort(), modules.slice().sort());
  assert.ok(Object.values(created.payload.previews).every(href => href.includes('factoryProjectId=proj-syn-harbor-light')));
  const second = await requestJson('/api/admin/factory/synthetic-projects', {
    method: 'POST', realm: 'admin', token: adminTokenB,
    body: { projectId: 'proj-syn-bravo-studio', initialState: { designContract: {
      palette: ['#34524a', '#e8cb94'], source: 'fictional-reference-fixture',
    }, referenceAsset: 'synthetic://bravo-studio/reference.png' } },
  });
  assert.equal(second.response.status, 201, JSON.stringify(second.payload));
  assert.equal(second.payload.project.state.organizationId, 'recRTOrgB');
  assert.deepEqual(Object.keys(second.payload.previews).sort(), modules.slice().sort());
  assert.ok(Object.values(second.payload.previews).every(href => href.includes('factoryProjectId=proj-syn-bravo-studio')));
  for (const moduleId of modules) {
    const result = await requestJson(projectRouteB(moduleId), {
      method: 'PATCH', token: portalTokenB, body: { patch: { lastCheckpoint: 'bravo-' + moduleId } },
    });
    assert.equal(result.response.status, 200, JSON.stringify(result.payload));
    assert.equal(result.payload.project.state.modules[moduleId].lastCheckpoint, 'bravo-' + moduleId);
  }
  const foreignWrite = await requestJson('/api/portal/rt-fictional-a/factory-projects/proj-syn-bravo-studio/dashboard', {
    method: 'PATCH', token: portalTokenA, body: { patch: { lastCheckpoint: 'must-not-write' } },
  });
  assert.equal(foreignWrite.response.status, 404, JSON.stringify(foreignWrite.payload));

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const external = [];
  await context.route('**/*', route => {
    if (route.request().url().startsWith(origin + '/')) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await context.addCookies([
    { name: EA_PORTAL_COOKIE, url: origin, value: portalTokenA },
    { name: EA_ADMIN_COOKIE, url: origin, value: adminToken },
  ]);
  const page = await context.newPage();
  page.on('response', async response => {
    if (!response.url().includes('/factory-projects/') || response.request().method() === 'GET') return;
    const requestHeaders = await response.request().allHeaders();
    browserApiResults.push({ method: response.request().method(), url: response.url(), status: response.status(),
      origin: requestHeaders.origin ?? null, host: requestHeaders.host ?? null, fetchSite: requestHeaders['sec-fetch-site'] ?? null,
      body: await response.text().catch(() => '') });
  });

  for (const moduleId of modules) {
    const previewHref = created.payload.previews[moduleId];
    const response = await page.goto(origin + previewHref, { waitUntil: 'domcontentloaded', timeout: 60000 });
    assert.equal(response?.status(), 200, `${moduleId} route failed: ${response?.status()}`);
    await completeFirstSuccessFlow(page);
    const panel = page.getByRole('region', { name: 'Synthetic Factory project' });
    await panel.waitFor({ timeout: 15000 });
    assert.equal(await panel.getAttribute('data-factory-project-id'), 'proj-syn-harbor-light');
    await panel.getByRole('button', { name: `Save ${moduleId} checkpoint` }).click();
    await page.getByRole('status').filter({ hasText: `${moduleId} checkpoint saved` }).waitFor();
    const shared = await requestJson(projectRoute(moduleId), { token: portalTokenA });
    assert.equal(shared.response.status, 200, JSON.stringify(shared.payload));
    assert.equal(shared.payload.project.state.projectId, 'proj-syn-harbor-light');
    assert.equal(shared.payload.previewHref, previewHref);
    assert.ok(shared.payload.project.state.modules[moduleId].lastCheckpoint);
  }

  const paused = await requestJson('/api/admin/factory/synthetic-projects/proj-syn-harbor-light/lifecycle', {
    method: 'POST', realm: 'admin', token: adminToken, body: { action: 'pause' },
  });
  assert.equal(paused.response.status, 200, JSON.stringify(paused.payload));
  assert.equal(paused.payload.project.status, 'PAUSED');
  const inactive = await requestJson(projectRoute('dashboard'), { token: inactiveToken });
  assert.equal(inactive.response.status, 403, JSON.stringify(inactive.payload));
  const tenantB = await requestJson('/api/portal/rt-fictional-b/factory-projects/proj-syn-harbor-light/dashboard', { token: portalTokenB });
  assert.equal(tenantB.response.status, 404, JSON.stringify(tenantB.payload));
  const pausedMutation = await requestJson(projectRoute('dashboard'), {
    method: 'PATCH', token: portalTokenA, body: { patch: { lastCheckpoint: 'must-not-write' } },
  });
  assert.equal(pausedMutation.response.status, 409, JSON.stringify(pausedMutation.payload));

  await browser.close(); browser = undefined;
  const pidBeforeRestart = child.pid;
  await stopServer();
  await startServer();
  assert.notEqual(child.pid, pidBeforeRestart);
  browser = await chromium.launch();
  const recoveryContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await recoveryContext.route('**/*', route => {
    if (route.request().url().startsWith(origin + '/')) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await recoveryContext.addCookies([{ name: EA_PORTAL_COOKIE, url: origin, value: portalTokenA }]);
  const recoveryPage = await recoveryContext.newPage();
  const recoveryResponse = await recoveryPage.goto(origin + created.payload.previews.dashboard, { waitUntil: 'domcontentloaded', timeout: 60000 });
  assert.equal(recoveryResponse?.status(), 200, 'portal preview survives application restart');
  await completeFirstSuccessFlow(recoveryPage);
  const recoveryPanel = recoveryPage.getByRole('region', { name: 'Synthetic Factory project' });
  await recoveryPanel.waitFor();
  await recoveryPage.getByText(/Status:\s*PAUSED/).waitFor();
  assert.equal(await recoveryPanel.getAttribute('data-factory-project-id'), 'proj-syn-harbor-light');
  await browser.close(); browser = undefined;
  const restartedPaused = await requestJson(projectRoute('dashboard'), { token: portalTokenA });
  assert.equal(restartedPaused.response.status, 200, JSON.stringify(restartedPaused.payload));
  assert.equal(restartedPaused.payload.project.status, 'PAUSED');
  assert.ok(restartedPaused.payload.project.state.modules.dashboard.lastCheckpoint);
  for (const moduleId of modules) {
    const secondRecovered = await requestJson(projectRouteB(moduleId), { token: portalTokenB });
    assert.equal(secondRecovered.response.status, 200, JSON.stringify(secondRecovered.payload));
    assert.equal(secondRecovered.payload.project.status, 'ACTIVE', 'pausing the first tenant does not pause the second');
    assert.equal(secondRecovered.payload.project.state.modules[moduleId].lastCheckpoint, 'bravo-' + moduleId);
  }

  const resumed = await requestJson('/api/admin/factory/synthetic-projects/proj-syn-harbor-light/lifecycle', {
    method: 'POST', realm: 'admin', token: adminToken, body: { action: 'resume' },
  });
  assert.equal(resumed.response.status, 200, JSON.stringify(resumed.payload));
  assert.equal(resumed.payload.project.status, 'ACTIVE');
  const finalHub = await requestJson(projectRoute('update-hub'), {
    method: 'PATCH', token: portalTokenA, body: { patch: { reportReference: 'synthetic-report-1' } },
  });
  assert.equal(finalHub.response.status, 200, JSON.stringify(finalHub.payload));
  assert.equal(finalHub.payload.project.state.modules['update-hub'].reportReference, 'synthetic-report-1');

  const verificationStore = await import('../lib/factory-synthetic-project-store.mjs');
  const store = verificationStore.createSyntheticProjectStore({ databasePath: sqlitePath });
  const membershipA = { userEmail: 'staff-a@example.invalid', organizationId: 'recRTOrgA', role: 'admin', status: 'active' };
  const audit = store.listAudit('proj-syn-harbor-light', { actor: { email: 'staff-a@example.invalid' }, organizationId: 'recRTOrgA', membership: membershipA });
  assert.deepEqual(audit.map(event => event.action), ['created', 'module-updated', 'module-updated', 'module-updated', 'paused', 'resumed', 'module-updated']);
  store.close();
  assert.ok(external.every(url => /^https?:\/\//.test(url)), 'all non-origin browser requests were captured and aborted');
  const syntheticServiceEvents = readFileSync(auditPath, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  assert.ok(syntheticServiceEvents.some(event => event.table === 'Organizations'));
  const blockedServerRequests = syntheticServiceEvents.filter(event => event.type === 'network-denied');
  assert.ok(blockedServerRequests.every(event => event.host === 'registry.npmjs.org'),
    `only Next's development version check may be denied; unexpected hosts: ${JSON.stringify(blockedServerRequests)}`);
  console.log(JSON.stringify({
    status: 'PASS', scope: 'local-synthetic-development-only', projectId: 'proj-syn-harbor-light',
    organizationId: 'recRTOrgA', secondProjectId: 'proj-syn-bravo-studio', secondOrganizationId: 'recRTOrgB',
    modules, lifecycle: ['created', 'paused', 'restart-recovered', 'resumed', 'updated'],
    crossTenant: '404 on foreign read and write', inactiveMembership: '403 denied',
    browserRequestsBlocked: external.length, serverRequestsDenied: blockedServerRequests.map(event => event.host),
    auditActions: audit.map(event => event.action), runDirectory: runDir,
  }, null, 2));
} catch (error) {
  failure = error;
} finally {
  if (browser) await browser.close().catch(() => {});
  await stopServer().catch(() => {});
  await new Promise(resolve => logStream.end(resolve));
  try { unlinkSync(temporaryTsconfig); } catch {}
}
if (failure) {
  console.error(`FAIL synthetic Factory workflow: ${failure.stack || failure}\nBrowser API results: ${JSON.stringify(browserApiResults)}\nServer log: ${logPath}\nSynthetic fixture: ${syntheticDbPath}`);
  process.exitCode = 1;
}
