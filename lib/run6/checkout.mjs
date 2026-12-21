import assert from 'node:assert/strict';
import {manufacture,recoverPackage} from './delivery.mjs';
import Stripe from 'stripe';
import {hash,orgFor} from './scope.mjs';
export function sandbox(){
 const secret=process.env.EA_RUN6_STRIPE_TEST_KEY;
 assert.match(secret??'',/^(sk|rk)_test_[A-Za-z0-9]+$/);
 return new Stripe(secret,{maxNetworkRetries:1,timeout:10000});
}
export function paymentActor(tenant,subject){
 assert(['alpha','beta'].includes(tenant));assert.match(subject,/^[a-f0-9]{64}$/);
 return {organizationId:orgFor(tenant),clientId:'portal_ea-factory-preview-'+tenant,
  subject,email:'sandbox-'+tenant+'@example.invalid'};
}
const where='org=$1 and subject=$2 and request_id=$3 and deployment=$4';
export async function checkout(query,actor,scope,body,stripe){
 const {tenant,release,marker}=scope;
 if(scope.standingPolicy){
  // A standing grant can never select a different account through request data.
  // sandbox() separately rejects non-test keys before any provider call.
  const account=await stripe.accounts.retrieve(null);
  assert.equal(account.id,scope.standingPolicy.testAccountId);
 }
 const {action,requestId,offering,amount}=body;
 assert.equal(scope.checkout,'approved-test-only');
 assert.equal(scope.orderHash,hash([requestId,offering,amount]));
 assert(Number.isSafeInteger(amount)&&amount>=50&&amount<=500);
 assert.match(requestId,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
 assert.match(offering,/^[a-z0-9-]{1,64}$/);
 const who=paymentActor(tenant,hash(actor.subject));
 assert.equal(who.organizationId,actor.organizationId);
 const args=[who.organizationId,who.subject,requestId,release.deployment];
 const sql=(text,extra=[])=>query(who,text,[...args,...extra]);
 const read=async()=> (await sql('select * from ea_run6.checkout where '+where)).rows[0];
 if(action==='checkout'&&!(await read())){
  const draft=await manufacture(who,body,scope);
  await sql('insert into ea_run6.checkout(org,subject,request_id,deployment,offering,amount,inputs_hash,sealed,artifact_hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing',[offering,amount,scope.inputsHash,draft.sealed,draft.sha256]);
 }
 const row=await read();
 if(!row)return Response.json({error:'Order unavailable'},{status:404});
 if(row.inputs_hash!==scope.inputsHash||row.amount!==amount||row.offering!==offering)return Response.json({error:'Order conflict'},{status:409});
 if(action==='delivery'){
  if(row.state!=='paid')return Response.json({error:'Access denied'},{status:403});
  return Response.json(recoverPackage(who,row),{headers:{'Cache-Control':'private, no-store'}});
 }
 if(action==='access'||action==='status'){
  const entitled=row.state==='paid';
  return Response.json({requestId,offering,state:row.state,entitled,eventId:row.event_id,refundId:row.refund_id},
   {status:action==='access'&&!entitled?403:200});
 }
 const key=hash(args);
 if(action==='refund'){
  assert.equal(scope.refund,true);
  if(row.state==='refunded')return Response.json({id:row.refund_id,state:row.state});
  assert(row.intent&&row.state==='paid');
  const refund=await stripe.refunds.create({payment_intent:row.intent,amount},{idempotencyKey:'refund-'+key});
  assert.equal(refund.payment_intent,row.intent);assert.equal(refund.amount,amount);
  assert.equal(refund.currency,'usd');assert.equal(refund.status,'succeeded');
  await sql("update ea_run6.checkout set state='refunded',refund_id=$5 where "+where+" and state='paid'",[refund.id]);
  const saved=await read();assert.equal(saved.refund_id,refund.id);
  return Response.json({id:refund.id,state:saved.state});
 }
 assert.equal(action,'checkout');
 if(row.state!=='pending')return Response.json({requestId,state:row.state});
 const metadata={tenant,subject:who.subject,requestId,deployment:release.deployment,marker};
 const returnPath=scope.identityMode==='run6-payment-mfa-v1'
  ? '/ea-storefront/product/'+offering+'/sandbox'
  : '/portal/ea-factory-preview-'+tenant+'/billing';
 const session=row.session_id?await stripe.checkout.sessions.retrieve(row.session_id):
  await stripe.checkout.sessions.create({mode:'payment',payment_method_types:['card'],metadata,
   payment_intent_data:{metadata},client_reference_id:requestId,
   line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:amount,product_data:{name:'EA Sandbox '+offering}}}],
   success_url:release.origin+returnPath,
   cancel_url:release.origin+returnPath},{idempotencyKey:'checkout-'+key});
 assert.equal(session.livemode,false);assert.match(session.id,/^cs_test_/);
 assert.equal(session.amount_total,amount);assert.equal(session.currency,'usd');
 assert.equal(session.metadata?.subject,who.subject);assert.equal(session.metadata?.requestId,requestId);
 const redirect=new URL(session.url);assert.equal(redirect.origin,'https://checkout.stripe.com');assert(!redirect.username&&!redirect.password);
 await sql('update ea_run6.checkout set session_id=$5 where '+where+' and session_id is null',[session.id]);
 assert.equal((await read()).session_id,session.id);
 return Response.json({id:session.id,url:session.url,requestId,livemode:false},{headers:{'Cache-Control':'no-store'}});
}
export async function webhook(query,stripe,release,raw,signature){
 const secret=process.env.EA_RUN6_STRIPE_WEBHOOK_SECRET;
 assert.match(secret??'',/^whsec_.+/);
 const event=stripe.webhooks.constructEvent(raw,signature,secret);
 assert.equal(event.livemode,false);
 if(event.type!=='checkout.session.completed')return Response.json({ignored:true});
 const s=event.data.object,m=s.metadata;
 assert.equal(s.livemode,false);assert.match(s.id,/^cs_test_/);assert.equal(s.mode,'payment');
 // Stripe delivers account-wide checkout events. Acknowledge unrelated, signed test events
 // without accessing the order store. Partial Run 6 metadata must still fail closed.
 assert(m && typeof m==='object' && !Array.isArray(m));
 if(!['tenant','subject','requestId','deployment','marker'].some(k=>Object.hasOwn(m,k)))
  return Response.json({ignored:true,reason:'unrelated-checkout'});
 assert.equal(m.deployment,release.deployment);assert.equal(s.client_reference_id,m.requestId);
 assert.equal(s.payment_status,'paid');assert.equal(s.currency,'usd');assert.match(s.payment_intent,/^pi_/);
 const actor=paymentActor(m.tenant,m.subject);
 const args=[actor.organizationId,actor.subject,m.requestId,release.deployment,s.id,s.amount_total];
 const match=where+' and session_id=$5 and amount=$6';
 const saved=await query(actor,"update ea_run6.checkout set state='paid',intent=$7,event_id=$8 where "+match+" and state='pending' returning request_id",[...args,s.payment_intent,event.id]);
 if(!saved.rows.length){
  const prior=await query(actor,'select intent,event_id from ea_run6.checkout where '+match,args);
  assert.equal(prior.rows[0]?.intent,s.payment_intent);assert.equal(prior.rows[0]?.event_id,event.id);
 }
 return Response.json({received:true,replay:!saved.rows.length});
}
