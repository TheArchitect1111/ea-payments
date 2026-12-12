import {createEventStore} from './native-ports.mjs';
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(v);
export function previewScope(env=process.env){
 if(env.VERCEL_ENV!=='preview'||env.EA_NATIVE_EVENTS_PREVIEW!=='1')return null;
 const tenantId=env.EA_NATIVE_EVENTS_TENANT_ID,eventId=env.EA_NATIVE_EVENTS_EVENT_ID;
 if(!id(tenantId)||!id(eventId))throw Error('native events preview identity missing');
 return {tenantId,eventId};
}
/** The server must already have admitted this actor to the Events module. */
export function staffPreviewScope(actor,env=process.env){
 const scope=previewScope(env);
 if(!scope||!actor?.admitted||!['staff','manager','admin','owner'].includes(actor.role)||actor.organizationId!==scope.tenantId)return null;
 return scope;
}
export function previewStore(scope,env=process.env,fetcher=fetch){
 const allowed=previewScope(env);
 if(!allowed||allowed.tenantId!==scope.tenantId||allowed.eventId!==scope.eventId)throw Error('preview scope denied');
 const url=new URL(env.EA_NATIVE_EVENTS_DB_URL||'');
 if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('dedicated preview database URL required');
 const apiKey=env.EA_NATIVE_EVENTS_DB_API_KEY,token=env.EA_NATIVE_EVENTS_DB_TOKEN;
 if(!apiKey||!token||apiKey===token)throw Error('scoped preview database credentials required');
 // Verify role and scope locally as a guard against accidental use of a service-role key.
 // The database gateway independently verifies the JWT signature and expiry.
 let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));}catch{throw Error('scoped database token required');}
 if(claims.role!=='ea_events_runtime'||claims.ea_tenant!==scope.tenantId||claims.ea_event!==scope.eventId||!Number.isFinite(claims.exp)||claims.exp<=Date.now()/1000)throw Error('scoped database token required');
 return createEventStore(scope,async(path,init)=>{
  const response=await fetcher(url.origin+'/rest/v1/'+path,{method:init.method,body:init.body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:apiKey,Authorization:'Bearer '+token,'Content-Type':'application/json','Accept-Profile':'ea_events','Content-Profile':'ea_events',...(init.prefer?{Prefer:init.prefer}:{})}});
  if(!response.ok)return {ok:false};return {ok:true,data:await response.json()};
 });
}
export function eventSummary(state,scope){
 if(!state||state.config?.tenantId!==scope.tenantId||state.config?.eventId!==scope.eventId)throw Error('scope mismatch');
 const count=status=>state.orders.filter(o=>o.status===status).reduce((n,o)=>n+o.attendees.length,0);
 return {eventId:scope.eventId,capacity:state.config.capacity,paid:count('paid'),held:count('held'),waitlisted:count('waitlisted'),refunds:state.orders.filter(o=>o.status==='refund_required').length,notificationReview:state.outbox.filter(j=>j.status==='review').length,providerAccepted:state.outbox.filter(j=>j.status==='delivered').length,version:state.version};
}
/** Only the provider's documented synthetic inbox may receive preview messages. */
export function previewMailSender(env=process.env,fetcher=fetch){
 if(!previewScope(env)||!env.EA_NATIVE_EVENTS_RESEND_TEST_KEY)throw Error('preview mail disabled');
 return async message=>{
  if(!message?.idempotencyKey||!message.subject||!message.text)throw Error('invalid message');
  const response=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.EA_NATIVE_EVENTS_RESEND_TEST_KEY,'Content-Type':'application/json','Idempotency-Key':message.idempotencyKey},body:JSON.stringify({from:'EA Events Preview <onboarding@resend.dev>',to:['delivered@resend.dev'],subject:'[SYNTHETIC] '+message.subject,text:message.text})});
  if(!response.ok)throw Error('provider acceptance unavailable');
  const data=await response.json();if(typeof data?.id!=='string'||!data.id)throw Error('provider acceptance missing');return {id:data.id};
 };
}
