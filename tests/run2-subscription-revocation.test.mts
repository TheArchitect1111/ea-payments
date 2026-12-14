import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtempSync,writeFileSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Real reconciliation, plan catalog, package sync, and portal module resolution.
// Only provider I/O and unused server/UI dependencies are replaced by local ports.
assert(!process.env.VERCEL_ENV&&!process.env.STRIPE_SECRET_KEY&&!process.env.AIRTABLE_API_KEY);
(process.env as Record<string,string|undefined>).NODE_ENV='production';
const dir=mkdtempSync(join(tmpdir(),'ea-run2-entitlement-'));
const disk=join(dir,'rows.json');writeFileSync(disk,'[]');
const state:any={disk,fail:false,drop:false,billingFail:false,billing:null,sequence:0};
(globalThis as any).__run2Local=state;
const mocks:Record<string,string>={
 'server-only':'',
 '@/lib/platform-store':"import {readFileSync,writeFileSync,renameSync} from 'node:fs';const s=globalThis.__run2Local;const read=()=>JSON.parse(readFileSync(s.disk,'utf8'));const write=x=>{writeFileSync(s.disk+'.tmp',JSON.stringify(x));renameSync(s.disk+'.tmp',s.disk)};export const platformStoreConfigured=()=>true;export const escapeAirtableString=s=>s.toLowerCase();export const syntheticOrgId=s=>'org_'+s;export async function platformQuery(table,formula,max){const org=formula.match(/\\\\{Organization Id\\\\}='([^']+)'/)?.[1];const m=formula.match(/LOWER\\\\(\\\\{Module Id\\\\}\\\\)='([^']+)'/)?.[1];if(!org)throw Error('unexpected query '+formula);return read().filter(r=>r.fields['Organization Id']===org&&(!m||r.fields['Module Id'].toLowerCase()===m)).slice(0,max)};export async function platformCreate(table,fields){if(s.fail)return null;const row={id:'recLOCAL'+(++s.sequence),fields};if(!s.drop)write([...read(),row]);return row};export async function platformUpdate(table,id,fields){if(s.fail)return null;const rows=read(),row=rows.find(r=>r.id===id);if(!row)return null;const saved={id,fields:{...row.fields,...fields}};if(!s.drop)write(rows.map(r=>r.id===id?saved:r));return saved};",
 '@/lib/organizations':"export async function findOrganizationByPortalSlug(){return null};export async function findOrganizationByStripeCustomerId(){return null};export async function getOrganizationById(){return globalThis.__run2Local.billing};export async function updateOrganizationBilling(id,input){const s=globalThis.__run2Local;if(s.billingFail)return null;return s.billing={id,...input}};",
 '@/lib/airtable':"export async function findPortalClientByEmail(){return {ok:false}};export async function getClientByPortalSlug(){return null};",
 '@/lib/pulse-bus':"export async function emitPulseEvent(){}",
 '@/lib/modules/tenant-install':"export async function loadTenantInstall(){return null}",
 '@/lib/modules/assembly':"export function requireAssemblyPlan(ids){return {admitted:ids}}",
 '@/lib/modules/resolve-portal-request-authorization':"export async function resolvePortalRequestAuthorization(){return {ok:false}}",
 '@/lib/ctp-submissions':"export async function getCtpSubmissionForPortal(){return null}",
 '@/lib/ea-portal-auth':"export const EA_PORTAL_COOKIE='local';export async function verifySession(){return null}",
 '@/lib/amanda-catherine/client-access':"export async function hasAmandaLearningAccess(){return false}",
 '@/lib/platform/capability-bootstrap':"export function mapModuleIdsToCapabilityIds(){return []}",
 'next/headers':"export async function cookies(){throw Error('Not used')}",
 'next/navigation':"export function notFound(){throw Error('notFound')} export function redirect(){throw Error('redirect')}",
};
const artifact='tests/.run2-subscription-revocation-bundle.mjs';
let api:any;
try{
 const b=await build({stdin:{contents:"export {applySubscriptionEntitlements,persistSubscriptionBilling,suspendAllSubscriptionEntitlements,handleSubscriptionLifecycle} from './lib/subscription-sync'; export {upsertEntitlement,listEntitlementsForOrg,syncPackageEntitlements} from './lib/entitlements'; export {ensurePackageEntitlements} from './lib/modules/ensure-package-entitlements'; export {resolveEnabledModuleIds} from './lib/modules/portal-modules'; export {getSubscriptionPlan} from './lib/subscription-catalog';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',packages:'external',plugins:[{name:'local-ports',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:mocks[a.path].replaceAll('\\\\','\\'),loader:'js',resolveDir:process.cwd()}));}}]});
 writeFileSync(artifact,b.outputFiles[0].text);api=await import(new URL('./'+artifact.split('/').at(-1),import.meta.url).href);
}finally{rmSync(artifact,{force:true})}
const nativeFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Network forbidden')};
const org='recRUN2ALPHA',other='recRUN2BETA',slug='run2-alpha';
const get=async(id=org)=>Object.fromEntries((await api.listEntitlementsForOrg(id)).map((r:any)=>[r.moduleId,r]));
test('paid plan state, downgrade, canceled replay, manual denial, login backfill and storage failures',async()=>{
 try{
  const social=api.getSubscriptionPlan('amplifi_social'),complete=api.getSubscriptionPlan('amplifi_complete');
  assert(social&&complete&&complete.moduleIds.includes('reports'));
  await api.upsertEntitlement({organizationId:other,moduleId:'amplifi',status:'active',source:'manual'});
  await api.ensurePackageEntitlements({orgId:org,slug,packagePurchased:'Amplifi',commerceOfferId:'amplifi_social'});
  assert.equal(Object.keys(await get()).length,0,'unpaid login may not grant purchased offer');
  await api.persistSubscriptionBilling(org,{stripeCustomerId:'cus_local',stripeSubscriptionId:'sub_local',planId:'amplifi_complete',status:'active'});
  await api.applySubscriptionEntitlements(org,'amplifi_complete','active');
  let r=await get();for(const m of complete.moduleIds){assert.equal(r[m].source,'subscription');assert.equal(r[m].status,'active')}
  const first=readFileSync(disk,'utf8');
  await api.applySubscriptionEntitlements(org,'amplifi_complete','active');
  assert.equal(readFileSync(disk,'utf8'),first,'identical replay must not mutate storage');
  await api.syncPackageEntitlements(org,social.moduleIds);
  assert.equal(readFileSync(disk,'utf8'),first,'backfill must preserve subscription ownership');
  await api.applySubscriptionEntitlements(org,'amplifi_social','active');
  r=await get();assert.equal(r.reports.status,'suspended');assert.equal(r.reports.source,'subscription');
  await api.upsertEntitlement({organizationId:org,moduleId:'settings',status:'suspended',source:'manual'});
  await api.applySubscriptionEntitlements(org,'amplifi_social','trialing');
  r=await get();assert.equal(r.settings.source,'manual');assert.equal(r.settings.status,'suspended');assert.equal(r.billing.status,'trial');
  await api.applySubscriptionEntitlements(org,'amplifi_social','canceled');
  await api.syncPackageEntitlements(org,social.moduleIds);
  await api.ensurePackageEntitlements({orgId:org,slug,packagePurchased:'Amplifi',commerceOfferId:'amplifi_social'});
  r=await get();for(const m of social.moduleIds)assert.equal(r[m].status,'suspended');
  const enabled=await api.resolveEnabledModuleIds({orgId:org,slug,packagePurchased:'Amplifi',commerceOfferId:'amplifi_social',role:'owner'});
  for(const m of social.moduleIds)assert(!enabled.has(m),m+' must not be granted by chassis defaults after explicit suspension');
  assert.equal((await get(other)).amplifi.status,'active');
  state.fail=true;await assert.rejects(()=>api.applySubscriptionEntitlements(org,'amplifi_social','active'),/write failed/);state.fail=false;
  state.drop=true;await assert.rejects(()=>api.applySubscriptionEntitlements(org,'amplifi_social','active'),/read-back failed/);state.drop=false;
  assert.equal((await get()).billing.status,'suspended');
  state.billingFail=true;await assert.rejects(()=>api.persistSubscriptionBilling(org,{stripeCustomerId:'cus_local',stripeSubscriptionId:'sub_local',planId:'amplifi_social',status:'active'}),/billing write failed/);state.billingFail=false;
  await api.applySubscriptionEntitlements(org,'amplifi_social','active');
  await api.suspendAllSubscriptionEntitlements(org);
  assert((Object.values(await get()) as any[]).every(r=>r.status==='suspended'));
  console.log(JSON.stringify({scope:'isolated real subscription and entitlement handlers',unpaidLoginDenied:true,repeatIdempotent:true,packageBackfillCannotReactivate:true,planDowngrade:true,manualDenialPreserved:true,cancelRevocation:true,chassisDefaultsCannotOverrideDenial:true,otherTenantUnchanged:true,failedWriteRejected:true,falseWriteReadbackRejected:true,billingFailureRejected:true,suspensionReadback:true,liveProviderVerified:false,productionAuthorized:false}));
 }finally{globalThis.fetch=nativeFetch;rmSync(dir,{recursive:true,force:true})}
});
