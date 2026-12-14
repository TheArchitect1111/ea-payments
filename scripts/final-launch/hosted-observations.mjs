// Actual read-only hosted observations, never a signed operational PASS.
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {save,digest} from '../../lib/ea-principal/closure.mjs';

export const routes={
 dashboard:['','guest','Operational Health'],
 pulse:['pulse','guest','Your Progress'],
 simplifi:['simplifi','staff','Your saved opportunities'],
 amplifi:['amplifi','guest','amplifi workspace'],
 'update-hub':['updates','guest','Communications & Requests|update-hub workspace'],
 training:['learning','guest','Training & learning'],
 landing:['landing','owner','website workspace'],
 discovery:['discovery','guest','Find your next step'],
 documents:['documents','guest','Your EA document hub'],
 messaging:['messaging','guest','Messaging center'],
 calendar:['calendar','guest','Shared calendar'],
 events:['events','guest','Calendar & shared scheduling'],
 resources:['resources','guest','Tools & playbooks'],
 ask:['ask','guest','Ask your advisor'],
 billing:['billing','owner','Subscription & invoices'],
 settings:['settings','guest','Portal preferences'],
 ctp:['ctp','guest','ctp workspace'],
 member:['member','guest','member home'],
 people:['people','staff','Your relationships'],
 intake:['intake','guest','Client intake'],
 applications:['applications','guest','Application queue|My applications'],
 reports:['reports','guest','Reports & insights'],
 connect:['connect','staff','QR codes & capture links']
};
const roles=['guest','viewer','staff','manager','admin','owner'];
const orgs={alpha:'recEaFactoryPreviewAlpha',beta:'recEaFactoryPreviewBeta'};
const branch='ea/final-release-preview-20261205';
const slug=t=>'ea-factory-preview-'+t;
export function pins(contract){
 const r=contract.release;
 assert.match(r.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert.match(r.commit,/^[a-f0-9]{40}$/);assert.match(r.tree,/^[a-f0-9]{40}$/);assert.match(r.deployment,/^dpl_[A-Za-z0-9]+$/);
 assert.deepEqual(Object.keys(r.projects).sort(),['alpha','beta']);
 assert(r.projects.alpha!==r.projects.beta);
 for(const t of ['alpha','beta'])assert.match(r.projects[t],new RegExp('^proj-syn-'+t+'-[a-z0-9-]+$'));
 assert.deepEqual(Object.keys(routes).sort(),Object.keys(contract.modules).sort());
 for(const [id,[,role]] of Object.entries(routes))assert.equal(role,contract.modules[id].routeRole);
 return r;
}
export function checkBuild(v,r){return v?.commitSha===r.commit&&v.branch===branch&&v.environment==='preview'}
export function checkSession(v,t){
 const s=v?.session;
 return v?.authenticated===true&&s?.realm==='portal'&&s.orgId===orgs[t]&&s.slug===slug(t)&&roles.includes(s.role)?s.role:null;
}
export function canRead(role,minimum){return roles.includes(role)&&roles.includes(minimum)&&roles.indexOf(role)>=roles.indexOf(minimum)}
export function routePath(t,id){
 assert(Object.hasOwn(orgs,t)&&Object.hasOwn(routes,id));
 return '/portal/'+slug(t)+(routes[id][0]?'/'+routes[id][0]:'');
}
export function checkView(id,view,width){
 return view?.status===200&&view.exactPath===true&&view.mainVisible===true&&view.markerMatched===true&&view.width===width&&view.scrollWidth<=width+2&&view.pageErrors===0;
}
export function classifyPublic(status,location,origin){
 let destination;
 try{destination=location?new URL(location,origin):null}catch{}
 if([301,302,303,307,308].includes(status)&&destination?.origin==='https://vercel.com'&&/\/(?:login|sso|auth)/i.test(destination.pathname))return 'VERCEL_AUTH_REDIRECT';
 if(status===401)return 'HTTP_401_DENIAL';
 if(status===403)return 'HTTP_403_DENIAL';
 return 'OTHER_RESPONSE_REVIEW';
}
function record(out,r,mode){
 const trace=randomUUID();
 return {version:1,scope:'unsigned-hosted-observations-not-certification',trace,mode,release:r,startedAt:new Date().toISOString(),observations:[],productionAuthorized:false};
}
export async function publicObservation(r,fetcher=fetch){
 const path='/api/ops/build-info';
 try{
  const res=await fetcher(r.origin+path,{method:'GET',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
  const status=res.status,classification=classifyPublic(status,res.headers.get('location'),r.origin);
  await res.body?.cancel().catch(()=>{});
  return {name:'anonymous-preview-admission',path,status,classification,requestId:res.headers.get('x-vercel-id')??null,at:new Date().toISOString(),certificationCredit:0};
 }catch{return {name:'anonymous-preview-admission',classification:'TRANSPORT_UNAVAILABLE',at:new Date().toISOString(),certificationCredit:0}}
}
async function readJson(c,r,path,headers={}){
 const response=await c.request.get(r.origin+path,{headers,maxRedirects:0,timeout:12000});
 try{
  if(response.status()!==200||!/^application\/json\b/.test(response.headers()['content-type']??''))return null;
  return await response.json();
 }finally{await response.dispose()}
}
function existingProfile(root,r,t){
 if(!root)return null;
 const parent=join(root,'EA','FactoryPreviewProfiles',new URL(r.origin).hostname);
 for(const name of [t+'-portal',t+'-client']){
  const path=join(parent,name);
  try{
   if(statSync(join(path,'Default','Preferences')).isFile()&&realpathSync(path)===join(realpathSync(parent),name))return path;
  }catch{}
 }
 return null;
}
async function view(page,r,t,id,width){
 const path=routePath(t,id);
 let errors=0;
 const fail=()=>errors++;
 page.on('pageerror',fail);
 try{
  await page.setViewportSize({width,height:900});
  const response=await page.goto(r.origin+path,{waitUntil:'domcontentloaded',timeout:18000});
  const exactPath=page.url()===r.origin+path;
  if(!exactPath||response?.status()!==200)return {status:response?.status()??null,exactPath,width,pageErrors:errors,mainVisible:false,markerMatched:false};
  const main=page.locator('main').first();
  await main.waitFor({state:'visible',timeout:5000});
  const state=await main.evaluate((el,marker)=>({mainVisible:el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0,markerMatched:new RegExp(marker,'i').test(el.innerText),width:innerWidth,scrollWidth:document.documentElement.scrollWidth}),routes[id][2]);
  return {status:response.status(),exactPath,...state,pageErrors:errors,requestId:response.headers()['x-vercel-id']??null};
 }catch{return {status:null,exactPath:false,width,pageErrors:errors,mainVisible:false,markerMatched:false}}
 finally{page.off('pageerror',fail)}
}
async function tenantObservation(t,r,chromium,root,report,checkpoint,backlog){
 const ids=Object.keys(routes).filter(id=>!backlog||backlog[t+'/module/'+id]?.missing?.some(x=>x==='route-render'||x==='responsive-ui'));
 const row={tenant:t,projectId:r.projects[t],trace:randomUUID(),phase:'existing-profile',observations:[],status:'BLOCKED'};
 report.observations.push(row);checkpoint();
 if(!ids.length){row.status='NOT_NEEDED';checkpoint();return}
 const profile=existingProfile(root,r,t);
 if(!profile){row.reason='NO_EXISTING_DEDICATED_PROFILE';checkpoint();return}
 let c;
 try{
  row.phase='open-existing-profile';
  c=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,serviceWorkers:'block',timeout:15000});
  await c.route('**/*',async route=>{
   if(new URL(route.request().url()).origin!==r.origin||!['GET','HEAD'].includes(route.request().method())){await route.abort();return}
   try{const response=await route.fetch({maxRedirects:0,timeout:12000});try{await route.fulfill({response})}finally{await response.dispose()}}
   catch{await route.abort().catch(()=>{})}
  });
  row.phase='build-pin';
  if(!checkBuild(await readJson(c,r,'/api/ops/build-info'),r)){row.reason='BUILD_OR_PROTECTION_UNAVAILABLE';return}
  row.phase='portal-session';
  const role=checkSession(await readJson(c,r,'/api/auth/whoami',{'x-ea-realm':'portal'}),t);
  if(!role){row.reason='NO_AUTHORIZED_PORTAL_SESSION';return}
  row.role=role;row.phase='module-route-observations';checkpoint();
  const page=await c.newPage();
  for(const id of ids){
   const entry={module:id,path:routePath(t,id),minimumRole:routes[id][1],trace:randomUUID(),views:[],status:'BLOCKED',certificationCredit:0};
   row.observations.push(entry);checkpoint();
   if(!canRead(role,routes[id][1])){entry.reason='ROLE_INSUFFICIENT';checkpoint();continue}
   // Only exact module route, read-only. No forms, mutations, provider calls, or login.
   for(const width of [390,1440]){const observed=await view(page,r,t,id,width);entry.views.push({...observed,at:new Date().toISOString()});checkpoint()}
   entry.status=entry.views.every((v,i)=>checkView(id,v,[390,1440][i]))?'OBSERVED':'INCOMPLETE';
   checkpoint();
  }
  row.status='OBSERVATIONS_COMPLETE';row.phase='complete';
 }catch{row.reason='EXISTING_CONTEXT_OR_REQUEST_UNAVAILABLE'}
 finally{await c?.close().catch(()=>{row.closeFailed=true});checkpoint()}
}
async function main(){
 const {values}=parseArgs({options:{public:{type:'boolean'},'existing-sessions':{type:'boolean'},out:{type:'string'},decision:{type:'string'}}});
 assert(Boolean(values.public)!==Boolean(values['existing-sessions']),'Select exactly one mode');
 const contract=JSON.parse(readFileSync(new URL('../../config/closure/ea-646.json',import.meta.url),'utf8')),r=pins(contract);
 const out=resolve(values.out??(values.public?'artifacts/ea-646/anonymous-preview.json':join(process.env.LOCALAPPDATA??'.','EA','FinalLaunch-512dfb84',Date.now()+'-module-observations.json')));
 const report=record(out,r,values.public?'anonymous-read-only':'existing-portal-sessions');
 const checkpoint=()=>save(out,report);
 if(values.public){report.observations.push(await publicObservation(r))}
 else{
  let backlog;
  if(values.decision){const d=JSON.parse(readFileSync(values.decision,'utf8'));assert.equal(d.release.commit,r.commit);assert.equal(d.release.deployment,r.deployment);assert.equal(d.release.origin,r.origin);backlog=d.backlog}
  const root=process.env.LOCALAPPDATA;
  if(!root||!['alpha','beta'].some(t=>existingProfile(root,r,t))){
   for(const t of ['alpha','beta'])report.observations.push({tenant:t,projectId:r.projects[t],status:'BLOCKED',reason:'NO_EXISTING_DEDICATED_PROFILE'});
  }else{
   let chromium;try{({chromium}=await import('playwright'))}catch{}
   if(!chromium)report.observations.push({status:'BLOCKED',reason:'PLAYWRIGHT_UNAVAILABLE'});
   else for(const t of ['alpha','beta'])await tenantObservation(t,r,chromium,root,report,checkpoint,backlog);
  }
 }
 report.finishedAt=new Date().toISOString();
 report.observationDigest=digest(report.observations);checkpoint();
 console.log(JSON.stringify({mode:report.mode,observations:report.observations.map(x=>({tenant:x.tenant,status:x.status,classification:x.classification,reason:x.reason,observedModules:x.observations?.filter(v=>v.status==='OBSERVED').length})),certificationCredit:0}));
 console.log('Unsigned observations saved: '+out);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
