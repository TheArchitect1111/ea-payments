// Read-only acceptance for the two already-published synthetic packages.
// No credential collection, session export, login, approval, publication, or mutation.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { CLIENT_CHECKS } from './verify-operational-evidence.mjs';
import { stat, mkdir, rename, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Use the same exact-release pins as Run 4, not an obsolete Preview hostname.
const release=JSON.parse(await readFile(new URL('../../config/closure/ea-646.json',import.meta.url),'utf8')).release;
const ORIGIN=release.origin, COMMIT=release.commit, deployment=release.deployment;
assert.match(ORIGIN,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
assert.match(COMMIT,/^[a-f0-9]{40}$/);assert.match(deployment,/^dpl_[A-Za-z0-9]+$/);
const BRANCH = 'ea/final-release-preview-20261205';
const tenants = [
  {name:'alpha', organizationId:'recEaFactoryPreviewAlpha', projectId:release.projects.alpha, sha256:release.hashes.alpha},
  {name:'beta', organizationId:'recEaFactoryPreviewBeta', projectId:release.projects.beta, sha256:release.hashes.beta},
].map(t=>({...t, slug:`ea-factory-preview-${t.name}`}));
const api=(t, id=t.projectId)=>`/api/portal/${t.slug}/factory-projects/${id}/delivery`;
const pagePath=t=>`/factory-preview/delivery/${t.slug}/${t.projectId}`;
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
const originPath=path=>{const u=new URL(path,ORIGIN);assert.equal(u.origin,ORIGIN);return u.href;};
function verifyBuild(b){assert.equal(b.commitSha,COMMIT);assert.equal(b.branch,BRANCH);assert.equal(b.environment,'preview');}
function verifySession(s,t){assert.equal(s.realm,'client');assert.equal(s.organizationId,t.organizationId);assert.equal(s.portalSlug,t.slug);}
function verifyDelivery(d,t){
  assert.equal(d.status,'published');assert.equal(d.sha256,t.sha256);assert.equal(digest(d.artifact),t.sha256);
  const a=JSON.parse(d.artifact);assert.equal(a.projectId,t.projectId);
  assert.ok(typeof a.title==='string' && a.title.length>0);
  assert.ok(Array.isArray(a.documents)&&a.documents.length>0);
  assert.equal(a.report.sourceCount,a.documents.length);
  for(const doc of a.documents){assert.equal(doc.visibility,'member');assert.equal(typeof doc.title,'string');assert.equal(typeof doc.body,'string');}
  assert.equal(d.maintenance?.status,'verified');assert.equal(d.maintenance?.sha256,t.sha256);
  return a;
}
function selfTest(){
  let count=0; const check=fn=>{fn();count++};
  const t=tenants[0], o=tenants[1];
  const a={projectId:t.projectId,title:'Synthetic sample',documents:[{key:'welcome',title:'Welcome',body:'Sample',visibility:'member'}],report:{sourceCount:1}};
  const artifact=JSON.stringify(a), sha256=digest(artifact), sample={...t,sha256};
  const d={status:'published',artifact,sha256,maintenance:{status:'verified',sha256}};
  check(()=>verifyBuild({commitSha:COMMIT,branch:BRANCH,environment:'preview'}));
  check(()=>assert.throws(()=>verifyBuild({commitSha:COMMIT,branch:BRANCH,environment:'production'})));
  check(()=>assert.throws(()=>verifyBuild({commitSha:'wrong',branch:BRANCH,environment:'preview'})));
  check(()=>verifySession({realm:'client',organizationId:t.organizationId,portalSlug:t.slug},t));
  check(()=>assert.throws(()=>verifySession({realm:'admin',organizationId:t.organizationId,portalSlug:t.slug},t)));
  check(()=>assert.throws(()=>verifySession({realm:'client',organizationId:o.organizationId,portalSlug:o.slug},t)));
  check(()=>assert.deepEqual(verifyDelivery(d,sample),a));
  check(()=>assert.throws(()=>verifyDelivery({...d,status:'approved'},sample)));
  check(()=>assert.throws(()=>verifyDelivery({...d,artifact:artifact+' '},sample)));
  check(()=>assert.throws(()=>verifyDelivery({...d,maintenance:{status:'verified',sha256:'wrong'}},sample)));
  check(()=>assert.throws(()=>verifyDelivery(d,{...sample,projectId:o.projectId})));
  check(()=>assert.throws(()=>originPath('https://example.invalid/')));
  check(()=>assert.equal(originPath(api(t)),ORIGIN+api(t)));
  check(()=>assert.notEqual(api(t,o.projectId),api(t)));
  check(()=>assert.equal(t.projectId,release.projects.alpha));
  check(()=>assert.equal(o.sha256,release.hashes.beta));
  check(()=>assert.notEqual(t.projectId,o.projectId));
  check(()=>assert.notEqual(t.sha256,o.sha256));
  console.log(`CLIENT-ONLY LOCAL ASSERTION TESTS: ${count}/${count} PASS (not hosted evidence)`);
}
const {values}=parseArgs({options:{'self-test':{type:'boolean'}}});
if(values['self-test']){selfTest();process.exit(0);}
const root=process.env.LOCALAPPDATA;
if(!root){console.error('BLOCKED: local Windows profile directory unavailable. No sign-in attempted.');process.exit(2);}
const output=join(root,'EA','FinalLaunch-512dfb84',`${Date.now()}-${randomUUID()}`);
await mkdir(output,{recursive:true});
const result={version:1,scope:'read-only-existing-client-sessions',origin:ORIGIN,commit:COMMIT,branch:BRANCH,startedAt:new Date().toISOString(),clientAcceptance:false,tenants:[]};
const save=async()=>{const dest=join(output,'client-acceptance.json'),tmp=dest+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(result,null,2)+'\n',{flag:'wx'});await rename(tmp,dest);};
await save();
let chromium;
try{({chromium}=await import('playwright'));}catch{console.error('BLOCKED: Playwright is not available in this repository.');process.exit(2);}
result.deployment=deployment;
result.cells={};
async function read(c,path,status,requests){
  const r=await c.request.get(originPath(path),{maxRedirects:0,timeout:15000});
  try{
    requests.push({path,status:r.status(),requestId:r.headers()['x-vercel-id']??null});
    assert.equal(r.status(),status);assert.match(r.headers()['content-type']??'',/^application\/json\b/);return await r.json();}finally{await r.dispose();}
}
async function checkTenant(t){
  const other=tenants.find(o=>o.name!==t.name);
  const e={tenant:t.name,projectId:t.projectId,sha256:t.sha256,status:'BLOCKED',checks:[],phase:'existing-client-profile'};
  result.tenants.push(e);await save();
  let c;
  const requests=[], trace=randomUUID(), checks={};
  async function record(name,observed){
    const path=trace+'-'+name+'.json';
    const raw=JSON.stringify({trace,tenant:t.name,projectId:t.projectId,commit:COMMIT,deployment,origin:ORIGIN,name,at:new Date().toISOString(),requests:requests.splice(0),observed});
    await writeFile(join(output,path),raw,{flag:'wx'});
    checks[name]={status:'PASS',path,sha256:digest(raw)};
    e.checks.push(name);e.observedChecks={...checks};await save();
  }
  try{
    const profile=join(root,'EA','FactoryPreviewProfiles',new URL(ORIGIN).hostname,`${t.name}-client`);
    assert.ok((await stat(join(profile,'Default','Preferences'))).isFile()); // Never create or sign in to a new profile.
    e.phase='open-existing-profile';
    c=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,serviceWorkers:'block'});
    // Do not forward credentials through redirects. Block non-read requests and third-party network traffic.
    await c.route('**/*',async route=>{
      if(new URL(route.request().url()).origin!==ORIGIN||!['GET','HEAD'].includes(route.request().method())){await route.abort();return;}
      try{const r=await route.fetch({headers:{...route.request().headers()},maxRedirects:0,timeout:15000});try{await route.fulfill({response:r});}finally{await r.dispose();}}catch{await route.abort().catch(()=>{});}
    });
    e.phase='build-pin';
    const build=await read(c,'/api/ops/build-info',200,requests);
    verifyBuild(build);
    await record('build-pin',{commit:build.commitSha,branch:build.branch,environment:build.environment});
    e.phase='authenticated-client-session';
    const session=await read(c,'/api/factory-preview/session',200,requests);
    verifySession(session,t);
    await record('client-session',{realm:session.realm,organizationId:session.organizationId,slug:session.portalSlug});
    e.phase='approved-delivery-readback';
    const d=(await read(c,api(t),200,requests)).delivery;
    const a=verifyDelivery(d,t);
    await record('published-hash-and-maintenance',{computed:digest(d.artifact),published:d.sha256,maintenance:d.maintenance.sha256,status:d.maintenance.status});
    e.phase='cross-tenant-denial';
    for(const path of [api(other),api(t,other.projectId)]){
      const denial=await read(c,path,404,requests);
      assert.deepEqual(denial,{error:'Delivery not found.'});
    }
    await record('cross-tenant-and-foreign-project-denied',{denials:2});
    e.phase='responsive-delivery';const p=await c.newPage();
    for(const width of [390,1440]){
      await p.setViewportSize({width,height:900});
      const res=await p.goto(originPath(pagePath(t)),{waitUntil:'domcontentloaded',timeout:30000});
      assert.equal(res?.status(),200);assert.equal(p.url(),originPath(pagePath(t)));
      assert.equal(await p.locator('main h1').innerText(),a.title);
      assert.deepEqual(await p.locator('main article h2').allTextContents(),a.documents.map(d=>d.title));
      assert.deepEqual(await p.locator('main article p').allTextContents(),a.documents.map(d=>d.body));
      assert.ok(await p.locator('main h1').isVisible());
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const screenshot=await p.locator('main').screenshot();
      requests.push({path:pagePath(t),status:res.status(),requestId:res.headers()['x-vercel-id']??null});
      await record('delivery-viewport-'+width,{width,documents:a.documents.length,mainPngSha256:createHash('sha256').update(screenshot).digest('hex'),scrollWidth:await p.evaluate(()=>document.documentElement.scrollWidth)});
    }
    assert.deepEqual(Object.keys(checks).sort(),[...CLIENT_CHECKS].sort());
    const cell=t.name+'/client';
    result.cells[cell]={cell,tenant:t.name,projectId:t.projectId,deliverySha256:t.sha256,scope:'hosted',status:'PASS',trace,completedAt:new Date().toISOString(),checks};
    e.phase='complete';e.status='PASS';
  }catch(err){e.code=['ENOENT','EACCES','ERR_ASSERTION'].includes(err.code)?err.code:'CHECK_BLOCKED';e.reason='Existing authorized client access or acceptance check unavailable; no sign-in attempted.';}
  finally{await c?.close().catch(()=>{e.closeFailed=true;});await save();}
}
// Sequential profile use avoids concurrent writes to the local evidence file. Failures do not
// prevent the other tenant from being checked. No publisher or administrator code is called.
for(const tenant of tenants)await checkTenant(tenant);
result.clientAcceptance=result.tenants.length===2&&result.tenants.every(t=>t.status==='PASS'&&!t.closeFailed);
result.finishedAt=new Date().toISOString();await save();
console.log(result.clientAcceptance?'CLIENT ACCEPTANCE PASS':'CLIENT ACCEPTANCE BLOCKED; no login, approval, or publication attempted');
console.log('Sanitized evidence: '+join(output,'client-acceptance.json'));
process.exitCode=result.clientAcceptance?0:2;
