import {createHash} from 'node:crypto';
import {applyEventCommand} from './native-lifecycle.mjs';
const required=(ok,message)=>{if(!ok)throw Error(message)};
const clients=new WeakMap();
export function createTestStripeClient(Stripe,secretKey){
 required(typeof Stripe==='function'&&typeof secretKey==='string'&&/^sk_test_[A-Za-z0-9_]+$/.test(secretKey),'test secret key required before provider initialization');
 const client=new Stripe(secretKey,{timeout:10000,maxNetworkRetries:0});clients.set(client,'test');return client;
}
const assertTestClient=stripe=>required(clients.get(stripe)==='test','test Stripe client required');
export function createLiveEventStripeClient(Stripe,secretKey,approval){
 required(approval==='APPROVED_NATIVE_GOLF_LIVE'&&typeof Stripe==='function'&&typeof secretKey==='string'&&/^sk_live_[A-Za-z0-9_]+$/.test(secretKey),'explicit live release and dedicated live key required');
 const client=new Stripe(secretKey,{timeout:10000,maxNetworkRetries:0});clients.set(client,'live');return client;
}
export function eventStripeMode(stripe){const mode=clients.get(stripe);required(mode==='test'||mode==='live','registered event Stripe client required');return mode;}
const stableKey=(parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const metadata=(c,o)=>({eaFlow:'native-events-v1',tenantId:c.tenantId,eventId:c.eventId,orderId:o.id,merchantAccount:c.merchantAccount});
function matchMeta(actual,expected){return Object.entries(expected).every(([k,v])=>actual?.[k]===v)}
function requireEventScope(state,scope){
 required(state?.config?.tenantId===scope.tenantId&&state.config.eventId===scope.eventId,'event scope mismatch');
 required(/^acct_[A-Za-z0-9]+$/.test(state.config.merchantAccount),'connected account required');
 return state.config;
}
/** Isolated test-mode provider bridge. No public route and no live mode.
 * Caller must authorize scope/order. Test client/credentials are injected by trusted server.
 */
export async function startTestCheckout(args){assertTestClient(args.stripe);return startEventCheckout(args);}
export async function startEventCheckout({stripe,store,scope,orderId,now,successUrl,cancelUrl,clock=()=>now}){
 const live=eventStripeMode(stripe)==='live';
 const state=await store.read(scope),c=requireEventScope(state,scope),o=state.orders.find(x=>x.id===orderId);
 required(o?.status==='held'&&o.holdUntil>now,'active reservation required');
 const expires=Math.floor(o.holdUntil/1000);
 required(expires>=Math.ceil(now/1000)+1800&&expires<=Math.floor(now/1000)+86400,'checkout hold must be 30 minutes to 24 hours');
 for(const url of [successUrl,cancelUrl]){const parsed=new URL(url);required(parsed.protocol==='https:'&&!parsed.username&&!parsed.password,'trusted HTTPS redirect required')}
 const m=metadata(c,o);
 const session=await stripe.checkout.sessions.create({mode:'payment',payment_method_types:['card'],
   customer_email:o.buyerEmail,line_items:[{quantity:o.attendees.length,price_data:{currency:c.currency,unit_amount:c.unitAmount,product_data:{name:'Event registration'}}}],
   metadata:m,payment_intent_data:{metadata:m,receipt_email:o.buyerEmail},expires_at:expires,success_url:successUrl,cancel_url:cancelUrl},
   {stripeAccount:c.merchantAccount,idempotencyKey:'ea-event-checkout-'+stableKey([scope,orderId])});
 required(session?.livemode===live&&typeof session.url==='string'&&session.url.startsWith('https://'),'matching-mode checkout response required');
 const linked=await applyEventCommand(store,scope,{...scope,type:'checkout_linked',commandId:'checkout-'+stableKey([scope,session.id]),orderId:o.id,sessionId:session.id},clock);
 required(linked.orders.find(x=>x.id===o.id)?.status==='held','reservation no longer active');
 return {sessionId:session.id,url:session.url};
}
/** Verify signature, connected account and provider readback. Do not trust a browser return or webhook metadata alone. */
export async function handleTestEventWebhook(args){assertTestClient(args.stripe);return handleEventWebhook(args);}
export async function handleEventWebhook({stripe,store,scope,rawBody,signature,signingSecret,clock}){
 const live=eventStripeMode(stripe)==='live';
 required(typeof signingSecret==='string'&&signingSecret.startsWith('whsec_')&&typeof signature==='string','webhook credentials required');
 const ev=stripe.webhooks.constructEvent(rawBody,signature,signingSecret);
 const state=await store.read(scope),c=requireEventScope(state,scope);
 required(typeof ev?.id==='string'&&ev.livemode===live&&ev.account===c.merchantAccount,'test/live merchant mismatch');
 if(ev.type!=='payment_intent.succeeded'&&ev.type!=='refund.updated'&&ev.type!=='refund.created')return {ignored:true};
 const objectId=ev.data?.object?.id;
 required(typeof objectId==='string','provider object required');
 const opts={stripeAccount:c.merchantAccount};
 let proof,order,kind;
 if(ev.type==='payment_intent.succeeded'){
   required(/^pi_[A-Za-z0-9_]+$/.test(objectId),'invalid payment reference');
   const p=await stripe.paymentIntents.retrieve(objectId,{},opts);
   order=state.orders.find(x=>x.id===p.metadata?.orderId);
   required(order&&p.id===objectId&&p.livemode===live&&p.status==='succeeded'&&matchMeta(p.metadata,metadata(c,order))&&p.amount_received===order.amount&&p.currency===order.currency,'verified payment mismatch');
   kind='payment_verified';proof={reference:p.id,paid:true,tenantId:c.tenantId,eventId:c.eventId,orderId:order.id,merchantAccount:c.merchantAccount,amount:p.amount_received,currency:p.currency};
 }else{
   required(/^re_[A-Za-z0-9_]+$/.test(objectId),'invalid refund reference');
   const r=await stripe.refunds.retrieve(objectId,{},opts);
   if(r.status!=='succeeded')return {ignored:true};
   const pi=typeof r.payment_intent==='string'?r.payment_intent:r.payment_intent?.id;
   order=state.orders.find(x=>x.paymentReference===pi);
   required(order&&r.id===objectId&&r.amount===order.amount&&r.currency===order.currency,'verified refund mismatch');
   const p=await stripe.paymentIntents.retrieve(pi,{},opts);
   required(p.id===pi&&p.livemode===live&&matchMeta(p.metadata,metadata(c,order)),'refund payment ownership mismatch');
   kind='refund_verified';proof={reference:r.id,refunded:true,paymentReference:pi,tenantId:c.tenantId,eventId:c.eventId,orderId:order.id,merchantAccount:c.merchantAccount,amount:r.amount,currency:r.currency};
 }
 const next=await applyEventCommand(store,scope,{...scope,type:kind,commandId:'provider-'+stableKey([ev.id,kind,objectId]),orderId:order.id,proof},clock);
 return {ignored:false,orderId:order.id,version:next.version};
}
