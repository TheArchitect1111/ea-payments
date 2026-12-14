import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {routes,pins,checkBuild,checkSession,canRead,routePath,checkView,classifyPublic,publicObservation} from './hosted-observations.mjs';
const contract=JSON.parse(readFileSync('config/closure/ea-646.json','utf8')),r=pins(contract);
const registry=readFileSync('lib/modules/registry.ts','utf8');
for(const [id,[path,role]] of Object.entries(routes)){
 const section=registry.match(new RegExp("id: '"+id+"',[\\s\\S]*?pathSegment: '([^']*)'"));
 assert(section,id);assert.equal(section[1],path);
 assert(section[0].includes("requiredRole: '"+role+"'"));
}
assert.equal(Object.keys(routes).length,23);
assert.equal(new Set(Object.keys(routes).flatMap(id=>['alpha','beta'].map(t=>routePath(t,id)))).size,46);
assert.throws(()=>routePath('customer','billing'));assert.throws(()=>routePath('alpha','../admin'));
assert.throws(()=>pins({...contract,release:{...r,origin:'https://example.com'}}));
assert(checkBuild({commitSha:r.commit,branch:'ea/final-release-preview-20261205',environment:'preview'},r));
assert(!checkBuild({commitSha:r.commit,branch:'ea/final-release-preview-20261205',environment:'production'},r));
const session={authenticated:true,session:{realm:'portal',orgId:'recEaFactoryPreviewAlpha',slug:'ea-factory-preview-alpha',role:'staff'}};
assert.equal(checkSession(session,'alpha'),'staff');assert.equal(checkSession(session,'beta'),null);
assert.equal(checkSession({...session,session:{...session.session,realm:'admin'}},'alpha'),null);
assert(canRead('staff','guest'));assert(!canRead('viewer','staff'));assert(!canRead('admin','owner'));
const view={status:200,exactPath:true,mainVisible:true,markerMatched:true,width:390,scrollWidth:390,pageErrors:0};
assert(checkView('dashboard',view,390));assert(!checkView('dashboard',{...view,markerMatched:false},390));assert(!checkView('dashboard',{...view,scrollWidth:400},390));assert(!checkView('dashboard',{...view,exactPath:false},390));
assert.equal(classifyPublic(302,'https://vercel.com/login',r.origin),'VERCEL_AUTH_REDIRECT');
assert.equal(classifyPublic(200,null,r.origin),'OTHER_RESPONSE_REVIEW');
const obs=await publicObservation(r,async(url,init)=>{assert.equal(url,r.origin+'/api/ops/build-info');assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert(!init.headers);return new Response(null,{status:401})});
assert.equal(obs.classification,'HTTP_401_DENIAL');assert.equal(obs.certificationCredit,0);
assert.equal((await publicObservation(r,async()=>{throw Error('network')})).classification,'TRANSPORT_UNAVAILABLE');
console.log('PASS 23 canonical routes, 46 tenant paths, exact build, role isolation, rendering checks, read-only anonymous admission and zero certification credit');
