import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFactoryPreviewSupabaseStore,
  FACTORY_PREVIEW_PROJECT_REF,
  FACTORY_PREVIEW_RUNTIME_ROLE,
  signFactoryPreviewContext,
  validateFactoryPreviewDatabaseUrl,
} from '../lib/factory-preview-supabase-store.mjs';

const fixtureUrl = new URL(`postgresql://db.${FACTORY_PREVIEW_PROJECT_REF}.supabase.co:5432/postgres`);
fixtureUrl.username = FACTORY_PREVIEW_RUNTIME_ROLE;
fixtureUrl.password = 'synthetic-test-only-not-a-credential';
const url = fixtureUrl.toString();
const contextA = { actor: { email: 'a@example.invalid' }, organizationId: 'org_preview_tenant-a' };
const contextSecret = Buffer.alloc(32, 0x2a);
const encodedContextSecret = contextSecret.toString('base64url');
const makeStore = pool => createFactoryPreviewSupabaseStore({ pool, contextSecret: encodedContextSecret });

function row(organizationId, projectId, state = {}) {
  return {
    organization_id: organizationId,
    project_id: projectId,
    portal_slug: 'tenant-a',
    status: 'ACTIVE',
    revision: 1,
    state_json: state,
    created_at: '2026-11-28T00:00:00.000Z',
    updated_at: '2026-11-28T00:00:00.000Z',
  };
}

function fakePool({ membership = { role: 'admin', status: 'active' }, boundary = {}, migrationPresent = true } = {}) {
  const calls = [];
  const projects = new Map();
  const receipts = new Set();
  return {
    calls,
    projects,
    async connect() {
      return {
        async query(sql, values = []) {
          const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
          calls.push({ sql: normalized, values });
          if (normalized === 'begin' || normalized === 'commit' || normalized === 'rollback' || normalized.startsWith('set local role')) return { rows: [] };
          if (normalized.includes('session_user as login_role')) return { rows: [{
            login_role: FACTORY_PREVIEW_RUNTIME_ROLE,
            is_superuser: false,
            bypasses_rls: false,
            has_ayf_private_schema_access: false,
            has_ayf_private_table_access: false,
            ...boundary,
          }] };
          if (normalized.startsWith("select set_config('ea_factory_preview.organization_id'")) return { rows: [] };
          if (normalized.includes("to_regclass('ea_factory_preview.memberships')")) return { rows: [migrationPresent
            ? {
                membership_table: 'ea_factory_preview.memberships',
                projects_table: 'ea_factory_preview.projects',
                audit_table: 'ea_factory_preview.project_audit',
                eacp_table: 'ea_factory_preview.eacp_store',
                website_pages_table: 'ea_factory_preview.website_pages',
                website_reader: 'ea_factory_preview.read_published_website_site(text)',
                marketing_review_assignments: 'ea_factory_preview.marketing_review_assignments',
                marketing_review_claim: 'ea_factory_preview.claim_marketing_review_assignment(uuid,text)',
                marketing_review_revoke: 'ea_factory_preview.revoke_marketing_review_assignment(uuid)',
                context_key_configured: true,
              }
            : {
                membership_table: null,
                projects_table: null,
                audit_table: null,
                eacp_table: null,
                website_pages_table: null,
                website_reader: null,
                marketing_review_assignments: null,
                marketing_review_claim: null,
                marketing_review_revoke: null,
                context_key_configured: false,
              }] };
          if (normalized.startsWith('select role, status from ea_factory_preview.memberships')) return { rows: membership ? [membership] : [] };
          if (normalized.includes('ea_factory_preview.prepare_workload')) {
            const digest = values[1];
            if (receipts.has(digest)) throw Object.assign(new Error('denied'), { code: '42501' });
            receipts.add(digest);
            return { rows: [{ delivery: { freshPreparation: true } }] };
          }
          if (normalized.startsWith('insert into ea_factory_preview.projects')) {
            const stored = row(values[0], values[1], JSON.parse(values[3]));
            projects.set(`${values[0]}:${values[1]}`, stored);
            return { rows: [stored] };
          }
          if (normalized.startsWith('select organization_id, project_id, portal_slug')) {
            const [organizationId, projectId] = values;
            const found = projects.get(`${organizationId}:${projectId}`);
            return { rows: found ? [found] : [] };
          }
          if (normalized.startsWith('update ea_factory_preview.projects')) {
            const [state, revision, at, organizationId, projectId] = values;
            const found = projects.get(`${organizationId}:${projectId}`);
            if (!found) return { rows: [] };
            const updated = { ...found, state_json: JSON.parse(state), revision, updated_at: at };
            projects.set(`${organizationId}:${projectId}`, updated);
            return { rows: [updated] };
          }
          if (normalized.startsWith('select event_id, project_id')) return { rows: [] };
          return { rows: [] };
        },
        release() {},
      };
    },
    async end() {},
  };
}

test('pins the connection to the AYF Sandbox project and dedicated runtime role', () => {
  assert.equal(new URL(validateFactoryPreviewDatabaseUrl(url)).hostname, `db.${FACTORY_PREVIEW_PROJECT_REF}.supabase.co`);
  assert.throws(() => validateFactoryPreviewDatabaseUrl(url.replace(FACTORY_PREVIEW_PROJECT_REF, 'prodproject123456')), /pinned AYF Sandbox host/);
  assert.throws(() => validateFactoryPreviewDatabaseUrl(url.replace(FACTORY_PREVIEW_RUNTIME_ROLE, 'service_role')), /dedicated Preview runtime role/);
  assert.throws(() => validateFactoryPreviewDatabaseUrl(url.replace(':5432/', ':6543/')), /pinned AYF Sandbox host/);
  assert.throws(() => validateFactoryPreviewDatabaseUrl(''), /is required/);
});

test('uses the pinned session pooler for Vercel Preview without changing the runtime identity', () => {
  const pooled = new URL(validateFactoryPreviewDatabaseUrl(url, 'aws-1-us-east-2.pooler.supabase.com'));
  assert.equal(pooled.hostname, 'aws-1-us-east-2.pooler.supabase.com');
  assert.equal(pooled.port, '5432');
  assert.equal(pooled.username, `${FACTORY_PREVIEW_RUNTIME_ROLE}.${FACTORY_PREVIEW_PROJECT_REF}`);
  assert.throws(() => validateFactoryPreviewDatabaseUrl(url, 'evil.example.com'), /project Connect hostname/);
});

test('signed context binds actor, tenant, expiry, and the versioned canonical payload', () => {
  const signed = signFactoryPreviewContext({ organizationId: contextA.organizationId, actorEmail: 'a@example.invalid' }, contextSecret, 1800000000);
  assert.deepEqual(signed, signFactoryPreviewContext({ organizationId: contextA.organizationId, actorEmail: 'a@example.invalid' }, contextSecret, 1800000000));
  assert.notEqual(signed.signature, signFactoryPreviewContext({ organizationId: 'org_preview_tenant-b', actorEmail: 'a@example.invalid' }, contextSecret, 1800000000).signature);
  assert.notEqual(signed.signature, signFactoryPreviewContext({ organizationId: contextA.organizationId, actorEmail: 'b@example.invalid' }, contextSecret, 1800000000).signature);
  assert.notEqual(signed.signature, signFactoryPreviewContext({ organizationId: contextA.organizationId, actorEmail: 'a@example.invalid' }, Buffer.alloc(32, 0x2b), 1800000000).signature);
  assert.throws(() => signFactoryPreviewContext({ organizationId: 'bad', actorEmail: 'a@example.invalid' }, contextSecret), /normalized Preview/);
});

test('fails closed when context signing secret is absent, malformed, or too short', () => {
  assert.throws(() => createFactoryPreviewSupabaseStore({ pool: fakePool(), contextSecret: '' }), /base64url secret/);
  assert.throws(() => createFactoryPreviewSupabaseStore({ pool: fakePool(), contextSecret: Buffer.alloc(16).toString('base64url') }), /base64url secret/);
  assert.throws(() => createFactoryPreviewSupabaseStore({ pool: fakePool(), contextSecret: 'not-base64!' }), /base64url secret/);
});

test('readiness requires the approved role boundary, complete schema, and provisioned signing key', async () => {
  const readyStore = makeStore(fakePool());
  assert.deepEqual(await readyStore.ready(), { projectRef: FACTORY_PREVIEW_PROJECT_REF, role: FACTORY_PREVIEW_RUNTIME_ROLE, ayfPrivateAccess: false, signedContextKeyConfigured: true });
  const missingMigration = makeStore(fakePool({ migrationPresent: false }));
  await assert.rejects(missingMigration.ready(), /migration is not fully applied/);
});

test('refuses a runtime role with BYPASSRLS or AYF-private access before project queries', async () => {
  for (const boundary of [{ bypasses_rls: true }, { has_ayf_private_schema_access: true }, { has_ayf_private_table_access: true }]) {
    const pool = fakePool({ boundary });
    const store = makeStore(pool);
    await assert.rejects(store.getProject('proj-syn-test-project', contextA), /isolation check failed/);
    assert.equal(pool.calls.some(call => call.sql.startsWith('select role, status from ea_factory_preview.memberships')), false);
  }
});

test('denies missing, inactive, and insufficient membership before project operations', async () => {
  for (const membership of [null, { role: 'admin', status: 'inactive' }, { role: 'viewer', status: 'active' }]) {
    const pool = fakePool({ membership });
    const store = makeStore(pool);
    await assert.rejects(store.createProject({ ...contextA, projectId: 'proj-syn-test-project', portalSlug: 'tenant-a', state: { sample: true } }), /Active Preview organization membership/);
    assert.equal(pool.calls.some(call => call.sql.startsWith('insert into ea_factory_preview.projects')), false);
  }
});

test('preparer membership is limited to preparing deliveries', async () => {
  const pool = fakePool({ membership: { role: 'preparer', status: 'active' } });
  const store = makeStore(pool);
  const preparer = { ...contextA, actor: { ...contextA.actor, role: 'preparer' } };

  const action = { action: 'prepare', artifact: '{"synthetic":true}', workloadReceipt: { digest: 'a'.repeat(64), expiresAt: Math.floor(Date.now()/1000)+60 } };
  await assert.rejects(store.changeDelivery('proj-syn-test-project', preparer, { action: 'prepare', artifact: '{}' }), /one-use/);
  assert.equal((await store.changeDelivery('proj-syn-test-project', preparer, action)).freshPreparation, true);
  await assert.rejects(store.changeDelivery('proj-syn-test-project', preparer, action), { status: 403 });
  const attempts = pool.calls.filter(call => call.sql.includes('ea_factory_preview.prepare_workload'));
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0].values.slice(1), [action.workloadReceipt.digest, action.workloadReceipt.expiresAt, 'proj-syn-test-project', action.artifact]);
  assert.equal(pool.calls.at(-1).sql, 'rollback');
  assert.ok(!pool.calls.some(call => call.sql.includes('ea_factory_preview.change_delivery')));
  for (const action of ['approve', 'publish']) {
    await assert.rejects(store.changeDelivery('proj-syn-test-project', preparer, { action, sha256: 'a'.repeat(64) }), /sufficient role/);
  }
  await assert.rejects(store.getProject('proj-syn-test-project', preparer), /sufficient role/);
});

test('marketing reviewer can inspect only own tenant assignments; owner can inspect launch decisions', async () => {
  const reviewerPool = fakePool({ membership: { role: 'marketing_reviewer', status: 'active' } });
  const reviewerStore = makeStore(reviewerPool);
  await reviewerStore.listMarketingReviewAssignments(contextA);
  const reviewerRead = reviewerPool.calls.find(call => call.sql.includes('marketing_review_assignments') && call.sql.startsWith('select'));
  assert.ok(reviewerRead);
  assert.deepEqual(reviewerRead.values, [contextA.organizationId, contextA.actor.email]);
  assert.match(reviewerRead.sql, /expires_at > now\(\)/);
  assert.match(reviewerRead.sql, /decision_json, decision_statement_sha256, decision_signature_sha256,\s*verified_at/,
    'reviewer readback returns the signed receipt digests required by the client');
  await assert.rejects(reviewerStore.listMarketingReviewAssignmentsForOwner(contextA, 'launch-a'), /sufficient role/);

  const ownerContext = { organizationId: contextA.organizationId, actor: { email: 'owner@example.invalid' } };
  const ownerPool = fakePool({ membership: { role: 'owner', status: 'active' } });
  const ownerStore = makeStore(ownerPool);
  await ownerStore.listMarketingReviewAssignmentsForOwner(ownerContext, 'launch-a');
  const ownerRead = ownerPool.calls.find(call => call.sql.includes('marketing_review_assignments') && call.sql.startsWith('select'));
  assert.deepEqual(ownerRead.values, [ownerContext.organizationId, 'launch-a']);
  assert.match(ownerRead.sql, /where organization_id=\$1 and launch_id=\$2/);
});

test('creates and reads only the tenant row and sends signed transaction-local context', async () => {
  const pool = fakePool();
  const store = makeStore(pool);
  const created = await store.createProject({ ...contextA, projectId: 'proj-syn-test-project', portalSlug: 'tenant-a', state: { checkpoint: 'fictional' } });
  assert.equal(created.organizationId, contextA.organizationId);
  assert.equal(created.state.synthetic, true);
  assert.ok(pool.calls.some(call => call.sql.startsWith('set local role ea_factory_preview_app')));
  const signed = pool.calls.find(call => call.sql.includes('set_config') && call.values[0] === contextA.organizationId);
  assert.ok(signed);
  assert.equal(typeof signed.values[2], 'string');
  assert.match(signed.values[3], /^[0-9a-f]{64}$/);
  assert.equal(signed.values[3], signFactoryPreviewContext({ organizationId: contextA.organizationId, actorEmail: 'a@example.invalid' }, contextSecret, Number(signed.values[2])).signature);
  assert.equal(pool.calls.some(call => call.sql.startsWith('insert into ea_factory_preview.project_audit')), false, 'audit writes are database-triggered');
  assert.equal((await store.getProject('proj-syn-test-project', contextA)).projectId, 'proj-syn-test-project');
  assert.equal(await store.getProject('proj-syn-test-project', { actor: { email: 'b@example.invalid' }, organizationId: 'org_preview_tenant-b' }), null);
});

test('rejects unsafe synthetic payloads and never targets AYF private tables', async () => {
  const pool = fakePool();
  const store = makeStore(pool);
  await assert.rejects(store.createProject({ ...contextA, projectId: 'proj-syn-test-project', portalSlug: 'tenant-a', state: { paymentStatus: 'none' } }), /sensitive field/);
  await store.getProject('proj-syn-test-project', contextA);
  assert.ok(pool.calls.every(call => !/\bayf_(client|delivery|workflow)_private\./.test(call.sql)));
  assert.ok(pool.calls.some(call => call.sql.includes('has_schema_privilege') && call.values[0]?.includes('ayf_client_private') && call.values[0]?.includes('ayf_workflow_private')));
});
