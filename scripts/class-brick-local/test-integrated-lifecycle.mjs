import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSyntheticClassStore } from './sqlite-store.mjs';
import { createClassCore } from '../../lib/class-brick/core.mjs';
import { createEnrollmentFulfillment } from '../../lib/class-brick/fulfillment.mjs';
const dir=mkdtempSync(join(tmpdir(),'class-brick-lifecycle-'));
const path=join(dir,'test.db');
const a={organizationId:'recSyntheticAcademy',portalSlug:'synthetic-academy'},b={organizationId:'recSyntheticOther',portalSlug:'synthetic-other'};
const actors={teacher:{...a,actorId:'teacher1',role:'instructor',active:true},student:{...a,actorId:'learner1',role:'student',active:true},other:{...a,actorId:'learner2',role:'student',active:true},foreign:{...b,actorId:'learner1',role:'student',active:true}};
let db,checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++};
const denied=async f=>{await assert.rejects(f);checks++};
// Local synthetic test transaction. Callbacks may be replayed; they must not cause external effects.
const transact=async(scope,op)=>{
  for(let i=0;i<4;i++){
    const prior=db.read(scope);if(!prior)throw Error('Missing synthetic tenant');
    const snapshot=JSON.stringify(prior.state);
    const result=await op(prior.state);
    if(snapshot===JSON.stringify(prior.state))return result;
    if(db.compareAndSwap(scope,prior.revision,prior.state))return result;
  }
  throw Error('Concurrent update');
};
const core=tenant=>createClassCore({tenant,authenticate:async token=>actors[token],transact});
const payment={...a,orderId:'order1',offerId:'offer1',studentId:'learner1',courseId:'course1',priceVersion:'price1',amount:100,currency:'usd',reference:'pi_synthetic',status:'succeeded',refunded:false,livemode:false};
const refund={...payment,reference:'re_synthetic',paymentReference:'pi_synthetic',fullRefund:true};
const fulfillment=createEnrollmentFulfillment({tenant:a,transact,verifyPayment:async()=>payment,verifyRefund:async()=>refund});
try {
  db=openSyntheticClassStore(path);db.provision(a);db.provision(b);
  const academy=core(a);
  await academy.saveCourse('teacher',{id:'course1',title:'Synthetic course',lessonIds:['lesson1','lesson2']});
  ok((await academy.publishCourse('teacher','course1')).published,'published');
  await denied(()=>academy.requestEnrollment('foreign','course1'));
  ok((await academy.requestEnrollment('student','course1')).status==='pending','pending');
  await denied(()=>academy.completeLesson('student','course1','lesson1'));
  // Synthetic fixture: order creation, legal acceptance and booking are not wired to real services.
  await transact(a,s=>s.orders.push({...a,id:'order1',studentId:'learner1',courseId:'course1',offerId:'offer1',priceVersion:'price1',agreementVersion:'legal1',agreementAccepted:true,bookingConfirmed:true,amount:100,currency:'usd',status:'pending'}));
  const payments=await Promise.all([fulfillment.fulfill('pi_synthetic','order1'),fulfillment.fulfill('pi_synthetic','order1')]);
  ok(payments.filter(p=>!p.replayed).length===1,'one fulfillment');
  ok(payments.filter(p=>p.replayed).length===1,'one replay');
  ok(db.read(a).state.enrollments.length===1,'one enrollment');
  await denied(()=>academy.completeLesson('other','course1','lesson1'));
  await Promise.all([academy.completeLesson('student','course1','lesson1'),academy.completeLesson('student','course1','lesson2')]);
  ok((await academy.studentProgress('student','course1')).allLessonsCompleted,'completed lessons');
  db.close();db=openSyntheticClassStore(path);
  ok((await academy.studentProgress('student','course1')).allLessonsCompleted,'progress durable after reopen');
  ok(db.read(a).state.orders[0].status==='paid','payment state durable');
  ok(db.read(b).state.enrollments.length===0,'second tenant unchanged');
  await fulfillment.refund('re_synthetic','order1');
  ok(db.read(a).state.enrollments[0].status==='revoked','refund revokes access');
  await denied(()=>academy.studentProgress('student','course1'));
  ok((await fulfillment.refund('re_synthetic','order1')).replayed,'refund replay');
  await denied(()=>fulfillment.fulfill('pi_synthetic','order1'));
  ok(db.read(a).state.orders[0].status==='refunded','closed order unchanged');
  console.log(JSON.stringify({status:'PASS',assertions:checks,scope:'actual local SQLite, synthetic identity/order/payment/refund fixtures; no Stripe or hosted integration'}));
} finally {db?.close();rmSync(dir,{recursive:true,force:true});}
