import {createHash,timingSafeEqual} from 'node:crypto';
import {applyEventCommand} from './native-lifecycle.mjs';
import {startTestCheckout,handleTestEventWebhook} from './native-stripe-test.mjs';
import {processEventMail} from './native-mail.mjs';
import {eventSummary,previewScope} from './native-preview.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export function runnerAuthorized(header,env=process.env){
 if(!previewScope(env)||typeof header!=='string'||typeof env.EA_NATIVE_EVENTS_RUNNER_SECRET!=='string'||env.EA_NATIVE_EVENTS_RUNNER_SECRET.length<32)return false;
 const a=Buffer.from(header),b=Buffer.from('Bearer '+env.EA_NATIVE_EVENTS_RUNNER_SECRET);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export async function previewAction({scope,store,stripe,send,clock,origin,input}){
 const u=new URL(origin);if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password)throw Error('trusted preview origin required');
 if(!input||typeof input.action!=='string')throw Error('invalid action');
 const link=origin+'/';
 const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(v);
 if(input.action==='summary')return eventSummary(await store.read(scope),scope);
 if(input.action==='register'){
  if(!valid(input.requestId)||!Number.isSafeInteger(input.count)||input.count<1||input.count>100)throw Error('invalid synthetic registration');
  const orderId='fixture-'+hash(input.requestId).slice(0,32);
  const next=await applyEventCommand(store,scope,{...scope,type:'register',commandId:'register-'+orderId,orderId,buyerEmail:'delivered@resend.dev',attendees:Array.from({length:input.count},(_,i)=>({name:'Synthetic participant '+(i+1)}))},clock);
  return {orderId,status:next.orders.find(o=>o.id===orderId).status,summary:eventSummary(next,scope)};
 }
 if(input.action==='checkout'){
  if(!/^fixture-[0-9a-f]{32}$/.test(input.orderId||''))throw Error('synthetic order required');
  return startTestCheckout({stripe,store,scope,orderId:input.orderId,now:clock(),successUrl:link,cancelUrl:link});
 }
 if(input.action==='tick'){
  const now=clock();
  await applyEventCommand(store,scope,{...scope,type:'tick',commandId:'tick-'+Math.floor(now/60000)},()=>now);
  const results=[];
  for(let i=0;i<10;i++){
   const r=await processEventMail({store,scope,clock,send,resolveLink:async()=>link});
   results.push(r.status);
  }
  return {results,summary:eventSummary(await store.read(scope),scope)};
 }
 throw Error('unsupported preview action');
}
export async function previewWebhook(args){return handleTestEventWebhook(args)}
