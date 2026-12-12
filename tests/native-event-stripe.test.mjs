import test from 'node:test';
import assert from 'node:assert/strict';
import {initialEvent,applyEventCommand} from '../lib/events/native-lifecycle.mjs';
import {startTestCheckout,handleTestEventWebhook,createTestStripeClient} from '../lib/events/native-stripe-test.mjs';
test('connected-account test checkout, signed provider readback and replay',async()=>{
 const scope={tenantId:'t1',eventId:'e1'},merchantAccount='acct_test123',now=100000;
 let state=initialEvent({...scope,merchantAccount,capacity:2,maxPerOrder:2,unitAmount:8500,currency:'usd',holdMs:3600000,closesAt:9000000,startsAt:10000000,reminders:[]});
 const store={read:async()=>structuredClone(state),compareAndSwap:async(s,v,n)=>{if(v!==state.version)return false;state=n;return true}};
 await applyEventCommand(store,scope,{...scope,type:'register',commandId:'r1',orderId:'o1',buyerEmail:'fiction@example.test',attendees:[{name:'A'},{name:'B'}]},()=>now);
 let params,options;let event={id:'evt_fixture',livemode:false,account:merchantAccount,type:'payment_intent.succeeded',data:{object:{id:'pi_fixture'}}};
 let intent={id:'pi_fixture',livemode:false,status:'succeeded',amount_received:17000,currency:'usd'};
 const fake={checkout:{sessions:{create:async(p,o)=>{params=p;options=o;intent.metadata=p.payment_intent_data.metadata;return {id:'cs_test_fixture',url:'https://checkout.stripe.com/test',livemode:false}}}},
 webhooks:{constructEvent:(b,s)=>{if(s!=='fixture')throw Error('bad signature');return event}},paymentIntents:{retrieve:async(id,p,o)=>{assert.equal(o.stripeAccount,merchantAccount);return intent}},refunds:{retrieve:async()=>({id:'re_fixture',status:'succeeded',payment_intent:'pi_fixture',amount:17000,currency:'usd'})}};
 assert.throws(()=>createTestStripeClient(function(){throw Error('must not initialize')},'sk_live_fixture'),/test secret/);
 const stripe=createTestStripeClient(function(){return fake},'sk_test_fixture');
 const args={stripe,store,scope,orderId:'o1',now,successUrl:'https://preview.example.test/ok',cancelUrl:'https://preview.example.test/cancel'};
 await assert.rejects(startTestCheckout({...args,stripe:{...fake}}),/test Stripe client/);
 await startTestCheckout(args);assert.equal(params.line_items[0].quantity,2);assert.equal(params.line_items[0].price_data.unit_amount,8500);assert.equal(options.stripeAccount,merchantAccount);
 const hook={stripe,store,scope,rawBody:'fixture',signature:'fixture',signingSecret:'whsec_fixture',clock:()=>now+1};
 await assert.rejects(handleTestEventWebhook({...hook,signature:'bad'}),/signature/);
 intent.amount_received=8500;await assert.rejects(handleTestEventWebhook(hook),/mismatch/);intent.amount_received=17000;
 event.account='acct_wrong';await assert.rejects(handleTestEventWebhook(hook),/merchant/);event.account=merchantAccount;
 event.livemode=true;await assert.rejects(handleTestEventWebhook(hook),/merchant/);event.livemode=false;
 await handleTestEventWebhook(hook);const v=state.version;await handleTestEventWebhook(hook);assert.equal(state.version,v);assert.equal(state.orders[0].status,'paid');
 await applyEventCommand(store,scope,{...scope,type:'cancel',commandId:'cancel',orderId:'o1',refundAuthorized:true},()=>now+2);
 event={...event,id:'evt_refund',type:'refund.updated',data:{object:{id:'re_fixture'}}};
 await handleTestEventWebhook({...hook,clock:()=>now+3});assert.equal(state.orders[0].status,'refunded');
});
