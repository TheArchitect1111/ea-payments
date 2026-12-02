import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { existsSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const bundle = await build({
  stdin: {
    contents:
      "export { withFactoryProjectClaim } from './lib/factory-project-claim';" +
      "export { withFactoryPreviewWorkerClaim } from './lib/factory-preview-worker-claim.mjs';",
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  write: false,
  plugins: [
    {
      name: 'root-alias',
      setup(b) {
        b.onResolve({ filter: /^@\// }, (args) => {
          const base = resolve(root, args.path.slice(2));
          for (const suffix of ['', '.ts', '.tsx', '.mjs', '.js']) {
            const candidate = `${base}${suffix}`;
            if (existsSync(candidate) && statSync(candidate).isFile()) return { path: candidate };
          }
          return { path: base };
        });
      },
    },
  ],
});
const artifact = resolve(root, 'tests/.factory-project-claim-bundle.mjs');
writeFileSync(artifact, bundle.outputFiles[0].text);
const claim = await import(pathToFileURL(artifact).href);
unlinkSync(artifact);

process.env.EA_FACTORY_PREVIEW_DATABASE_URL =
  'postgres://ea_factory_preview_runtime:synthetic@db.yhixbqotpdoxiiosvrrs.supabase.co:5432/postgres';
process.env.EA_FACTORY_PREVIEW_DATABASE_CA_PEM =
  '-----BEGIN CERTIFICATE-----\nSYNTHETIC-TEST-ONLY\n-----END CERTIFICATE-----\n';
delete process.env.VERCEL_ENV;
delete process.env.EA_FACTORY_CLAIM_SUPABASE_URL;
delete process.env.EA_FACTORY_CLAIM_SUPABASE_SERVICE_KEY;

test('local claim is exclusive and released after success', async () => {
  const seen: string[] = [];
  const outer = await claim.withFactoryProjectClaim('proj-claim-local', async () => {
    seen.push('outer-start');
    const inner = await claim.withFactoryProjectClaim('proj-claim-local', async () => {
      throw new Error('inner must not run');
    });
    assert.deepEqual(inner, { acquired: false });
    seen.push('outer-end');
    return 'ok';
  });
  assert.deepEqual(outer, { acquired: true, result: 'ok' });
  assert.deepEqual(seen, ['outer-start', 'outer-end']);
  const after = await claim.withFactoryProjectClaim('proj-claim-local', async () => 'after');
  assert.deepEqual(after, { acquired: true, result: 'after' });
});

test('local claim releases after a crash so a restarted worker can resume', async () => {
  await assert.rejects(
    claim.withFactoryProjectClaim('proj-claim-restart', async () => {
      throw new Error('simulated worker crash');
    }),
    /simulated worker crash/,
  );
  const resumed = await claim.withFactoryProjectClaim('proj-claim-restart', async () => 'resumed');
  assert.deepEqual(resumed, { acquired: true, result: 'resumed' });
});

function fakeClaimClient() {
  const table = new Map<string, { owner: string; expires: number }>();
  return {
    table,
    factory: () => ({
      on() {},
      async connect() {},
      async query(sql: string, args: unknown[] = []) {
        if (/set role/i.test(sql)) return { rows: [] };
        if (/claim_project/.test(sql)) {
          const [id, token] = args as [string, string];
          const now = Date.now();
          const current = table.get(id);
          if (current && current.expires > now) return { rows: [{ acquired: false }] };
          table.set(id, { owner: token, expires: now + 15 * 60 * 1000 });
          return { rows: [{ acquired: true }] };
        }
        if (/release_project/.test(sql)) {
          const [id, token] = args as [string, string];
          const current = table.get(id);
          if (current && current.owner === token) {
            table.delete(id);
            return { rows: [{ released: true }] };
          }
          return { rows: [{ released: false }] };
        }
        return { rows: [] };
      },
      async end() {},
    }),
  };
}

test('preview claim denies a concurrent owner and only the owner can release', async () => {
  const fake = fakeClaimClient();
  const createClient = () => fake.factory();
  const outer = await claim.withFactoryPreviewWorkerClaim(
    'proj-claim-preview',
    '11111111-1111-4111-8111-111111111111',
    async () => {
      const concurrent = await claim.withFactoryPreviewWorkerClaim(
        'proj-claim-preview',
        '22222222-2222-4222-8222-222222222222',
        async () => 'should-not-run',
        createClient,
      );
      assert.deepEqual(concurrent, { acquired: false });
      return 'owner-work';
    },
    createClient,
  );
  assert.deepEqual(outer, { acquired: true, result: 'owner-work' });
  assert.equal(fake.table.size, 0);

  const reclaimed = await claim.withFactoryPreviewWorkerClaim(
    'proj-claim-preview',
    '33333333-3333-4333-8333-333333333333',
    async () => 'after-release',
    createClient,
  );
  assert.deepEqual(reclaimed, { acquired: true, result: 'after-release' });
});

test('preview claim reclaims an expired owner after restart', async () => {
  const fake = fakeClaimClient();
  fake.table.set('proj-claim-expired', {
    owner: '11111111-1111-4111-8111-111111111111',
    expires: Date.now() - 1000,
  });
  const reclaimed = await claim.withFactoryPreviewWorkerClaim(
    'proj-claim-expired',
    '22222222-2222-4222-8222-222222222222',
    async () => 'reclaimed',
    () => fake.factory(),
  );
  assert.deepEqual(reclaimed, { acquired: true, result: 'reclaimed' });
});
