import test from 'node:test';import assert from 'node:assert/strict';
import {writeFileSync,mkdirSync} from 'node:fs';
import {initialEvent,transition,applyEventCommand} from '../lib/events/native-lifecycle.mjs';
import {buildGolfRoster,golfPacketHtml,golfRosterCsv} from '../lib/events/golf-profile.mjs';
import {processGolfPacket} from '../lib/events/golf-packet-delivery.mjs';
import {processEventMail} from '../lib/events/native-mail.mjs';
test('full 72-player fictional tournament, cancellation, capacity, reminders, packet and recovery',async()=>{
 const scope={tenantId:'fixture-tournament',eventId:'golf-fixture'},cfg={...scope,merchantAccount:'acct_fixture',capacity:72,maxPerOrder:2,unitAmount:8500,currency:'usd',closesAt:9000000,startsAt:10000000,holdMs:3600000,reminders:[{id:'day',from:9100000,until:9900000}]};
 let state=initialEvent(cfg),now=100000;
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 const cmd=(type,commandId,rest={})=>({...scope,type,commandId,...rest});
 const register=(id,count)=>{state=transition(state,cmd('register','r-'+id,{orderId:id,buyerEmail:id+'@example.test',attendees:Array.from({length:count},(_,i)=>({name:'Fictional golfer '+id+'-'+(i+1)}))}),now++);};
 const pay=(id,count)=>{state=transition(state,cmd('payment_verified','p-'+id,{orderId:id,proof:{...scope,merchantAccount:cfg.merchantAccount,orderId:id,reference:'pi_'+id,paid:true,amount:8500*count,currency:'usd'}}),now++);};
 for(let i=1;i<=20;i++){register('pair'+i,2);pay('pair'+i,2);}
 for(let i=1;i<=32;i++){register('single'+i,1);pay('single'+i,1);}
 register('wait1',1);register('wait2',1);assert.equal(state.orders.filter(o=>o.status==='waitlisted').length,2);
 state=transition(state,cmd('cancel','cancel-pair1',{orderId:'pair1',refundAuthorized:true}),now++);
 assert.equal(state.orders.filter(o=>o.id.startsWith('wait')&&o.status==='held').length,2);
 state=transition(state,cmd('refund_verified','refund-pair1',{orderId:'pair1',proof:{...scope,merchantAccount:cfg.merchantAccount,orderId:'pair1',paymentReference:'pi_pair1',reference:'re_pair1',refunded:true,amount:17000,currency:'usd'}}),now++);
 pay('wait1',1);pay('wait2',1);
 const slots=Array.from({length:18},(_,i)=>[{hole:i+1,label:'A'},{hole:i+1,label:'B'}]).flat();
 const roster=buildGolfRoster(state,scope,slots);assert.equal(roster.paidParticipants,72);assert.equal(roster.teams.length,36);assert(roster.ready);assert.equal(new Set(roster.roster.map(p=>p.id)).size,72);assert(!roster.roster.some(p=>p.orderId==='pair1'));
 assert.equal(state.orders.filter(o=>o.status==='paid').reduce((sum,o)=>sum+o.amount,0),612000);
 // Drain queued registration/confirmation/receipt jobs before event day, preserving unique provider acceptance.
 const messages=new Map();
 const mail={store,scope,clock:()=>now,resolveLink:async()=> 'https://fixture.invalid/event',send:async m=>{if(!messages.has(m.idempotencyKey))messages.set(m.idempotencyKey,m);return {id:'mail-'+m.idempotencyKey}}};
 for(let i=0;i<state.outbox.length+10;i++)await processEventMail(mail);
 assert.equal([...messages.values()].filter(m=>m.subject==='Payment confirmed').length,53);
 assert.equal([...messages.values()].filter(m=>m.subject==='Payment receipt').length,53);
 now=9100000;await applyEventCommand(store,scope,cmd('tick','event-day'),()=>now);
 for(let i=0;i<60;i++)await processEventMail(mail);
 assert.equal([...messages.values()].filter(m=>m.subject==='Event reminder').length,53);
 let delivered=0;const delivery={store,scope,clock:()=>now,slots,publishAt:9000000,recipient:'organizer@example.test',portalUrl:'https://fixture.invalid/portal/events',send:async m=>{delivered++;assert(!m.text.includes('Fictional golfer'));return {id:'packet-fixture'}}};
 assert.equal((await processGolfPacket(delivery)).status,'accepted');assert.equal((await processGolfPacket(delivery)).status,'accepted');assert.equal(delivered,1);
 const recovered=await store.read(scope),final=buildGolfRoster(recovered,scope,slots);assert(final.ready);assert.equal(final.paidParticipants,72);
 mkdirSync('artifacts/native-golf',{recursive:true});writeFileSync('artifacts/native-golf/tournament-packet.html',golfPacketHtml(final));writeFileSync('artifacts/native-golf/paid-roster.csv',golfRosterCsv(final));writeFileSync('artifacts/native-golf/evidence.json',JSON.stringify({fictional:true,paidParticipants:72,teams:36,startingSlots:36,netPaidCents:612000,unpaired:0,unassigned:0,packetNotificationCount:delivered,provider:'fixtures only',stateVersion:final.version},null,2));
 console.log('PASS: 72 fictional golfers, 36 teams, cancellation/replacement, reminders, one packet notification and downloadable exports');
});
