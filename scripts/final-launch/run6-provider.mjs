import assert from 'node:assert/strict';
import {authorize,hash} from '../../lib/run6/scope.mjs';
import {successorProfile} from './release-target.mjs';
import {checkSession,canRead} from './hosted-observations.mjs';
// The reviewed successor is supplied independently, never taken from the signed input.
// No receipt is imported into the historical release.
export async function connect(authorization,lane,contexts){
 const release=JSON.parse(process.env.EA_RUN6_RELEASE||'{}');
 assert.match(release.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert.match(release.commit,/^[a-f0-9]{40}$/);assert.match(release.tree,/^[a-f0-9]{40}$/);
 assert.match(release.deployment,/^dpl_[a-zA-Z0-9]+$/);assert(release.branch);
 const scope=authorize(authorization,lane,release);
 const {writer,reader,foreign}=contexts;
 assert.equal(new Set([writer,reader,foreign]).size,3);
 const realm=lane==='tenant'&&scope.module==='simplifi'?'simplifi':'portal';
 const tenant=scope.tenant,other=tenant==='alpha'?'beta':'alpha';
 const paymentIdentity=lane==='payment'&&scope.identityMode==='run6-payment-mfa-v1';
 for(const [ctx,t] of [[writer,tenant],[reader,tenant],[foreign,other]]){
  const read=async path=>{
   const res=await ctx.request.get(release.origin+path,{headers:{'x-ea-realm':realm},maxRedirects:0,timeout:12000});
   try{assert.equal(res.status(),200);return await res.json()}finally{await res.dispose()}
  };
  const b=await read('/api/ops/build-info');
  assert.equal(b.environment,'preview');assert.equal(b.commitSha,release.commit);assert.equal(b.branch,release.branch);
  if(paymentIdentity){
   const who=await read('/api/ea-storefront/run6-identity');
   assert.equal(who.authenticated,true);assert.equal(who.identityMode,scope.identityMode);
   assert.equal(who.tenant,t);assert.equal(who.portalSlug,'ea-factory-preview-'+t);
   const slot=ctx===writer?'writer':ctx===reader?'reader':'foreign';
   assert.equal(who.role,slot==='writer'?'writer':'reader');
   assert.equal(scope.readerRole,'sandbox-payment-reader');
   assert.match(who.sessionHash,/^[a-f0-9]{64}$/);
   assert.equal(who.sessionHash,scope.sessions[slot]);
   assert.equal(new Set(['writer','reader','foreign'].map(k=>scope.sessions[k])).size,3);
   assert.match(who.subjectHash,/^[a-f0-9]{64}$/);
   if(t===tenant)assert.equal(who.subjectHash,scope.subjectHash);
   else assert.notEqual(who.subjectHash,scope.subjectHash);
   continue;
  }
  const who=await read('/api/auth/whoami');
  if(realm==='simplifi'){
   assert(who.authenticated===true&&who.session?.realm==='simplifi'&&who.session.slug==='ea-factory-preview-'+t);
   assert.equal(who.session.orgId,t==='alpha'?'recEaFactoryPreviewAlpha':'recEaFactoryPreviewBeta');
   assert(canRead(who.session.role,'staff'));
  }else assert(canRead(checkSession(who,t),['booking','connect','tenant'].includes(lane)?'staff':'owner'));
 }
 const endpoint=release.origin+'/api/portal/ea-factory-preview-'+tenant+'/run6/'+lane;
 const send=async(ctx,body,statuses)=>{
  authorize(authorization,lane,release);
  assert(scope.requests.includes(hash(body)));
  const res=await ctx.request.post(endpoint,{data:{authorization,body},maxRedirects:0,timeout:30000,
   headers:{origin:release.origin,'x-ea-realm':realm}});
  try{assert(statuses.includes(res.status()),'unexpected status '+res.status());
   return {status:res.status(),requestId:res.headers()['x-vercel-id'],value:await res.json()};
  }finally{await res.dispose()}
 };
 return {send,scope};
}
export async function bookSlot(authorization,contexts){
 const {send,scope}=await connect(authorization,'booking',contexts);
 const {writer,reader,foreign}=contexts;
 const {slot,competingId}=scope;
 assert.notEqual(competingId,slot.requestId);
 const reserve={...slot,action:'reserve'},conflict={...reserve,requestId:competingId};
 const read={...slot,action:'read'},cancel={...slot,action:'cancel'};
 const invalid={...reserve,end:slot.start};
 for(const body of [read,reserve,conflict,cancel,invalid])assert(scope.requests.includes(hash(body)));
 await send(reader,read,[404]);await send(writer,invalid,[400]);
 let first;
 try{
  first=await send(writer,reserve,[201]);
  assert.equal((await send(writer,reserve,[200])).value.outcome,'replay');
  const second=await send(reader,read,[200]);assert.equal(second.value.requestId,slot.requestId);
  const denied=await send(foreign,read,[403]);
  const collision=await send(writer,conflict,[409]);assert.equal(collision.value.outcome,'conflict');
  assert.equal((await send(reader,read,[200])).value.requestId,slot.requestId);
  return {first,second,denied,collision,certificationCredit:0};
 }finally{if(first){await send(writer,cancel,[200]);await send(reader,read,[404])}}
}
// Checkout and settlement are separate so the operator can complete Stripe's test UI.
export async function testOrder(authorization,contexts,phase){
 const {send,scope}=await connect(authorization,'payment',contexts);
 assert.equal(scope.checkout,'approved-test-only');
 const {writer,reader,foreign}=contexts;
 const {requestId,offering,amount,inputs}=scope.order;
 const base={requestId,offering,amount};
 const checkout={...base,action:'checkout',inputs},delivery={...base,action:'delivery'};
 const status={...base,action:'status'},refund={...base,action:'refund'};
 for(const body of [checkout,delivery,status,refund])assert(scope.requests.includes(hash(body)));
 assert.equal(scope.refund,true);
 if(phase==='checkout'){
  if(scope.identityMode==='run6-payment-mfa-v1'){
   await send(reader,checkout,[403]);
   await send(reader,refund,[403]);
  }
  const a=await send(writer,checkout,[200]);assert.equal(a.value.livemode,false);
  const b=await send(writer,checkout,[200]);assert.equal(b.value.id,a.value.id);
  await send(reader,delivery,[403]);await send(foreign,status,[403]);
  return a.value;
 }
 assert.equal(phase,'settle');
 const paid=await send(reader,status,[200]);assert(paid.value.eventId&&paid.value.entitled===true);
 const draft=await send(reader,delivery,[200]);assert(draft.value.welcome&&draft.value.files.length);
 const replay=await send(reader,delivery,[200]);assert.equal(replay.value.sha256,draft.value.sha256);
 const reversed=await send(writer,refund,[200]);assert.equal(reversed.value.state,'refunded');
 await send(reader,delivery,[403]);assert.equal((await send(reader,status,[200])).value.entitled,false);
 return {requestId,event:paid.value.eventId,sha256:draft.value.sha256,refund:reversed.value.id,certificationCredit:0};
}
export async function logoLifecycle(authorization,contexts){
 const {send,scope}=await connect(authorization,'connect',contexts);
 const {writer,reader,foreign}=contexts;
 const attach={action:'attach',png:scope.png},read={action:'read'},remove={action:'remove'},cleanup={action:'cleanup'};
 for(const b of [attach,read,remove,cleanup])assert(scope.requests.includes(hash(b)));
 await send(reader,read,[404]);
 try{
  const a=(await send(writer,attach,[200])).value;assert(a.logoHash&&a.decoded===scope.destination);
  const check=async expected=>{
   const b=(await send(reader,read,[200])).value;
   assert.equal(b.decoded,scope.destination);assert.equal(b.logoHash,expected);
   return hash(b.svg);
  };
  const original=await check(a.logoHash);await send(foreign,read,[403]);
  await send(writer,remove,[200]);assert.notEqual(await check(null),original);
  await send(writer,attach,[200]);assert.equal(await check(a.logoHash),original);
  return {original,logoHash:a.logoHash,certificationCredit:0};
 }finally{await send(writer,cleanup,[200]);await send(reader,read,[404])}
}
export async function recoverOrder(authorization,contexts){
 const {send,scope}=await connect(authorization,'recovery',contexts);
 const body={action:'restore',requestId:scope.requestId};
 await send(contexts.foreign,body,[403]);
 const {value}=await send(contexts.writer,body,[200]);
 assert.equal(value.artifactHash,scope.artifactHash);
 assert(value.alert&&value.cleaned&&value.backupHash===value.restoredHash&&value.rollbackHash===value.backupHash&&value.damagedHash!==value.backupHash);
 return value;
}
export async function tenantLifecycle(authorization,contexts){
 const {send,scope}=await connect(authorization,'tenant',contexts);
 const {writer,reader,foreign}=contexts;
 const read={action:scope.module==='member'?'access':'read'};
 if(scope.module==='simplifi'){
  const save={action:'save'},archive={action:'archive'};
  for(const b of [read,save,archive])assert(scope.requests.includes(hash(b)));
  await send(reader,read,[404]);await send(foreign,read,[403]);
  try{
   const a=await send(writer,save,[200]);
   assert.equal(a.value.url,scope.destination);assert.equal(a.value.status,'watching');
   assert.deepEqual((await send(reader,read,[200])).value,a.value);
   assert.deepEqual((await send(writer,save,[200])).value,a.value);
   return {digest:hash(a.value),certificationCredit:0};
  }finally{await send(writer,archive,[200]);await send(reader,read,[404])}
 }
 const steps={
  events:[{action:'register'}],
  dashboard:[{action:'save',widgets:scope.widgets}],
  amplifi:[{action:'generate',source:scope.source}],
  pulse:[{action:'generate',source:scope.source}],
  ctp:[{action:'advance',state:'in_progress'},{action:'advance',state:'completed'}],
  ask:[{action:'respond',reply:scope.reply}],messaging:[{action:'respond',reply:scope.reply}],
  intake:[],applications:[],member:[],discovery:[]
 };
 assert(Object.hasOwn(steps,scope.module));
 const actions=steps[scope.module];
 for(const body of [read,...actions])assert(scope.requests.includes(hash(body)));
 await send(foreign,read,[403]);
 let previous;
 for(const body of actions){
  const a=await send(writer,body,[200]);
  const b=await send(reader,read,[200]);assert.deepEqual(a.value,b.value);
  if(previous)assert.equal(previous.id,b.value.id);
  previous=b.value;
  if(scope.module==='events')await send(writer,body,[409]);
  else assert.deepEqual((await send(writer,body,[200])).value,b.value);
 }
 const {value}=await send(reader,read,[200]);
 switch(scope.module){
  case 'events':assert.equal(value.offerId,scope.offerId);break;
  case 'dashboard':assert.deepEqual(value.widgets,scope.widgets);break;
  case 'amplifi':case 'pulse':assert.equal(value.source,hash(scope.source));assert.equal(value.state,'draft');break;
  case 'ctp':assert.equal(value.state,'completed');assert.equal(value.progress,100);break;
  case 'messaging':case 'ask':assert.equal(value.replyHash,hash(scope.reply));break;
  case 'intake':assert.equal(value.consent,true);break;
  case 'applications':assert.equal(value.status,'reviewed');break;
  case 'member':assert.equal(value.marker,scope.marker);break;
  case 'discovery':assert(value.confirmationSent&&Number.isFinite(value.analysis.capacityScore));break;
 }
 return {digest:hash(value),certificationCredit:0};
}

// Open only the three separately enrolled profiles named by the operator.
// No sign-in, storage-state import, browser navigation or profile creation.
export async function executeApproved(authorization,lane,phase){
 const release=JSON.parse(process.env.EA_RUN6_RELEASE||'{}');
 const scope=authorize(authorization,lane,release);
 const operations={booking:bookSlot,connect:logoLifecycle,tenant:tenantLifecycle,payment:testOrder,recovery:recoverOrder};
 assert(Object.hasOwn(operations,lane));
 if(lane==='payment')assert(['checkout','settle'].includes(phase));
 const realm=lane==='tenant'&&scope.module==='simplifi'?'simplifi':'portal';
 const tenants=[scope.tenant,scope.tenant,scope.tenant==='alpha'?'beta':'alpha'];
 const profileRealm=lane==='payment'&&scope.identityMode==='run6-payment-mfa-v1'?'run6-payment':realm;
 const profiles=['EA_OPERATOR_ROOT','EA_READBACK_ROOT','EA_FOREIGN_ROOT'].map((k,i)=>
  successorProfile(process.env[k],release,tenants[i],profileRealm));
 assert(profiles.every(Boolean));assert.equal(new Set(profiles.map(p=>p.toLowerCase())).size,3);
 const {chromium}=await import('playwright');
 const opened=[];
 try{
  for(const path of profiles){
   const ctx=await chromium.launchPersistentContext(path,{channel:'chrome',headless:true,serviceWorkers:'block',timeout:15000});
   opened.push(ctx);await ctx.route('**/*',route=>route.abort());await ctx.routeWebSocket('**/*',ws=>ws.close());
  }
  const [writer,reader,foreign]=opened;
  return await operations[lane](authorization,{writer,reader,foreign},phase);
 }finally{await Promise.allSettled(opened.map(c=>c.close()))}
}
