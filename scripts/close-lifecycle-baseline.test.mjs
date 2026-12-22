import test from 'node:test';
import assert from 'node:assert/strict';
import {transferCloseProject} from '../lib/close-provider.mjs';
const receipt={handoffId:'synthetic-handoff',receiptId:'synthetic-settlement'};
function fixture(){
 const order={tenantId:'tenant',handoff:{id:receipt.handoffId,settlementReceiptId:receipt.receiptId},receipts:{deposit:{id:receipt.receiptId,revoked:false}}};
 const state={launches:[],approvals:[]};let project,creates=0;
 const args={read:async()=>state,exact:()=>order,receipt,context:{organizationId:'tenant'},portalSlug:'approved-synthetic',
   queue:async(brief,guard)=>{const id='launch-fixture';guard(state,id);state.launches.push({...brief,id,status:'under-review',approvalRecord:{status:'queued'}});},
   store:{getProject:async()=>project,createProject:async({projectId,portalSlug,state})=>{
     creates++;project={projectId,portalSlug,state,organizationId:'tenant',status:'ACTIVE',revision:1};
   }},projectIdFor:id=>'project-'+id,seedFor:()=>({synthetic:true,pipelineStatus:'COMPLETE'})};
 return {args,state,order,creates:()=>creates,project:()=>project,approve(){
   const l=state.launches[0];l.status='approved';l.approvalRecord={id:'approval-fixture',launchId:l.id,status:'approved'};
   state.approvals.push(l.approvalRecord);
 }};
}
test('waiting for independent approval creates no project; approved exact handoff stages milestones only once',async()=>{
 const f=fixture();assert.equal((await transferCloseProject(f.args)).status,'PENDING_FACTORY_APPROVAL');assert.equal(f.creates(),0);
 f.approve();const result=await transferCloseProject(f.args);
 assert.equal(result.lifecycle,'SYNTHETIC_BASELINE_VERIFIED');assert.equal(f.project().state.closeLifecycle.notifications,'NOT_QUEUED');
 assert.equal(f.project().state.closeLifecycle.acceptance,'NOT_ACCEPTED');assert.equal(f.project().state.closeLifecycle.closeout,'OPEN');
 assert.equal(f.project().state.closeLifecycle.approvalId,'approval-fixture');
 assert.equal(result.deliveryEnabled,false);assert.equal(result.fulfillmentAuthorized,false);
 assert.deepEqual(await transferCloseProject(f.args),result);assert.equal(f.creates(),1);
});
test('legacy state stays untouched and an inconsistent baseline cannot verify',async()=>{
 const f=fixture();await transferCloseProject(f.args);f.approve();await transferCloseProject(f.args);
 f.project().state.closeLifecycle.notifications='QUEUED';
 await assert.rejects(transferCloseProject(f.args),{code:'CLOSE_LIFECYCLE_BASELINE_READBACK_FAILED'});
 delete f.project().state.closeLifecycle;
 assert.equal((await transferCloseProject(f.args)).lifecycle,'LEGACY_BASELINE_NOT_RECORDED');
 assert.equal(f.creates(),1);assert.equal(f.project().state.closeLifecycle,undefined);
});

test('canonical create collision reconciles only after exact tenant and baseline readback',async()=>{
 const f=fixture();
 await transferCloseProject(f.args);f.approve();
 const make=f.args.store.createProject;let collisions=0;
 f.args.store.createProject=async p=>{
   if(f.project()){collisions++;throw Object.assign(new Error('Preview project already exists in this organization.'),{
     name:'FactoryPreviewStoreError',status:409,
   });}
   await make(p);
 };
 const results=await Promise.all([transferCloseProject(f.args),transferCloseProject(f.args)]);
 assert.deepEqual(results[0],results[1]);assert.equal(f.creates(),1);assert.equal(collisions,1);
 assert.equal(results[0].nextAction,'SYNTHETIC_KICKOFF_PENDING');
 f.project().organizationId='foreign';
 await assert.rejects(transferCloseProject(f.args),{code:'CLOSE_FACTORY_READBACK_FAILED'});
});
