import test from 'node:test';import assert from 'node:assert/strict';
import {processGolfPacket} from '../lib/events/golf-packet-delivery.mjs';
import {initialEvent,transition} from '../lib/events/native-lifecycle.mjs';
test('scheduled packet notification, lease, retry, stable message and no attendee PII',async()=>{
 const scope={tenantId:'t',eventId:'g'},cfg={...scope,merchantAccount:'acct_test',capacity:2,maxPerOrder:2,unitAmount:8500,currency:'usd',closesAt:900000,startsAt:1200000,holdMs:60000,reminders:[]};
 let state=initialEvent(cfg),now=100;
 state=transition(state,{...scope,type:'register',commandId:'r',orderId:'o',buyerEmail:'private@example.test',attendees:[{name:'Private One'},{name:'Private Two'}]},now);
 state=transition(state,{...scope,type:'payment_verified',commandId:'p',orderId:'o',proof:{...scope,merchantAccount:'acct_test',orderId:'o',reference:'pi_test',paid:true,amount:17000,currency:'usd'}},++now);
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 const messages=[];const args={store,scope,clock:()=>now,slots:[{hole:1,label:'A'}],publishAt:900000,recipient:'organizer@example.test',portalUrl:'https://fixture.invalid/portal/events',send:async m=>{messages.push(m);assert(!m.text.includes('Private'));if(messages.length===1)throw Error('uncertain');return {id:'packet-id'}}};
 assert.equal((await processGolfPacket(args)).status,'not_due');
 now=900000;const a=await Promise.all([processGolfPacket(args),processGolfPacket(args)]);assert.equal(messages.length,1);assert(a.some(x=>x.status==='pending'));
 now+=120001;assert.equal((await processGolfPacket(args)).status,'accepted');assert.deepEqual(messages[0],messages[1]);
 assert.equal((await processGolfPacket(args)).status,'accepted');assert.equal(messages.length,2);assert.equal(state.golfPacketDelivery.providerReceipt,'packet-id');
});
