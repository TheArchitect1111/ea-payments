import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePrincipalSupervision,readWithBoundedRecovery} from '../lib/ea-principal-supervision.mjs';
const scope={projectId:'proj-syn-quality-a',organizationId:'org_preview_alpha'};
const standard=['dashboard','amplifi','update-hub'], catalog=[...standard,'applications'];
const now=Date.parse('2026-12-07T12:00:00Z');
const timestamp='2026-12-07T11:00:00Z';
function fixture(){
 const workOrders=[{id:'verify-designs',dependsOn:[]},{id:'website',dependsOn:['verify-designs']},{id:'portal',dependsOn:['verify-designs']},...standard.map(id=>({id:'brick-'+id,dependsOn:['portal']})),{id:'quality',dependsOn:['website','portal',...standard.map(id=>'brick-'+id)]}];
 const assembly={...scope,status:'assembled-draft-review-required',requestDigest:'a'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false,
 designEvidence:{website:{sha256:'b'.repeat(64)},portal:{sha256:'c'.repeat(64)}},
 website:{compositionSignature:'draft',puckData:{content:[{type:'EAHero',props:{}}]}},
 portal:{bricks:standard.map(id=>({id}))},plan:{bricks:[...standard],chassis:{profile:'canonical-portal',standardModules:[...standard]},requirements:['Member dashboard'],workOrders},
 mapping:{coverage:[{index:0,modules:['dashboard']}],missing:[],modules:[...standard]}};
 const project={...scope,status:'ACTIVE',revision:1,createdAt:timestamp,state:{synthetic:true,principalAssembly:assembly,modules:Object.fromEntries(standard.map(id=>[id,{lastCheckpoint:timestamp}]))}};
 return {project,scope,standard,catalog,now,audit:[{...scope,revision:1,action:'created'}]};
}
test('structural pass never certifies or releases a functioning solution',()=>{const r=evaluatePrincipalSupervision(fixture());assert.equal(r.quality.structuralPass,true);assert.equal(r.quality.releaseAuthorized,false);assert.equal(r.quality.functionalAcceptance,'not-verified');assert.equal(r.executive.decision,'hold-release');assert.equal(r.operations.auditComplete,true);});
test('wrong tenant, project, and non-synthetic records are refused',()=>{for(const change of [{organizationId:'org_preview_beta'},{projectId:'proj-syn-other'},{state:{synthetic:false}}]){const f=fixture();Object.assign(f.project,change);assert.equal(evaluatePrincipalSupervision(f),null);}});
test('missing draft escalates to Factory without making a repair',()=>{const f=fixture();delete f.project.state.principalAssembly;const r=evaluatePrincipalSupervision(f);assert.equal(r.quality.verdict,'blocked');assert.ok(r.executive.assignments.some(a=>a.reason==='assembly-missing'&&a.to==='factory'));});
test('fake release and duplicated image digests fail independent QA',()=>{const f=fixture(),a=f.project.state.principalAssembly;a.releaseAuthorized=true;a.designEvidence.portal.sha256=a.designEvidence.website.sha256;const r=evaluatePrincipalSupervision(f);assert.equal(r.quality.checks.releaseBoundary,false);assert.equal(r.quality.checks.distinctDesignDigests,false);});
test('unknown brick and invalid dependency sequence fail QA',()=>{const f=fixture(),a=f.project.state.principalAssembly;a.plan.bricks.push('not-registered');a.plan.workOrders.reverse();const r=evaluatePrincipalSupervision(f);assert.equal(r.quality.checks.chassisInventory,false);assert.equal(r.quality.checks.workOrderDependencies,false);});
test('missing mapping or forbidden website blocks fail QA',()=>{const f=fixture(),a=f.project.state.principalAssembly;a.mapping.coverage=[];a.website.puckData.content[0].type='EAFeatures';const r=evaluatePrincipalSupervision(f);assert.equal(r.quality.checks.requirementCoverage,false);assert.equal(r.quality.checks.websiteStructure,false);});
test('audit gap and paused project are escalated, not auto-resumed',()=>{const f=fixture();f.project.status='PAUSED';f.project.revision=3;const r=evaluatePrincipalSupervision(f);assert.equal(r.operations.auditComplete,false);assert.ok(r.operations.signals.some(s=>s.code==='audit-gap'&&s.severity==='critical'));assert.ok(r.operations.signals.some(s=>s.code==='project-inactive'));assert.equal(r.operations.repairAuthority,'read-only-recheck');});
test('future checkpoint does not establish a module record',()=>{const f=fixture();f.project.state.modules.dashboard.lastCheckpoint='2027-01-01';const r=evaluatePrincipalSupervision(f);assert.equal(r.operations.moduleCheckpoints[0].recorded,false);assert.ok(r.operations.signals.some(s=>s.code==='module-checkpoints-missing'));});
test('nonstandard brick explicitly needs integration',()=>{const f=fixture(),a=f.project.state.principalAssembly;a.plan.bricks.push('applications');const r=evaluatePrincipalSupervision(f);assert.deepEqual(r.quality.integrationPending,['applications']);assert.ok(r.operations.signals.some(s=>s.code==='integration-pending'));});
test('transient read recovers at most once',async()=>{let n=0;const r=await readWithBoundedRecovery(async()=>{if(++n===1)throw Object.assign(new Error('retry'),{code:'40001'});return 'snapshot';});assert.deepEqual(r,{ok:true,value:'snapshot',attempts:2});});
test('persistent transient read is exhausted; permission denial is never retried',async()=>{for(const [code,attempts,disposition] of [['ETIMEDOUT',2,'retry-exhausted'],['42501',1,'escalate']]){let n=0;const r=await readWithBoundedRecovery(async()=>{n++;throw Object.assign(new Error('failed'),{code});});assert.deepEqual(r,{ok:false,attempts,disposition});assert.equal(n,attempts);}});

test('health receipts are current only for the exact project revision and freshness window',()=>{
 const f=fixture();
 const h={organization_id:f.scope.organizationId,project_id:f.scope.projectId,source_revision:1,status:'healthy',checked_at:new Date(f.now-60000).toISOString(),checks_run:'36',projection_repairs:'1',native_verified:true,audit_complete:true};
 const report=evaluatePrincipalSupervision({...f,health:h});
 assert.equal(report.operations.monitor.current,true);assert.equal(report.operations.monitor.nativeVerified,true);assert.equal(report.quality.releaseAuthorized,false);
 assert.equal(evaluatePrincipalSupervision({...f,health:{...h,project_id:'proj-syn-other'}}).operations.monitor,null);
 assert.equal(evaluatePrincipalSupervision({...f,health:{...h,source_revision:2}}).operations.monitor.current,false);
 assert.equal(evaluatePrincipalSupervision({...f,health:{...h,checked_at:new Date(f.now-240000).toISOString()}}).operations.monitor.nativeVerified,false);
});
