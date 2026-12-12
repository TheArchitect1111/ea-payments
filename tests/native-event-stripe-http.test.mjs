import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {initialEvent,applyEventCommand} from '../lib/events/native-lifecycle.mjs';
import {createTestStripeClient,handleTestEventWebhook,startTestCheckout} from '../lib/events/native-stripe-test.mjs';
const require=createRequire(import.meta.url);
const Stripe=require(process.env.EA_FIXTURE_STRIPE_PATH);
test('actual Stripe SDK verifies signatures and connected-account requests over HTTP (provider emulator)',async()=>{
 const scope={tenantId:'stripe-http',eventId:'golf'},merchantAccount='acct_fixture',base=Date.now(),signingSecret='whsec_isolated_fixture';
 let state=initialEvent({...scope,merchantAccount,capacity:2,maxPerOrder:2,unitAmount:8500,currency:'usd',holdMs:3600000,closesAt:base+7200000,startsAt:base+10800000,reminders:[]});
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 await applyEventCommand(store,scope,{...scope,type:'register',commandId:'reg',orderId:'o1',buyerEmail:'fixture@example.test',attendees:[{name:'A'},{name:'B'}]},()=>base);
 let hits=0,metadata;
 const server=createServer(async(req,res)=>{try{
  assert.equal(req.headers['stripe-account'],merchantAccount);assert.match(req.headers.authorization,/sk_test_fixture/);hits++;
  let result;
  if(req.method==='POST'&&req.url==='/v1/checkout/sessions'){
   let body='';for await(const chunk of req)body+=chunk;
   const p=new URLSearchParams(body);assert.equal(p.get('line_items[0][quantity]'),'2');assert.equal(p.get('line_items[0][price_data][unit_amount]'),'8500');assert(req.headers['idempotency-key']);
   metadata=Object.fromEntries(['eaFlow','tenantId','eventId','orderId','merchantAccount'].map(k=>[k,p.get('payment_intent_data[metadata]['+k+']')]));
   result={id:'cs_test_fixture',object:'checkout.session',livemode:false,url:'https://checkout.stripe.com/test'};
  }else if(req.url?.startsWith('/v1/payment_intents/pi_fixture')){
   result={id:'pi_fixture',object:'payment_intent',livemode:false,status:'succeeded',amount_received:17000,currency:'usd',metadata};
  }else throw Error('unexpected provider call');
  res.writeHead(200,{'Content-Type':'application/json','Request-Id':'req_fixture'});res.end(JSON.stringify(result));
 }catch(e){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{type:'invalid_request_error',message:String(e)}}))}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const port=server.address().port;
  const stripe=createTestStripeClient(function(key){return new Stripe(key,{host:'127.0.0.1',port,protocol:'http',maxNetworkRetries:0})},'sk_test_fixture');
  await startTestCheckout({stripe,store,scope,orderId:'o1',now:base,clock:Date.now,successUrl:'https://fixture.invalid/ok',cancelUrl:'https://fixture.invalid/cancel'});
  const rawBody=JSON.stringify({id:'evt_fixture',object:'event',account:merchantAccount,livemode:false,type:'payment_intent.succeeded',data:{object:{id:'pi_fixture'}}});
  const signature=stripe.webhooks.generateTestHeaderString({payload:rawBody,secret:signingSecret});
  const args={stripe,store,scope,rawBody,signature,signingSecret,clock:Date.now};
  const before=hits;
  await assert.rejects(handleTestEventWebhook({...args,rawBody:rawBody+' '}));assert.equal(hits,before);
  const stale=stripe.webhooks.generateTestHeaderString({payload:rawBody,secret:signingSecret,timestamp:Math.floor(Date.now()/1000)-600});
  await assert.rejects(handleTestEventWebhook({...args,signature:stale}));assert.equal(hits,before);
  await handleTestEventWebhook(args);const version=state.version;await handleTestEventWebhook(args);assert.equal(state.version,version);
  assert.equal(state.orders[0].status,'paid');assert.equal(state.outbox.filter(x=>x.type==='payment_confirmed').length,1);
  console.log('PASS: Stripe SDK signature, tamper/age rejection, connected-account HTTP request and payment replay');
 }finally{await new Promise(r=>server.close(r))}
});
