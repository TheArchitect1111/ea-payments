import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileFactoryPlan} from '../lib/factory-principal-plan.mjs';
import {advancePrincipalExecution,drainPrincipalExecution} from '../lib/ea-principal-execution.mjs';
const standard=['dashboard','amplifi','update-hub'],catalog=[...standard,'applications'];
const scope={projectId:'proj-syn-execution-a',organizationId:'org_preview_alpha'};
function fixture(){
 const website={assetId:'website',sha256:'a'.repeat(64)},portal={assetId:'portal',sha256:'b'.repeat(64)};
 const plan=compileFactoryPlan({websiteDesign:website,portalDesign:portal,businessRequirements:['Applications'],requiredModules:['applications']},catalog,standard).plan;
 const a={...scope,status:'assembled-draft-review-required',requestDigest:'c'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false,designEvidence:{website,portal},website:{compositionSignature:'fixture',puckData:{content:[{type:'EAHero',props:{}}]}},portal:{bricks:plan.bricks.map(id=>({id}))},plan,mapping:{coverage:[{index:0,modules:['applications']}],missing:[],modules:plan.bricks}};
 return {scope,catalog,standard,project:{...scope,status:'ACTIVE',revision:1,createdAt:'2026-12-07T00:00:00Z',state:{synthetic:true,principalAssembly:a}},audit:[{...scope,revision:1,action:'created'}]};
}
function advance(f){
 const outcome=advancePrincipalExecution(f);
 if(outcome.changed){f.project.state.principalExecution=outcome.execution;f.project.revision++;f.audit.push({...f.scope,revision:f.project.revision,action:'module-updated'});}
 return outcome;
}
test('four internal work orders complete, retaining explicit integration and release holds',async()=>{
 const f=fixture();const out=await drainPrincipalExecution(async()=>advance(f));
 assert.equal(out.status,'configuration-staged-review-required');assert.equal(f.project.revision,5);
 assert.deepEqual(out.execution.completed,['quality-review','stage-standard-chassis','verify-staged-chassis','operations-audit']);
 assert.deepEqual(out.execution.integrationPending,['applications']);assert.equal(out.execution.releaseAuthorized,false);
 assert.equal(out.execution.configurationVerified,true);assert.equal(out.execution.operations.scheduler,'not-verified');
 assert.equal(f.project.state.modules,undefined);
});
test('interruption resumes at the durable next task without duplicating work',async()=>{
 const f=fixture();await drainPrincipalExecution(async()=>advance(f),{limit:2});assert.equal(f.project.revision,3);
 const persisted=JSON.parse(JSON.stringify(f));const out=await drainPrincipalExecution(async()=>advance(persisted));
 assert.equal(out.execution.completed.length,4);assert.equal(persisted.project.revision,5);
 const again=await drainPrincipalExecution(async()=>advance(persisted));assert.equal(again.changed,false);assert.equal(persisted.project.revision,5);
});
test('cross-tenant, paused and non-synthetic requests make no writes',()=>{
 for(const change of ['tenant','paused','synthetic']){
  const f=fixture();
  if(change==='tenant')f.scope={...scope,organizationId:'org_preview_other'};
  if(change==='paused')f.project.status='PAUSED';
  if(change==='synthetic')f.project.state.synthetic=false;
  assert.equal(advance(f).changed,false);assert.equal(f.project.revision,1);
 }
});
test('structural rejection and audit gap stop work without fabricating completion',()=>{
 for(const kind of ['quality','audit']){
  const f=fixture();
  if(kind==='quality')f.project.state.principalAssembly.mapping.missing=[0];else f.audit=[];
  const r=advance(f);assert.equal(r.execution.completed.length,0);assert.equal(r.status,kind==='quality'?'quality-blocked':'audit-gap');
  assert.equal(advance(f).changed,false);
 }
});
test('tampered or obsolete queue cannot advance',()=>{
 for(const tamper of ['digest','order','release','config']){
  const f=fixture();advance(f);advance(f);
  const q=f.project.state.principalExecution;
  if(tamper==='digest')q.assemblyDigest='d'.repeat(64);
  if(tamper==='order')q.completed.reverse();
  if(tamper==='release')q.releaseAuthorized=true;
  if(tamper==='config')q.stagedModules=[];
  const r=advance(f);assert.equal(r.status,'review-required');assert.equal(r.changed,false);
 }
});
test('bounded drain propagates interruptions and never runs more than four tasks',async()=>{
 let n=0;await drainPrincipalExecution(async()=>{n++;return {changed:true,status:'queued'}},{limit:99});assert.equal(n,4);
 await assert.rejects(drainPrincipalExecution(async()=>{throw new Error('fixture interruption');}),/fixture interruption/);
});
