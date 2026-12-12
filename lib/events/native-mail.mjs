import {createHash,randomUUID} from 'node:crypto';
import {changeOutbox} from './native-ports.mjs';
const types=['reservation_created','waitlisted','waitlist_offer','hold_expired','payment_confirmed','receipt_requested','canceled','refund_confirmed','reminder'];
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const subjects={reservation_created:'Reservation held',waitlisted:'Waitlist registration',waitlist_offer:'A place is available',hold_expired:'Reservation expired',payment_confirmed:'Payment confirmed',receipt_requested:'Payment receipt',canceled:'Registration canceled',refund_confirmed:'Refund confirmed',reminder:'Event reminder'};
/** Provider port must return an accepted message ID, dedupe on key and reject on uncertainty.
 * No raw payment credentials or attendee names are included in mail. */
export async function processEventMail({store,scope,clock,send,resolveLink,worker='native-event-mail',maxAgeMs=20*3600000}){
 if(typeof send!=='function'||typeof resolveLink!=='function'||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<60000||maxAgeMs>20*3600000)throw Error('mail port configuration invalid');
 const token=randomUUID();
 const job=await changeOutbox(store,scope,{action:'claim',worker,token,types,leaseMs:120000},clock);
 if(!job)return {status:'idle'};
 const state=await store.read(scope),order=state.orders.find(o=>o.id===job.orderId);
 const lease={worker,token,key:job.key};
 if(!order||clock()-job.createdAt>=maxAgeMs){
  await changeOutbox(store,scope,{...lease,action:'review',reason:'delivery_window_elapsed'},clock);
  return {status:'review'};
 }
 if((job.type==='payment_confirmed'||job.type==='receipt_requested'||job.type==='reminder')&&order.status!=='paid'){
  await changeOutbox(store,scope,{...lease,action:'review',reason:'order_state_changed'},clock);return {status:'review'};
 }
 try{
  const link=new URL(await resolveLink(scope,order.id));
  if(link.protocol!=='https:'||link.username||link.password)throw Error('trusted HTTPS link required');
  const amount=new Intl.NumberFormat('en-US',{style:'currency',currency:order.currency.toUpperCase()}).format(order.amount/100);
  const text=[subjects[job.type], 'Order '+order.id, 'Participants: '+order.attendees.length,
   ...(['payment_confirmed','receipt_requested','refund_confirmed'].includes(job.type)?['Amount: '+amount]:[]),
   'View event information: '+link.href].join('\n');
  const result=await send({to:order.buyerEmail,subject:subjects[job.type],text,idempotencyKey:'ea-event-'+hash([scope,job.key])});
  if(typeof result?.id!=='string'||!result.id.trim())throw Error('provider acceptance missing');
  await changeOutbox(store,scope,{...lease,action:'delivered',providerReceipt:result.id},clock);
  return {status:'accepted',providerReceipt:result.id};
 }catch{
  const retryAt=clock()+Math.min(3600000,60000*2**Math.min(job.attempts??1,6));
  if(retryAt-job.createdAt>=maxAgeMs){await changeOutbox(store,scope,{...lease,action:'review',reason:'delivery_uncertain'},clock);return {status:'review'};}
  await changeOutbox(store,scope,{...lease,action:'retry',retryAt},clock);
  return {status:'retry'};
 }
}
