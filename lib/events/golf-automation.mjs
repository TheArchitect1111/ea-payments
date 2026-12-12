import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {applyEventCommand} from './native-lifecycle.mjs';
import {changeOutbox} from './native-ports.mjs';
import {processEventMail} from './native-mail.mjs';
import {processGolfPacket} from './golf-packet-delivery.mjs';
import {eventStripeMode} from './native-stripe-test.mjs';
import {eventSummary} from './native-preview.mjs';
import {processGolfExceptionDigest} from './golf-exceptions.mjs';
const key=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const require=(ok,msg)=>{if(!ok)throw Error(msg)};
const ref=v=>typeof v==='string'?v:v?.id;
const meta=(s,o,p)=>p.metadata?.eaFlow==='native-events-v1'&&p.metadata.tenantId===s.config.tenantId&&p.metadata.eventId===s.config.eventId&&p.metadata.orderId===o.id&&p.metadata.merchantAccount===s.config.merchantAccount;
const paymentProof=(s,o,p,live)=>{
 require(p?.livemode===live&&p.status==='succeeded'&&meta(s,o,p)&&p.amount_received===o.amount&&p.currency===o.currency,'payment readback mismatch');
 return {reference:p.id,paid:true,tenantId:s.config.tenantId,eventId:s.config.eventId,orderId:o.id,merchantAccount:s.config.merchantAccount,amount:p.amount_received,currency:p.currency};
};
const refundProof=(s,o,r)=>{require(r?.status==='succeeded'&&ref(r.payment_intent)===o.paymentReference&&r.amount===o.amount&&r.currency===o.currency,'refund readback mismatch');return {reference:r.id,refunded:true,paymentReference:o.paymentReference,tenantId:s.config.tenantId,eventId:s.config.eventId,orderId:o.id,merchantAccount:s.config.merchantAccount,amount:r.amount,currency:r.currency}};
export function cronAuthorized(header,secret){if(typeof secret!=='string'||secret.length<32||typeof header!=='string')return false;const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b)}
/** Reconcile missed payment webhooks and pending refunds using provider readback.
 * Every provider call is scoped to the configured connected merchant. */
export async function reconcileGolfPayments({store,scope,stripe,clock,limit=5}){
 const live=eventStripeMode(stripe)==='live',state=await store.read(scope);
 require(state?.config.tenantId===scope.tenantId&&state.config.eventId===scope.eventId,'scope mismatch');
 const opts={stripeAccount:state.config.merchantAccount},results=[];
 const candidates=state.orders.filter(o=>o.checkoutSessionId&&!o.paymentReference&&!o.checkoutClosed).sort((a,b)=>(a.reconcileCheckedAt??0)-(b.reconcileCheckedAt??0)).slice(0,limit);
 for(const o of candidates){
  try{
   const session=await stripe.checkout.sessions.retrieve(o.checkoutSessionId,{},opts);
   require(session.id===o.checkoutSessionId&&session.livemode===live&&meta(state,o,session),'checkout readback mismatch');
   if(session.payment_status==='paid'&&ref(session.payment_intent)){
    const p=await stripe.paymentIntents.retrieve(ref(session.payment_intent),{},opts);
    const proof=paymentProof(state,o,p,live);
    await applyEventCommand(store,scope,{...scope,type:'payment_verified',commandId:'reconcile-pay-'+key([o.id,p.id]),orderId:o.id,proof},clock);
    results.push('payment_recovered');
   }else{
    await applyEventCommand(store,scope,{...scope,type:'checkout_checked',commandId:'check-'+key([o.id,clock()]),orderId:o.id,sessionId:o.checkoutSessionId,expired:session.status==='expired'},clock);
    results.push('checked');
   }
  }catch{
   // A broken checkout must not starve all later orders in the reconciliation queue.
   try{await applyEventCommand(store,scope,{...scope,type:'checkout_checked',commandId:'check-failed-'+key([o.id,clock()]),orderId:o.id,sessionId:o.checkoutSessionId,failed:true},clock);}catch{/* next run will retry */}
   results.push('payment_review');
  }
 }
 const pending=state.orders.filter(o=>o.status==='refund_required'&&!o.refundProblem).map(o=>({o,job:state.outbox.find(j=>j.orderId===o.id&&['refund_requested','refund_review'].includes(j.type)&&j.status==='delivered'&&/^re_[A-Za-z0-9_]+$/.test(j.providerReceipt||''))})).filter(x=>x.job).sort((a,b)=>(a.o.refundCheckedAt??0)-(b.o.refundCheckedAt??0)).slice(0,limit);
 for(const {o,job} of pending){try{
  const r=await stripe.refunds.retrieve(job.providerReceipt,{},opts);
  require(r.id===job.providerReceipt&&ref(r.payment_intent)===o.paymentReference&&r.amount===o.amount&&r.currency===o.currency,'refund ownership mismatch');
  if(r.status==='succeeded'){const proof=refundProof(state,o,r);await applyEventCommand(store,scope,{...scope,type:'refund_verified',commandId:'reconcile-refund-'+key([o.id,r.id]),orderId:o.id,proof},clock);results.push('refund_recovered');}
  else{await applyEventCommand(store,scope,{...scope,type:'refund_checked',commandId:'refund-check-'+key([o.id,clock()]),orderId:o.id,failed:['failed','canceled'].includes(r.status)},clock);results.push('refund_checked');}
 }catch{results.push('refund_review');}}
 return results;
}
export async function processGolfRefund({store,scope,stripe,clock,latePaymentRefundApproved}){
 const live=eventStripeMode(stripe)==='live',worker='golf-refund',token=randomUUID();
 const job=await changeOutbox(store,scope,{action:'claim',worker,token,types:latePaymentRefundApproved?['refund_requested','refund_review']:['refund_requested'],leaseMs:120000},clock);
 if(!job)return 'idle';
 const lease={worker,token,key:job.key},s=await store.read(scope),o=s.orders.find(x=>x.id===job.orderId);
 try{
  require(o&&o.paymentReference,'refund order missing');
  if(o.status==='refunded'&&o.refundReference){await changeOutbox(store,scope,{...lease,action:'delivered',providerReceipt:o.refundReference},clock);return 'verified';}
  require(o.status==='refund_required','refund is not authorized');
  if(clock()-job.createdAt>=20*3600000){await changeOutbox(store,scope,{...lease,action:'review',reason:'refund_idempotency_window_elapsed'},clock);return 'review';}
  const opts={stripeAccount:s.config.merchantAccount},p=await stripe.paymentIntents.retrieve(o.paymentReference,{},opts);
  paymentProof(s,o,p,live);require(p.id===o.paymentReference,'payment identity mismatch');
  const r=await stripe.refunds.create({payment_intent:o.paymentReference,amount:o.amount},{...opts,idempotencyKey:'ea-golf-refund-'+key([scope,o.id,o.paymentReference])});
  require(/^re_[A-Za-z0-9_]+$/.test(r.id||'')&&ref(r.payment_intent)===o.paymentReference&&r.amount===o.amount&&r.currency===o.currency,'refund response mismatch');
  if(!['pending','succeeded','requires_action'].includes(r.status)){await changeOutbox(store,scope,{...lease,action:'review',reason:'refund_provider_rejected'},clock);return 'review';}
  if(r.status==='succeeded'){
   const actual=await stripe.refunds.retrieve(r.id,{},opts);require(actual.id===r.id,'refund identity mismatch');
   await applyEventCommand(store,scope,{...scope,type:'refund_verified',commandId:'refund-worker-'+key([o.id,r.id]),orderId:o.id,proof:refundProof(s,o,actual)},clock);
  }
  await changeOutbox(store,scope,{...lease,action:'delivered',providerReceipt:r.id},clock);return 'accepted';
 }catch{
  const retryAt=clock()+120000;
  await changeOutbox(store,scope,{...lease,action:retryAt-job.createdAt>=20*3600000?'review':'retry',reason:'refund_outcome_uncertain',retryAt},clock);return 'retry_or_review';
 }
}
export async function runGolfAutomation({c,store,stripe,send,clock,resolveLink,mailLimit=20,budgetMs=40000}){
 const start=clock(),scope=c.scope;
 const results={reconcile:[],refunds:[],messages:[],packet:'not_due'};
 await applyEventCommand(store,scope,{...scope,type:'tick',commandId:'tick-'+Math.floor(start/60000)},clock);
 results.reconcile=await reconcileGolfPayments({store,scope,stripe,clock,limit:2});
 for(let i=0;i<3&&clock()-start<budgetMs;i++){const r=await processGolfRefund({store,scope,stripe,clock,latePaymentRefundApproved:c.latePaymentRefundApproved});results.refunds.push(r);if(r==='idle')break;}
 for(let i=0;i<mailLimit&&clock()-start<budgetMs;i++){const r=await processEventMail({store,scope,clock,send,resolveLink});results.messages.push(r.status);}
 if(clock()-start<budgetMs){const p=await processGolfPacket({store,scope,clock,slots:c.slots,publishAt:c.packetPublishAt,recipient:c.organizerEmail,portalUrl:c.origin+'/portal/'+encodeURIComponent(c.portalSlug)+'/events?tab=events',send});results.packet=p.status;}
 if(c.operationsEmail&&clock()-start<budgetMs){results.exceptions=(await processGolfExceptionDigest({store,scope,clock,slots:c.slots,publishAt:c.packetPublishAt,recipient:c.operationsEmail,portalUrl:c.origin+'/portal/'+encodeURIComponent(c.portalSlug)+'/events?tab=events',send})).status;}
 return {...results,summary:eventSummary(await store.read(scope),scope)};
}
