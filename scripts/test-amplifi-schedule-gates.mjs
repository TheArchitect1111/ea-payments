import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mocks = {
  'next/server': `export const NextResponse = { json: (body, init) => new Response(JSON.stringify(body), { status: init?.status || 200 }) };`,
  '@/lib/api/portal-route': `export async function guardPortalApi(){return globalThis.fixture.auth}
export function portalApiUnauthorized(a){return new Response('',{status:a.status})}
export function portalTenant(s){return {organizationId:s.orgId,portalSlug:s.slug}}`,
  '@/lib/amplifi-plan-guard': `export async function guardAmplifiCapability(){return {allowed:globalThis.fixture.paid}}`,
  '@/lib/creative-studio/campaign-store': `export async function saveCampaignDurably(c){const f=globalThis.fixture; f.writes++; f.saved=structuredClone(c); return {campaign:c,durable:f.durable}}`,
  '@/lib/creative-studio/persistence': `export async function loadStudioRecordFromAirtable(){const f=globalThis.fixture; return f.writes ? (f.corrupt?null:f.saved) : f.campaign}`,
  '@/lib/amplifi-campaign-command': `export function findPortfolioScheduleConflicts(){return []}`
};
const compiled=await build({
  entryPoints:['app/api/portal/amplifi/campaigns/[id]/schedule/route.ts'],
  bundle:true,write:false,platform:'node',format:'esm',
  plugins:[{name:'isolated-ports',setup(b){
    b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:undefined);
    b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js'}));
  }}]
});
const {POST}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const body={approvedPostIndexes:[0,1,2,3,4],schedule:Object.fromEntries(Array.from({length:5},(_,i)=>[i,'2099-01-01T12:00:00Z'])),timezone:'UTC'};
function reset(){
  globalThis.fixture={
    auth:{ok:true,session:{slug:'synthetic',orgId:'synthetic-org',role:'owner',email:'owner@example.invalid'}},
    paid:true,durable:true,corrupt:false,writes:0,
    campaign:{id:'fixture',source:'amplifi-portal',portalSlug:'synthetic',organizationId:'synthetic-org',architecture:{mode:'single'},assets:Array.from({length:5},(_,i)=>({id:'asset-'+i,type:'social-facebook',status:'draft',portfolioPostIndex:i,previewTitle:'Post '+i,previewBody:'Fixture',approval:{status:'not-requested'}}))}
  };
  return globalThis.fixture;
}
const run=async (b=body)=>POST(new Request('https://example.invalid/schedule',{method:'POST',body:JSON.stringify(b)}),{params:Promise.resolve({id:'fixture'})});
let f=reset(); f.auth={ok:false,status:401}; assert.equal((await run()).status,401); assert.equal(f.writes,0);
console.log('UNAUTHENTICATED: PASS');
f=reset();f.auth.session.role='viewer';assert.equal((await run()).status,403);assert.equal(f.writes,0);
console.log('READ ONLY ROLE: PASS');
f=reset();f.paid=false;assert.equal((await run()).status,403);assert.equal(f.writes,0);
console.log('FREE PLAN DENIAL: PASS');
f=reset();f.campaign.organizationId='other';assert.equal((await run()).status,404);assert.equal(f.writes,0);
console.log('TENANT ISOLATION: PASS');
f=reset();assert.equal((await run({...body,approvedPostIndexes:[0,1,2,3]})).status,400);assert.equal(f.writes,0);
console.log('INCOMPLETE APPROVAL: PASS');
f=reset();f.campaign.assets[0].status='published';assert.equal((await run()).status,409);assert.equal(f.writes,0);
console.log('PUBLISHED ASSET REPLAY: PASS');
f=reset();f.durable=false;assert.equal((await run()).status,503);
console.log('FAILED DURABLE WRITE: PASS');
f=reset();f.corrupt=true;assert.equal((await run()).status,503);
console.log('FAILED READ-BACK: PASS');
f=reset();const result=await run();assert.equal(result.status,200);assert.equal((await result.json()).scheduledAssets,5);assert.equal(f.writes,1);assert.ok(f.saved.assets.every(a=>a.status==='scheduled'&&a.approval.status==='approved'&&a.schedule.publishAt==='2099-01-01T12:00:00.000Z'));
console.log('AUTHORIZED DURABLE SCHEDULE: PASS');
console.log('SCHEDULING ISOLATED CONTRACT: PASS');
