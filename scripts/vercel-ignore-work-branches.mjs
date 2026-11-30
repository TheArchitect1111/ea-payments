#!/usr/bin/env node
// Vercel ignoreCommand: exit 0 = skip deployment; exit 1 = allow build.
// Safeguard the shared EA master Production deployment before any build.
import { spawnSync } from 'node:child_process';

const branch = process.env.VERCEL_GIT_COMMIT_REF || '';
const target = process.env.VERCEL_TARGET_ENV || process.env.VERCEL_ENV || '';

if (branch === 'master' && target === 'production') {
  const result = spawnSync(process.execPath, ['scripts/verify-production-gate.mjs'], {
    cwd: process.cwd(),
    env: process.env,
    shell: false,
    stdio: 'inherit',
  });
  if (result.error || result.status !== 0) {
    console.error('[EA Build Space] Production master gate failed; skipping deployment.');
    process.exit(0);
  }
}

// Preserve previously configured branch Preview protection.
if (branch.startsWith('fix/') || branch.startsWith('feat/')) {
  console.info('[EA Build Space] Skipping opt-out feature/fix branch Preview.');
  process.exit(0);
}
console.info('[EA Build Space] Deployment candidate may build; this is not launch approval.');
process.exit(1);
