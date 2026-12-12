import test from 'node:test';import assert from 'node:assert/strict';
import {registerGolfOrder,golfOrderStatus,golfOrderCheckout} from '../lib/events/golf-registration.mjs';
import {initialEvent} from '../lib/events/native-lifecycle.mjs';
test('public registration contract: verified admission, fixed price, replay, scoped status and checkout',async()=>{
 const scope={tenantId:'t',eventId:'g'},secret='fixture-secret-'.repeat(4),clock=()=>100;
 let state=initialEvent({...scope,merchantAccount:'acct_test',capacity:2,maxPerOrder:2,unitAmount:8500,currency:'usd',closesAt:900000,startsAt:1200000,holdMs:60000,reminders:[]});
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 const input={requestId:'fixture-request-12345',email:'fixture@example.test',names:['A','B'],acceptTerms:true,amount:1};
 const args={scope,secret,clock,store,input,admit:async()=>true};
 await assert.rejects(registerGolfOrder({...args,admit:async()=>false}),/admission/);assert.equal(state.orders.length,0);
 const r=await registerGolfOrder(args);assert.equal(r.amount,17000);assert.equal(r.participantCount,2);assert.equal(r.status,'held');
 const v=state.version;assert.deepEqual(await registerGolfOrder(args),r);assert.equal(state.version,v);
 const status=await golfOrderStatus({...args,token:r.token});assert(!JSON.stringify(status).includes('fixture@example.test'));
 await assert.rejects(golfOrderStatus({...args,token:r.token+'x'}),/invalid/);
 await assert.rejects(golfOrderStatus({...args,scope:{...scope,tenantId:'other'},token:r.token}),/invalid/);
 assert.deepEqual(await golfOrderCheckout({...args,token:r.token,checkout:async id=>({id})}),{id:r.orderId});
});
