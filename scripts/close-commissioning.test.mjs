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

import Stripe from 'stripe';
import {runCloseProvider,transferCloseProject} from '../lib/close-provider.mjs';
const webhooks=new Stripe('offline-fixture').webhooks;
async function providerFixture(){
 const f=await fixture();
 const draft=await f.run(preparer,{action:'prepare'});
 await f.run(reviewer,{action:'approve',termsSha256:draft.termsSha256,acceptSyntheticAgreement:true});
 const secret='whsec_offline',id='cs_test_Fixture',intent='pi_fixture';
 const charge={livemode:false,payment_intent:intent,paid:true,captured:true,disputed:false,refunded:false,
  amount_refunded:0,amount_captured:50000,currency:'usd'};
 const session={id,livemode:false,mode:'payment',amount_total:50000,currency:'usd',status:'open',
  payment_status:'unpaid',url:'https://checkout.stripe.com/fixture'};
 let creates=0,project,launch,projects=0;
 const event={id:'evt_Fixture',livemode:false,type:'checkout.session.completed',
  data:{object:{id,payment_status:'paid',payment_intent:intent}}};
 const stripe={webhooks,accounts:{retrieve:async()=>({id:approvedAccount})},events:{retrieve:async()=>event},
  checkout:{sessions:{create:async(params,opts)=>{
    assert.match(opts.idempotencyKey,/^close-[a-f0-9]{64}$/);
    assert.equal(params.metadata.proposalId,undefined);
    session.metadata=params.metadata;session.expires_at=params.expires_at;creates++;return session;
  },retrieve:async()=>session}}};
 const read=async()=>({...await f.read(),launches:launch?[launch]:[],approvals:launch?[launch.approvalRecord]:[]});
 const factory=(receipt,exact)=>transferCloseProject({read,exact,receipt,context:{organizationId:tenant},
  queue:async(brief,guard)=>f.update(state=>{
    const id='launch-1-abcdef';
    guard({...state,launches:[]},id);
    launch={...brief,id,status:'under-review',approvalRecord:{id:'approval',launchId:id,status:'queued'}};
  }),
  portalSlug:'test',projectIdFor:()=> 'proj-syn-fixture',seedFor:()=>({}),
  store:{getProject:async()=>project,createProject:async p=>{
    projects++;project={...p,status:'ACTIVE',revision:1,state:{...p.state,synthetic:true}};
  }}});
 const run=(action,data={},actor=preparer)=>runCloseProvider({...f.args(actor,{action,...data}),read,stripe,secret,factory});
 function paid(){
  Object.assign(session,{status:'complete',payment_status:'paid',payment_intent:{id:intent,livemode:false,
    status:'succeeded',amount_received:50000,currency:'usd',latest_charge:charge}});
  const payload=JSON.stringify(event);
  return {payload,signature:webhooks.generateTestHeaderString({payload,secret})};
 }
 return {run,paid,charge,session,event,stripe,f,creates:()=>creates,projects:()=>projects,project:()=>project,
   approveLaunch:id=>{launch={...launch,id:'launch-1-abcdef',status:'approved',notes:'EA Close synthetic '+id,
     approvalRecord:{id:'approval',launchId:'launch-1-abcdef',status:'approved'}};}};
}
test('Close provider binds once, verifies signature, replays CAS and requires approved durable project',async()=>{
 const x=await providerFixture();
 await assert.rejects(x.run('bind',{},reviewer),/PREPARER/);
 await x.run('bind');await x.run('bind');assert.equal(x.creates(),1);
 const signed=x.paid();
 await assert.rejects(x.run('settle',{...signed,payload:signed.payload+' '}));
 const r=await x.run('settle',signed);
 const writes=x.f.writes();
 assert.deepEqual(await x.run('settle',signed),r);assert.equal(x.f.writes(),writes);
 const cmd={handoffId:r.handoffId};
 assert.equal((await x.run('handoff',cmd)).status,'PENDING_FACTORY_APPROVAL');
 assert.equal((await x.run('handoff',cmd)).status,'PENDING_FACTORY_APPROVAL');assert.equal(x.projects(),0);
 x.approveLaunch(r.handoffId);
 assert.equal((await x.run('handoff',cmd)).status,'PREVIEW_PROJECT_VERIFIED');
 await x.run('handoff',cmd);assert.equal(x.projects(),1);
 x.project().state.closeReceiptId='wrong';
 await assert.rejects(x.run('handoff',cmd),/READBACK/);
});
test('provider rejects wrong account before create and stale reservations',async()=>{
 const x=await providerFixture();
 x.stripe.accounts.retrieve=async()=>({id:'wrong'});
 await assert.rejects(x.run('bind'),/ACCOUNT/);assert.equal(x.creates(),0);
 const y=await providerFixture();
 y.f.tamper(r=>r.closeTestOrder.bindingStartedAt=1);
 await assert.rejects(y.run('bind'),/WINDOW/);assert.equal(y.creates(),0);
});
test('settlement denies refund, dispute, live session, metadata change and unrelated event',async()=>{
 const x=await providerFixture();await x.run('bind');const signed=x.paid();
 for(const [obj,key,bad] of [[x.charge,'amount_refunded',1],[x.charge,'disputed',true],[x.session,'livemode',true],
   [x.session.metadata,'closeRevision','bad'],[x.event.data.object,'id','cs_test_Other']]){
   const prev=obj[key];obj[key]=bad;
   await assert.rejects(x.run('settle',signed),/CLOSE_/);obj[key]=prev;
 }
 assert.equal((await x.f.read()).proposalPublisherRehearsals[0].closeTestOrder.receipts,undefined);
});

import {fixture as policyFixture} from './close-policy.test.mjs';
import {runAutomatedClose} from '../lib/close-provider.mjs';
async function automation(short=false){
 const provider=await providerFixture();
 const {args}=policyFixture(),{env,context,envelope}=args(short?{}:{expires:Math.floor(Date.now()/1000)+3000});
 provider.stripe.accounts.retrieve=async()=>({id:env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID});
 let state={version:0,approvals:[],launches:[],proposalPublisherRehearsals:[],
   closeAutomation:{mandateV1:{mandateDigest:env.EA_CLOSE_MANDATE_SHA256,
     commitment:env.EA_CLOSE_BATCH_COMMITMENT_SHA256,batch:null,deployment:null,revoked:false}}},project,creates=0;
 const read=async()=>structuredClone(state);
 const update=async fn=>{
   const next=await read();
   if(await fn(next)===false)return;
   assert.equal(state.version,next.version);next.version++;state=next;
 };
 const store={getProject:async()=>project,createProject:async p=>{
   creates++;project={...p,state:{...p.state,synthetic:true},status:'ACTIVE',revision:1};
 }};
 // Test double for the owner-controlled ledger. The actual ledger's
 // cryptographic and concurrency checks are in the targeted gate tests.
 const reserved=new Set(),sealed=new Set();let revoked=false;
 const ledger=async({phase,grant,input})=>{
   const key=grant.requestId+':'+input.command;
   if(phase==='revoke'){revoked=true;return;}
   assert.equal(revoked,false);
   if(phase==='reserve'){assert(!reserved.has(key),'CLOSE_LEDGER_DUPLICATE');reserved.add(key);return;}
   assert(reserved.has(key)&&!sealed.has(key));sealed.add(key);
 };
 const run=(command,data={})=>runAutomatedClose({context,env,read,update,store,ledger,portalSlug:'synthetic',
    input:{action:'routine',command,slot:0,envelope,...data},stripe:provider.stripe,secret:'whsec_offline'});
 return {provider,run,read,project:()=>project,creates:()=>creates};
}
test('policy checks bind, settle and persist a sink without any independent decision or approved launch',async()=>{
 const {run,read,provider,project,creates}=await automation();
 await assert.rejects(run('bind',{envelope:{payload:'bad',signature:'bad'}}));
 assert.equal(provider.creates(),0);
 await run('bind');await assert.rejects(run('bind'),/LEDGER_DUPLICATE/);assert.equal(provider.creates(),1);
 const event=provider.paid();
 const invalid=await automation();await invalid.run('bind');const invalidEvent=invalid.provider.paid();
 await assert.rejects(invalid.run('settle',{...invalidEvent,payload:invalidEvent.payload+' '}));
 await assert.rejects(invalid.run('settle',invalidEvent),/LEDGER_DUPLICATE/);
 const paid=await run('settle',event);
 assert.equal(paid.status,'SYNTHETIC_SETTLEMENT_RECORDED');
 const cmd={handoffId:paid.handoffId};
 const wrong=await automation();await wrong.run('bind');await wrong.run('settle',wrong.provider.paid());
 await assert.rejects(wrong.run('handoff',{handoffId:'f'.repeat(64)}));assert.equal(wrong.creates(),0);
 const refunded=await automation();await refunded.run('bind');const refundedPaid=await refunded.run('settle',refunded.provider.paid());
 refunded.provider.charge.refunded=true;await assert.rejects(refunded.run('handoff',{handoffId:refundedPaid.handoffId}));assert.equal(refunded.creates(),0);
 const result=await run('handoff',cmd);
 assert.equal(result.status,'SYNTHETIC_PROJECT_VERIFIED');
 assert.equal(result.independentAcceptance,false);assert.equal(result.releaseAuthorized,false);
 assert.equal(project().state.deliveryEnabled,false);
 const state=await read();
 assert.deepEqual(state.approvals,[]);assert.deepEqual(state.launches,[]);
 assert.deepEqual(state.proposalPublisherRehearsals,[]);
 await assert.rejects(run('settle',event),/LEDGER_DUPLICATE/);await assert.rejects(run('handoff',cmd),/LEDGER_DUPLICATE/);
 assert.deepEqual(await read(),state);assert.equal(creates(),1);
 project().state.closeReceiptId='wrong';await assert.rejects(run('handoff',cmd),/LEDGER_DUPLICATE/);
 await run('revoke');await assert.rejects(run('bind',{slot:1}));
 await assert.rejects(run('settle',event));await assert.rejects(run('handoff',cmd));
});
test('revocation before first checkout blocks the whole batch without writing a provider session',async()=>{
 const {run,provider}=await automation();
 await run('revoke');await run('revoke');
 await assert.rejects(run('bind'));await assert.rejects(run('bind',{slot:1}));
 assert.equal(provider.creates(),0);
});

import {createFactoryPreviewSupabaseStore} from '../lib/factory-preview-supabase-store.mjs';
test('routine sessions cannot outlive the authorization window and revocation expires open sessions',async()=>{
 const short=await automation(true);
 await assert.rejects(short.run('bind'),/WINDOW_TOO_SHORT/);
 assert.equal(short.provider.creates(),0);
 const x=await automation();await x.run('bind');
 assert.ok(x.provider.session.expires_at>Date.now()/1000);
 x.provider.stripe.checkout.sessions.expire=async id=>{
   assert.equal(id,x.provider.session.id);
   x.provider.session.status='expired';return x.provider.session;
 };
 assert.equal((await x.run('revoke')).providerReconciliationRequired,false);
 assert.equal(x.provider.session.status,'expired');
 await assert.rejects(x.run('bind'));
});
test('Factory blocks automated sinks before any publishing, lifecycle or delivery work',async()=>{
 const store=createFactoryPreviewSupabaseStore({pool:{},contextSecret:Buffer.alloc(32).toString('base64url')});
 for(const name of ['writePublishedWebsitePage','updateModuleState','transition','changeDelivery','reviewDelivery','readDelivery'])
   await assert.rejects(store[name]('proj-syn-close-fixture'),/cannot authorize output/);
});

test('commissioning readback distinguishes authorization, checkout and verified handoff without closing',async()=>{
 const f=await fixture();
 const get=async()=>{const a=f.args(preparer,{});return readCloseCommissioning({...a,state:await f.read(),proposalId:f.id});};
 assert.equal((await get()).nextAction,'PREPARE_TEST_ORDER');
 const d=await f.run(preparer,{action:'prepare'});
 assert.equal((await get()).nextAction,'AWAIT_INDEPENDENT_TEST_ORDER_APPROVAL');
 await f.run(reviewer,{action:'approve',termsSha256:d.termsSha256,acceptSyntheticAgreement:true});
 assert.equal((await get()).nextAction,'BIND_AUTHORIZED_TEST_SESSION');
 f.tamper(row=>{row.closeTestOrder.sessions.deposit={id:'synthetic-session'};});
 assert.equal((await get()).nextAction,'AWAIT_VERIFIED_TEST_SETTLEMENT');
 f.tamper(row=>{row.closeTestOrder.receipts={deposit:{id:'e'.repeat(64),revoked:false}};});
 assert.equal((await get()).nextAction,'VERIFY_TEST_HANDOFF_RECEIPT');
 f.tamper(row=>{row.closeTestOrder.handoff={id:'b'.repeat(64),settlementReceiptId:'e'.repeat(64)};});
 const result=await get();assert.equal(result.nextAction,'CHECK_FACTORY_HANDOFF_READBACK');
 assert.equal(result.lifecycleClosed,false);assert.equal(result.deliveryEnabled,false);assert.equal(f.writes(),5);
 f.tamper(row=>{row.closeTestOrder.receipts.deposit.revoked=true;});
 assert.equal((await get()).nextAction,'AWAIT_VERIFIED_TEST_SETTLEMENT');
});
