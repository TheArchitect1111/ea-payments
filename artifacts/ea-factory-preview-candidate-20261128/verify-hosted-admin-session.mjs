/**
 * Verify a human-provided Preview admin session without printing the cookie.
 *
 * Use a Netscape cookie file with an ea_admin_session row scoped to the
 * exact Preview hostname. Prefer normal browser sign-in for manual checks.
 *
 * Usage:
 *   node verify-hosted-admin-session.mjs
 *   node verify-hosted-admin-session.mjs --cookie-file C:\path\to\cookie.txt
 *   node verify-hosted-admin-session.mjs --project-id proj-syn-...
 *   node verify-hosted-admin-session.mjs --base-url <preview-origin> --commit <sha> --cookie-file <first> --second-cookie-file <second>
 *
 * The script uses `vercel curl -- --cookie <file>` so the session value never
 * enters command-line arguments or this script's output.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function arg(name) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const cookieFile = path.resolve(arg('cookie-file') || path.join(
  process.env.TEMP,
  'opencode',
  'ea-admin-cookie.txt',
));
const projectId = String(arg('project-id') || 'proj-syn-b0a2c1bc-3e43-4aae-bcaf-44703107ab98').trim();
const baseUrl = String(arg('base-url') || 'https://ea-payments-due72nfbn-the-architects-projects-cc813778.vercel.app').replace(/\/$/, '');
const target = new URL(baseUrl);
assert.equal(target.protocol, 'https:');
assert.match(target.hostname, /^ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
assert.equal(baseUrl, target.origin, 'Use the exact protected Preview origin');

assert.match(projectId, /^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/, '--project-id must be a synthetic project ID');

function checkCookie(file) {
  assert.ok(existsSync(file), `Cookie file not found: ${file}`);
  const rows = readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.startsWith('#HttpOnly_') || !line.startsWith('#')).filter((line) => line.trim());
  assert.equal(rows.length, 1, 'Use a cookie file containing only the Preview admin session');
  const [domain, includeSubdomains, , secure, , name, value] = rows[0].replace(/^#HttpOnly_/, '').split('\t');
  assert.ok(domain === target.hostname && includeSubdomains === 'FALSE' && secure === 'TRUE' &&
    name === 'ea_admin_session' && Boolean(value), 'Expected a secure admin session scoped to the exact Preview hostname');
}
checkCookie(cookieFile);
const secondCookieFile = arg('second-cookie-file') && path.resolve(arg('second-cookie-file'));
if (secondCookieFile) {
  assert.notEqual(secondCookieFile, cookieFile, 'Use separate browser sessions');
  checkCookie(secondCookieFile);
  assert.match(arg('commit') || '', /^[a-f0-9]{40}$/, 'Two-tenant writes require the exact Preview commit');
}

const vcCandidates = [
  path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'vercel', 'dist', 'vc.js'),
  path.join(path.dirname(process.execPath), 'node_modules', 'vercel', 'dist', 'vc.js'),
];
const vcJs = vcCandidates.find(existsSync);
assert.ok(vcJs, 'Vercel CLI not found; install it or add it to PATH');

function curl(url, file = cookieFile, data) {
  const result = spawnSync(process.execPath, [
    vcJs,
    'curl',
    url,
    '--',
    '--cookie',
    file,
    ...(data ? ['--header', `Origin: ${baseUrl}`, '--header', 'Content-Type: application/json', '--data-binary', JSON.stringify(data)] : []),
    '--silent',
    '--show-error',
    '--write-out',
    'HTTP_STATUS:%{http_code}',
  ], {
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
    env: { ...process.env, VERCEL_TELEMETRY_DISABLED: '1', FORCE_COLOR: '0' },
    maxBuffer: 8 * 1024 * 1024,
  });
  const output = (result.stdout || '').trim();
  const status = Number((output.match(/HTTP_STATUS:(\d+)/) || [])[1] || 0);
  const body = output.replace(/HTTP_STATUS:\d+\s*$/, '').trim();
  return { status, body, stderr: (result.stderr || '').trim(), exitCode: result.status };
}

function report(name, result) {
  console.log(`\n[${name}] HTTP ${result.status || 'n/a'}`);
  return result;
}

console.log(`Using cookie file: ${cookieFile}`);
console.log(`Target: ${baseUrl}`);

const build = report('build-info', curl(`${baseUrl}/api/ops/build-info`));
const health = report('storage-health', curl(`${baseUrl}/api/health/factory-preview`));

assert.equal(build.status, 200, 'build-info did not return 200');
assert.equal(health.status, 200, 'storage health did not return 200');
assert.equal(JSON.parse(build.body).environment, 'preview', 'Target must report the Preview environment');
assert.equal(JSON.parse(health.body).ready, true, 'Preview storage is unavailable');
if (secondCookieFile) {
  assert.equal(JSON.parse(build.body).commitSha, arg('commit'), 'Unexpected Preview revision');
  const collection = `${baseUrl}/api/admin/factory/synthetic-projects`;
  const create = (file, id) => {
    const result = report('create tenant project', curl(collection, file, { projectId: id }));
    assert.equal(result.status, 201);
    const { project } = JSON.parse(result.body);
    assert.equal(project.projectId, id);
    assert.match(project.organizationId, /^rec[A-Za-z0-9]{3,}$/);
    return project;
  };
  const first = create(cookieFile, `proj-syn-${randomUUID()}`);
  const second = create(secondCookieFile, `proj-syn-${randomUUID()}`);
  assert.notEqual(first.organizationId, second.organizationId, 'Expected two independent tenant scopes');
  for (const [project, own, other] of [[first, cookieFile, secondCookieFile], [second, secondCookieFile, cookieFile]]) {
    const url = `${collection}/${project.projectId}`;
    assert.equal(report('cross-tenant read', curl(`${url}/verification`, other)).status, 404);
    assert.equal(report('cross-tenant write', curl(`${url}/lifecycle`, other, { action: 'pause' })).status, 404);
    for (const [action, expectedStatus, revision] of [['pause', 'PAUSED', 2], ['resume', 'ACTIVE', 3]]) {
      const result = report(action, curl(`${url}/lifecycle`, own, { action }));
      assert.equal(result.status, 200);
      const changed = JSON.parse(result.body).project;
      assert.equal(changed.status, expectedStatus);
      assert.equal(changed.revision, revision);
    }
    const readback = report('tenant lifecycle readback', curl(`${url}/verification`, own));
    assert.equal(readback.status, 200);
    assert.equal(JSON.parse(readback.body).checks?.durableLifecycle, true);
  }
  console.log('Verified two-tenant administration, lifecycle persistence, and cross-tenant denial.');
  process.exit(0);
}
const verification = report('admin-verification', curl(`${baseUrl}/api/admin/factory/synthetic-projects/${encodeURIComponent(projectId)}/verification`));
assert.equal(verification.status, 200, 'Authenticated tenant-scoped verification must return 200');
const parsed = JSON.parse(verification.body);
assert.equal(parsed.scope, 'synthetic-preview');
assert.equal(parsed.projectId, projectId);
assert.equal(parsed.checks?.durableLifecycle, true, 'Durable lifecycle evidence is incomplete');
assert.equal(parsed.checks?.moduleCheckpoints, true, 'Module checkpoint evidence is incomplete');
assert.equal(parsed.ok, true);
console.log('\nAuthenticated Preview read verified, including recorded lifecycle and module checkpoints.');
