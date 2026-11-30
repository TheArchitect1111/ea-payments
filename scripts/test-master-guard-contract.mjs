import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workflow = readFileSync('.github/workflows/ea-master-guard.yml', 'utf8');
const promotionVerifier = readFileSync('scripts/verify-master-promotion.mjs', 'utf8');
const vercelIgnore = readFileSync('scripts/vercel-ignore-work-branches.mjs', 'utf8');
const productionVerifier = readFileSync('scripts/verify-production-gate.mjs', 'utf8');

for (const needle of [
  'branches: [master]',
  'pull-requests: read',
  'Unauthorized direct push detected.',
  'Revert unauthorized direct push',
  'git push origin HEAD:master',
  'commits/$SHA/pulls',
  'EA-GATED',
]) {
  assert(workflow.includes(needle), `master guard workflow missing: ${needle}`);
}

for (const needle of [
  "manifest.sourceCommit !== parentSha",
  ".ea/gates/latest.json",
  "manifest.status !== 'PASS'",
]) {
  assert(promotionVerifier.includes(needle), `promotion verifier missing: ${needle}`);
}

assert(vercelIgnore.includes("branch === 'master' && target === 'production'"), 'Vercel production master gate missing');
assert(vercelIgnore.includes('verify-production-gate.mjs'), 'Vercel production gate verifier missing');
assert(vercelIgnore.includes('isApprovedTb3SandboxCheckoutPreviewRevision'), 'TB3 Sandbox checkout Preview exception missing');
assert(vercelIgnore.includes('isApprovedTb3NoPayeeDiagnosticPreviewRevision'), 'TB3 no-payee diagnostic Preview exception missing');
assert(productionVerifier.includes("changedFiles.filter((file) => !allowed.has(file))"), 'production gate must reject non-manifest files');

const runIgnoreGuard = (branch, commit, target, vercelEnv = '', gitEnv = {}) => spawnSync(
  process.execPath,
  ['scripts/vercel-ignore-work-branches.mjs'],
  {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      ...gitEnv,
      VERCEL_GIT_COMMIT_REF: branch,
      VERCEL_GIT_COMMIT_SHA: commit,
      VERCEL_TARGET_ENV: target,
      VERCEL_ENV: vercelEnv,
    },
  },
);

const finalSha = '239027511a852f03aef48f24c190c3249f40f2f5';
const parentShaResult = spawnSync('git', ['rev-parse', `${finalSha}^`], { encoding: 'utf8' });
assert.equal(parentShaResult.status, 0, 'final candidate must have a parent');
assert.equal(parentShaResult.stdout.trim(), 'f6573d85dccc6668f2be138f14a5f449d5effaf9', 'No-payee diagnostic deployment guard must be the direct child of its verified Preview deployment');
const changedFilesResult = spawnSync('git', ['diff-tree', '--no-commit-id', '--name-only', '-r', finalSha], { encoding: 'utf8' });
assert.equal(changedFilesResult.status, 0, 'final candidate change list must be available');
assert.deepEqual(
  changedFilesResult.stdout.trim().split(/\r?\n/).filter(Boolean).sort(),
  [
    'app/api/tb3/paypal/sandbox-payee-diagnostic/route.ts',
    'lib/tb3/paypal-http.ts',
    'lib/tb3/paypal-routes.ts',
    'lib/tb3/paypal-runtime.ts',
    'lib/tb3/paypal-sandbox-payee-diagnostic.ts',
    'scripts/tb3-paypal-typecheck.mjs',
    'scripts/test-master-guard-contract.mjs',
    'scripts/vercel-ignore-work-branches.mjs',
    'specs/tb3-commerce-hq/spec.md',
    'tests/tb3-paypal-sandbox-certification.test.mts',
  ],
  'final candidate may contain only the exact TB3 no-payee Preview diagnostic, regression tests, specification, and guard exception',
);

const commonDir = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' });
assert.equal(commonDir.status, 0, 'Git metadata must be available locally');
const historicalGitDir = mkdtempSync(join(tmpdir(), 'tb3-guard-'));
try {
  // Exercise the current guard as if the historical fixture were checked out,
  // without changing the candidate checkout or its index.
  writeFileSync(join(historicalGitDir, 'HEAD'), finalSha + '\n');
  const historicalEnv = { GIT_DIR: historicalGitDir, GIT_COMMON_DIR: commonDir.stdout.trim() };
  const tb3Preview = runIgnoreGuard('work/tb3-commerce-hq-20261109', finalSha, 'preview', '', historicalEnv);
  assert.equal(tb3Preview.status, 1, 'the exact final TB3 policy revision must continue to Preview build');
  assert.match(tb3Preview.stdout, /Vercel deployment allowed for branch: work\/tb3-commerce-hq-20261109 target: preview/);
  const tb3PreviewFallback = runIgnoreGuard('work/tb3-commerce-hq-20261109', finalSha, '', 'preview', historicalEnv);
  assert.equal(tb3PreviewFallback.status, 1, 'standard VERCEL_ENV preview fallback must allow this branch');

  for (const [branch, commit, target, vercelEnv] of [
  ['work/another-branch', finalSha, 'preview', ''],
  ['work/tb3-commerce-hq-20261107', finalSha, 'preview', ''],
  ['work/tb3-commerce-hq-20261109', finalSha, 'production', ''],
  ['work/tb3-commerce-hq-20261109', finalSha, 'production', 'preview'],
  ['work/tb3-commerce-hq-20261109', finalSha, '', 'development'],
  ['work/tb3-commerce-hq-20261109', '5720a3f1c8cf722d50a7d174e4976424db03118a', 'preview', ''],
  ['work/tb3-commerce-hq-20261109', finalSha, 'production', ''],
  ['work/tb3-commerce-hq-20261109', '1111111111111111111111111111111111111111', 'preview', ''],
  ]) {
    const blocked = runIgnoreGuard(branch, commit, target, vercelEnv, historicalEnv);
    assert.equal(blocked.status, 0, `work branch must remain ignored: ${branch} (${target || vercelEnv})`);
    assert.match(blocked.stdout, /Ignoring Vercel deployment for local-only branch/);
  }
} finally {
  rmSync(historicalGitDir, { recursive: true, force: true });
}

const currentSha = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
assert.equal(currentSha.status, 0, 'candidate checkout must resolve HEAD');
if (currentSha.stdout.trim() !== finalSha) {
  const mismatched = runIgnoreGuard('work/tb3-commerce-hq-20261109', finalSha, 'preview');
  assert.equal(mismatched.status, 0, 'the historical exception must never allow a different checked out revision');
}

const otherBranch = runIgnoreGuard('feature/ordinary-preview', '1111111111111111111111111111111111111111', 'preview');
assert.equal(otherBranch.status, 1, 'non-work preview branch behavior must remain unchanged');

console.log('EA compensating master guard contract passed.');
