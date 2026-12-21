import test from 'node:test';
import assert from 'node:assert/strict';
import {CLOSE_COMMISSIONING_BRANCH,resolvePublisherScope,persistPublisherRehearsal} from '../lib/discovery/publisher-rehearsal.mjs';
import {closeCommissioningEnabled,persistCloseCommissioning,readCloseCommissioning} from '../lib/close-commissioning.mjs';
const preparer='prep@example.invalid',reviewer='review@example.invalid',tenant='recFixture',approvedAccount='acct_Fixture1234';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:CLOSE_COMMISSIONING_BRANCH,VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),
 VERCEL_URL:'fixture.vercel.app',EA_FACTORY_PREVIEW_STORAGE:'1',EA_CLIENT_FIRST_PUBLISHER_REHEARSAL:'1',EA_CLOSE_TEST_COMMISSIONING_ENABLED:'1',
 EA_CLOSE_APPROVED_TEST_ACCOUNT_ID:approvedAccount,EA_CLIENT_FIRST_PILOT_TENANT:tenant,EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL:preparer,EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL:reviewer};
const scope=(email,e=env)=>resolvePublisherScope({organizationId:tenant,actor:{email}},e);
async function fixture(stage=true){
 let state={version:0,other:'preserved'},writes=0,counter=0;
 const read=async()=>structuredClone(state);
 const update=async fn=>{const next=await read();if(await fn(next)===false)return;if(next.version!==state.version)throw Error('CAS_CONFLICT');next.version++;state=next;writes++;};
 const publish=(who,input)=>persistPublisherRehearsal({scope:scope(who),input,read,update,newId:()=>String(++counter)});
 const p=await publish(preparer,{action:'prepare',channel:'admin'});
 const binding={channel:p.channel,id:p.id,artifactSha256:p.artifactSha256,proposalSha256:p.proposalSha256};
 if(stage){await publish(reviewer,{...binding,action:'review',checks:Object.fromEntries(p.checks.map(k=>[k,true]))});await publish(preparer,{...binding,action:'stage'});}
 const args=(who,input)=>({scope:scope(who),approvedAccount,read,update,input:{proposalId:p.id,...input}});
 const run=(who,input)=>persistCloseCommissioning(args(who,input));
 return {run,args,read,update,writes:()=>writes,id:p.id,tamper:fn=>fn(state.proposalPublisherRehearsals[0])};
}
test('exact branch, isolated target, opt-in and configured test account required',()=>{
 assert.equal(closeCommissioningEnabled(env),true);
 for(const x of [{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{EA_CLOSE_TEST_COMMISSIONING_ENABLED:'0'},{EA_FACTORY_PREVIEW_STORAGE:'0'},{EA_CLOSE_APPROVED_TEST_ACCOUNT_ID:''}])assert.equal(closeCommissioningEnabled({...env,...x}),false);
});
test('independently approved exact synthetic order persisted and replayed without payment session or delivery',async()=>{
 const f=await fixture();const d=await f.run(preparer,{action:'prepare'});
 assert.equal(d.status,'PENDING_INDEPENDENT_ORDER_APPROVAL');assert.equal(d.terms.totalCents,50000);
 const input={action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true};
 const a=await f.run(reviewer,input);assert.equal(a.status,'APPROVED_SYNTHETIC_ORDER');assert.equal(a.sessionBound,false);
 assert.equal(a.deliveryEnabled,false);assert.deepEqual(await f.run(reviewer,input),a);assert.equal(f.writes(),5);
 const state=await f.read();assert.equal(state.other,'preserved');assert.deepEqual(state.proposalPublisherRehearsals[0].closeTestOrder.sessions,{});
 assert.equal(state.proposalPublisherRehearsals[0].closeTestOrder.agreementReceiptId,a.agreementReceiptId);
});
test('publisher must stage first; no same-role approval, stale digest, missing agreement or cross-scope approval',async()=>{
 const g=await fixture(false);await assert.rejects(()=>g.run(preparer,{action:'prepare'}),/CLOSE_PUBLISHER_RECEIPT_REQUIRED/);
 const f=await fixture();await assert.rejects(()=>f.run(reviewer,{action:'prepare'}),/CLOSE_PREPARER_REQUIRED/);
 const d=await f.run(preparer,{action:'prepare'});const a={action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true};
 await assert.rejects(()=>f.run(preparer,a),/CLOSE_REVIEWER_REQUIRED/);
 await assert.rejects(()=>f.run(reviewer,{...a,termsSha256:'f'.repeat(64)}),/CLOSE_EXACT_SYNTHETIC_AGREEMENT_REQUIRED/);
 await assert.rejects(()=>f.run(reviewer,{...a,acceptSyntheticAgreement:false}),/CLOSE_EXACT_SYNTHETIC_AGREEMENT_REQUIRED/);
 const args=f.args(reviewer,a);await assert.rejects(()=>persistCloseCommissioning({...args,scope:{...args.scope,organizationId:'other'}}),/CLOSE_PUBLISHER_RECORD_NOT_FOUND/);
 assert.equal(f.writes(),4);
});
test('changed publisher envelope or approved sandbox binding fails closed',async()=>{
 const f=await fixture();const d=await f.run(preparer,{action:'prepare'});const a={action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true};
 await assert.rejects(()=>persistCloseCommissioning({...f.args(reviewer,a),approvedAccount:'acct_Other123456'}),/CLOSE_ORDER_TERMS_CHANGED/);
 f.tamper(row=>row.receipt.envelopeBase64='bad');await assert.rejects(()=>f.run(reviewer,a),/PUBLISHER_PILOT_READBACK_NOT_VERIFIED/);assert.equal(f.writes(),4);
});
test('tampered approval cannot be read as an approved order',async()=>{
 const f=await fixture();const d=await f.run(preparer,{action:'prepare'});await f.run(reviewer,{action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true});
 f.tamper(row=>row.closeTestOrder.totalCents++);const state=await f.read();
 assert.throws(()=>readCloseCommissioning({state,scope:scope(preparer),approvedAccount,proposalId:f.id}),/CLOSE_ORDER_APPROVAL_CHANGED/);
});
test('CAS conflict and failed readback are not success',async()=>{
 const f=await fixture();const a=f.args(preparer,{action:'prepare'});
 const out=await Promise.allSettled([persistCloseCommissioning(a),persistCloseCommissioning(a)]);
 assert.equal(out.filter(x=>x.status==='fulfilled').length,1);assert.equal(out.filter(x=>x.status==='rejected').length,1);
 const d=await f.run(preparer,{action:'prepare'});const approve=f.args(reviewer,{action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true});
 await assert.rejects(()=>persistCloseCommissioning({...approve,read:async()=>{const state=await f.read();delete state.proposalPublisherRehearsals[0].closeTestOrder;return state;}}),/CLOSE_ORDER_APPROVAL_CHANGED/);
});
