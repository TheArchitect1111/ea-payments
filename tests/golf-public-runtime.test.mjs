import test from 'node:test';import assert from 'node:assert/strict';
import {approvedGolfRelease,scopedGolfStore,verifiedGolfState,golfReminderWindows,publicGolfAction,publicGolfMail} from '../lib/events/golf-public-runtime.mjs';
import {initialEvent} from '../lib/events/native-lifecycle.mjs';import {twinCityGolf} from '../lib/events/golf-profile.mjs';
test('explicit release gate, scoped database JWT, verified pricing and registration contract',async()=>{
 const startsAt=Date.parse(twinCityGolf.startsAt),cfg={tenantId:'t1',eventId:'g1',merchantAccount:'acct_fixture',dbProjectRef:'abcdefghijklmnopqrst',portalSlug:'test',origin:'https://fixture.invalid',startsAt,closesAt:startsAt-3600000,packetPublishAt:startsAt-1800000,refundUntil:startsAt-3600000,capacity:2,slots:[{hole:1,label:'A'}],terms:'Fixture terms only, never published to golfers.',organizerEmail:'organizer@example.test',operationsEmail:'operations@example.test',latePaymentRefundApproved:true,antiAbuseVerified:true};
 const env={VERCEL_ENV:'production',EA_NATIVE_GOLF_PUBLIC_ENABLED:'1',EA_NATIVE_GOLF_RELEASE_APPROVED:'APPROVED_NATIVE_GOLF_LIVE',EA_NATIVE_GOLF_CONFIG_JSON:JSON.stringify(cfg),EA_NATIVE_GOLF_DB_API_KEY:'sb_publishable_fixture',EA_NATIVE_GOLF_DB_JWT_SECRET:'x'.repeat(40),EA_NATIVE_GOLF_PUBLIC_SIGNING_SECRET:'y'.repeat(40),CRON_SECRET:'z'.repeat(40),EA_NATIVE_GOLF_STRIPE_SECRET:'sk_live_fixture',EA_NATIVE_GOLF_STRIPE_WEBHOOK_SECRET:'whsec_fixture',EA_NATIVE_GOLF_RESEND_API_KEY:'re_fixture',EA_NATIVE_GOLF_FROM:'fixture@example.test'};
 assert.equal(approvedGolfRelease({}),null);assert.equal(approvedGolfRelease({...env,VERCEL_ENV:'preview'}),null);assert.throws(()=>approvedGolfRelease({...env,EA_NATIVE_GOLF_STRIPE_SECRET:'sk_test_fixture'}),/credentials/);
 const c=approvedGolfRelease(env),state=initialEvent({...c.scope,merchantAccount:c.merchantAccount,capacity:c.capacity,maxPerOrder:2,unitAmount:8500,currency:'usd',startsAt,closesAt:c.closesAt,holdMs:3600000,minCheckoutMs:31*60000,reminders:golfReminderWindows(startsAt)});
 let s=state;const store=scopedGolfStore(c,env,async(url,init)=>{assert(url.startsWith('https://abcdefghijklmnopqrst.supabase.co/rest/v1/'));const claims=JSON.parse(Buffer.from(init.headers.Authorization.split('.')[1],'base64url'));assert.equal(claims.role,'ea_events_runtime');assert.equal(claims.ea_event,'g1');if(init.method==='PATCH'){s=JSON.parse(init.body).state;}return {ok:true,json:async()=>[{tenant_id:'t1',event_id:'g1',version:s.version,state:s}]}});
 await verifiedGolfState(store,c);
 const schedule=golfReminderWindows(startsAt);assert.equal(new Date(schedule[0].from).toISOString(),'2027-03-04T13:00:00.000Z');assert.equal(new Date(schedule[1].from).toISOString(),'2027-03-10T13:00:00.000Z');assert.equal(new Date(schedule[2].from).toISOString(),'2027-03-11T10:00:00.000Z');
 await assert.rejects(verifiedGolfState({read:async()=>({...state,config:{...state.config,reminders:[]}})},c),/reminder schedule/);
 const input={action:'register',requestId:'fictional-request-1',email:'golfer@example.test',names:['Fictional'],acceptTerms:true,termsRevision:c.termsRevision,amount:1};
 const args={c,store,secret:env.EA_NATIVE_GOLF_PUBLIC_SIGNING_SECRET,clock:()=>c.closesAt-7200000,input,ip:'192.0.2.1'};
 await assert.rejects(publicGolfAction({...args,ip:'unknown'}),/admission/);
 const order=await publicGolfAction(args);assert.equal(order.amount,8500);
 const mail=publicGolfMail(c,env,async(url,init)=>{assert.equal(init.headers['Idempotency-Key'],'fixture');assert.deepEqual(JSON.parse(init.body).to,['golfer@example.test']);return {ok:true,json:async()=>({id:'fixture'})}});
 assert.equal((await mail({to:'golfer@example.test',subject:'test',text:'test',idempotencyKey:'fixture'})).id,'fixture');
});
