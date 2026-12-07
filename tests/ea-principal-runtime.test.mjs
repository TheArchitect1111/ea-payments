import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileFactoryPlan} from '../lib/factory-principal-plan.mjs';
import {advancePrincipalExecution} from '../lib/ea-principal-execution.mjs';
import {runPrincipalRuntime} from '../lib/ea-principal-runtime.mjs';
const standard=['dashboard','amplifi','update-hub'],catalog=[...standard,'applications'];
function fixture(suffix='alpha'){
 const scope={projectId:'proj-syn-runtime-'+suffix,organizationId:'org_preview_'+suffix};
 const website={assetId:'website',sha256:'a'.repeat(64)},portal={assetId:'portal',sha256:'b'.repeat(64)};
 const plan=compileFactoryPlan({websiteDesign:website,portalDesign:portal,businessRequirements:['Dashboard'],requiredModules:['dashboard']},catalog,standard).plan;
 const assembly={...scope,status:'assembled-draft-review-required',requestDigest:'c'.repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false,designEvidence:{website,portal},website:{compositionSignature:'fixture',puckData:{content:[{type:'EAHero',props:{}}]}},portal:{bricks:plan.bricks.map(id=>({id}))},plan,mapping:{coverage:[{index:0,modules:['dashboard']}],missing:[],modules:plan.bricks}};
 const f={scope,catalog,standard,project:{...scope,status:'ACTIVE',revision:1,createdAt:'2026-12-07T00:00:00Z',state:{synthetic:true,principalAssembly:assembly}},audit:[{...scope,revision:1,action:'created'}]};
 for(let i=0;i<4;i++){const r=advancePrincipalExecution(f);assert.equal(r.changed,true);f.project.state.principalExecution=r.execution;bump(f);}
 return f;
}
function bump(f){f.project.revision++;f.audit.push({...f.scope,revision:f.project.revision,action:'module-updated'});}
function run(f,action){const r=runPrincipalRuntime({...f,action});if(r.changed){f.project.state.principalRuntime=r.runtime;bump(f);}return r;}
test('synthetic draft, update and dashboard counts persist and replay without duplication',()=>{
 const f=fixture();assert.equal(run(f,{kind:'activate'}).changed,true);
 assert.equal(run(f,{kind:'activate'}).changed,false);
 assert.equal(run(f,{kind:'save-draft',id:'draft-1',body:'Fictional copy'}).status,'saved');
 const before=f.project.revision;
 assert.equal(run(f,{kind:'save-draft',id:'draft-1',body:'Fictional copy'}).status,'replay');
 assert.equal(f.project.revision,before);
 assert.equal(run(f,{kind:'save-draft',id:'draft-1',body:'Different'}).status,'id-conflict');
 const saved=run(f,{kind:'save-update',id:'update-1',body:'Fictional note'});
 assert.deepEqual(saved.runtime.projection,{draftCount:1,updateCount:1,modules:['amplifi','dashboard','update-hub']});
 assert.equal(saved.runtime.releaseAuthorized,false);
 assert.equal(saved.runtime.drafts[0].status,'internal-draft');
});
test('maintenance repairs only derived counts and is idempotent',()=>{
 const f=fixture();run(f,{kind:'activate'});run(f,{kind:'save-draft',id:'d',body:'Example'});
 f.project.state.principalRuntime.projection.draftCount=99;
 const original=JSON.stringify(f.project.state.principalRuntime.drafts);
 assert.equal(run(f,{kind:'maintain'}).status,'projection-repaired');
 assert.equal(f.project.state.principalRuntime.projection.draftCount,1);
 assert.equal(JSON.stringify(f.project.state.principalRuntime.drafts),original);
 assert.equal(run(f,{kind:'maintain'}).changed,false);
});
test('scope, pause, queue, audit and unsafe action barriers',()=>{
 for(const kind of ['tenant','pause','queue','audit','release']){
  const f=fixture();
  if(kind==='tenant')f.scope.organizationId='org_preview_other';
  if(kind==='pause')f.project.status='PAUSED';
  if(kind==='queue')f.project.state.principalExecution.completed.pop();
  if(kind==='audit')f.audit=[];
  if(kind==='release')f.project.state.principalExecution.releaseAuthorized=true;
  assert.equal(run(f,{kind:'activate'}).changed,false);
 }
 const f=fixture();run(f,{kind:'activate'});
 for(const action of [{kind:'publish'},{kind:'activate',releaseAuthorized:true},{kind:'save-draft',id:'d',body:'<script>'}])assert.equal(run(f,action).changed,false);
});
test('two synthetic tenants remain independent',()=>{
 const a=fixture('alpha'),b=fixture('beta');run(a,{kind:'activate'});run(b,{kind:'activate'});
 run(a,{kind:'save-update',id:'shared-id',body:'Alpha'});
 assert.equal(b.project.state.principalRuntime.updates.length,0);
 run(b,{kind:'save-update',id:'shared-id',body:'Beta'});
 assert.equal(a.project.state.principalRuntime.updates[0].body,'Alpha');
});
test('corrupt source records stop maintenance rather than being overwritten',()=>{
 const f=fixture();run(f,{kind:'activate'});run(f,{kind:'save-draft',id:'d',body:'Example'});
 f.project.state.principalRuntime.drafts[0].status='published';
 const before=JSON.stringify(f.project.state.principalRuntime);
 assert.equal(run(f,{kind:'maintain'}).status,'runtime-review-required');
 assert.equal(JSON.stringify(f.project.state.principalRuntime),before);
});

test('opening a workspace automatically repairs derived drift without touching records',()=>{
 const f=fixture();run(f,{kind:'activate'});run(f,{kind:'save-update',id:'u',body:'Synthetic note'});
 f.project.state.principalRuntime.projection.updateCount=0;
 const out=run(f,{kind:'activate'});assert.equal(out.status,'projection-repaired');assert.equal(out.runtime.projection.updateCount,1);
 assert.equal(out.runtime.updates[0].body,'Synthetic note');
});

test('jsonb object-key reordering is not projection drift',()=>{
 const f=fixture();run(f,{kind:'activate'});run(f,{kind:'save-update',id:'u',body:'Example'});
 const runtime=f.project.state.principalRuntime;
 runtime.projection={modules:runtime.projection.modules,updateCount:1,draftCount:0};
 const revision=f.project.revision;
 assert.equal(run(f,{kind:'activate'}).status,'active');
 assert.equal(run(f,{kind:'maintain'}).status,'healthy');
 assert.equal(f.project.revision,revision);
});
