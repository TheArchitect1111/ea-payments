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

function fakePool({ membership = { role: 'admin', status: 'active' }, boundary = {}, migrationPresent = true, simulateAudit = false } = {}) {
  const calls = [];
  const projects = new Map();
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
                context_key_configured: true,
              }
            : {
                membership_table: null,
                projects_table: null,
                audit_table: null,
                eacp_table: null,
                website_pages_table: null,
                website_reader: null,
                context_key_configured: false,
              }] };
          if (normalized.startsWith('select role, status from ea_factory_preview.memberships')) return { rows: membership ? [membership] : [] };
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
          if (normalized.startsWith('select event_id, project_id')) {
            const p=projects.get(`${values[0]}:${values[1]}`);
            return {rows:simulateAudit&&p?Array.from({length:p.revision},(_,i)=>({organization_id:p.organization_id,project_id:p.project_id,revision:i+1,action:i===0?'created':'module-updated',created_at:p.created_at})):[]};
          }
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

  assert.equal(await store.changeDelivery('proj-syn-test-project', preparer, {
    action: 'prepare', artifact: '{"synthetic":true}',
  }), undefined);
  assert.ok(pool.calls.some(call => call.sql.includes('ea_factory_preview.change_delivery') && call.values[2] === 'prepare'));
  for (const action of ['approve', 'publish']) {
    await assert.rejects(store.changeDelivery('proj-syn-test-project', preparer, { action, sha256: 'a'.repeat(64) }), /sufficient role/);
  }
  await assert.rejects(store.getProject('proj-syn-test-project', preparer), /sufficient role/);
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


test('Principal draft checkpoint is tenant-scoped, revision-guarded and idempotent', async () => {
  const pool=fakePool(), store=makeStore(pool), id='proj-syn-principal-test';
  const draft={status:'assembled-draft-review-required',projectId:id,organizationId:contextA.organizationId,requestDigest:'a'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false};
  await store.createProject({...contextA,projectId:id,portalSlug:'tenant-a',state:{}});
  await assert.rejects(store.savePrincipalAssembly(id,0,draft,contextA),/changed concurrently/);
  await assert.rejects(store.savePrincipalAssembly(id,1,{...draft,releaseAuthorized:true},contextA),/unverified scoped draft/);
  const other={organizationId:'org_preview_tenant-b',actor:{email:'b@example.invalid'}};
  await assert.rejects(store.savePrincipalAssembly(id,1,draft,other),/tenant mismatch/);
  assert.equal(await store.savePrincipalAssembly(id,1,{...draft,organizationId:other.organizationId},other),null);
  const saved=await store.savePrincipalAssembly(id,1,draft,contextA);
  assert.equal(saved.revision,2);
  assert.deepEqual(saved.state.principalAssembly,draft);
  assert.equal((await store.savePrincipalAssembly(id,1,draft,contextA)).revision,2);
  await assert.rejects(store.savePrincipalAssembly(id,2,{...draft,requestDigest:'b'.repeat(64)},contextA),/requires separate review/);
  const paused=pool.projects.get(contextA.organizationId+':'+id);
  paused.status='PAUSED';
  await assert.rejects(store.savePrincipalAssembly(id,2,draft,contextA),/Paused projects/);
});
test('staff cannot write Principal assembly checkpoint',async()=>{
  const id='proj-syn-principal-staff';
  const draft={status:'assembled-draft-review-required',projectId:id,organizationId:contextA.organizationId,requestDigest:'a'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false};
  await assert.rejects(makeStore(fakePool({membership:{role:'staff',status:'active'}})).savePrincipalAssembly(id,1,draft,contextA),/sufficient role/);
});

test('Principal supervision snapshot uses admin tenant scope and does not mutate state',async()=>{
  const pool=fakePool(), store=makeStore(pool), id='proj-syn-supervision-test';
  await store.createProject({...contextA,projectId:id,portalSlug:'tenant-a',state:{}});
  const start=pool.calls.length;
  const snapshot=await store.readPrincipalSnapshot(id,contextA);
  assert.equal(snapshot.project.revision,1);
  assert.equal(snapshot.project.organizationId,contextA.organizationId);
  assert.deepEqual(snapshot.audit,[]);
  assert.equal(pool.calls.slice(start).some(c=>c.sql.startsWith('update ')),false);
  assert.equal(await store.readPrincipalSnapshot(id,{organizationId:'org_preview_tenant-b',actor:{email:'b@example.invalid'}}),null);
  await assert.rejects(makeStore(fakePool({membership:{role:'staff',status:'active'}})).readPrincipalSnapshot(id,contextA),/sufficient role/);
});

test('atomic Principal advancement persists a resumable internal queue without granting portal access',async()=>{
  const pool=fakePool({simulateAudit:true}),store=makeStore(pool),id='proj-syn-principal-work';
  const standard=['dashboard','amplifi','update-hub'];
  const project=await store.createProject({...contextA,projectId:id,portalSlug:'tenant-a',state:{}});
  const assembly={projectId:id,organizationId:contextA.organizationId,status:'assembled-draft-review-required',requestDigest:'a'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false,
    designEvidence:{website:{sha256:'b'.repeat(64)},portal:{sha256:'c'.repeat(64)}},
    website:{compositionSignature:'fixture',puckData:{content:[{type:'EAHero',props:{}}]}},portal:{bricks:standard.map(id=>({id}))},
    plan:{bricks:standard,chassis:{profile:'canonical-portal',standardModules:standard},requirements:['Dashboard'],workOrders:[{id:'verify-designs',dependsOn:[]},{id:'website',dependsOn:['verify-designs']},{id:'portal',dependsOn:['verify-designs']},...standard.map(id=>({id:'brick-'+id,dependsOn:['portal']})),{id:'quality',dependsOn:['website','portal',...standard.map(id=>'brick-'+id)]}]},
    mapping:{coverage:[{index:0,modules:['dashboard']}],missing:[],modules:standard}};
  await store.savePrincipalAssembly(id,project.revision,assembly,contextA);
  assert.equal((await store.advancePrincipalWork(id,contextA,standard,standard)).execution.completed.length,1);
  const reopened=makeStore(pool);
  for(let i=0;i<3;i++)await reopened.advancePrincipalWork(id,contextA,standard,standard);
  const final=await reopened.getProject(id,contextA);
  assert.equal(final.revision,6);assert.equal(final.state.principalExecution.status,'configuration-staged-review-required');
  assert.equal(final.state.principalExecution.releaseAuthorized,false);
  assert.equal((await reopened.advancePrincipalWork(id,contextA,standard,standard)).changed,false);
  assert.equal(await reopened.advancePrincipalWork(id,{organizationId:'org_preview_tenant-b',actor:{email:'b@example.invalid'}},standard,standard),null);
  assert.equal((await reopened.getProject(id,contextA)).revision,6);
  assert.equal(final.state.modules?.dashboard?.lastCheckpoint,undefined);
  const activated=await reopened.applyPrincipalRuntime(id,contextA,standard,standard,{kind:'activate'});
  assert.equal(activated.status,'active');
  const saved=await reopened.applyPrincipalRuntime(id,contextA,standard,standard,{kind:'save-draft',id:'sample-draft',body:'Fictional content'});
  assert.equal(saved.runtime.projection.draftCount,1);
  const replay=await reopened.applyPrincipalRuntime(id,contextA,standard,standard,{kind:'save-draft',id:'sample-draft',body:'Fictional content'});
  assert.equal(replay.changed,false);
  const other=await reopened.applyPrincipalRuntime(id,{organizationId:'org_preview_tenant-b',actor:{email:'b@example.invalid'}},standard,standard,{kind:'activate'});
  assert.equal(other,null);
  const restored=await makeStore(pool).getProject(id,contextA);
  assert.equal(restored.state.principalRuntime.drafts.length,1);
  assert.equal(restored.state.principalRuntime.releaseAuthorized,false);
  const native=async p=>({version:2,assemblyDigest:p.state.principalAssembly.requestDigest,scope:'sandbox-native-engine',releaseAuthorized:false,
    records:Object.fromEntries(['a','b','c','d','e','f'].map(k=>[k,{organizationId:p.organizationId,portalSlug:p.portalSlug}])),
    checks:Object.fromEntries(['certifiedAdmission','amplifiGeneration','amplifiReview','updateHubWorkflow','durablePortReadback','replay','crossTenantDenied','staffOnlyDenied','dashboardContent'].map(k=>[k,true])),pending:[],dashboard:{draftCount:1,updateCount:1,captureCount:0,routedCount:0}});
  const acceptance=await reopened.applyPrincipalNativeBricks(id,contextA,standard,standard,native);
  assert.equal(acceptance.status,'verified');
  assert.equal((await makeStore(pool).getProject(id,contextA)).state.principalNativeBricks.scope,'sandbox-native-engine');
  assert.equal((await reopened.applyPrincipalNativeBricks(id,contextA,standard,standard,native)).status,'verified-replay');
  assert.equal(await reopened.applyPrincipalNativeBricks(id,{organizationId:'org_preview_tenant-b',actor:{email:'b@example.invalid'}},standard,standard,async()=>{throw Error('cross-tenant execution');}),null);
  await assert.rejects(reopened.applyPrincipalNativeBricks(id,contextA,standard,standard,async p=>({...await native(p),releaseAuthorized:true})),/evidence rejected/);


});