'use strict';
const t=require('node:test'),a=require('node:assert/strict');
const {createCtpReminderPreviewStage}=require('./lib/ctp-reminder-preview-stage.cjs');
const exact=Object.freeze({environment:'preview',tenantId:'tenant',deploymentId:'dpl_12345678901234567890',buildDigest:'a'.repeat(64),deliveryEnabled:false});
const f=(opt={})=>{
 const state={writes:0,calls:0,rows:new Map(),occurrenceId:'occ1',tenantId:'tenant',...opt};
 const stage=createCtpReminderPreviewStage({exact,readVerifiedOccurrence:async()=>({...exact,tenantId:state.tenantId,
  source:'verified-current-synthetic-ctp-occurrence',authorized:true,synthetic:true,occurrenceId:state.occurrenceId,submissionId:'submission',version:1,scheduledAt:9000}),
  async stageOrRead(c){state.calls++;if(!state.rows.has(c.key)){state.writes++;state.rows.set(c.key,{...c,status:'STAGED_NO_DELIVERY',version:c.expectedVersion,providerCalls:0});}
   if(state.ambiguous)throw Error('after commit');return state.rows.get(c.key);},
  async readReceipt(c){return state.rows.get(c.key);}});
 return {stage,state};
};
t('sequential and concurrent calls reuse one fixture receipt; reschedule UUID allows same time',async()=>{const {stage,state}=f();const r=await Promise.all([stage(),stage(),stage()]);a.equal(r[0].status,'STAGED_NO_DELIVERY');a.deepEqual(r[1],r[0]);a.deepEqual(await stage(),r[0]);a.equal(state.writes,1);state.occurrenceId='occ2';a.notEqual((await stage()).key,r[0].key);a.equal(state.writes,2);});
t('ambiguous write reconciles otherwise holds, never repeats the write in that invocation',async()=>{const {stage,state}=f({ambiguous:true});a.equal((await stage()).status,'STAGED_NO_DELIVERY');a.equal(state.calls,1);a.equal(state.writes,1);});
t('cross-tenant/session and unconfigured/production path do not reach store',async()=>{const {stage,state}=f({tenantId:'other'});a.equal((await stage()).status,'HOLD');a.equal(state.calls,0);a.equal((await createCtpReminderPreviewStage()()).status,'HOLD');});
