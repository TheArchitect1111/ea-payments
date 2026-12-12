import {createHash,createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {createEventStore} from './native-ports.mjs';
import {twinCityGolf} from './golf-profile.mjs';
import {makeToken,registerGolfOrder,golfOrderStatus,golfOrderCheckout,cancelGolfOrder} from './golf-registration.mjs';
import {createLiveEventStripeClient,startEventCheckout} from './native-stripe-test.mjs';
const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(v);
const email=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const require=(v,m)=>{if(!v)throw Error(m)};
const sha=s=>createHash('sha256').update(s).digest('hex');
const hmac=(s,v)=>createHmac('sha256',s).update(v).digest('hex');
function parseTokenClaims(token){try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{return null}}
/** This is a release candidate. No default event, merchant, policy or database.
 * Every external action requires the explicitly approved production configuration. */
export function approvedGolfRelease(env=process.env){
 if(env.VERCEL_ENV!=='production'||env.EA_NATIVE_GOLF_PUBLIC_ENABLED!=='1'||env.EA_NATIVE_GOLF_RELEASE_APPROVED!=='APPROVED_NATIVE_GOLF_LIVE')return null;
 const c=JSON.parse(env.EA_NATIVE_GOLF_CONFIG_JSON||'{}');
 require(valid(c.tenantId)&&valid(c.eventId)&&/^acct_[A-Za-z0-9]+$/.test(c.merchantAccount)&&/^[a-z0-9]{20}$/.test(c.dbProjectRef)&&/^[a-z0-9-]{1,80}$/.test(c.portalSlug),'approved identity required');
 const origin=new URL(c.origin);require(origin.protocol==='https:'&&origin.origin===c.origin&&!origin.username&&!origin.password,'approved origin required');
 require(c.startsAt===Date.parse(twinCityGolf.startsAt)&&Number.isSafeInteger(c.closesAt)&&Number.isSafeInteger(c.packetPublishAt)&&Number.isSafeInteger(c.refundUntil)&&c.closesAt<c.startsAt&&c.packetPublishAt>=c.closesAt&&c.packetPublishAt<=c.startsAt&&c.refundUntil<=c.startsAt,'approved event dates required');
 require(Number.isInteger(c.capacity)&&c.capacity>=2&&c.capacity%2===0&&c.capacity<=400&&Array.isArray(c.slots)&&c.slots.length>=c.capacity/2&&c.slots.every(s=>Number.isInteger(s.hole)&&s.hole>=1&&s.hole<=18&&/^[A-Za-z0-9]{1,8}$/.test(s.label))&&new Set(c.slots.map(s=>s.hole+':'+s.label)).size===c.slots.length,'approved course allocation required');
 require(typeof c.terms==='string'&&c.terms.trim().length>=30&&c.terms.length<=12000&&email(c.organizerEmail)&&email(c.operationsEmail)&&c.latePaymentRefundApproved===true&&c.antiAbuseVerified===true,'approved organizer, policy and abuse controls required');
 const apiKey=env.EA_NATIVE_GOLF_DB_API_KEY||'';
 require(apiKey.startsWith('sb_publishable_')||parseTokenClaims(apiKey)?.role==='anon','least-privilege database gateway key required');
 for(const k of ['EA_NATIVE_GOLF_DB_JWT_SECRET','EA_NATIVE_GOLF_PUBLIC_SIGNING_SECRET','CRON_SECRET'])require(typeof env[k]==='string'&&env[k].length>=32,'release secret missing');
 require(/^sk_live_[A-Za-z0-9_]+$/.test(env.EA_NATIVE_GOLF_STRIPE_SECRET||'')&&/^whsec_[A-Za-z0-9_]+$/.test(env.EA_NATIVE_GOLF_STRIPE_WEBHOOK_SECRET||'')&&/^re_[A-Za-z0-9_]+$/.test(env.EA_NATIVE_GOLF_RESEND_API_KEY||'')&&email(env.EA_NATIVE_GOLF_FROM),'provider release credentials required');
 return {...c,scope:{tenantId:c.tenantId,eventId:c.eventId},termsRevision:sha(JSON.stringify([c.eventId,c.terms,c.refundUntil,c.closesAt,c.startsAt,8500]))};
}
export function scopedGolfStore(c,env=process.env,fetcher=fetch){
 require(c?.scope?.tenantId===c.tenantId&&c.scope.eventId===c.eventId,'release scope mismatch');
 const url='https://'+c.dbProjectRef+'.supabase.co/rest/v1/';
 return createEventStore(c.scope,async(path,init)=>{
  const now=Math.floor(Date.now()/1000);
  const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const payload=encode({alg:'HS256',typ:'JWT'})+'.'+encode({iss:'supabase',role:'ea_events_runtime',ea_tenant:c.tenantId,ea_event:c.eventId,iat:now-5,exp:now+300});
  const token=payload+'.'+createHmac('sha256',env.EA_NATIVE_GOLF_DB_JWT_SECRET).update(payload).digest('base64url');
  const res=await fetcher(url+path,{method:init.method,body:init.body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{apikey:env.EA_NATIVE_GOLF_DB_API_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json','Accept-Profile':'ea_events','Content-Profile':'ea_events',...(init.prefer?{Prefer:init.prefer}:{})}});
  if(!res.ok)return {ok:false};return {ok:true,data:await res.json()};
 });
}
/** Proposed organizer-approved reminder windows; this event falls before the March 2027 DST change. */
export function golfReminderWindows(startsAt){
 require(startsAt===Date.parse(twinCityGolf.startsAt),'unsupported tournament date');
 const hour=3600000,day=24*hour;
 return [{id:'week',from:startsAt-7*day,until:startsAt-6*day},{id:'eve',from:startsAt-day,until:startsAt-day+12*hour},{id:'morning',from:startsAt-3*hour,until:startsAt}];
}
export async function verifiedGolfState(store,c){
 const s=await store.read(c.scope),v=s?.config;
 require(v?.tenantId===c.tenantId&&v.eventId===c.eventId&&v.merchantAccount===c.merchantAccount&&v.unitAmount===8500&&v.currency==='usd'&&v.capacity===c.capacity&&v.maxPerOrder===2&&v.startsAt===c.startsAt&&v.closesAt===c.closesAt&&v.holdMs>=3600000&&v.minCheckoutMs===31*60000,'approved event configuration mismatch');
 require(Array.isArray(v.reminders)&&JSON.stringify(v.reminders.map(r=>({id:r.id,from:r.from,until:r.until})))===JSON.stringify(golfReminderWindows(c.startsAt)),'approved reminder schedule mismatch');
 return s;
}
export function golfPublicLink(c,secret,orderId){return c.origin+'/twin-city-kappas/golf#registration='+encodeURIComponent(makeToken(secret,c.scope,orderId,c.startsAt+30*86400000))}
export function publicGolfMail(c,env=process.env,fetcher=fetch){
 return async m=>{
  require(email(m.to)&&typeof m.idempotencyKey==='string'&&typeof m.text==='string'&&typeof m.subject==='string','invalid message');
  const res=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.EA_NATIVE_GOLF_RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':m.idempotencyKey},body:JSON.stringify({from:env.EA_NATIVE_GOLF_FROM,to:[m.to],subject:m.subject,text:m.text})});
  if(!res.ok)throw Error('mail provider unavailable');const data=await res.json();require(typeof data.id==='string'&&data.id,'provider acceptance missing');return {id:data.id};
 };
}
/** Public transport supplies Vercel's platform-originated client IP. No raw IP is stored. */
export async function publicGolfAction({c,store,secret,clock,input,ip,checkout}){
 await verifiedGolfState(store,c);
 const common={store,scope:c.scope,secret,clock};
 switch(input?.action){
  case 'register':
   require(isIP(ip)>0&&input.termsRevision===c.termsRevision,'invalid admission or changed terms');
   return registerGolfOrder({...common,input,admit:async({buyerEmail})=>({ipKey:hmac(secret,'ip:'+ip),emailKey:hmac(secret,'email:'+buyerEmail)})});
  case 'status':return golfOrderStatus({...common,token:input.token});
  case 'checkout':return golfOrderCheckout({...common,token:input.token,checkout});
  case 'cancel':return cancelGolfOrder({...common,token:input.token,refundUntil:c.refundUntil});
  default:throw Error('unsupported registration action');
 }
}
export function golfStripe(c,Stripe,env=process.env){return createLiveEventStripeClient(Stripe,env.EA_NATIVE_GOLF_STRIPE_SECRET,env.EA_NATIVE_GOLF_RELEASE_APPROVED)}
export function golfCheckout(c,store,stripe,clock,secret){return async orderId=>startEventCheckout({stripe,store,scope:c.scope,orderId,now:clock(),clock,successUrl:golfPublicLink(c,secret,orderId),cancelUrl:golfPublicLink(c,secret,orderId)})}
