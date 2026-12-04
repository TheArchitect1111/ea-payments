import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values } = parseArgs({
  options: {
    origin: { type: 'string' },
    commit: { type: 'string' },
    evidence: { type: 'string' },
    'check-arguments': { type: 'boolean' },
  },
});

const origin = new URL(values.origin ?? '');
assert.match(origin.origin, /^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
assert.equal(values.origin, origin.origin, 'Use an immutable protected Preview origin');
assert.match(values.commit ?? '', /^[a-f0-9]{40}$/, 'An exact Git revision is required');
if (values['check-arguments']) process.exit(0);
assert.ok(values.evidence, 'Provide a local output file for sanitized certification evidence');

const branch = 'ea/factory-preview-cert-20261202';
const adminProjects = '/api/admin/factory/synthetic-projects';
const evidence = { origin: origin.origin, commit: values.commit, branch, checks: [], projects: [], browserChecksPassed: false };

function record(name, details = {}) {
  evidence.checks.push({ name, ...details });
}

async function request(context, method, route, expectedStatus, data) {
  const url = new URL(route, origin);
  assert.equal(url.origin, origin.origin);
  const response = await context.request.fetch(url.href, {
    method,
    headers: { Origin: origin.origin },
    data,
    maxRedirects: 0,
    timeout: 15_000,
  });
  try {
    assert.equal(response.status(), expectedStatus, `${method} ${url.pathname}`);
    assert.match(response.headers()['content-type'] ?? '', /^application\/json\b/, `${url.pathname} returned an unexpected content type`);
    return await response.json();
  } finally {
    await response.dispose();
  }
}

async function confirmBuild(context) {
  const build = await request(context, 'GET', '/api/ops/build-info', 200);
  assert.equal(build.commitSha, values.commit, 'Unexpected hosted source revision');
  assert.equal(build.branch, branch, 'Unexpected hosted branch');
  assert.equal(build.environment, 'preview');
  assert.equal((await request(context, 'GET', '/api/health/factory-preview', 200)).ready, true);
}

async function waitForSession(context, route) {
  const expiresAt = Date.now() + 15 * 60_000;
  while (Date.now() < expiresAt) {
    const response = await context.request.get(new URL(route, origin).href, { maxRedirects: 0, timeout: 15_000 });
    try {
      if (response.status() === 200 && /^application\/json\b/.test(response.headers()['content-type'] ?? '')) {
        return await response.json();
      }
      assert.ok([200, 302, 303, 307, 401, 403].includes(response.status()), 'The sign-in probe is unavailable');
    } finally {
      await response.dispose();
    }
    await delay(2_000);
  }
  throw new Error('Timed out waiting for Preview sign-in and MFA');
}

async function testAdministration(tenants, clients) {
  for (const tenant of tenants) {
    const projectId = `proj-syn-${randomUUID()}`;
    const response = await request(tenant.context, 'POST', adminProjects, 201, { projectId });
    assert.equal(response.project.projectId, projectId);
    assert.equal(response.project.organizationId, tenant.organizationId);
    assert.equal(response.project.portalSlug, tenant.slug);
    assert.equal(response.project.state.synthetic, true);
    tenant.projectId = projectId;
    evidence.projects.push({ projectId, organizationId: tenant.organizationId, slug: tenant.slug });
  }
  for (const [index, tenant] of tenants.entries()) {
    const other = tenants[1 - index];
    const resource = `${adminProjects}/${tenant.projectId}`;
    await request(other.context, 'GET', `${resource}/verification`, 404);
    await request(other.context, 'POST', `${resource}/lifecycle`, 404, { action: 'pause' });
    const paused = await request(tenant.context, 'POST', `${resource}/lifecycle`, 200, { action: 'pause' });
    const resumed = await request(tenant.context, 'POST', `${resource}/lifecycle`, 200, { action: 'resume' });
    assert.equal(paused.project.status, 'PAUSED');
    assert.equal(paused.project.revision, 2);
    assert.equal(resumed.project.status, 'ACTIVE');
    assert.equal(resumed.project.revision, 3);
    const modules = ['dashboard', 'amplifi', 'update-hub'];
    for (const [moduleIndex, moduleId] of modules.entries()) {
      const modulePath = `/api/portal/${tenant.slug}/factory-projects/${tenant.projectId}/${moduleId}`;
      const patch = { certificationSetting: `${tenant.projectId}/${moduleId}` };
      await request(clients[index].context, 'PATCH', modulePath, 403, { patch });
      await request(other.context, 'PATCH', modulePath, 404, { patch });
      const changed = await request(tenant.context, 'PATCH', modulePath, 200, { patch });
      assert.equal(changed.project.revision, 4 + moduleIndex);
      const readback = await request(tenant.context, 'GET', modulePath, 200);
      assert.equal(readback.project.state.modules[moduleId].certificationSetting, patch.certificationSetting);
    }
    const verification = await request(tenant.context, 'GET', `${resource}/verification`, 200);
    assert.equal(verification.projectId, tenant.projectId);
    assert.equal(verification.checks.durableLifecycle, true);
    record('Tenant administration, configuration and cross-tenant denial', { projectId: tenant.projectId, revision: verification.revision });
  }
}

async function signIn(browser, realm, tenant) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const organizationId = `recEaFactoryPreview${tenant === 'alpha' ? 'Alpha' : 'Beta'}`;
  const slug = `ea-factory-preview-${tenant}`;
  await page.goto(new URL(`/factory-preview/sign-in?mode=${realm}#${tenant}`, origin).href, { waitUntil: 'domcontentloaded' });
  console.log(`Complete ${tenant} ${realm} sign-in in Chrome.`);
  if (realm === 'admin') {
    await page.waitForURL((url) => url.origin === origin.origin && url.pathname === '/admin/ea-factory/launches', { timeout: 15 * 60_000 });
    await confirmBuild(context);
    const selection = await request(context, 'POST', '/api/factory-preview/tenant', 200, { organizationId });
    assert.equal(selection.portalSlug, slug);
    return { context, page, organizationId, slug };
  }
  await page.waitForURL((url) => url.origin === origin.origin && url.pathname === '/factory-preview/sign-in', { timeout: 15 * 60_000 });
  await page.getByLabel('Email', { exact: true }).fill(tenant === 'alpha' ? 'brickmail1@gmail.com' : 'freedom@efficiencyarchitects.online');
  await page.getByLabel('Password', { exact: true }).focus();
  const session = await waitForSession(context, '/api/factory-preview/session');
  assert.equal(session.realm, realm);
  assert.equal(session.organizationId, organizationId);
  assert.equal(session.portalSlug, slug);
  await confirmBuild(context);
  return { context, page, organizationId: session.organizationId, slug: session.portalSlug };
}

async function saveEvidence() {
  await writeFile(values.evidence, `${JSON.stringify(evidence, null, 2)}\n`);
}

async function testDelivery(tenant, client, otherClient) {
  const adminPath = `${adminProjects}/${tenant.projectId}/delivery`;
  const clientPath = `/api/portal/${tenant.slug}/factory-projects/${tenant.projectId}/delivery`;
  const title = `Certification project for ${tenant.slug}`;
  const documents = [
    { key: 'handoff', title: 'Client handoff', body: `Handoff for ${tenant.projectId}` },
    { key: 'brief', title: 'Project brief', body: `Brief for ${tenant.projectId}` },
  ];
  const { delivery } = await request(tenant.context, 'POST', adminPath, 200, { action: 'prepare', title, documents });
  assert.equal(delivery.status, 'awaiting-approval');
  const digest = createHash('sha256').update(delivery.artifact).digest('hex');
  assert.equal(delivery.sha256, digest);
  assert.deepEqual(JSON.parse(delivery.artifact), {
    version: 1,
    projectId: tenant.projectId,
    title,
    documents: [documents[1], documents[0]].map((document) => ({ ...document, visibility: 'member' })),
    report: {
      source: 'documents',
      tenant: tenant.organizationId,
      sourceCount: 2,
      sourceKeys: ['brief', 'handoff'],
    },
  });
  record('Documents and Reports Bricks', { projectId: tenant.projectId, sha256: digest });

  await request(client.context, 'GET', clientPath, 404);
  await request(client.context, 'POST', adminPath, 401, { action: 'approve', sha256: digest });
  assert.equal((await request(tenant.context, 'POST', adminPath, 409, { action: 'publish', sha256: digest })).error, 'approval-required');
  const differentDigest = digest === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);
  assert.equal((await request(tenant.context, 'POST', adminPath, 409, { action: 'approve', sha256: differentDigest })).error, 'digest-mismatch');
  const approved = await request(tenant.context, 'POST', adminPath, 200, { action: 'approve', sha256: digest });
  assert.equal(approved.delivery.status, 'approved');
  assert.equal(approved.delivery.sha256, digest);
  await request(client.context, 'GET', clientPath, 404);
  const published = await request(tenant.context, 'POST', adminPath, 200, { action: 'publish', sha256: digest });
  assert.equal(published.delivery.status, 'published');
  assert.equal(published.delivery.sha256, digest);
  const visible = await request(client.context, 'GET', clientPath, 200);
  assert.equal(visible.delivery.artifact, delivery.artifact);
  assert.equal(visible.delivery.sha256, digest);
  await request(otherClient.context, 'GET', clientPath, 404);
  await request(tenant.context, 'GET', clientPath, 401);
  const pageUrl = new URL(`/factory-preview/delivery/${tenant.slug}/${tenant.projectId}`, origin);
  assert.equal((await client.page.goto(pageUrl.href, { waitUntil: 'domcontentloaded' })).status(), 200);
  assert.equal(await client.page.locator('main h1').innerText(), title);
  assert.deepEqual(await client.page.locator('main article h2').allTextContents(), [documents[1].title, documents[0].title]);
  assert.deepEqual(await client.page.locator('main article p').allTextContents(), [documents[1].body, documents[0].body]);
  record('Approval enforcement and tenant-visible delivery', { projectId: tenant.projectId, sha256: digest });
  return { context: client.context, clientPath, projectId: tenant.projectId, digest };
}

async function testMaintenance({ context, clientPath, projectId, digest }) {
  const expiresAt = Date.now() + 5 * 60_000;
  while (Date.now() < expiresAt) {
    const { delivery } = await request(context, 'GET', clientPath, 200);
    assert.equal(delivery.sha256, digest, 'Maintenance changed the approved artifact');
    if (delivery.maintenance) {
      assert.equal(delivery.maintenance.status, 'verified');
      assert.equal(delivery.maintenance.sha256, digest);
      assert.ok(Number.isFinite(Date.parse(delivery.maintenance.verifiedAt)));
      record('Scheduled maintenance receipt', { projectId, sha256: digest, verifiedAt: delivery.maintenance.verifiedAt });
      return;
    }
    await delay(5_000);
  }
  throw new Error('Timed out waiting for an actual scheduled maintenance receipt');
}

const edge = await fetch(new URL('/api/ops/build-info', origin), { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
assert.ok([302, 303, 307, 401, 403].includes(edge.status), 'The immutable Preview URL must be protected');
await edge.body?.cancel();
record('Deployment protection', { status: edge.status });

const browser = await chromium.launch({ channel: 'chrome', headless: false });
try {
  const admins = [];
  const clients = [];
  for (const tenant of ['alpha', 'beta']) {
    admins.push(await signIn(browser, 'admin', tenant));
    clients.push(await signIn(browser, 'client', tenant));
  }
  record('Exact Preview revision and authenticated tenant sessions', { tenantCount: 2 });
  await testAdministration(admins, clients);
  const jobs = [];
  for (const [index, tenant] of admins.entries()) {
    jobs.push(await testDelivery(tenant, clients[index], clients[1 - index]));
    await saveEvidence();
  }
  for (const job of jobs) await testMaintenance(job);
  evidence.browserChecksPassed = true;
} finally {
  try {
    await saveEvidence();
  } finally {
    await browser.close();
  }
}
