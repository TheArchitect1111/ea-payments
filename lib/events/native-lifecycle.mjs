import {createHash} from 'node:crypto';
/** EA native Events lifecycle. Pure transition; trusted server commands only.
 * No provider calls, no browser exposure, no deployment activation.
 * Production store must implement durable atomic compare-and-swap and tenant ACL.
 */
export function initialEvent(config) {
  const require=(ok,msg)=>{if(!ok)throw Error(msg)};
  const id=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(v);
  require(config&&id(config.tenantId)&&id(config.eventId)&&id(config.merchantAccount),"invalid event identity");
  require(Number.isSafeInteger(config.capacity)&&config.capacity>0&&config.capacity<=100000,"invalid capacity");
  require(Number.isSafeInteger(config.unitAmount)&&config.unitAmount>0&&config.unitAmount<=100000000,"invalid price");
  require(typeof config.currency==="string"&&/^[a-z]{3}$/.test(config.currency),"invalid currency");
  require(Number.isSafeInteger(config.closesAt)&&Number.isSafeInteger(config.startsAt)&&config.closesAt<=config.startsAt,"invalid event dates");
  require(Number.isSafeInteger(config.holdMs)&&config.holdMs>=60000&&config.holdMs<=86400000,"invalid hold duration");
  require(Number.isSafeInteger(config.maxPerOrder)&&config.maxPerOrder>0&&config.maxPerOrder<=Math.min(100,config.capacity),"invalid order limit");
  require(config.minCheckoutMs===undefined||(Number.isSafeInteger(config.minCheckoutMs)&&config.minCheckoutMs>=0&&config.minCheckoutMs<=config.holdMs),'invalid checkout minimum');
  require(Array.isArray(config.reminders)&&config.reminders.every(r=>id(r.id)&&Number.isSafeInteger(r.from)&&Number.isSafeInteger(r.until)&&r.from<r.until&&r.until<=config.startsAt)&&new Set(config.reminders.map(r=>r.id)).size===config.reminders.length,"invalid reminder windows");
  return {schema:1,version:0,lastAt:0,config:JSON.parse(JSON.stringify(config)),orders:[],processed:[],outbox:[]};
}
export function transition(state,command,now) {
  const require=(ok,msg)=>{if(!ok)throw Error(msg)};
  const id=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(v);
  const email=v=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const canonical=v=>v===null||typeof v!=="object"?JSON.stringify(v):Array.isArray(v)?"["+v.map(canonical).join(",")+"]":"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
  require(state?.schema===1&&Number.isSafeInteger(state.version)&&state.version>=0,"invalid event state");
  require(command&&id(command.commandId)&&command.tenantId===state.config.tenantId&&command.eventId===state.config.eventId,"tenant/event mismatch");
  require(Number.isSafeInteger(now)&&now>=0,"invalid clock");
  const replayCommand=command.type==='register'?Object.fromEntries(Object.entries(command).filter(([k])=>k!=='admission')):command;
  const fingerprint=createHash('sha256').update(canonical(replayCommand)).digest('hex'), prior=state.processed.find(x=>x.id===command.commandId);
  if(prior){require(prior.fingerprint===fingerprint,"command replay conflict");return state;}
  require(now>=state.lastAt,"stale clock");
  const s=JSON.parse(JSON.stringify(state)), c=s.config;
  const enqueue=(type,o,suffix="")=>{const key=JSON.stringify([type,o.id,suffix]);if(!s.outbox.some(j=>j.key===key))s.outbox.push({key,type,orderId:o.id,suffix,status:"pending",createdAt:now});};
  const used=()=>s.orders.reduce((n,o)=>n+(["held","paid"].includes(o.status)?o.attendees.length:0),0);
  const expire=()=>{for(const o of s.orders)if(o.status==="held"&&now>=o.holdUntil){o.status="expired";enqueue("hold_expired",o);} };
  const promote=()=>{if(now+(c.minCheckoutMs??0)>=c.closesAt)return;for(const o of s.orders.filter(x=>x.status==="waitlisted")){if(o.attendees.length>c.capacity-used())break;o.status="held";o.holdUntil=Math.min(now+c.holdMs,c.closesAt);enqueue("waitlist_offer",o);}};
  const find=()=>{const o=s.orders.find(x=>x.id===command.orderId);require(o,"order not found");return o;};
  expire();
  switch(command.type){
    case "register":{
      require(now+(c.minCheckoutMs??0)<c.closesAt&&id(command.orderId)&&!s.orders.some(o=>o.id===command.orderId),"registration closed or order exists");
      require(email(command.buyerEmail)&&Array.isArray(command.attendees)&&command.attendees.length>0&&command.attendees.length<=c.maxPerOrder,"invalid attendees");
      const attendees=command.attendees.map(a=>{require(a&&typeof a.name==="string"&&a.name.trim().length>0&&a.name.trim().length<=200&&(!a.email||email(a.email)),"invalid attendee");return {name:a.name.trim(),email:a.email?a.email.trim().toLowerCase():null};});
      if(command.admission!==undefined){
        const a=command.admission;
        require(a&&typeof a.ipKey==='string'&&/^[a-f0-9]{64}$/.test(a.ipKey)&&typeof a.emailKey==='string'&&/^[a-f0-9]{64}$/.test(a.emailKey),'invalid public admission');
        const windowMs=15*60000;
        const admission=(s.publicAdmission??[]).filter(x=>now-x.at<windowMs);
        require(admission.length<5000,'registration admission busy');
        require(admission.filter(x=>x.ipKey===a.ipKey).length<5&&admission.filter(x=>x.emailKey===a.emailKey).length<3,'registration rate limited');
        admission.push({ipKey:a.ipKey,emailKey:a.emailKey,at:now});s.publicAdmission=admission;
      }
      if(command.termsRevision!==undefined)require(typeof command.termsRevision==='string'&&/^[a-f0-9]{64}$/.test(command.termsRevision),'invalid terms revision');
      promote();
      const fits=!s.orders.some(o=>o.status==="waitlisted")&&attendees.length<=c.capacity-used();
      const o={id:command.orderId,buyerEmail:command.buyerEmail.trim().toLowerCase(),attendees,amount:c.unitAmount*attendees.length,currency:c.currency,status:fits?"held":"waitlisted",createdAt:now,holdUntil:fits?Math.min(now+c.holdMs,c.closesAt):null,paymentReference:null,refundReference:null,...(command.termsRevision?{termsRevision:command.termsRevision,termsAcceptedAt:now}:{})};
      s.orders.push(o);enqueue(fits?"reservation_created":"waitlisted",o);break;
    }
    case "checkout_linked":{
      const o=find();require(typeof command.sessionId==='string'&&/^cs_[A-Za-z0-9_]+$/.test(command.sessionId),'invalid checkout session');
      require(!s.orders.some(x=>x.id!==o.id&&x.checkoutSessionId===command.sessionId),'checkout session conflict');
      require(!o.checkoutSessionId||o.checkoutSessionId===command.sessionId,'checkout session conflict');
      o.checkoutSessionId=command.sessionId;break;
    }
    case "checkout_checked":{
      const o=find();require(o.checkoutSessionId===command.sessionId,'checkout session mismatch');
      o.reconcileCheckedAt=now;if(command.failed===true)o.checkoutProblem="provider_readback_failed";else delete o.checkoutProblem;if(command.expired===true)o.checkoutClosed=true;break;
    }
    case "refund_checked":{
      const o=find();require(o.status==='refund_required'||o.status==='refunded','refund state mismatch');
      o.refundCheckedAt=now;if(command.failed===true)o.refundProblem='provider_refund_failed';break;
    }
    case "payment_verified":{
      const o=find(),p=command.proof;
      require(p&&p.paid===true&&id(p.reference)&&p.tenantId===c.tenantId&&p.eventId===c.eventId&&p.orderId===o.id&&p.merchantAccount===c.merchantAccount&&p.amount===o.amount&&p.currency===o.currency,"verified matching payment required");
      require(!s.orders.some(x=>x.id!==o.id&&x.paymentReference===p.reference),"payment reference already used");
      if(o.paymentReference){require(o.paymentReference===p.reference,"payment replay conflict");break;}
      require(["held","expired","canceled","waitlisted"].includes(o.status),"invalid payment state");
      o.paymentReference=p.reference;delete o.checkoutProblem;
      if(o.status==="held"){o.status="paid";enqueue("payment_confirmed",o);enqueue("receipt_requested",o);}
      else{o.status="refund_required";enqueue("refund_review",o,"late_or_unreserved_payment");}
      break;
    }
    case "cancel":{
      const o=find();require(now<c.startsAt,"event already started");
      if(o.status==="paid"){require(command.refundAuthorized===true,"refund policy authorization required");o.status="refund_required";enqueue("refund_requested",o);}
      else if(["held","waitlisted","expired"].includes(o.status)){o.status="canceled";enqueue("canceled",o);}
      else require(["canceled","refund_required","refunded"].includes(o.status),"invalid cancellation");
      break;
    }
    case "refund_verified":{
      const o=find(),p=command.proof;
      require(p&&p.refunded===true&&id(p.reference)&&p.tenantId===c.tenantId&&p.eventId===c.eventId&&p.orderId===o.id&&p.merchantAccount===c.merchantAccount&&p.paymentReference===o.paymentReference&&p.amount===o.amount&&p.currency===o.currency,"verified full refund required");
      require(!s.orders.some(x=>x.id!==o.id&&x.refundReference===p.reference),"refund reference already used");
      if(o.status==="refunded"){require(o.refundReference===p.reference,"refund replay conflict");break;}
      require(o.status==="refund_required"&&o.paymentReference,"refund not requested");
      o.status="refunded";o.refundReference=p.reference;enqueue("refund_confirmed",o);break;
    }
    case "tick":break;
    default:throw Error("unknown command");
  }
  promote();
  if(command.type==="tick"&&s.publicAdmission)s.publicAdmission=s.publicAdmission.filter(x=>now-x.at<15*60000);
  if(command.type==="tick"&&now<c.startsAt)for(const o of s.orders.filter(x=>x.status==="paid"))for(const r of c.reminders)if(now>=r.from&&now<r.until)enqueue("reminder",o,r.id);
  require(used()<=c.capacity,"capacity invariant");
  // Idle scheduler ticks are not durable business events. Derived jobs and expiry are idempotent.
  if(command.type==="tick"&&JSON.stringify(s)===JSON.stringify(state))return state;
  s.processed.push({id:command.commandId,fingerprint});s.version++;s.lastAt=now;return s;
}
export async function applyEventCommand(store,scope,command,clock,maxAttempts=8) {
  if(!store||typeof store.read!=="function"||typeof store.compareAndSwap!=="function"||typeof clock!=="function")throw Error("transactional store required");
  if(scope.tenantId!==command.tenantId||scope.eventId!==command.eventId)throw Error("scope mismatch");
  for(let n=0;n<maxAttempts;n++){
    const state=await store.read(scope);
    if(!state||state.config.tenantId!==scope.tenantId||state.config.eventId!==scope.eventId)throw Error("event not found or scope mismatch");
    const next=transition(state,command,clock());
    if(next===state)return state;
    if(await store.compareAndSwap(scope,state.version,next)===true)return next;
  }
  throw Error("concurrent modification; retry same command");
}
