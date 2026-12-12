import {processEventMail} from '../lib/events/native-mail.mjs';
import {initialEvent,applyEventCommand} from '../lib/events/native-lifecycle.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
test('notification acceptance, retry, deduplication and escalation',async()=>{
 const scope={tenantId:'t1',eventId:'e1'};
 let now=100000,state=initialEvent({...scope,merchantAccount:'acct_test',capacity:2,maxPerOrder:2,unitAmount:8500,currency:'usd',holdMs:3600000,closesAt:90000000,startsAt:100000000,reminders:[]});
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 const clock=()=>now;
 await applyEventCommand(store,scope,{...scope,type:'register',commandId:'reg1',orderId:'o1',buyerEmail:'buyer@example.test',attendees:[{name:'Private Name'}]},clock);
 await applyEventCommand(store,scope,{...scope,type:'payment_verified',commandId:'paid1',orderId:'o1',proof:{...scope,merchantAccount:'acct_test',orderId:'o1',reference:'pi_test',paid:true,amount:8500,currency:'usd'}},clock);
 const keys=[],send=async m=>{keys.push(m.idempotencyKey);assert(!m.text.includes('Private Name'));if(keys.length===1)throw Error('uncertain');return {id:'mail-'+keys.length}};
 const args={store,scope,clock,send,resolveLink:async()=> 'https://preview.example.test/event'};
 assert.equal((await processEventMail(args)).status,'idle'); // stale held reservation suppressed
 assert.equal((await processEventMail(args)).status,'retry');
 assert.equal((await processEventMail(args)).status,'accepted'); // receipt job
 now+=120001;
 assert.equal((await processEventMail(args)).status,'accepted');assert.equal(keys[0],keys[2]);
 assert.equal((await processEventMail(args)).status,'idle');
 assert.equal(state.outbox.filter(x=>x.status==='delivered').length,2);
 await applyEventCommand(store,scope,{...scope,type:'register',commandId:'reg2',orderId:'o2',buyerEmail:'buyer2@example.test',attendees:[{name:'Test'}]},clock);
 now+=60001;
 assert.equal((await processEventMail({...args,maxAgeMs:60000})).status,'review');
 assert.equal(state.outbox.find(x=>x.orderId==='o2').reviewReason,'delivery_window_elapsed');
});
