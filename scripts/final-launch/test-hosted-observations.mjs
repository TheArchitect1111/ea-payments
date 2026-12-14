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

import {admissible,observeProtected} from './protected-preflight.mjs';
const approved={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'TheArchitect1111/ea-payments',GITHUB_REF:'refs/heads/ea/final-launch-evidence-20261213',EA_CERTIFICATION_RUN_ENABLED:'true',VERCEL_AUTOMATION_BYPASS_SECRET:'synthetic-fixture-not-a-credential'};
assert(admissible(r,approved));assert(!admissible({...r,origin:'https://example.invalid'},approved));assert(!admissible(r,{...approved,EA_CERTIFICATION_RUN_ENABLED:'false'}));
let attempts=0;
const never=async()=>{attempts++;throw Error('must not fetch')};
assert.equal((await observeProtected(r,{...approved,VERCEL_AUTOMATION_BYPASS_SECRET:''},never)).reason,'EXISTING_AUTOMATION_CREDENTIAL_UNAVAILABLE');
assert.equal((await observeProtected(r,{...approved,GITHUB_REF:'refs/heads/main'},never)).reason,'OUTSIDE_EXISTING_AUTHORIZED_CI_SCOPE');
assert.equal(attempts,0);
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const wrong=await observeProtected(r,approved,async()=>{attempts++;return json({commitSha:r.commit,branch:'ea/final-release-preview-20261205',environment:'production'})});
assert.equal(wrong.reason,'EXACT_PREVIEW_NOT_ESTABLISHED');assert.equal(attempts,1);
attempts=0;let checkpoints=0;
const observed=await observeProtected(r,approved,async(url,init)=>{
 attempts++;assert.equal(new URL(url).origin,r.origin);assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.equal(init.headers['x-vercel-protection-bypass'],approved.VERCEL_AUTOMATION_BYPASS_SECRET);assert(!init.headers.cookie&&!init.headers.authorization);
 const path=new URL(url).pathname;
 if(path==='/api/ops/build-info')return json({commitSha:r.commit,branch:'ea/final-release-preview-20261205',environment:'preview'});
 if(path==='/api/health/factory-preview')return json({ready:true,check:'factory-preview-storage'});
 if(path==='/api/checkout/subscription')return json({testKey:true,testApi:false,generalMode:'test',webhookConfigured:true,isolatedStore:true,storeAccess:true,storage:{credentialScopeVerified:true},certificationCheckoutScope:false});
 if(path==='/api/factory-preview/session')return json({error:'Preview sign-in required.'},401);
 if(path==='/api/auth/whoami')return json({authenticated:false},401);
 if(path.endsWith('/delivery'))return json({error:'Preview MFA sign-in required.'},401);
 if(path==='/api/connect/qr')return new Response('<svg><path d="M0 0"/></svg>',{headers:{'content-type':'image/svg+xml'}});
 throw Error('unexpected route');
},()=>checkpoints++);
assert.equal(attempts,8);assert.equal(observed.observations.length,8);
assert.equal(observed.observations.filter(x=>x.outcome==='OBSERVED_PASS').length,7);
assert.equal(observed.observations.find(x=>x.name==='stripe-and-airtable-sandbox').outcome,'BLOCKED');
assert.equal(observed.productionAuthorized,false);assert.equal(observed.certificationCredit,0);assert.equal(checkpoints,9);assert(!JSON.stringify(observed).includes(approved.VERCEL_AUTOMATION_BYPASS_SECRET));
console.log('PASS authorized protected read-only producer: exact deployment, no session minting, no redirects, independent lane continuation, sanitized evidence, zero certification credit');

import {retainReadback,validateReadback,validateRun,validateArtifactList} from './readback-checkpoint.mjs';
const snap=JSON.parse(readFileSync('config/closure/ea-646-snapshot.json','utf8')).currentProtectedReadback;
const run={id:snap.run,status:'completed',conclusion:'success',head_sha:r.commit,head_branch:'ea/final-release-preview-20261205',event:'push',path:snap.workflow,run_attempt:1};
validateRun(run,r);assert.throws(()=>validateRun({...run,head_sha:'a'.repeat(40)},r));
validateArtifactList(Object.entries(snap.artifacts).map(([t,a])=>({...a,expired:false,name:'ea-workload-readback-'+r.commit+'-'+t})),r);
const at=new Date().toISOString();
function fixture(t){
 return {version:1,scope:'machine-readback-not-human-client-acceptance',tenant:t,projectId:r.projects[t],commit:r.commit,origin:r.origin,trace:(t==='alpha'?'a':'b').repeat(36),startedAt:at,finishedAt:at,status:'OBSERVED',certificationCredit:0,humanClientSessionVerified:false,browserRenderingVerified:false,
 observations:[{name:'exact-build',status:200,at,commit:r.commit},{name:'anonymous-denial',status:401,at},{name:'published-readback',status:200,at,projectId:r.projects[t],sha256:r.hashes[t],documentCount:1,maintenanceStatus:'verified'},{name:'opposite-tenant-denial',status:404,at},{name:'foreign-project-denial',status:404,at}]};
}
const checkpoint={scope:'authenticated-ci-machine-observations',release:r,runId:snap.run,certificationCredit:0,tenants:['alpha','beta'].map(t=>validateReadback(fixture(t),t,r))};
assert.equal(retainReadback(checkpoint,r).build.retained,true);
assert.throws(()=>retainReadback({...checkpoint,release:{...r,deployment:'dpl_wrong'}},r));
assert.throws(()=>validateReadback({...fixture('alpha'),certificationCredit:1},'alpha',r));
attempts=0;
const next=await observeProtected(r,approved,async(url,init)=>{
 attempts++;
 const path=new URL(url).pathname;
 if(path==='/api/ops/build-info'||path.endsWith('/delivery'))throw Error('must not repeat retained check');
 if(path==='/api/health/factory-preview')return json({ready:true,check:'factory-preview-storage'});
 if(path==='/api/checkout/subscription')return json({testKey:true,testApi:true,generalMode:'test',webhookConfigured:true,isolatedStore:true,storeAccess:true,storage:{credentialScopeVerified:true},certificationCheckoutScope:false});
 if(path==='/api/factory-preview/session')return json({error:'Preview sign-in required.'},401);
 if(path==='/api/auth/whoami')return json({authenticated:false},401);
 if(path==='/api/connect/qr')return new Response('<svg><path d="M0 0"/></svg>',{headers:{'content-type':'image/svg+xml'}});
 throw Error('unexpected route');
},()=>{},checkpoint);
assert.equal(attempts,5);assert.equal(next.observations.filter(x=>x.retained).length,3);assert(next.observations.every(x=>x.outcome==='OBSERVED_PASS'));
console.log('PASS protected-run checkpoint retention, pin validation and selective remaining hosted preflight');
