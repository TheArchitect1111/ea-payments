import './test-storefront-checkout-client.mjs';
import assert from 'node:assert/strict';
import {productAvailable} from '../../lib/ea-agent-qr-launch-scope.ts';
// Reuse the existing public static QR product in the combined protected Preview.
const combined={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/dual-launch-integration-20261215'};
assert.equal(productAvailable('static-qr','preview.invalid',combined),true);
assert.equal(productAvailable('agent-manager','preview.invalid',combined),false);
assert.equal(productAvailable('static-qr','preview.invalid',{...combined,VERCEL_GIT_COMMIT_REF:'main'}),false);
assert.equal(productAvailable('static-qr','efficiencyarchitects.online',{VERCEL_ENV:'production'}),false);
assert.equal(productAvailable('static-qr','tb3.online',{VERCEL_ENV:'production',EA_QR_STUDIO_STATIC_ENABLED:'1'}),false);

import {authorize} from '../../lib/run6/scope.mjs';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';

import {flows,validate,exercise} from './run6-lifecycle.mjs';
import {approval,browserOps} from './run6-browser.mjs';
import {acquisition,commercial,offerings,payment,checkPayment,checkRecovery,checkDelivery,recovery} from './run6-commercial.mjs';
import {contractFor} from './release-target.mjs';
import {actionProbe,scopedProbeContext} from './run6-actions.mjs';
await assert.rejects(actionProbe({bytes:Buffer.from('{}'),publicKey:'',signature:Buffer.alloc(0),contexts:{}}));
const r=contractFor('653').release,marker='ea653-localfixture';
// Ephemeral test authority for negative controls only. Never sign operational evidence.
{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const original=process.env.EA_RUN6_APPROVAL_PUBLIC_KEY;
 process.env.EA_RUN6_APPROVAL_PUBLIC_KEY=publicKey.export({type:'spki',format:'pem'});
 try{
  const fixture={lane:'commercial',release:r,scope:'653-disposable-preview',tenant:'alpha',marker,
   operator:'fixture-a',approver:'fixture-b',expires:new Date(Date.now()+60000).toISOString(),
   disposable:true,production:false,sinkOnly:true,externalDelivery:false};
  const envelope=f=>{const b=Buffer.from(JSON.stringify(f));return {payload:b.toString('base64url'),signature:sign(null,b,privateKey).toString('base64url')}};
  const good=envelope(fixture);
  assert.deepEqual(authorize(good,'commercial',r),fixture);
  for(const bad of [{expires:'2020-01-01'},{externalDelivery:true},{production:true},{tenant:'other'},{approver:'fixture-a'},{release:{...r,tree:'wrong'}}])
   assert.throws(()=>authorize(envelope({...fixture,...bad}),'commercial',r));
  assert.throws(()=>authorize({...good,payload:envelope({...fixture,tenant:'beta'}).payload},'commercial',r));
  for(const fn of [payment,recovery,acquisition])await assert.rejects(fn(good,new Proxy({},{get(){assert.fail('provider reached')}})),/Expected values/);
 }finally{if(original===undefined)delete process.env.EA_RUN6_APPROVAL_PUBLIC_KEY;else process.env.EA_RUN6_APPROVAL_PUBLIC_KEY=original}
}
// No network: verify direct API and multipart requests obey the exact signed scope.
const allowedPath='/api/portal/ea-factory-preview-alpha/people';
const foreignPath='/api/portal/ea-factory-preview-beta/people';
const calls=[];const fake={request:Object.fromEntries(['get','post','fetch'].map(method=>[method,(url,options)=>{calls.push({method,url,options});return 'fixture'}]))};
const scope={tenant:'alpha',writes:[allowedPath,foreignPath,'/api/portal/checkout']};
const writer=scopedProbeContext(fake,scope,true),reader=scopedProbeContext(fake,scope);
assert.equal(writer.request.fetch(r.origin+allowedPath,{method:'POST',maxRedirects:9}),'fixture');
assert.equal(writer.request.post(r.origin+allowedPath,{multipart:{test:'fixture'}}),'fixture');
assert.equal(reader.request.get(r.origin+allowedPath,{maxRedirects:4}),'fixture');
assert(calls.every(c=>c.options.maxRedirects===0));
for(const [ctx,url,method] of [[reader,r.origin+allowedPath,'POST'],[writer,r.origin+foreignPath,'POST'],[writer,r.origin+'/api/portal/checkout','POST'],[writer,r.origin+allowedPath+'?extra=1','POST'],[writer,'https://example.invalid'+allowedPath,'POST'],[writer,r.origin+allowedPath,'DELETE'],[writer,r.origin+'/api/portal/../portal/ea-factory-preview-alpha/people','POST']])assert.throws(()=>ctx.request.fetch(url,{method}));
assert.throws(()=>reader.request.post(r.origin+allowedPath,{multipart:{test:'fixture'}}));
assert.equal(calls.length,3,'denied requests must never reach the transport');
const bytes=Buffer.from('local-only'),sha=createHash('sha256').update(bytes).digest('hex');
const fixture={marker,widgets:['one'],destination:'https://example.invalid/',logoHash:sha,sha256:sha,
 sink:'isolated',start:'2026-12-01',allowedSources:['alpha'],before:1,after:2,flowId:'flow',contactId:'person',totals:{n:3}};
const examples={dashboard:{widgets:['one']},pulse:{state:'recovered',alertId:'alert'},simplifi:{saved:true,opportunityId:'id'},
 amplifi:{state:'draft',publications:0},connect:{decoded:fixture.destination,logo:bytes},'update-hub':{state:'submitted'},
 training:{progress:100,state:'completed'},landing:{href:fixture.destination,public:false},discovery:{capacityScore:62,brief:'ok'},
 documents:{bytes},messaging:{sink:'isolated',receipts:1},calendar:{start:fixture.start,conflictStatus:409},
 events:{registrations:1,duplicateStatus:409},resources:{before:200,after:403},ask:{sources:['alpha']},
 billing:{livemode:false,entitlements:1},settings:{value:2},ctp:{flowId:'flow',state:'completed'},
 member:{before:200,after:404},people:{matches:1,contactId:'person'},intake:{consent:true,submissions:1},
 applications:{history:[{}, {state:'reviewed'}]},reports:{totals:{n:3}}};
for(const id of Object.keys(flows)){
 validate(id,{marker,...examples[id]},fixture);
 assert.throws(()=>validate(id,{marker},fixture));
 assert.throws(()=>validate(id,{...examples[id],marker:'foreign'},fixture));
}
assert.throws(()=>approval(Buffer.from('{}'),Buffer.alloc(64),''));
await assert.rejects(exercise({tenant:'alpha',id:'dashboard',fixture}));
assert.equal(offerings.length,22);
await assert.rejects(acquisition({release:r,disposable:false},{}));
await assert.rejects(commercial({scope:{release:r,disposable:false}}));
await assert.rejects(payment({release:r,checkout:'live'},{}));
await assert.rejects(recovery({release:r,target:'production'},{}));
const p={id:'pi',livemode:false,currency:'usd',amount:10,refund:{status:'succeeded',amount:10,currency:'usd',payment:'pi'},
 event:{id:'evt',payment:'pi',signatureVerified:true},replay:{eventId:'evt',fulfillments:1},
 entitlementsBeforeRefund:1,entitlementsAfterRefund:0,failedPaymentAccess:403,revokedAccess:404};
checkPayment(p);
for(const bad of [{livemode:true},{replay:{eventId:'evt',fulfillments:2}},{entitlementsAfterRefund:1},{revokedAccess:200}])assert.throws(()=>checkPayment({...p,...bad}));
const d={orderId:'o',maintenanceId:'m',private:true,publishedExternally:false,approvedAsset:bytes,approvedHash:sha,
 clientBytes:bytes,sealedHash:sha,recoveredBytes:bytes,welcomeKitId:'w',interruptionId:'i',personalizationMarker:marker,manifest:[marker],costMinor:0,interventions:0};
checkDelivery(d);assert.throws(()=>checkDelivery({...d,recoveredBytes:Buffer.alloc(0)}));
const receipt={release:r,target:'disposable-preview',backupId:'b',restoreId:'r',rollbackId:'rb',alertId:'a',maintenanceId:'m',
 restored:bytes,backupHash:sha,afterRollback:bytes,beforeHash:sha,beforeRollback:Buffer.from('changed'),
 delivery:{receiptId:'d',alertId:'a',receivedAt:'2026-12-02'},alertAt:'2026-12-01',
 scheduler:['delivery-maintenance','principal-health-monitor'].map(job=>({job,id:job,status:'success',deployment:r.deployment})),
 denial:{environment:'production',status:404,receiptId:'historical-fixture'},cleaned:true};
checkRecovery(receipt);
for(const bad of [{scheduler:[]},{cleaned:false},{alertId:'wrong'},{afterRollback:Buffer.alloc(0)}])assert.throws(()=>checkRecovery({...receipt,...bad}));
if(process.argv.includes('--browser')){
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const ctx=await browser.newContext({serviceWorkers:'block'});
  const path='/portal/ea-factory-preview-alpha/people',endpoint='/api/portal/ea-factory-preview-alpha/people';
  await ctx.route('**/*',route=>route.request().url()===r.origin+endpoint?route.fulfill({json:{ok:true}}):route.request().url()===r.origin+path?route.fulfill({contentType:'text/html',body:
   '<main>Your relationships<label>Name<input></label><button onclick="fetch(&quot;'+endpoint+'&quot;,{method:&quot;POST&quot;});document.querySelector(&quot;output&quot;).textContent=document.querySelector(&quot;input&quot;).value">Add contact</button><output></output></main>'}):route.abort());
  const controls=Object.fromEntries(['updateContact','deduplicatedContact','invalid','recover','cleanup','absent','deny'].map(n=>[n,{steps:[{label:'Name',value:marker},{click:'Add contact',response:endpoint}],resource:'/api/portal/'+marker,fields:{id:{selector:'output'}}}]));
  const ops=browserOps({module:'people',controls,marker,writes:[endpoint]});
  assert.equal((await ops.updateContact(ctx,{path})).id,marker);
  console.log('Local Chrome control fixture passed',browser.version());
 }finally{await browser.close()}
}
console.log('Local only: 23 module outcomes, 22 catalog entries, payment, delivery, recovery and negative controls. Zero certification credit.');
