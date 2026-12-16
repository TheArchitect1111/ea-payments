import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {admit,api,finalBrick} from './run6-lifecycle.mjs';
import {contractFor} from './release-target.mjs';
import {routes} from './hosted-observations.mjs';
import {approval,allowed} from './run6-browser.mjs';
import {buildContentReport} from '../../lib/bricks/content-report.mjs';
const r=contractFor('653').release;
const hash=b=>createHash('sha256').update(b).digest('hex');
// APIRequestContext bypasses browser route interception. Enforce the signed scope
// again at the request boundary, including multipart uploads, and never redirect.
export function scopedProbeContext(context,f,write=false){
 const request=context.request;
 const check=(url,method)=>{
  const u=new URL(url,r.origin),path=u.pathname+u.search;
  assert.equal(url,r.origin+path,'noncanonical or foreign API URL');
  assert(u.pathname.startsWith('/api/'),'API path required');
  assert(['GET','HEAD','POST'].includes(method),'unsupported request method');
  if(method==='POST'){
   assert(write,'readback contexts cannot write');
   const tenantPath=u.pathname.match(/^\/api\/portal\/ea-factory-preview-(alpha|beta)(?:\/|$)/);
   assert(!tenantPath||tenantPath[1]===f.tenant,'cross-tenant write path');
  }
  assert(allowed(f,path,method),'request outside signed scope');
 };
 return {request:{
  get(url,options={}){check(url,'GET');return request.get(url,{...options,method:'GET',maxRedirects:0})},
  post(url,options={}){check(url,'POST');return request.post(url,{...options,method:'POST',maxRedirects:0})},
  fetch(url,options={}){const method=options.method??'GET';check(url,method);return request.fetch(url,{...options,method,maxRedirects:0})}
 }};
}
const staff=['documents','resources','reports','calendar','people','applications','pulse','amplifi','settings','ctp'];
async function download(c,path,status){
 assert(path.startsWith('/api/portal/content/download?'));
 const res=await c.request.get(r.origin+path,{maxRedirects:0});
 try{assert(status.includes(res.status()));return await res.body()}finally{await res.dispose()}
}
async function content({writer,reader,foreign},f){
 const kind=f.module,key=f.marker;
 if(kind==='reports'){
  const path='/api/portal/content',data={kind,key,action:'generate',sourceKind:'documents'};
  const first=(await api(writer,path,data)).value.content;
  assert(first.id);assert.equal((await api(writer,path,data)).value.content.id,first.id);
  const url=path+'/download?kind=reports&key='+key;
  const report=JSON.parse(await download(reader,url,[200]));
  assert.equal(f.reportTenant,f.tenant==='alpha'?'recEaFactoryPreviewAlpha':'recEaFactoryPreviewBeta');assert(f.seedKeys.length);assert.deepEqual(report,buildContentReport(f.reportTenant,'documents',f.seedKeys.map(key=>({key}))));
  await download(foreign,url,[403,404]);return hash(JSON.stringify(report));
 }
 const bytes=Buffer.from('EA isolated document '+key);
 const upload=async(buffer,expected)=>{
  const res=await writer.request.post(r.origin+'/api/portal/content/upload',{headers:{origin:r.origin,'x-ea-realm':'portal'},
   multipart:{kind,visibility:'member',file:{name:key+'.txt',mimeType:'text/plain',buffer}},maxRedirects:0});
  try{assert.equal(res.status(),expected);return await res.json()}finally{await res.dispose()}
 };
 await upload(Buffer.alloc(0),400);
 const first=await upload(bytes,200);assert(first.id&&first.key);
 assert.equal(first.download,'/api/portal/content/download?kind='+kind+'&key='+first.key);
 assert.equal((await upload(bytes,200)).id,first.id);
 assert.deepEqual(await download(reader,first.download,[200]),bytes);
 await download(foreign,first.download,[403,404]);return hash(bytes);
}
async function portal(c,f){
 const {writer,reader,foreign}=c;
 const slug='ea-factory-preview-'+f.tenant,path='/api/portal/'+slug+'/',marker=f.marker;
 const post=async(url,data)=>(await api(writer,url,data,[200,201])).value;
 switch(f.module){
 case 'documents':case 'resources':case 'reports':return content(c,f);
 case 'people':{
  const url=path+'people',body={displayName:marker,email:marker+'@example.invalid'};
  const person=(await post(url,body)).person;assert(person.id);
  assert.equal((await post(url,body)).person.id,person.id);
  await api(writer,url,{displayName:''},[400]);
  assert.equal((await api(reader,url)).value.people.filter(x=>x.id===person.id).length,1);
  await api(foreign,url,undefined,[403,404]);return hash(person.id);
 }
 case 'calendar':{
  const url=path+'calendar/events',body={id:marker,title:marker,start:f.start,end:f.end};
  assert(Date.parse(f.start)<Date.parse(f.end));
  await api(writer,url,{...body,end:f.start},[400]);
  for(let i=0;i<2;i++)assert.equal((await post(url,body)).event.id,marker);
  const read='/api/portal/calendar?'+new URLSearchParams({slug,start:f.start,end:f.end});
  assert.equal((await api(reader,read)).value.events.filter(x=>x.id===marker).length,1);
  await api(foreign,read,undefined,[403,404]);return hash(marker);
 }
 case 'discovery':{
  const url=path+'discovery',body={...f.assessment,name:marker};
  assert(body.requestId);
  const a=await post(url,body);assert(a.id&&a.confirmationSent===true&&Number.isFinite(a.analysis.capacityScore));
  assert.equal((await post(url,body)).id,a.id);
  await api(writer,url,{},[400]);return hash(JSON.stringify(a.analysis));
 }
 case 'intake':{
  assert.equal(f.consent,true);
  const body={slug,kind:'intake',name:marker,email:marker+'@example.invalid',payload:f.payload};
  const url='/api/portal/forms/submit';
  await api(writer,url,{...body,email:''},[400]);
  const a=await post(url,body);assert(a.submission.id);
  assert.equal((await post(url,body)).submission.id,a.submission.id);return hash(a.submission.id);
 }
 case 'applications':{
  assert(f.submissionId);
  const data={submissionId:f.submissionId,status:'reviewed'},url='/api/portal/forms/status';
  await api(writer,url,{...data,status:'invalid'},[400]);
  for(let i=0;i<2;i++){
   const row=(await post(url,data)).submission;
   assert.equal(row.id,f.submissionId);assert.equal(row.status,'reviewed');
  }
  return hash(f.submissionId);
 }
 default:return finalBrick({...c,id:f.module,key:f.module==='training'?f.course:marker});
 }
}
// Partial source observations only. Restoration is supplied by the approved disposable store.
export async function actionProbe({bytes,signature,publicKey,contexts,store}){
 const f=approval(bytes,signature,publicKey),{writer,reader,foreign}=contexts;
 assert.equal(f.mode,'action-probe');assert(['documents','resources','reports','people','calendar','discovery','intake','applications','amplifi','pulse','update-hub','messaging','ask','training','landing','settings','ctp'].includes(f.module));assert.match(f.marker,/^ea653-[a-z0-9-]{8,60}$/);
 assert.equal(new Set([writer,reader,foreign]).size,3);
 const role=routes[f.module][1];
 await Promise.all([admit(writer,f.tenant,staff.includes(f.module)?'staff':role),admit(reader,f.tenant,role),
  admit(foreign,f.tenant==='alpha'?'beta':'alpha',role)]);
 assert.equal(typeof store.restore,'function');assert.equal(typeof store.matches,'function');
 const snapshot=await store.snapshot(f);assert(snapshot.id&&snapshot.isolated===true&&snapshot.unused===true);
 const guarded={writer:scopedProbeContext(writer,f,true),reader:scopedProbeContext(reader,f),foreign:scopedProbeContext(foreign,f)};
 try{return {observation:await portal(guarded,f),certificationCredit:0}}
 finally{await store.restore(snapshot);assert.equal(await store.matches(snapshot),true)}
}
