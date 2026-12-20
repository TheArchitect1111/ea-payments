// Imported by the operator's isolated fixture driver. No credentials or sessions on disk here.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {contractFor} from './release-target.mjs';
import {routes,routePath,canRead,checkBuild,checkSession} from './hosted-observations.mjs';
import {digest} from '../../lib/ea-principal/closure.mjs';
const {release:r}=contractFor('653');
const other=t=>t==='alpha'?'beta':'alpha';
const hash=b=>createHash('sha256').update(b).digest('hex');
// Browser successors require an independent operator pin AND the signed scope.
export function browserTarget(f){
 if(!process.env.EA_RUN6_RELEASE || f.mode!=='browser')return r;
 const pin=JSON.parse(process.env.EA_RUN6_RELEASE);
 assert.deepEqual(f.release,pin);
 assert.match(pin.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert.match(pin.commit,/^[a-f0-9]{40}$/);assert.match(pin.tree,/^[a-f0-9]{40}$/);
 assert.match(pin.deployment,/^dpl_[a-zA-Z0-9]+$/);
 assert.match(pin.branch,/^ea\/[a-zA-Z0-9._-]+$/);
 assert.notEqual(pin.commit,r.commit);assert.notEqual(pin.origin,r.origin);assert.notEqual(pin.deployment,r.deployment);
 assert.deepEqual(pin.projects,r.projects);assert.deepEqual(pin.hashes,r.hashes);
 assert.notEqual(f.module,'billing');
 return pin;
}
export async function admit(context,tenant,minimum,target=r){
 const r=target;
 assert(['alpha','beta'].includes(tenant));
 const read=async(path,headers={})=>{
  const response=await context.request.get(r.origin+path,{headers,maxRedirects:0,timeout:12000});
  try{assert.equal(response.status(),200);return await response.json()}finally{await response.dispose()}
 };
 const build=await read('/api/ops/build-info');
 if(r.branch){
  assert.deepEqual(r,JSON.parse(process.env.EA_RUN6_RELEASE));
  assert.equal(build.environment,'preview');assert.equal(build.commitSha,r.commit);assert.equal(build.branch,r.branch);
 }else assert(checkBuild(build,r));
 const role=checkSession(await read('/api/auth/whoami',{'x-ea-realm':'portal'}),tenant);
 assert(canRead(role,minimum));return role;
}
export async function api(ctx,path,data,status=[200]){
 const url=new URL(path,r.origin);
 assert.equal(url.origin,r.origin);assert(url.pathname.startsWith('/api/'));
 const res=await ctx.request.fetch(url.href,{method:data===undefined?'GET':'POST',data,
  headers:{origin:r.origin,'x-ea-realm':'portal'},maxRedirects:0,timeout:20000});
 try{assert(status.includes(res.status()),'unexpected HTTP '+res.status());
  return {status:res.status(),value:await res.json(),requestId:res.headers()['x-vercel-id']??null};
 }finally{await res.dispose()}
}
const initial={amplifi:'draft',pulse:'draft','update-hub':'submitted',messaging:'submitted',ask:'submitted',
 training:'enrolled',landing:'draft',settings:'ready',ctp:'ready'};
export async function finalBrick({writer,reader,foreign,id,key}){
 assert(Object.hasOwn(initial,id));assert.match(key,/^[a-zA-Z0-9-]{1,80}$/);
 const path='/api/portal/final-bricks';
 const body={kind:id,action:'create',key,title:key,body:'Isolated rehearsal '+key,visibility:'member'};
 const post=async data=>(await api(writer,path,data)).value.record;
 const first=await post(body);assert(first.id&&first.key);
 const get=path+'?kind='+id+'&key='+encodeURIComponent(first.key);assert.equal(first.state,initial[id]);
 assert.equal((await post(body)).id,first.id);
 await api(writer,path,{...body,body:'conflicting input'},[400,409]);
 const read=async()=>{const row=(await api(reader,get)).value.record;
  assert.equal(row.id,first.id);assert.equal(row.body,body.body);return row};
 assert.equal((await read()).state,initial[id]);
 const denied=await api(foreign,get,undefined,[403,404,200]);
 assert(!denied.value.record);
 if(id==='training'){
  for(const [state,progress] of [['in_progress',50],['completed',100]]){
   await post({kind:id,key:first.key,action:'transition',state,progress});
   assert.equal((await read()).progress,progress);
  }
  await api(writer,path,{kind:id,key:first.key,action:'transition',state:'in_progress',progress:25},[400]);
  assert.equal((await read()).state,'completed');
 }
 return {idHash:hash(first.id),state:(await read()).state};
}
// Each operation is bound to the operator's approved provider or portal fixture.
// Values must come from observations, never from the authorization record.
export const flows={
 dashboard:['changeWidget','widgetOrder'],pulse:['recordEvent','recoveredEvent'],
 simplifi:['saveOpportunity','savedOpportunity'],amplifi:['draftCampaign','unpublishedDraft'],
 connect:['attachLogo','decodedDestination'],'update-hub':['submitUpdate','reviewQueue'],
 training:['completeLesson','completion'],landing:['stageLanding','privateCTA'],
 discovery:['submitAssessment','capacityBrief'],documents:['uploadDocument','downloadDigest'],
 messaging:['sendToSink','sinkReceipt'],calendar:['reserveSlot','reservation'],
 events:['registerAttendee','registration'],resources:['openResource','revocation'],
 ask:['askTenantQuestion','groundedAnswer'],billing:['reconcileTestPayment','entitlement'],
 settings:['changePreference','preference'],ctp:['completeRegisteredFlow','outcome'],
 member:['changeMembership','membershipAccess'],people:['updateContact','deduplicatedContact'],
 intake:['submitIntake','consentRecord'],applications:['moveToReview','reviewHistory'],
 reports:['reconcileReport','seededTotals']
};
assert.deepEqual(Object.keys(flows).sort(),Object.keys(routes).sort());
export function validate(id,v,f){
 assert(f.marker&&v&&typeof v==='object');
 const required={connect:['destination','logoHash'],landing:['destination'],messaging:['sink'],calendar:['start'],ctp:['flowId'],people:['contactId'],settings:['before','after']};
 for(const field of required[id]??[])assert(f[field]!==undefined&&f[field]!==null&&f[field]!=='');assert.equal(v.marker,f.marker);
 switch(id){
 case 'dashboard':assert.deepEqual(v.widgets,f.widgets);assert(v.widgets.length);break;
 case 'pulse':assert.equal(v.state,'recovered');assert(v.alertId);break;
 case 'simplifi':assert(v.saved===true&&v.opportunityId);break;
 case 'amplifi':assert.equal(v.state,'draft');assert.equal(v.publications,0);break;
 case 'connect':assert.equal(v.decoded,f.destination);assert.equal(hash(v.logo),f.logoHash);break;
 case 'update-hub':assert.equal(v.state,'submitted');break;
 case 'training':assert.equal(v.progress,100);assert.equal(v.state,'completed');break;
 case 'landing':assert.equal(v.href,f.destination);assert.equal(v.public,false);break;
 case 'discovery':assert(Number.isFinite(v.capacityScore)&&v.brief?.length);break;
 case 'documents':assert.equal(hash(v.bytes),f.sha256);break;
 case 'messaging':assert.equal(v.sink,f.sink);assert.equal(v.receipts,1);break;
 case 'calendar':assert.equal(v.start,f.start);assert.equal(v.conflictStatus,409);break;
 case 'events':assert.equal(v.registrations,1);assert.equal(v.duplicateStatus,409);break;
 case 'resources':case 'member':assert.equal(v.before,200);assert([403,404].includes(v.after));break;
 case 'ask':assert(Array.isArray(v.sources)&&Array.isArray(f.allowedSources)&&v.sources.length&&v.sources.every(x=>f.allowedSources.includes(x)));break;
 case 'billing':assert.equal(v.livemode,false);assert.equal(v.entitlements,1);break;
 case 'settings':assert.notDeepEqual(f.before,f.after);assert.deepEqual(v.value,f.after);break;
 case 'ctp':assert.equal(v.flowId,f.flowId);assert.equal(v.state,'completed');break;
 case 'people':assert.equal(v.matches,1);assert.equal(v.contactId,f.contactId);break;
 case 'intake':assert.equal(v.consent,true);assert.equal(v.submissions,1);break;
 case 'applications':assert.equal(v.history.at(-1).state,'reviewed');assert(v.history.length>=2);break;
 case 'reports':assert(f.totals&&Object.keys(f.totals).length);assert.deepEqual(v.totals,f.totals);break;
 default:assert.fail('unknown module');
 }
}
export async function exercise({tenant,id,writer,reader,foreign,fixture:f,ops,out}){
 assert(Object.hasOwn(flows,id));assert.equal(new Set([writer,reader,foreign]).size,3);
 const r=browserTarget(f);
 assert.deepEqual(f.release,r);assert.equal(f.tenant,tenant);assert.equal(f.module,id);
 assert.equal(f.disposable,true);assert.match(f.marker,/^ea653-[a-z0-9-]{8,60}$/);
 if(id==='billing')assert.equal(f.checkoutScope,'approved-test-only');
 const [action,observe]=flows[id],names=[action,observe,'invalid','deny','recover','cleanup','absent'];
 for(const name of names)assert.equal(typeof ops[name],'function','missing '+name);
 const minimum=routes[id][1];
 await Promise.all([admit(writer,tenant,minimum,r),admit(reader,tenant,minimum,r),admit(foreign,other(tenant),minimum,r)]);
 const trace=randomUUID(),dir=join(out,trace);mkdirSync(dir,{recursive:true});
 const record=(phase,value)=>writeFileSync(join(dir,phase+'.json'),JSON.stringify({
  release:r,tenant,id,trace,phase,observedAt:new Date().toISOString(),digest:digest(value),
  certificationCredit:0,productionAuthorized:false}),{flag:'wx',mode:0o600});
 const args={fixture:f,path:routePath(tenant,id),trace};
 const call=(name,ctx)=>ops[name](ctx,args);
 assert.equal(await call('absent',reader),true);record('baseline',true);
 try{
  const a=await call(action,writer);assert(a?.id);record('action',a);
  const read=async phase=>{const v=await call(observe,reader);assert.equal(v.id,a.id);validate(id,v,f);record(phase,v)};
  await read('readback');
  const replay=await call(action,writer);assert.equal(replay.id,a.id);await read('replay');
  const failure=await call('invalid',writer);assert([400,409,422].includes(failure.status));record('failure',failure);
  const denial=await call('deny',foreign);assert([403,404].includes(denial.status));record('denial',denial);
  await call('recover',writer);await read('recovery');
 }finally{
  await call('cleanup',writer);assert.equal(await call('absent',reader),true);record('cleanup',true);
 }
 return trace;
}
