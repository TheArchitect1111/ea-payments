#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const branch = process.env.VERCEL_GIT_COMMIT_REF || '';
const target = process.env.VERCEL_TARGET_ENV || process.env.VERCEL_ENV || '';

if (branch === 'master' && target === 'production') {
  const verification = spawnSync(process.execPath, ['scripts/verify-production-gate.mjs'], {
    stdio: 'inherit',
  });
  if (verification.status !== 0) {
    console.log('[EA Build Space] Production deployment blocked by mandatory gate.');
    process.exit(0);
  }
} else if (target === 'production') {
  console.log('[EA Build Space] Production deployment requires the guarded master branch.');
  process.exit(0);
}

if (['work/', 'fix/', 'feat/'].some((prefix) => branch.startsWith(prefix))) {
  console.log(`[EA Build Space] Ignoring Vercel Preview deployment for local-only branch: ${branch}`);
  process.exit(0);
}

console.log(`[EA Build Space] Vercel deployment allowed for branch: ${branch || '(unknown)'} target: ${target || '(unknown)'}`);
process.exit(1);
