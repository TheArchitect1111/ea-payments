// Node 24. Isolated route and policy tests only. No provider or hosted claims.
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,createHash } from 'node:crypto';
import { readFileSync,existsSync } from 'node:fs';
const root=new URL('../',import.meta.url);
const files=new Map([
 ['next/server',`export class NextRequest{}; export const NextResponse={json(body,init={}){const set=new Map();return {body,status:init.status||200,cookies:{set(c){set.set(c.name,c)},all:set}}}}`],
 ['@/lib/ea-auth-email',`export const sendAuthEmail=globalThis.__previewFixtures.send`],
 ['@/lib/factory-synthetic-project-store-loader.mjs',`export const factoryPreviewStoreFromEnvironment=async()=>globalThis.__previewFixtures.storage`],
 ['@/lib/factory-preview-workload',`export const FACTORY_PREVIEW_WORKLOAD_HEADER='x-fixture-workload';export function resolveFactoryPreviewClientWorkload(){throw Error('Workload path unexpected')}`],
 ['@/lib/factory-preview-delivery-artifact',`export const FactoryDeliveryAction={},buildFactoryDeliveryArtifact=()=>{throw Error('Writes forbidden')}`]
]);
const inbox=new Map(),rows=new Map();
globalThis.__previewFixtures={
 send:async({to,text})=>{assert.ok(to.endsWith('@example.test'));inbox.set(to,text.match(/code is ([A-Za-z0-9_-]{16})\./)[1]);return {ok:true}},
 storage:{async readDelivery(id,slug,{actor,organizationId}){
 const r=rows.get(id);return r&&r.slug===slug&&r.org===organizationId&&actor.email===r.email&&actor.role==='viewer'&&r.published?r.delivery:null
 },async close(){}}
};
const hooks=registerHooks({resolve(s,c,next){
 if(files.has(s))return {url:'data:text/javascript,'+encodeURIComponent(files.get(s)),shortCircuit:true};
 if(s.startsWith('@/'))s=new URL(s.slice(2),root).href;
 if(s.startsWith(root.href)&&!s.match(/\.(mjs|ts)$/))s+='.ts';
 return next(s,c)
}});
const {hashPassword}=await import('../lib/ea-password-hash.ts');
const {FACTORY_PREVIEW_CERTIFICATION_TENANTS:tenants}=await import('../lib/factory-preview-certification-tenants.ts');
const {authorizePortalRoute}=await import('../lib/modules/portal-request-authorization.ts');
const auth=await import('../app/api/factory-preview/session/route.ts');
const delivery=await import('../app/api/portal/[slug]/factory-projects/[projectId]/delivery/route.ts');
hooks.deregister();
const names=['alpha','beta'];
const passwords=names.map(()=>randomBytes(32).toString('hex'));
const users=names.map((name,i)=>({email:name+'@example.test',passwordHash:hashPassword(passwords[i])}));
Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',EA_FACTORY_PREVIEW_STORAGE:'1',
 EA_FACTORY_PREVIEW_IDENTITY_SECRET:randomBytes(48).toString('base64url'),
 EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify(Object.fromEntries(Object.values(tenants).map(t=>[t.organizationId,t.previewOrganizationId]))),
 EA_FACTORY_PREVIEW_IDENTITIES:JSON.stringify({alpha:users[0],beta:users[1]}),
 RESEND_API_KEY:'offline',RESEND_FROM_EMAIL:'ea@example.test',EA_AUTH_2FA_DISABLED:'0'});
const ledger=JSON.parse(readFileSync(new URL('config/module-certification-evidence.json',root)));
const registry=readFileSync(new URL('lib/modules/registry.ts',root),'utf8');
const modules=[...registry.matchAll(/id: '([^']+)',[^}]*?requiredRole: '([^']+)',\s*pathSegment: '([^']*)'/g)].map(m=>m.slice(1));
test('All registry routes and source evidence classes are present',()=>{
 assert.equal(modules.length,23);assert.equal(new Set(modules.map(m=>m[0])).size,23);
 assert.deepEqual(modules.map(m=>m[0]).sort(),Object.values(ledger.certificates).map(c=>c.moduleId).sort());
 for(const c of Object.values(ledger.certificates)){
  assert.equal(c.status,'certified');for(const k of ledger.requiredEvidenceClasses)assert.ok(c.evidence[k].tests.length)
 }
 for(const [, ,p] of modules)assert.ok(existsSync(new URL('app/portal/[slug]/'+(p?p+'/':'')+'page.tsx',root)),p)
});
function req(jar,body){return {cookies:jar,headers:new Headers({origin:'https://ea.example.test',host:'ea.example.test'}),nextUrl:new URL('https://ea.example.test'),json:async()=>body}}
const project=n=>'proj-syn-'+n+'-test';
for(const [i,name] of names.entries()){
 const {portalSlug:slug,organizationId:id,previewOrganizationId:org}=tenants[name];
 const other=names[1-i],email=users[i].email;
 const artifact=JSON.stringify({projectId:project(name),tenant:org,body:'Welcome '+name});
 rows.set(project(name),{slug,org,email,published:false,delivery:{artifact,sha256:createHash('sha256').update(artifact).digest('hex')}});
 for(const [moduleId,requiredRole] of modules)test(name+' '+moduleId+' portal authorization policy',()=>{
  const membership={userEmail:email,organizationId:id,status:'active',role:requiredRole};
  const input={routeSlug:slug,sessionSlug:slug,sessionOrgId:id,sessionEmail:email,organization:{id,status:'Active'},membership,requiredRole,syntheticAllowed:false};
  assert.equal(authorizePortalRoute(input).ok,true);
  for(const delta of [{routeSlug:tenants[other].portalSlug},{membership:null},{membership:{...membership,status:'inactive'}},{sessionOrgId:tenants[other].organizationId},{sessionEmail:users[1-i].email},{organization:{id,status:'Inactive'}}]){
   assert.equal(authorizePortalRoute({...input,...delta}).ok,false)
  }
  if(requiredRole!=='guest')assert.equal(authorizePortalRoute({...input,membership:{...membership,role:'guest'}}).ok,false)
 });
 test(name+' client sign-in, MFA, publication boundary and delivery isolation',async()=>{
  const jar=new Map();
  const post=async body=>{
   const r=await auth.POST(req(jar,body));
   for(const [k,c] of r.cookies.all){assert.ok(c.secure&&c.httpOnly);if(c.maxAge===0)jar.delete(k);else jar.set(k,c)}
   return r.status
  };
  const get=(routeSlug,projectId)=>delivery.GET(req(jar),{params:Promise.resolve({slug:routeSlug,projectId})});
  assert.equal((await get(slug,project(name))).status,401);
  assert.equal(await post({action:'start',realm:'client',email,password:passwords[i]}),200);
  assert.equal(auth.GET(req(jar)).status,401);
  assert.equal(await post({action:'verify',code:inbox.get(email)}),200);
  assert.equal(auth.GET(req(jar)).body.portalSlug,slug);
  assert.equal((await get(slug,project(name))).status,404);
  rows.get(project(name)).published=true;
  rows.get(project(other)).published=true;
  try{
   const own=await get(slug,project(name));assert.equal(own.status,200);
   assert.equal(own.body.delivery.artifact,artifact);
   assert.equal((await get(tenants[other].portalSlug,project(other))).status,404);
   assert.equal((await get(slug,project(other))).status,404)
  }finally{rows.get(project(other)).published=false;rows.get(project(name)).published=false}
 })
}
