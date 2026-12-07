process.on('uncaughtException', () => {
  console.error('Verification interrupted. Sensitive diagnostics suppressed.');
  process.exit(1);
});
process.on('unhandledRejection', () => {
  console.error('Verification request failed. Sensitive diagnostics suppressed.');
  process.exit(1);
});
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { chromium } = await import('playwright');

const { values } = parseArgs({
  options: {
    origin: { type: 'string' },
    commit: { type: 'string' },
    evidence: { type: 'string' },
    'auth-only': { type: 'boolean' },
    'probe-only': { type: 'boolean' },
    'alpha-project': { type: 'string' },
    'beta-project': { type: 'string' },
    'check-arguments': { type: 'boolean' },
  },
});

const origin = new URL(values.origin ?? '');
assert.match(origin.origin, /^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
assert.equal(values.origin, origin.origin, 'Use an immutable protected Preview origin');
assert.match(values.commit ?? '', /^[a-f0-9]{40}$/, 'An exact Git revision is required');
for (const name of ['alpha-project', 'beta-project']) {
  if (values[name] !== undefined) assert.match(values[name], /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/);
}
assert.ok(!values['alpha-project'] || values['alpha-project'] !== values['beta-project'], 'Projects must use separate IDs');
if (values['check-arguments']) process.exit(0);
assert.ok(values.evidence, 'Provide a local output file for sanitized certification evidence');

const branch = 'ea/final-release-preview-20261205';
const adminProjects = '/api/admin/factory/synthetic-projects';
const evidence = { origin: origin.origin, commit: values.commit, branch, checks: [], projects: [], browserChecksPassed: false };

// ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ Bounded network recovery ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬
const MAX_NETWORK_RETRIES = 3;
const RETRY_BASE_MS = 1000;
const MAX_RETRY_MS = 15000;
const automation = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const oidc = process.env.VERCEL_OIDC_TOKEN;
const accessHeaders = automation ? { 'x-vercel-protection-bypass': automation } : oidc ? { 'x-vercel-trusted-oidc-idp-token': oidc } : {};

async function fetchWithRetry(url, init = {}) {
  let lastError;
  for (let attempt = 0; attempt <= MAX_NETWORK_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
      const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
      if (!retryable || attempt === MAX_NETWORK_RETRIES) return res;
    } catch (err) {
      clearTimeout(timeout);
      lastError = err;
      if (attempt === MAX_NETWORK_RETRIES) break;
    }
    const waitMs = Math.min(MAX_RETRY_MS, RETRY_BASE_MS * (2 ** attempt));
    await new Promise((r) => setTimeout(r, waitMs));
  }
  throw lastError instanceof Error ? lastError : new Error(`fetch failed after ${MAX_NETWORK_RETRIES + 1} attempts: ${url}`);
}

// ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ Session management: cache successful auth so it is not repeated ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬

function record(name, details = {}) {
  evidence.checks.push({ name, ...details });
}

async function request(context, method, route, expectedStatus, data) {
  const response = await previewRequest(context, method, route, data);
  try {
    assert.equal(response.status(), expectedStatus, `${method} ${route}`);
    assert.match(response.headers()['content-type'] ?? '', /^application\/json\b/, `${route} returned an unexpected content type`);
    return await response.json();
  } finally {
    await response.dispose();
  }
}

async function previewRequest(context, method, route, data) {
  const url = new URL(route, origin);
  assert.equal(url.origin, origin.origin);
  // The tenant selector only reissues the same scoped cookie. Do not replay project mutations.
  const retryable = method === 'GET' || route === '/api/factory-preview/tenant';
  const attempts = retryable ? MAX_NETWORK_RETRIES + 1 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await context.request.fetch(url.href, {
        method, headers: { ...accessHeaders, Origin: origin.origin }, data, maxRedirects: 0, timeout: 15_000,
      });
      if (![408, 429, 502, 503, 504].includes(response.status()) || attempt === attempts - 1) return response;
      await response.dispose();
    } catch {
      if (attempt === attempts - 1) {
        throw new Error(`${method} ${url.pathname} transport failed; mutation outcomes require readback before retry.`);
      }
    }
    await delay(Math.min(MAX_RETRY_MS, RETRY_BASE_MS * 2 ** attempt));
  }
}

async function confirmBuild(context) {
  const build = await request(context, 'GET', '/api/ops/build-info', 200);
  assert.equal(build.commitSha, values.commit, 'Unexpected hosted source revision');
  assert.equal(build.branch, branch, 'Unexpected hosted branch');
  assert.equal(build.environment, 'preview');
  assert.equal((await request(context, 'GET', '/api/health/factory-preview', 200)).ready, true);
}

async function testAdministration(tenants, clients) {
  for (const [index, tenant] of tenants.entries()) {
    const existingId = values[index === 0 ? 'alpha-project' : 'beta-project'];
    const projectId = existingId ?? `proj-syn-${randomUUID()}`;
    const projectEvidence = { projectId, organizationId: tenant.organizationId, slug: tenant.slug, created: false };
    evidence.projects.push(projectEvidence);
    await saveEvidence();
    const response = existingId
      ? await request(tenant.context, 'GET', `/api/portal/${tenant.slug}/factory-projects/${projectId}/dashboard`, 200)
      : await request(tenant.context, 'POST', adminProjects, 201, { projectId });
    assert.equal(response.project.projectId, projectId);
    assert.equal(response.project.organizationId, tenant.organizationId);
    assert.equal(response.project.portalSlug, tenant.slug);
    assert.equal(response.project.state.synthetic, true);
    assert.equal(response.project.status, 'ACTIVE');
    tenant.projectId = projectId;
    tenant.preexisting = Boolean(existingId);
    projectEvidence.created = !existingId;
    await saveEvidence();
  }
  for (const [index, tenant] of tenants.entries()) {
    const other = tenants[1 - index];
    const resource = `${adminProjects}/${tenant.projectId}`;
    await request(other.context, 'GET', `${resource}/verification`, 404);
    await request(other.context, 'POST', `${resource}/lifecycle`, 404, { action: 'pause' });
    const modules = ['dashboard', 'amplifi', 'update-hub'];
    if (!tenant.preexisting) {
      const paused = await request(tenant.context, 'POST', `${resource}/lifecycle`, 200, { action: 'pause' });
      const resumed = await request(tenant.context, 'POST', `${resource}/lifecycle`, 200, { action: 'resume' });
      assert.equal(paused.project.status, 'PAUSED');
      assert.equal(paused.project.revision, 2);
      assert.equal(resumed.project.status, 'ACTIVE');
      assert.equal(resumed.project.revision, 3);
    }
    for (const [moduleIndex, moduleId] of modules.entries()) {
      const modulePath = `/api/portal/${tenant.slug}/factory-projects/${tenant.projectId}/${moduleId}`;
      const patch = { certificationSetting: `${tenant.projectId}/${moduleId}` };
      await request(clients[index].context, 'PATCH', modulePath, 401, { patch });
      await request(other.context, 'PATCH', modulePath, 404, { patch });
      if (tenant.preexisting) continue;
      const changed = await request(tenant.context, 'PATCH', modulePath, 200, { patch });
      assert.equal(changed.project.revision, 4 + moduleIndex);
      const readback = await request(tenant.context, 'GET', modulePath, 200);
      assert.equal(readback.project.state.modules[moduleId].certificationSetting, patch.certificationSetting);
    }
    const verification = await request(tenant.context, 'GET', `${resource}/verification`, 200);
    assert.equal(verification.projectId, tenant.projectId);
    if (!tenant.preexisting) assert.equal(verification.ok, true, 'Lifecycle and module checkpoints must both verify');
    record(tenant.preexisting ? 'Existing project scope and write denial' : 'Tenant administration, configuration and cross-tenant denial',
      { projectId: tenant.projectId, revision: verification.revision });
  }
}

async function signIn(contexts, realm, tenant, diagnostic, reuseOnly = false) {
  const connect = realm === 'connect-owner';
  const organizationId = `recEaFactoryPreview${tenant === 'alpha' ? 'Alpha' : 'Beta'}`;
  const slug = connect ? 'ea-factory-preview-synthetic' : `ea-factory-preview-${tenant}`;
  const profile = join(process.env.LOCALAPPDATA ?? '', 'EA', 'FactoryPreviewProfiles', origin.hostname, `${tenant}-${realm}`);
  diagnostic.stage = 'profile-folder';
  assert.ok(process.env.LOCALAPPDATA, 'An operator-local browser profile directory is required');
  await mkdir(profile, { recursive: true });
  diagnostic.stage = 'profile-launch';
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome', headless: Boolean(values['probe-only']) || reuseOnly, serviceWorkers: 'block',
  });
  contexts.push(context);
  if (automation || oidc) {
    await context.route(`${origin.origin}/**`, async route => {
      try {
        // Playwright route.continue propagates added headers through redirects.
        // Fetch only this hop so the browser follows redirects without the header.
        const response = await route.fetch({
          headers: { ...route.request().headers(), ...accessHeaders }, maxRedirects: 0, timeout: 15_000,
        });
        try { await route.fulfill({ response }); } finally { await response.dispose(); }
      } catch {
        await route.abort().catch(() => {});
      }
    });
  }

  async function probe() {
    const admin = realm === 'admin';
    const response = await previewRequest(context, admin ? 'POST' : 'GET',
      connect ? `/api/portal/connect/cards/${slug}`
        : admin ? '/api/factory-preview/tenant' : '/api/factory-preview/session',
      admin ? { organizationId } : undefined);
    try {
      const status = response.status();
      const json = /^application\/json\b/.test(response.headers()['content-type'] ?? '');
      diagnostic.httpStatus = status;
      diagnostic.response = json ? 'json' : 'non-json';
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers().location;
        const destination = location ? URL.parse(location, origin) : null;
        if (destination?.origin === origin.origin &&
          ['/admin/login', '/portal/login', '/factory-preview/sign-in'].includes(destination.pathname)) {
          diagnostic.outcome = 'application-sign-in-required';
        } else {
          diagnostic.outcome = 'deployment-redirect';
        }
        return false;
      }
      if (!json && [401, 403].includes(status)) {
        diagnostic.outcome = 'deployment-access-required';
        return false;
      }
      if (status === 401 || (status === 403 && connect)) {
        diagnostic.outcome = status === 403 ? 'portal-session-or-permission-required' : 'application-sign-in-required';
        return false;
      }
      if (status !== 200 || !json) {
        diagnostic.outcome = status === 403 ? 'tenant-permission-denied' : 'unexpected-probe-response';
        throw new Error('Preview session probe did not succeed.');
      }
      diagnostic.outcome = 'scope-validation';
      if (connect) return true;
      const session = await response.json();
      assert.equal(session.portalSlug, slug, 'Preview tenant scope did not match');
      if (!admin) {
        assert.equal(session.realm, realm);
        assert.equal(session.organizationId, organizationId);
      }
      return true;
    } finally {
      await response.dispose();
    }
  }

  diagnostic.stage = 'existing-session-probe';
  const reused = await probe();
  if ((values['probe-only'] || reuseOnly) && !reused) return null;
  if (!reused && diagnostic.outcome.startsWith('deployment-')) {
    diagnostic.stopReason = 'preview-access-unavailable';
    return null;
  }
  let page;
  if (!reused) {
    console.log(`Complete the existing ${tenant} ${realm} sign-in and MFA in Chrome. Leave this profile open while the check runs.`);
    page = context.pages()[0] ?? await context.newPage();
    const entry = connect ? `/portal/${slug}/connect/cards` : `/factory-preview/sign-in?mode=${realm}`;
    diagnostic.stage = 'signin-navigation';
    await page.goto(new URL(entry, origin).href, {
      waitUntil: 'domcontentloaded', timeout: 30_000,
    });
    await page.bringToFront();
    const end = Date.now() + 15 * 60_000;
    let authenticated = false;
    diagnostic.stage = 'signin-poll';
    while (Date.now() < end && !page.isClosed()) {
      if (await probe()) { authenticated = true; break; }
      if (diagnostic.outcome.startsWith('deployment-')) {
        diagnostic.stopReason = 'preview-access-unavailable';
        return null;
      }
      await delay(2_000);
    }
    if (!authenticated) {
      diagnostic.stopReason = page.isClosed() ? 'window-closed' : 'signin-timeout';
      return null;
    }
  }
  diagnostic.stage = 'build-confirmation';
  await confirmBuild(context);
  diagnostic.stage = 'ready';
  diagnostic.outcome = 'verified';
  record('Preview session verified', { tenant, realm, reused });
  return { context, page: page ?? context.pages()[0] ?? await context.newPage(), organizationId, slug };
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
  assert.ok(['awaiting-approval', 'approved', 'published'].includes(delivery.status));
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

  await request(client.context, 'POST', adminPath, 401, { action: 'approve', sha256: digest });
  if (delivery.status === 'awaiting-approval') {
    await request(client.context, 'GET', clientPath, 404);
    assert.equal((await request(tenant.context, 'POST', adminPath, 409, { action: 'publish', sha256: digest })).error, 'approval-required');
    const differentDigest = digest === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64);
    assert.equal((await request(tenant.context, 'POST', adminPath, 409, { action: 'approve', sha256: differentDigest })).error, 'digest-mismatch');
    const approved = await request(tenant.context, 'POST', adminPath, 200, { action: 'approve', sha256: digest });
    assert.equal(approved.delivery.status, 'approved');
    assert.equal(approved.delivery.sha256, digest);
    record('Delivery approval enforcement', { projectId: tenant.projectId, sha256: digest });
  }
  if (delivery.status !== 'published') {
    await request(client.context, 'GET', clientPath, 404);
    const published = await request(tenant.context, 'POST', adminPath, 200, { action: 'publish', sha256: digest });
    assert.equal(published.delivery.status, 'published');
    assert.equal(published.delivery.sha256, digest);
  }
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
  record('Tenant-visible delivery', { projectId: tenant.projectId, sha256: digest, initialDeliveryStatus: delivery.status });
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

if (!values['auth-only'] && !values['probe-only']) {
  const edge = await fetchWithRetry(new URL('/api/ops/build-info', origin), { redirect: 'manual' });
  assert.ok([302, 303, 307, 401, 403].includes(edge.status), 'The immutable Preview URL must be protected');
  await edge.body?.cancel();
  record('Deployment protection', { status: edge.status });
}

const contexts = [];
// Reserve a fresh evidence path. Existing certification records are immutable inputs.
await writeFile(values.evidence, `${JSON.stringify(evidence, null, 2)}\n`, { flag: 'wx' });
try {
  evidence.phase = 'authenticate';
  const profiles = [['alpha', 'admin'], ['beta', 'admin'], ['alpha', 'client'], ['beta', 'client']];
  if (values['auth-only'] || values['probe-only']) profiles.push(['synthetic', 'connect-owner']);
  evidence.authentication = profiles.map(([tenant, realm]) => ({ tenant, realm, stage: 'pending' }));
  const sessions = await Promise.all(profiles.map(async ([tenant, realm], index) => {
    const diagnostic = evidence.authentication[index];
    try {
      return await signIn(contexts, realm, tenant, diagnostic);
    } catch (error) {
      diagnostic.stopReason = error?.name === 'TimeoutError' ? 'timeout'
        : error?.code === 'ERR_ASSERTION' ? 'validation-failed' : 'stage-failed';
      return null;
    } finally {
      console.log(JSON.stringify(diagnostic));
    }
  }));
  const failures = sessions.map((result, index) => !result ? profiles[index].join('-') : null).filter(Boolean);
  if (failures.length) {
    evidence.authenticationIncomplete = failures;
    evidence.phase = 'authentication-incomplete';
    process.exitCode = 2;
  } else if (values['auth-only'] || values['probe-only']) {
    record('Exact Preview revision and authenticated tenant sessions', { tenantCount: 2 });
    evidence.phase = 'authenticated';
  } else {
    const admins = sessions.slice(0, 2);
    const clients = sessions.slice(2, 4);
    record('Exact Preview revision and authenticated tenant sessions', { tenantCount: 2 });
    evidence.phase = 'tenant-administration';
    await testAdministration(admins, clients);
    const jobs = [];
    evidence.phase = 'portal-delivery';
    for (const [index, tenant] of admins.entries()) {
      jobs.push(await testDelivery(tenant, clients[index], clients[1 - index]));
      await saveEvidence();
    }
    evidence.phase = 'scheduled-maintenance';
    await Promise.all(jobs.map(testMaintenance));
    evidence.phase = 'client-profile-restart';
    evidence.restartedClients = [];
    await Promise.all(jobs.map(async (job, index) => {
      const tenant = profiles[2 + index][0];
      await clients[index].context.close();
      const diagnostic = { tenant, realm: 'client', stage: 'pending' };
      evidence.restartedClients[index] = diagnostic;
      const reopened = await signIn(contexts, 'client', tenant, diagnostic, true);
      assert.ok(reopened, `${tenant} client session did not survive browser restart`);
      const { delivery } = await request(reopened.context, 'GET', job.clientPath, 200);
      assert.equal(delivery.sha256, job.digest);
      assert.equal(createHash('sha256').update(delivery.artifact).digest('hex'), job.digest);
      assert.equal(delivery.maintenance?.sha256, job.digest);
      record('Client profile restart and persisted delivery readback', { projectId: job.projectId, sha256: job.digest });
    }));
    evidence.phase = 'complete';
    evidence.browserChecksPassed = true;
  }
} catch (error) {
  console.error(`Certification stopped in ${evidence.phase}: ${error?.code === 'ERR_ASSERTION' ? 'validation-failed' : 'stage-failed'}.`);
  process.exitCode = 1;
} finally {
  try {
    await saveEvidence();
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
  }
}
