// Real sandbox-only purchase through the existing immutable Amplifi Preview.
// No live Stripe keys, real customers, production writes, or secret output.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import Stripe from 'stripe';
import {chromium} from 'playwright';
const origin='https://ea-payments-3xh6fnffs-the-architects-projects-cc813778.vercel.app';
const sha='ceca8c085d4e2fe799fd46d23fea5a5652422f8d',branch='ea/amplifi-certification-20261208',base='appS4r4NJnH5rntzg';
const env=process.env,run=env.GITHUB_RUN_ID;
assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&env.GITHUB_REF==='refs/heads/ea/run2-sandbox-commerce-20261214'&&/^\d+$/.test(run)&&env.EA_CERTIFICATION_RUN_ENABLED==='true');
const tag='run2-'+run,email='ea-amplifi-cert-'+tag+'@example.com',modules=['dashboard','amplifi','billing','settings'],plan='amplifi_social';
const report={scope:'real-stripe-sandbox-commerce',commit:sha,branch,origin,run,trace:randomUUID(),productionAuthorized:false,checks:{},status:'BLOCKED'};
mkdirSync('artifacts/run2-commerce',{recursive:true});const save=()=>writeFileSync('artifacts/run2-commerce/result.json',JSON.stringify(report,null,2));
const mark=(name,value)=>{report.checks[name]=value;save();console.log(name+': '+JSON.stringify(value))};save();
const headers={'x-vercel-protection-bypass':env.VERCEL_AUTOMATION_BYPASS_SECRET,Accept:'application/json'};
assert(headers['x-vercel-protection-bypass']&&env.AIRTABLE_API_KEY);
const app=async(path,body,sig)=>{const u=new URL(path,origin);assert.equal(u.origin,origin);return fetch(u,{method:body===undefined?'GET':'POST',headers:{...headers,...(body!==undefined?{'Content-Type':'application/json'}:{}),...(sig?{'Stripe-Signature':sig}:{})},...(body!==undefined?{body:typeof body==='string'?body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)})};
const at=async(table,formula,fields)=>{const u=new URL('https://api.airtable.com/v0/'+base+'/'+encodeURIComponent(table));u.searchParams.set('filterByFormula',formula);u.searchParams.set('maxRecords','100');for(const f of fields)u.searchParams.append('fields[]',f);const r=await fetch(u,{headers:{Authorization:'Bearer '+env.AIRTABLE_API_KEY},redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);const j=await r.json();assert(!j.offset);return j.records};
const readback=async()=>{
 const clients=await at('Client Records',"{Email}='"+email+"'",['Email','Stripe Transaction ID','Portal Access Status','Portal Slug','Commerce Offer Id']);
 if(clients.length!==1)return {clients:clients.length};
 const c=clients[0];assert.equal(c.fields.Email,email);
 const orgs=await at('Organizations',"{Client Record Id}='"+c.id+"'",['Client Record Id','Portal Slug','Stripe Customer Id','Stripe Subscription Id','Subscription Plan Id','Subscription Status','Status']);
 if(orgs.length!==1)return {clients:1,orgs:orgs.length};
 const o=orgs[0];assert.equal(o.fields['Client Record Id'],c.id);assert.equal(o.fields['Portal Slug'],c.fields['Portal Slug']);
 const [members,ents]=await Promise.all([
 at('Memberships',"AND({Organization Id}='"+o.id+"',{User Email}='"+email+"')",['Organization Id','User Email','Role','Status']),
 at('Entitlements',"{Organization Id}='"+o.id+"'",['Organization Id','Module Id','Status','Source'])
 ]);
 const sub=o.fields['Stripe Subscription Id'];assert(typeof sub==='string'&&sub.startsWith('sub_'));assert.equal(c.fields['Stripe Transaction ID'],sub);
 return {clients:1,orgs:1,clientId:c.id,orgId:o.id,slug:c.fields['Portal Slug'],sub,customer:o.fields['Stripe Customer Id'],status:o.fields['Subscription Status'],plan:o.fields['Subscription Plan Id'],clientActive:c.fields['Portal Access Status']==='Active',offer:c.fields['Commerce Offer Id'],membership:members.length===1&&members[0].fields.Role==='owner'&&members[0].fields.Status==='active',entitlements:ents.map(x=>({id:x.id,module:x.fields['Module Id'],status:x.fields.Status,source:x.fields.Source}))};
};
const validActive=r=>r.clients===1&&r.orgs===1&&r.plan===plan&&r.offer===plan&&r.clientActive&&r.membership&&r.status==='active'&&modules.every(m=>r.entitlements.filter(e=>e.module===m&&e.source==='subscription'&&e.status==='active').length===1);
const publicReceipt=r=>({clients:r.clients,orgs:r.orgs,clientId:r.clientId,orgId:r.orgId,status:r.status,plan:r.plan,clientActive:r.clientActive,membership:r.membership,entitlements:r.entitlements});
let stripe,browser,sessionId,session,paid=false,phase='preflight',subId;
const secret=env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET?.trim();
try{
 const build=await app('/api/ops/build-info');assert.equal(build.status,200);const info=await build.json();assert.equal(info.commitSha,sha);assert.equal(info.branch,branch);assert.equal(info.environment,'preview');mark('exactPreview',true);
 const diag=await app('/api/checkout/subscription?diagnostic=stripe-test');assert.equal(diag.status,200);const d=await diag.json();assert(d.testKey&&d.testApi&&d.webhookConfigured&&d.isolatedStore&&d.storeAccess);assert(d.storage.tables.length===5&&d.storage.tables.every(t=>t.status===200));mark('isolatedProviderAndStorage',true);
 const before=await readback();assert.equal(before.clients,0);mark('unusedSyntheticIdentity',true);
 // Use an existing CI test key only. Never instantiate Stripe using a live key.
 const key=[env.STRIPE_TEST_SECRET_KEY,env.STRIPE_SECRET_KEY].find(k=>/^(sk|rk)_test_/.test(k??''));
 if(key){stripe=new Stripe(key);assert.equal((await stripe.balance.retrieve()).livemode,false);mark('independentTestProviderAccess',true)}
 else mark('independentTestProviderAccess',false);
 phase='create-checkout';
 const bad=await app('/api/webhooks/stripe',{type:'checkout.session.completed'},'invalid');assert.equal(bad.status,400);mark('invalidSignatureDenied',true);
 const response=await app('/api/checkout/subscription',{name:'EA Synthetic '+tag,organization:'EA Synthetic '+tag,email,planId:plan,referralSource:tag});
 assert.equal(response.status,200);const data=await response.json(),checkout=new URL(data.url);assert.equal(checkout.protocol,'https:');assert.equal(checkout.hostname,'checkout.stripe.com');sessionId=checkout.pathname.match(/(?:^|\/)(cs_test_[A-Za-z0-9]+)(?:\/|$)/)?.[1];assert(sessionId,'Not a Stripe test session');mark('realTestCheckoutCreated',true);
 if(stripe){session=await stripe.checkout.sessions.retrieve(sessionId);assert.equal(session.livemode,false);assert.equal(session.metadata.clientEmail,email);assert.equal(session.metadata.planId,plan);assert.equal(session.amount_total,2900);assert.equal(session.currency,'usd');mark('exactTestAmountAndIdentity',true)}
 // A real test card can only be submitted on the validated test-mode checkout.
 phase='sandbox-card-checkout';
 browser=await chromium.launch({channel:'chrome',headless:true});const ctx=await browser.newContext({locale:'en-US'});const page=await ctx.newPage();
 await page.goto(checkout.href,{waitUntil:'domcontentloaded',timeout:45000});
 assert.equal(new URL(page.url()).hostname,'checkout.stripe.com');
 const label=page.getByText(/test mode|sandbox/i).first();await label.waitFor({state:'visible',timeout:20000});mark('visibleTestMode',true);
 const fill=async(name,selectors,labels,value,required=true)=>{
  const end=Date.now()+(required?22000:1500);
  do{
   for(const frame of page.frames()){
    const targets=[...selectors.map(sel=>frame.locator(sel)),...labels.map(label=>frame.getByLabel(label))];
    for(const target of targets){const input=target.first();if(await input.isVisible().catch(()=>false)&&await input.isEditable().catch(()=>false)){await input.fill(value);return true}}
   }
   await delay(250);
  }while(Date.now()<end);
  if(required){
   const inputs=[];
   for(const frame of page.frames()){
    try{inputs.push(...await frame.locator('input,select').evaluateAll(els=>els.filter(e=>e.getBoundingClientRect().width>0).map(e=>({tag:e.tagName,name:e.getAttribute('name'),id:e.getAttribute('id'),type:e.getAttribute('type'),autocomplete:e.getAttribute('autocomplete'),placeholder:e.getAttribute('placeholder'),'aria-label':e.getAttribute('aria-label')}))))}catch{}
   }
   // Metadata only, never form values, URLs, cookies, or a screenshot.
   mark('missingCheckoutField',{name,inputs:inputs.slice(0,30)});
   throw Error('Required checkout input missing');
  }return false;
 };
 for(const target of [page.getByRole('button',{name:/^card$/i}).first(),page.getByRole('tab',{name:/^card$/i}).first(),page.getByRole('radio',{name:/^card$/i}).first(),page.getByText('Card',{exact:true}).first()]){
  if(await target.isVisible().catch(()=>false)){await target.click({timeout:3000}).catch(()=>{});break}
 }
 await fill('card-number',['input[name=cardNumber]','input[id=cardNumber]','input[autocomplete=cc-number]','input[data-elements-stable-field-name=cardNumber]','input[name=number]','input[placeholder*="1234"]'],[/card number/i],'4242424242424242');
 await fill('expiry',['input[name=cardExpiry]','input[id=cardExpiry]','input[autocomplete=cc-exp]','input[data-elements-stable-field-name=cardExpiry]','input[name=expiry]','input[placeholder*="MM"]'],[/expiration|expiry|expiration date/i],'1230');
 await fill('security-code',['input[name=cardCvc]','input[id=cardCvc]','input[autocomplete=cc-csc]','input[data-elements-stable-field-name=cardCvc]','input[name=cvc]'],[/security code|cvc|cvv/i],'123');
 await fill('billing-name',['input[name=billingName]','input[id=billingName]','input[autocomplete=cc-name]'],[/cardholder name|name on card/i],'EA Synthetic Test',false);
 const country=page.locator('select[name=billingCountry],select[id=billingCountry]').first();if(await country.isVisible().catch(()=>false))await country.selectOption('US');
 await fill('postal-code',['input[name=billingPostalCode]','input[id=billingPostalCode]','input[autocomplete=postal-code]'],[/postal code|zip code/i],'28202',false);
 await fill('email',['input[name=email]','input[type=email]'],[/email/i],email,false);
 const submit=page.getByRole('button',{name:/^(subscribe|pay|start subscription)(?:\s.*)?$/i}).last();await submit.waitFor({state:'visible',timeout:12000});
 assert.equal(new URL(page.url()).hostname,'checkout.stripe.com');await submit.click();mark('testCardSubmitted',true);
 // Confirm provider state (if available) and actual durable fulfillment independently.
 phase='provider-and-fulfillment';
 let active=null,event=null;
 for(let n=0;n<24;n++){
  if(stripe){
   session=await stripe.checkout.sessions.retrieve(sessionId);
   assert.equal(session.livemode,false);
   if(session.status==='complete'&&session.payment_status==='paid'){
    paid=true;subId=session.subscription;assert(typeof subId==='string'&&subId.startsWith('sub_'));
    if(secret?.startsWith('whsec_')&&!event){const events=await stripe.events.list({type:'checkout.session.completed',limit:20});event=events.data.find(e=>e.livemode===false&&e.data.object.id===sessionId);}
   }
  }
  const r=await readback();
  if(validActive(r)){active=r;subId=r.sub;break}
  if(event&&n===3){
   // Use an actual provider event and the existing sandbox signing secret,
   // not a fabricated successful payment.
   const payload=JSON.stringify(event),signature=stripe.webhooks.generateTestHeaderString({payload,secret});
   const sent=await app('/api/webhooks/stripe',payload,signature);mark('actualProviderEventDeliveryStatus',sent.status);
  }
  await delay(2500);
 }
 if(paid)mark('providerPaid',true);
 assert(active,'No verified durable fulfillment');mark('durableFulfillment',publicReceipt(active));
 const stable=await readback();assert.deepEqual(publicReceipt(stable),publicReceipt(active));mark('durableSecondRead',true);
 phase='replay-and-revoke';
 if(stripe&&event&&secret?.startsWith('whsec_')){
  const body=JSON.stringify(event),signature=stripe.webhooks.generateTestHeaderString({payload:body,secret});
  const replay=await app('/api/webhooks/stripe',body,signature);assert.equal(replay.status,200);
  assert.deepEqual(publicReceipt(await readback()),publicReceipt(active));mark('signedReplayIdempotent',true);
 }else mark('signedReplayIdempotent',false);
 if(stripe&&subId){
  const sub=await stripe.subscriptions.retrieve(subId);assert.equal(sub.livemode,false);assert.equal(sub.metadata.clientEmail,email);assert.equal(sub.metadata.eaCertification,'amplifi-20261208');
  const canceled=await stripe.subscriptions.cancel(subId);assert.equal(canceled.status,'canceled');mark('sandboxSubscriptionCanceled',true);
  if(secret?.startsWith('whsec_')){
   const events=await stripe.events.list({type:'customer.subscription.deleted',limit:20});
   const deleted=events.data.find(e=>e.livemode===false&&e.data.object.id===subId);
   if(deleted){const payload=JSON.stringify(deleted),signature=stripe.webhooks.generateTestHeaderString({payload,secret});const sent=await app('/api/webhooks/stripe',payload,signature);mark('cancellationWebhookStatus',sent.status);}
  }
  let revoked=false;for(let n=0;n<16;n++){const r=await readback();if(r.status==='canceled'&&modules.every(m=>r.entitlements.some(e=>e.module===m&&e.source==='subscription'&&e.status==='suspended'))){revoked=true;break}await delay(2000)}mark('durableEntitlementRevocation',revoked);
 }else mark('sandboxSubscriptionCanceled',false);
 report.status=report.checks.providerPaid===true&&report.checks.signedReplayIdempotent===true&&report.checks.durableEntitlementRevocation===true?'PASS':'PARTIAL';
}catch(e){report.phase=phase;report.reason=e instanceof Error&&e.code==='ERR_ASSERTION'?'Acceptance assertion failed':e instanceof Error&&e.message==='Required checkout input missing'?'Required checkout input missing':'Provider or browser operation unavailable';console.log('Run 2 stopped safely at '+phase+': '+report.reason)}
finally{
 // Cancel only the exact synthetic test subscription if a cleanup key exists.
 if(stripe&&sessionId){try{const s=await stripe.checkout.sessions.retrieve(sessionId);assert.equal(s.livemode,false);assert.equal(s.metadata.clientEmail,email);if(s.status==='open'){await stripe.checkout.sessions.expire(sessionId);mark('uncompletedCheckoutExpired',true)}else if(typeof s.subscription==='string'){const sub=await stripe.subscriptions.retrieve(s.subscription);assert.equal(sub.livemode,false);assert.equal(sub.metadata.clientEmail,email);if(sub.status!=='canceled')await stripe.subscriptions.cancel(sub.id);mark('testSubscriptionCleanup',true)}}catch{mark('testSubscriptionCleanup',false)}}
 await browser?.close().catch(()=>{});save();
 console.log(JSON.stringify({status:report.status,phase:report.phase??phase,checks:Object.keys(report.checks),productionAuthorized:false}));
}
if(report.status!=='PASS')process.exitCode=2;
