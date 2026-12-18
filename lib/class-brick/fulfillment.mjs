// Isolated Class Brick sandbox payment fulfillment. Trusted adapters only. No Stripe network calls or public endpoints.
export function createEnrollmentFulfillment({tenant,transact,verifyPayment,verifyRefund}) {
  const id=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,120}$/.test(x);
  const need=(x,m)=>{if(!x)throw Error(m)};
  need(/^rec[a-zA-Z0-9]+$/.test(tenant?.organizationId??"")&&id(tenant?.portalSlug)&&typeof transact==="function"&&typeof verifyPayment==="function"&&typeof verifyRefund==="function","Trusted preview adapters required");
  const scope=Object.freeze({organizationId:tenant.organizationId,portalSlug:tenant.portalSlug});
  const owned=x=>x?.organizationId===scope.organizationId&&x?.portalSlug===scope.portalSlug;
  const checkOrder=(s,orderId)=>{
    need(owned(s)&&s.version===1&&Array.isArray(s.orders)&&Array.isArray(s.enrollments)&&Array.isArray(s.courses),"Invalid tenant state");
    const matches=s.orders.filter(o=>o.id===orderId);
    need(matches.length===1,"Order not found");
    const o=matches[0];
    need(owned(o)&&id(o.studentId)&&id(o.courseId)&&id(o.offerId)&&id(o.priceVersion)&&id(o.agreementVersion)&&o.agreementAccepted===true&&o.bookingConfirmed===true&&Number.isSafeInteger(o.amount)&&o.amount>0&&/^[a-z]{3}$/.test(o.currency),"Order is not eligible");
    need(s.courses.some(c=>c.id===o.courseId&&c.published===true),"Course unavailable");
    return o;
  };
  const exact=(p,o)=>owned(p)&&p.orderId===o.id&&p.offerId===o.offerId&&p.studentId===o.studentId&&p.courseId===o.courseId&&p.amount===o.amount&&p.currency===o.currency&&p.priceVersion===o.priceVersion&&p.livemode===false;
  return Object.freeze({
    async fulfill(reference,orderId){
      need(/^pi_[a-zA-Z0-9_]{1,100}$/.test(reference??"")&&id(orderId),"Invalid payment reference");
      // Must be fetched from sandbox Stripe on the server, never supplied by a browser.
      const p=await verifyPayment(reference,scope);
      need(p?.reference===reference&&p.status==="succeeded"&&p.refunded===false&&p.livemode===false,"Verified unrefunded sandbox payment required");
      return transact(scope,s=>{
        const o=checkOrder(s,orderId);
        need(exact(p,o),"Payment/order mismatch");
        need(!s.orders.some(x=>x.id!==o.id&&x.paymentReference===reference),"Payment already allocated");
        need(o.status!=="refunded"&&o.status!=="cancelled","Closed order");
        const matches=s.enrollments.filter(e=>e.studentId===o.studentId&&e.courseId===o.courseId);
        need(matches.length===1,"Unique enrollment required");
        const e=matches[0];
        if(o.status==="paid"){
          need(o.paymentReference===reference&&e.status==="active"&&e.orderId===o.id,"Inconsistent fulfillment");
          return {orderId,status:"paid",enrollmentStatus:"active",replayed:true};
        }
        need(o.status==="pending"&&e.status==="pending"&&!o.paymentReference&&!e.orderId,"Order not pending");
        o.status="paid";o.paymentReference=reference;e.status="active";e.orderId=o.id;
        return {orderId,status:"paid",enrollmentStatus:"active",replayed:false};
      });
    },
    async refund(reference,orderId){
      need(/^re_[a-zA-Z0-9_]{1,100}$/.test(reference??"")&&id(orderId),"Invalid refund reference");
      const r=await verifyRefund(reference,scope);
      need(r?.reference===reference&&r.status==="succeeded"&&r.livemode===false&&r.fullRefund===true,"Verified full sandbox refund required");
      return transact(scope,s=>{
        const o=checkOrder(s,orderId);
        need(exact(r,o)&&r.paymentReference===o.paymentReference,"Refund/order mismatch");
        const matches=s.enrollments.filter(e=>e.studentId===o.studentId&&e.courseId===o.courseId&&e.orderId===o.id);
        need(matches.length===1,"Enrollment not found");
        const e=matches[0];
        if(o.status==="refunded"){need(o.refundReference===reference&&e.status==="revoked","Inconsistent refund");return {orderId,status:"refunded",replayed:true}}
        need(o.status==="paid"&&e.status==="active","Order is not paid");
        o.status="refunded";o.refundReference=reference;e.status="revoked";
        return {orderId,status:"refunded",replayed:false};
      });
    }
  });
}
