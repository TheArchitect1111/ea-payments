import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {NextRequest} from 'next/server.js';

// This process can never be a hosted runtime or reach any real provider.
assert(!process.env.VERCEL && !process.env.VERCEL_ENV && !process.env.AIRTABLE_API_KEY && !process.env.RESEND_API_KEY);
(process.env as Record<string,string|undefined>).NODE_ENV='test';
process.env.ADMIN_SESSION_SECRET=randomBytes(48).toString('hex');
const root=mkdtempSync(join(tmpdir(),'ea-run1-'));
const disk=join(root,'records.json');
writeFileSync(disk,'{}');
const tenants=[{organizationId:'recLOCALALPHA01',portalSlug:'run1-alpha',email:'alpha@certification.invalid'},{organizationId:'recLOCALBETA01',portalSlug:'run1-beta',email:'beta@certification.invalid'}];
const kinds=['pulse','amplifi','update-hub','messaging','training','landing','ask','settings','ctp'];
const state:any={disk,tenants,roles:Object.fromEntries(tenants.map(t=>[t.email,'owner'])),active:Object.fromEntries(tenants.map(t=>[t.email,true])),orgActive:true,enabled:[...kinds,'dashboard','documents','resources','reports'],writes:0,failWrite:false};
(globalThis as any).__eaRun1Local=state;
const storage=String.raw`import {readFileSync,writeFileSync,renameSync} from 'node:fs';
 export async function loadStudioRecordFromAirtable(type,id){const s=globalThis.__eaRun1Local;return JSON.parse(readFileSync(s.disk,'utf8'))[type+':'+id]??null;}
 export const loadStudioRecord=loadStudioRecordFromAirtable;
 export async function saveStudioRecord(row){const s=globalThis.__eaRun1Local;if(s.failWrite)return {ok:false,persistedToAirtable:false};const db=JSON.parse(readFileSync(s.disk,'utf8'));db[row.recordType+':'+row.id]=row.payload;writeFileSync(s.disk+'.tmp',JSON.stringify(db));renameSync(s.disk+'.tmp',s.disk);s.writes++;return {ok:true,persistedToAirtable:true};}`;
const mocks:Record<string,string>={
 'server-only':'',
 '@/lib/creative-studio/persistence':storage,
 '@/lib/organizations':"export async function findOrganizationByPortalSlug(slug){const s=globalThis.__eaRun1Local,t=s.tenants.find(t=>t.portalSlug===slug);return t?{id:t.organizationId,status:s.orgActive?'Active':'Suspended',portalSlug:slug}:null;}",
 '@/lib/memberships':"export async function findMembership(email,org){const s=globalThis.__eaRun1Local,t=s.tenants.find(t=>t.email===email&&t.organizationId===org);return t?{id:'member-'+org,organizationId:org,userEmail:email,role:s.roles[email],status:s.active[email]?'active':'suspended'}:null;}",
 '@/lib/modules/portal-modules':"export async function isModuleEnabled({moduleId,role}){const s=globalThis.__eaRun1Local;return s.enabled.includes(moduleId)&&(moduleId!=='landing'||role==='owner');}",
 '@/lib/portal-universal/bricks/amanda':"export function assertBrickTenant(t){if(!/^recLOCAL[A-Z0-9]+$/.test(t.organizationId)||!/^run1-(alpha|beta)$/.test(t.portalSlug))throw Error('Local fixture only');}",
 '@/lib/calendar/nylas':"export async function listPortalNylasEvents(){throw Error('External provider not allowed');}",
 '@/lib/calendar/storage':"import {z} from 'zod';export const CalendarConfig=z.object({}).passthrough();export async function installCalendar(){throw Error('Not part of this local suite');}",
 '@/lib/discovery/storage':"import {z} from 'zod';export const DiscoveryConfig=z.object({}).passthrough();export async function installDiscovery(){throw Error('Not part of this local suite');}",
 '@/lib/people/adapter':"export function getPeopleRepository(){throw Error('External provider not allowed');}",
 '@/lib/people/flags':"export function isPeopleRuntimeAllowed(){return false;}export function isUniversalPeoplePersistEnabled(){return false;}",
 '@/lib/training-transformation-store':"export async function listPublishedTrainingForTenant(){return [{id:'run1-course',status:'published'}];}",
 '@/lib/provision-website-portal':"export async function findPublishedSitePage(){return null;}"
};
const artifact='tests/.run1-local-portal-bundle.mjs';
let api:any;
try {
 const b=await build({stdin:{contents:"export {signSession,verifySession,EA_PORTAL_COOKIE} from './lib/ea-portal-auth'; export {guardBrick} from './lib/bricks/access'; export {requireAssemblyPlan} from './lib/modules/assembly'; export {persistTenantInstall,loadTenantInstall} from './lib/modules/tenant-install'; export {installAdmittedModules} from './lib/bricks/module-install'; export {GET as getFinal,POST as postFinal} from './app/api/portal/final-bricks/route'; export {GET as getContent,POST as postContent} from './app/api/portal/content/route'; export {POST as upload} from './app/api/portal/content/upload/route'; export {GET as download} from './app/api/portal/content/download/route';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',packages:'external',plugins:[{name:'isolated-provider-ports',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path],loader:'js',resolveDir:process.cwd()}));}}]});
 writeFileSync(artifact,b.outputFiles[0].text);
 api=await import(new URL('./'+artifact.split('/').at(-1),import.meta.url).href);
}finally{rmSync(artifact,{force:true})}
const nativeFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('External network forbidden in isolated Run 1')};
const sessions:Record<string,string>={};
const url='https://run1.invalid';
const req=(t:any,path:string,body?:any,token=sessions[t.email])=>new NextRequest(url+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Cookie:api.EA_PORTAL_COOKIE+'='+token}:{}),Origin:url,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})});
const final='/api/portal/final-bricks';
const initial=()=>({kind:'amplifi',action:'create',key:'private-draft',title:'Draft',body:'Synthetic content only',visibility:'staff',state:'published'});
test('real signed sessions and installed modules with disk persistence; no hosted keys or email',async()=>{
 try{
  const plan=api.requireAssemblyPlan(state.enabled);
  assert.deepEqual([...plan.admitted].sort(),[...state.enabled].sort());
  for(const t of tenants){
   const scope={organizationId:t.organizationId,portalSlug:t.portalSlug};
   const journal={...scope,version:1,requested:plan.requested,admitted:plan.admitted,brickIds:[],state:'installing'};
   await api.persistTenantInstall(journal);
   await api.installAdmittedModules(scope,plan.admitted);
   await api.persistTenantInstall({...journal,state:'installed'});
   assert.equal((await api.loadTenantInstall(t.organizationId)).state,'installed');
   const token=await api.signSession({slug:t.portalSlug,orgId:t.organizationId,email:t.email,role:'owner'});
   assert(token);sessions[t.email]=token;
   assert.equal((await api.verifySession(token)).orgId,t.organizationId);
   assert.equal((await api.guardBrick(req(t,final),t.portalSlug,'amplifi')).ok,true);
  }
  const [alpha,beta]=tenants;
  const noCookie=req(alpha,final,undefined,'');
  assert.equal((await api.getFinal(noCookie)).status,401);
  const altered=sessions[alpha.email].slice(0,-1)+(sessions[alpha.email].endsWith('a')?'b':'a');
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi',undefined,altered))).status,401);
  assert.equal((await api.guardBrick(req(alpha,final),beta.portalSlug,'amplifi')).ok,false);
  const created=await api.postFinal(req(alpha,final,initial()));assert.equal(created.status,200);
  const row=(await created.json()).record;assert.equal(row.state,'draft');
  const replay=await api.postFinal(req(alpha,final,initial()));assert.equal(replay.status,200);assert.equal((await replay.json()).record.id,row.id);
  assert.equal((await api.getFinal(req(beta,final+'?kind=amplifi&key=private-draft'))).status,404);
  const a=await api.getFinal(req(alpha,final+'?kind=amplifi&key=private-draft'));assert.equal(a.status,200);assert.equal((await a.json()).record.id,row.id);
  const before=state.writes;
  state.active[alpha.email]=false;
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi&key=private-draft'))).status,403);
  assert.equal((await api.postFinal(req(alpha,final,{...initial(),key:'denied'}))).status,403);
  assert.equal(state.writes,before);
  state.active[alpha.email]=true;state.roles[alpha.email]='viewer';
  assert.equal((await api.postFinal(req(alpha,final,{...initial(),key:'demoted'}))).status,400);
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi&key=private-draft'))).status,404);
  state.roles[alpha.email]='owner';state.orgActive=false;
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi'))).status,403);state.orgActive=true;
  state.enabled=state.enabled.filter((x:string)=>x!=='amplifi');
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi'))).status,403);state.enabled.push('amplifi');
  // Exercise actual final-family workflow handlers, not mocked outcome logic.
  for(const t of tenants)for(const kind of kinds){
   const key=kind==='training'?'run1-course':'run1-'+kind;
   const input={kind,action:'create',key,title:'Synthetic '+kind,body:'Local fixture content',visibility:'member',state:'published'};
   const first=await api.postFinal(req(t,final,input));assert.equal(first.status,200,kind);
   const firstRow=(await first.json()).record;
   const again=await api.postFinal(req(t,final,input));assert.equal(again.status,200,kind);assert.equal((await again.json()).record.id,firstRow.id);
   const fresh=await api.signSession({slug:t.portalSlug,orgId:t.organizationId,email:t.email,role:'owner'});
   const read=await api.getFinal(req(t,final+'?kind='+kind+'&key='+key,undefined,fresh));assert.equal(read.status,200,kind);assert.equal((await read.json()).record.id,firstRow.id);
   const bad=await api.postFinal(req(t,final,{...input,body:'Different content'}));assert.equal(bad.status,400,kind+' conflict');
  }
  const file=new FormData();file.set('kind','documents');file.set('file',new File(['local immutable document'],'fixture.txt',{type:'text/plain'}));
  const upload=await api.upload(req(alpha,'/api/portal/content/upload',file));assert.equal(upload.status,200);
  const doc=await upload.json();
  const downloaded=await api.download(req(alpha,doc.download));assert.equal(downloaded.status,200);assert.equal(await downloaded.text(),'local immutable document');
  assert.equal((await api.download(req(beta,doc.download))).status,404);
  state.roles[alpha.email]='viewer';assert.equal((await api.download(req(alpha,doc.download))).status,404);
  assert.equal((await api.upload(req(alpha,'/api/portal/content/upload',file))).status,403);state.roles[alpha.email]='owner';
  state.failWrite=true;
  const failure=await api.postFinal(req(alpha,final,{...initial(),key:'failed-write'}));assert.equal(failure.status,400);
  state.failWrite=false;
  assert.equal((await api.getFinal(req(alpha,final+'?kind=amplifi&key=failed-write'))).status,404);
  console.log(JSON.stringify({scope:'local-isolated-real-session-and-module-handlers',tenants:2,finalFamilyLifecycles:18,documentUploadDownload:true,revocation:true,roleDowngrade:true,entitlementRevocation:true,writeFailure:true,hostedAcceptance:false,productionAuthorized:false}));
 }finally{globalThis.fetch=nativeFetch;delete process.env.ADMIN_SESSION_SECRET;rmSync(root,{recursive:true,force:true});}
});
