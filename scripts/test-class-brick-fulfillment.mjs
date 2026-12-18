import { createEnrollmentFulfillment } from '../lib/class-brick/fulfillment.mjs';
async function testFulfillment(create) {
  const tenant={organizationId:"recAcademy",portalSlug:"academy"};
  const order={...tenant,id:"order1",studentId:"student1",courseId:"course1",offerId:"offer1",priceVersion:"price1",agreementVersion:"legal1",agreementAccepted:true,bookingConfirmed:true,amount:100,currency:"usd",status:"pending"};
  const initial={...tenant,version:1,courses:[{id:"course1",published:true}],enrollments:[{studentId:"student1",courseId:"course1",status:"pending",completed:[]}],orders:[order]};
  let s=JSON.parse(JSON.stringify(initial));
  const payment={...tenant,orderId:"order1",offerId:"offer1",studentId:"student1",courseId:"course1",priceVersion:"price1",amount:100,currency:"usd",reference:"pi_synthetic",status:"succeeded",refunded:false,livemode:false};
  const refund={...payment,reference:"re_synthetic",paymentReference:"pi_synthetic",fullRefund:true};
  let p={...payment},r={...refund};
  const f=create({tenant,transact:async(_scope,op)=>{const next=JSON.parse(JSON.stringify(s));const result=await op(next);s=next;return result},verifyPayment:async()=>p,verifyRefund:async()=>r});
  let n=0;const check=(v,m)=>{if(!v)throw Error(m);n++};
  async function rejects(fn){let failed=false;try{await fn()}catch{failed=true}check(failed,"Expected denial")}
  for(const patch of [{livemode:true},{status:"requires_payment_method"},{refunded:true},{amount:101},{organizationId:"recOther"},{portalSlug:"other"},{orderId:"other"},{studentId:"other"},{courseId:"other"},{offerId:"other"},{currency:"eur"},{priceVersion:"other"},{reference:"pi_other"}]){
    p={...payment,...patch};await rejects(()=>f.fulfill("pi_synthetic","order1"));
  }
  check(s.enrollments[0].status==="pending","no unauthorized enrollment");
  p={...payment};
  s.orders[0].agreementAccepted=false;await rejects(()=>f.fulfill("pi_synthetic","order1"));s.orders[0].agreementAccepted=true;
  s.orders[0].bookingConfirmed=false;await rejects(()=>f.fulfill("pi_synthetic","order1"));s.orders[0].bookingConfirmed=true;
  await rejects(()=>f.fulfill("pi_synthetic","missing"));
  check((await f.fulfill("pi_synthetic","order1")).replayed===false,"first fulfillment");
  check(s.enrollments[0].status==="active","access activated");
  check((await f.fulfill("pi_synthetic","order1")).replayed===true,"payment replay");
  await rejects(()=>f.fulfill("pi_synthetic","order2"));
  for(const patch of [{fullRefund:false},{livemode:true},{paymentReference:"pi_other"},{organizationId:"recOther"},{amount:99},{status:"pending"}]){
    r={...refund,...patch};await rejects(()=>f.refund("re_synthetic","order1"));
  }
  check(s.enrollments[0].status==="active","invalid refund leaves enrollment intact");
  r={...refund};check((await f.refund("re_synthetic","order1")).replayed===false,"refund");
  check(s.enrollments[0].status==="revoked","access revoked");
  check((await f.refund("re_synthetic","order1")).replayed===true,"refund replay");
  await rejects(()=>f.fulfill("pi_synthetic","order1"));
  return n;
}
console.log('Class Brick fulfillment checks passed:',await testFulfillment(createEnrollmentFulfillment));
