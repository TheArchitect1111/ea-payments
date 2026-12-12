import test from 'node:test';import assert from 'node:assert/strict';
import {buildGolfRoster,golfRosterCsv,golfPacketHtml,twinCityGolf} from '../lib/events/golf-profile.mjs';
import {initialEvent,transition} from '../lib/events/native-lifecycle.mjs';
test('golf pairs, paid-only roster, hole assignments, cancellation, odd-player exception and safe export',()=>{
 const scope={tenantId:'fixture',eventId:'golf'},cfg={...scope,merchantAccount:'acct_fixture',capacity:8,maxPerOrder:2,unitAmount:8500,currency:'usd',closesAt:10000000,startsAt:12000000,holdMs:3600000,reminders:[]};
 let s=initialEvent(cfg),now=100;
 const add=(id,names,pay=true)=>{s=transition(s,{...scope,type:'register',commandId:'reg-'+id,orderId:id,buyerEmail:'fixture@example.test',attendees:names.map(name=>({name}))},now++);if(pay)s=transition(s,{...scope,type:'payment_verified',commandId:'pay-'+id,orderId:id,proof:{...scope,merchantAccount:cfg.merchantAccount,orderId:id,reference:'pi_'+id,paid:true,amount:names.length*8500,currency:'usd'}},now++);};
 add('pair',['Alice','Bob']);add('a',['=FORMULA']);add('b',['<script>alert(1)</script>']);add('odd',['Odd']);add('unpaid',['Unpaid'],false);
 const slots=[{hole:2,label:'A'},{hole:1,label:'A'}];
 const r=buildGolfRoster(s,scope,slots);
 assert.equal(r.paidParticipants,5);assert.equal(r.teams.length,2);assert.equal(r.unpaired.length,1);assert.equal(r.ready,false);assert.deepEqual(r.teams[0].members.map(m=>m.name),['Alice','Bob']);assert.equal(r.teams[0].startingSlot.hole,1);assert(!golfRosterCsv(r).includes('Unpaid'));assert(golfRosterCsv(r).includes("'=FORMULA"));assert(!golfPacketHtml(r).includes('<script>'));assert.deepEqual(buildGolfRoster(s,scope,slots),r);
 assert.throws(()=>buildGolfRoster(s,{...scope,tenantId:'other'},slots),/mismatch/);
 assert.throws(()=>buildGolfRoster(s,scope,[slots[0],slots[0]]),/duplicate/);
 assert.equal(buildGolfRoster(s,scope,[slots[0]]).unassignedTeams,1);
 s=transition(s,{...scope,type:'cancel',commandId:'cancel-odd',orderId:'odd',refundAuthorized:true},now++);
 assert(buildGolfRoster(s,scope,slots).ready);assert.equal(twinCityGolf.date,'Thursday, March 11, 2027');
});
