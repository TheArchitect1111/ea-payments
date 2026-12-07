import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileFactoryPlan} from '../lib/factory-principal-plan.mjs';
import {interpretPrincipalVision,mergePrincipalMappings} from '../lib/factory-principal-vision.mjs';
import {evaluatePrincipalSupervision,readWithBoundedRecovery} from '../lib/ea-principal-supervision.mjs';
import {evaluateFactoryPrincipal} from '../lib/factory-principal-policy.mjs';
const standard=['dashboard','amplifi','update-hub'];
const catalog=[...standard,'applications','calendar'];
const now=Date.parse('2026-12-07T12:00:00Z');
const created='2026-12-07T11:00:00Z';
function manufacture({projectId,organizationId,modules,requirements,digits}){
  const scope={projectId,organizationId};
  const shapes={description:'Fictional design fixture',headline:'Fixture title',primaryColor:'#123456',accentColor:'#abcdef',lens:'editorial'};
  // Simulated provider response; does not claim a real image interpretation or browser build.
  const website=interpretPrincipalVision(JSON.stringify({...shapes,mappings:[]}),catalog,requirements.length);
  const portal=interpretPrincipalVision(JSON.stringify({...shapes,mappings:modules.map((id,index)=>({index,modules:[id],reason:'Explicit synthetic requirement'}))}),catalog,requirements.length);
  const mapping=mergePrincipalMappings(website,portal,requirements.length,standard);
  const websiteDesign={assetId:'website',sha256:digits[0].repeat(64)},portalDesign={assetId:'portal',sha256:digits[1].repeat(64)};
  const result=compileFactoryPlan({websiteDesign,portalDesign,businessRequirements:requirements,requiredModules:mapping.modules},catalog,standard);
  assert.equal(result.ok,true);
  const plan=result.plan;
  const draft={...scope,version:1,status:'assembled-draft-review-required',requestDigest:digits[2].repeat(64),releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false,
    designEvidence:{website:websiteDesign,portal:portalDesign},website:{compositionSignature:'fixture-only',puckData:{content:[{type:'EAHero',props:{}}]}},portal:{bricks:plan.bricks.map(id=>({id}))},plan,mapping};
  const project={...scope,status:'ACTIVE',revision:1,createdAt:created,state:{synthetic:true,principalAssembly:draft,modules:{}}};
  return {scope,project,audit:[{...scope,revision:1,action:'created'}],catalog,standard,now};
}
function pair(){return [
 manufacture({projectId:'proj-syn-principal-alpha',organizationId:'org_preview_alpha',modules:['dashboard'],requirements:['Member dashboard'],digits:['a','b','c']}),
 manufacture({projectId:'proj-syn-principal-beta',organizationId:'org_preview_beta',modules:['applications','calendar'],requirements:['Applications','Appointments'],digits:['d','e','f']})
];}
test('two separate synthetic planning and QA fixtures retain distinct scoped module manifests',()=>{
 const [a,b]=pair();const ar=evaluatePrincipalSupervision(a),br=evaluatePrincipalSupervision(b);
 assert.equal(ar.quality.structuralPass,true);assert.equal(br.quality.structuralPass,true);
 assert.deepEqual(ar.quality.integrationPending,[]);assert.deepEqual(br.quality.integrationPending,['applications','calendar']);
 assert.equal(ar.quality.releaseAuthorized,false);assert.equal(br.executive.decision,'hold-release');
 assert.notEqual(a.project.state.principalAssembly.requestDigest,b.project.state.principalAssembly.requestDigest);
});
test('cross-tenant and cross-project inspection fails closed in both directions',()=>{
 const [a,b]=pair();assert.equal(evaluatePrincipalSupervision({...a,scope:b.scope}),null);assert.equal(evaluatePrincipalSupervision({...b,scope:a.scope}),null);
 assert.equal(evaluatePrincipalSupervision({...a,scope:{...a.scope,projectId:b.scope.projectId}}),null);
});
test('missing mandatory QA edge is rejected even if graph is topologically ordered',()=>{
 const [a]=pair();a.project.state.principalAssembly.plan.workOrders.at(-1).dependsOn=[];
 assert.equal(evaluatePrincipalSupervision(a).quality.checks.workOrderDependencies,false);
});
test('extra arbitrary work order is rejected',()=>{
 const [a]=pair();a.project.state.principalAssembly.plan.workOrders.push({id:'external-publish',dependsOn:['quality']});
 assert.equal(evaluatePrincipalSupervision(a).quality.checks.workOrderDependencies,false);
});
test('audit gap and independent other-project assessment',()=>{
 const [a,b]=pair();a.project.revision=2;
 const ar=evaluatePrincipalSupervision(a),br=evaluatePrincipalSupervision(b);
 assert.equal(ar.operations.auditComplete,false);assert.ok(ar.executive.assignments.some(x=>x.reason==='audit-gap'));assert.equal(br.operations.auditComplete,true);
 assert.equal(br.quality.structuralPass,true);
});
test('transient read recovers without affecting other tenant; persistent denial escalates',async()=>{
 const [a,b]=pair();let n=0;
 const ar=await readWithBoundedRecovery(async()=>{if(++n===1)throw Object.assign(new Error('fixture'),{code:'40001'});return evaluatePrincipalSupervision(a);});
 const br=await readWithBoundedRecovery(async()=>{throw Object.assign(new Error('fixture'),{code:'42501'});});
 assert.equal(ar.ok,true);assert.equal(ar.attempts,2);assert.equal(ar.value.projectId,a.scope.projectId);
 assert.equal(br.ok,false);assert.equal(br.attempts,1);assert.equal(br.disposition,'escalate');
 assert.equal(evaluatePrincipalSupervision(b).quality.structuralPass,true);
});
test('Principal inspection cannot authorize dispatch or production release',()=>{
 const grant={principal:'factory',mode:'inspect',synthetic:true,projectId:'proj-syn-principal-alpha',capabilities:['production']};
 const context={projectId:grant.projectId,pipelineStatus:'BUILDING'};
 const preview=evaluateFactoryPrincipal({environment:'preview',grant,context,capabilityId:'production'});
 const production=evaluateFactoryPrincipal({environment:'production',grant,context,capabilityId:'production'});
 assert.equal(preview.dispatch,false);assert.equal(production.status,'blocked');assert.equal(production.dispatch,false);
});
