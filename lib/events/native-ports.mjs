/** Server-only port. Bind to an authorized tenant/event and a least-privilege
 * PostgREST transport using the dedicated event schema. No credentials here.
 * A CAS UPDATE must return the updated row; zero rows means contention.
 * Outbox claims are at-least-once. External calls must use a stable provider
 * idempotency key and reconcile uncertain outcomes before retrying.
 */
export function createEventStore(scope,request) {
 const valid=v=>typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(v);
 if(!scope||!valid(scope.tenantId)||!valid(scope.eventId)||typeof request!=="function")throw Error("authorized event scope and server transport required");
 const tenantId=scope.tenantId,eventId=scope.eventId;
 const assertScope=s=>{if(s.tenantId!==tenantId||s.eventId!==eventId)throw Error("store scope mismatch");};
 const assertState=s=>{if(!s||s.config?.tenantId!==tenantId||s.config?.eventId!==eventId||!Number.isSafeInteger(s.version)||s.version<0)throw Error("invalid persisted state");};
 const path=(version)=>`event_state?tenant_id=eq.${encodeURIComponent(tenantId)}&event_id=eq.${encodeURIComponent(eventId)}${version===undefined?"":`&version=eq.${version}`}`;
 const rows=async(p,init)=>{const r=await request(p,init);if(!r?.ok||!Array.isArray(r.data)||r.data.length>1)throw Error("event persistence unavailable");return r.data;};
 const decode=row=>{assertState(row.state);if(row.tenant_id!==tenantId||row.event_id!==eventId||row.version!==row.state.version)throw Error("event persistence identity mismatch");return row.state;};
 return {
  async read(s){assertScope(s);const r=await rows(path(),{method:"GET"});return r.length?decode(r[0]):null;},
  async compareAndSwap(s,version,next){assertScope(s);assertState(next);if(!Number.isSafeInteger(version)||version<0||next.version!==version+1)throw Error("invalid event version");
    const r=await rows(path(version),{method:"PATCH",prefer:"return=representation",body:JSON.stringify({version:next.version,state:next})});
    if(!r.length)return false;
    if(decode(r[0]).version!==next.version)throw Error("event persistence readback failed");return true;
  }
 };
}
export async function changeOutbox(store,scope,request,clock,maxAttempts=8){
 const valid=v=>typeof v==="string"&&v.length>0&&v.length<=200;
 if(!valid(request.worker)||!valid(request.token)||!["claim","delivered","retry","review"].includes(request.action))throw Error("invalid outbox worker");
 for(let i=0;i<maxAttempts;i++){
  const state=await store.read(scope);if(!state||state.config.tenantId!==scope.tenantId||state.config.eventId!==scope.eventId)throw Error("event not found");
  const now=clock();if(!Number.isSafeInteger(now)||now<state.lastAt)throw Error("stale worker clock");
  const next=JSON.parse(JSON.stringify(state));
  let job;
  if(request.action==="claim"){
   if(!Array.isArray(request.types)||!request.types.length||!Number.isSafeInteger(request.leaseMs)||request.leaseMs<1000||request.leaseMs>900000)throw Error("invalid claim");
   job=next.outbox.find(j=>request.types.includes(j.type)&&((j.status==="pending"&&(j.retryAt??0)<=now)||(j.status==="leased"&&j.leaseUntil<=now)));
   if(!job)return null;
   const order=next.orders.find(o=>o.id===job.orderId);
   if(!order)throw Error("orphaned outbox job");
   if((["reservation_created","waitlist_offer"].includes(job.type)&&order.status!=="held")||(job.type==="reminder"&&(order.status!=="paid"||now>=next.config.startsAt))||(job.type==="waitlisted"&&order.status!=="waitlisted")){
    job.status="skipped";job.finishedAt=now;
   }else{
    job.status="leased";job.worker=request.worker;job.token=request.token;job.leaseUntil=now+request.leaseMs;job.attempts=(job.attempts??0)+1;
   }
  }else{
   job=next.outbox.find(j=>j.key===request.key);
   if(!job||job.status!=="leased"||job.token!==request.token||job.worker!==request.worker||job.leaseUntil<=now)throw Error("outbox lease invalid");
   if(request.action==="delivered"){
    if(!valid(request.providerReceipt))throw Error("delivery evidence required");
    job.status="delivered";job.providerReceipt=request.providerReceipt;job.finishedAt=now;
   }else if(request.action==="review"){
    if(!valid(request.reason))throw Error("review reason required");
    job.status="review";job.reviewReason=request.reason;job.finishedAt=now;
   }else{
    if(!Number.isSafeInteger(request.retryAt)||request.retryAt<=now)throw Error("retry time required");
    job.status="pending";job.retryAt=request.retryAt;
   }
   delete job.worker;delete job.token;delete job.leaseUntil;
  }
  next.version++;next.lastAt=now;
  if(await store.compareAndSwap(scope,state.version,next)===true)return job.status==="skipped"?null:JSON.parse(JSON.stringify(job));
 }
 throw Error("outbox contention; retry");
}
