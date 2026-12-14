// Invoke the existing certified installer against the exact isolated Airtable fixtures.
// This does not impersonate a customer, issue sessions, email, or use production providers.
// Keep the full 23-module installation journal in "installing" until People is ready.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const base='appS4r4NJnH5rntzg',origin='https://api.airtable.com';
assert(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&process.env.GITHUB_REF==='refs/heads/ea/run1-sandbox-provision-20261214');
assert(process.env.EA_CERTIFICATION_RUN_ENABLED==='true'&&process.env.AIRTABLE_API_KEY&&!process.env.VERCEL_ENV);
process.env.AIRTABLE_PAYMENTS_BASE_ID=base;
process.env.AIRTABLE_CREATIVE_STUDIO_TABLE='Creative Studio';
const tenants=[{organizationId:'recut3yovoStwkHxC',portalSlug:'ea-factory-preview-alpha',client:'recDIwBhDj0Wgf7u9',membership:'recaimQZU0GLFLZbw'},{organizationId:'rec4h536hDSt8eqtD',portalSlug:'ea-factory-preview-beta',client:'recJOz7cuNalllah2',membership:'recOhZmaEZSbAn65X'}];
const report:any={scope:'isolated-real-airtable-installation',source:process.env.GITHUB_SHA,tenants:[],productionAuthorized:false,hostedAcceptance:false};
mkdirSync('artifacts/run1-sandbox-install',{recursive:true});
const save=()=>writeFileSync('artifacts/run1-sandbox-install/install.json',JSON.stringify(report,null,2));
save();
const nativeFetch=globalThis.fetch;
let last=0;
async function rateFetch(input:any,init:any){
 const ms=Math.max(0,last+260-Date.now());if(ms)await delay(ms);last=Date.now();
 return nativeFetch(input,{...init,redirect:'error',signal:AbortSignal.timeout(20000)});
}
const headers={Authorization:'Bearer '+process.env.AIRTABLE_API_KEY};
async function get(path:string){
 const res=await rateFetch(origin+'/v0/'+base+'/'+path,{headers});
 if(!res.ok)throw Error('Sandbox preflight HTTP '+res.status);
 return res.json();
}
const idsByKey=new Map<string,string>();
const keys=new Map<string,string>();
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const artifact='scripts/final-launch/.run1-installer-bundle.mjs';
let phase='preflight';
try{
 for(const t of tenants){
  const o=await get('Organizations/'+t.organizationId),c=await get('Client%20Records/'+t.client),m=await get('Memberships/'+t.membership);
  assert.equal(o.id,t.organizationId);assert.equal(o.fields['Portal Slug'],t.portalSlug);assert.equal(o.fields['Client Record Id'],t.client);assert.equal(o.fields.Status,'Active');
  assert.equal(c.id,t.client);assert.equal(c.fields['Portal Slug'],t.portalSlug);assert.equal(c.fields['Portal Access Status'],'Active');assert.equal(m.id,t.membership);
  assert.equal(m.fields['Organization Id'],t.organizationId);assert.equal(m.fields['User Email'],c.fields.Email);assert.equal(m.fields.Status,'active');assert.equal(m.fields.Role,'owner');
  const query=new URLSearchParams({filterByFormula:"{Organization Id}='"+t.organizationId+"'",maxRecords:'100'});
  const e=await get('Entitlements?'+query);assert.equal(e.records.length,23);assert(e.records.every((x:any)=>x.fields.Status==='active'&&x.fields['Organization Id']===t.organizationId));
 }
 phase='load-real-installer';
 const b=await build({stdin:{contents:"export {MODULE_IDS} from './lib/modules/registry'; export {requireAssemblyPlan} from './lib/modules/assembly'; export {persistTenantInstall,loadTenantInstall} from './lib/modules/tenant-install'; export {installAdmittedModules,requireModuleProviders} from './lib/bricks/module-install'; export {readBrickRecord} from './lib/bricks/durable';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',packages:'external',plugins:[{name:'node-cli-server-marker',setup(b){b.onResolve({filter:/^server-only$/},()=>({path:'server-only',namespace:'marker'}));b.onLoad({filter:/.*/,namespace:'marker'},()=>({contents:'',loader:'js'}))}}]});
 writeFileSync(artifact,b.outputFiles[0].text);const api=await import('./.run1-installer-bundle.mjs');
 const plan=api.requireAssemblyPlan(api.MODULE_IDS);assert.equal(plan.admitted.length,23);
 const admitted=plan.admitted.filter((id:string)=>id!=='people');assert.equal(admitted.length,22);
 const installKey=(t:any,id:string)=>'module-install-'+id+'-'+hash(t.organizationId);
 for(const t of tenants){
  const list=['chassis-install-'+createHash('sha256').update(t.organizationId).digest('hex'),...admitted.filter((id:string)=>!['calendar','discovery'].includes(id)).map((id:string)=>installKey(t,id)),'calendar-install-'+hash(t.organizationId),'calendar-events-'+hash(t.organizationId),'discovery-install-'+hash(t.organizationId)];
  for(const key of list)keys.set('experience:'+key,t.organizationId);
 }
 // Only the exact Creative Studio records belonging to the two fixtures are reachable.
 globalThis.fetch=async(input:any,init:any={})=>{
  const u=new URL(String(input)),parts=u.pathname.split('/').map(decodeURIComponent);
  assert(u.origin===origin&&parts[1]==='v0'&&parts[2]===base&&parts[3]==='Creative Studio','Scope denied');
  const method=String(init.method??'GET').toUpperCase();
  if(method==='GET'){
   const match=u.searchParams.get('filterByFormula')?.match(/^\{Record Key\}='([^']+)'$/);
   assert(parts.length===4&&match&&keys.has(match[1]),'Unexpected read');
   const res=await rateFetch(input,init);
   if(res.ok){const data=await res.clone().json();assert(data.records.length<=1);for(const row of data.records){assert.equal(row.fields['Record Key'],match[1]);assert.equal(row.fields['Organization ID'],keys.get(match[1]));idsByKey.set(match[1],row.id)}}
   return res;
  }
  assert(['POST','PATCH'].includes(method),'Unexpected write method');
  const body=JSON.parse(init.body);
  const f=method==='POST'?body.records?.[0]?.fields:body.fields;
  assert(f&&keys.get(f['Record Key'])===f['Organization ID']&&f['Record Type']==='Experience','Unexpected write');
  if(method==='POST')assert(parts.length===4&&body.records.length===1);
  else assert(parts.length===5&&idsByKey.get(f['Record Key'])===parts[4]);
  return rateFetch(input,init);
 };
 phase='install-safe-module-subset';
 await api.requireModuleProviders(admitted,{calendar:{provider:'internal'},discovery:{brandName:'EA synthetic certification'}});
 for(const t of tenants){
  const scope={organizationId:t.organizationId,portalSlug:t.portalSlug};
  const row:any={tenant:t.portalSlug,installedModules:[],journal:'installing',people:'BLOCKED_NO_ISOLATED_PROVIDER'};report.tenants.push(row);save();
  const journal={...scope,version:1,requested:plan.requested,admitted:plan.admitted,brickIds:[],state:'installing'};
  const prior=await api.loadTenantInstall(t.organizationId);
  if(prior)assert.deepEqual(prior,journal,'Existing journal differs; refuse overwrite');
  else await api.persistTenantInstall(journal);
  await api.installAdmittedModules(scope,admitted,{calendar:{provider:'internal'},discovery:{brandName:'EA synthetic certification'}});
  for(const id of admitted){
   const k=id==='calendar'?'calendar-install-'+hash(t.organizationId):id==='discovery'?'discovery-install-'+hash(t.organizationId):installKey(t,id);
   const record=await api.readBrickRecord(scope,k);assert(record&&record.organizationId===t.organizationId&&record.portalSlug===t.portalSlug);
   if(!['calendar','discovery'].includes(id))assert.equal(record.moduleId,id);
   row.installedModules.push(id);save();
  }
  assert.equal((await api.loadTenantInstall(t.organizationId)).state,'installing');
  row.status='22_RECEIPTS_VERIFIED_NOT_FULL_INSTALLATION';save();
 }
 report.status='PARTIAL_INSTALLATION_VERIFIED';report.blocker='People requires an actual isolated Postgres provider; no production fallback';save();
 console.log(JSON.stringify({status:report.status,tenants:report.tenants.map((t:any)=>({tenant:t.tenant,receipts:t.installedModules.length,journal:t.journal})),blocker:report.blocker,productionAuthorized:false}));
}catch(e){report.status='BLOCKED';report.phase=phase;report.reason=e instanceof Error?e.name:'Unknown';save();console.error('Sandbox installation stopped safely at '+phase);process.exitCode=2;}
finally{globalThis.fetch=nativeFetch;rmSync(artifact,{force:true});}
