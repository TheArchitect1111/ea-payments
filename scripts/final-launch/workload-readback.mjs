// Machine verification only. Never creates a human session or requests credentials.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {save} from '../../lib/ea-principal/closure.mjs';
const releaseBranch='ea/final-release-preview-20261205';
const project={alpha:'proj-syn-alpha-bricks-20261212-e886edb4',beta:'proj-syn-beta-bricks-20261212-e886edb4'};
const expected={alpha:'d49d0df91a6418c8fbb01b47686203acfc2408e4876bd534975795b8e5abdf32',beta:'d51406d5637cebcd3e20d34812d1c4098d7149d5e45419ade233112e646f532b'};
const hash=value=>createHash('sha256').update(value).digest('hex');
const path=(t,id=project[t])=>'/api/portal/ea-factory-preview-'+t+'/factory-projects/'+id+'/delivery';
export function verifyPublished(v,t){
 const d=v?.delivery;
 assert.equal(d?.status,'published');assert.equal(d.sha256,expected[t]);assert.equal(hash(d.artifact),expected[t]);
 const a=JSON.parse(d.artifact);assert.equal(a.projectId,project[t]);assert.equal(a.report.tenant,'org_preview_ea-factory-'+t);
 assert(Array.isArray(a.documents)&&a.documents.length>0&&a.documents.every(x=>x.visibility==='member'));
 assert.equal(a.report.sourceCount,a.documents.length);
 assert.equal(d.maintenance?.status,'verified');assert.equal(d.maintenance.sha256,expected[t]);
 return {projectId:project[t],sha256:d.sha256,documentCount:a.documents.length,maintenanceStatus:d.maintenance.status};
}
export async function runReadback({env=process.env,fetcher=fetch,checkpoint=()=>{}}={}){
 const branch=env.GITHUB_REF==='refs/heads/ea/dual-launch-integration-20261215'?'ea/dual-launch-integration-20261215':releaseBranch;
 const t=env.TENANT,origin=env.CERT_ORIGIN,sha=env.GITHUB_SHA;
 const report={version:1,scope:'machine-readback-not-human-client-acceptance',tenant:t,projectId:project[t],commit:sha,origin,trace:randomUUID(),startedAt:new Date().toISOString(),observations:[],certificationCredit:0,status:'BLOCKED'};
 const finish=()=>{report.finishedAt=new Date().toISOString();checkpoint(report);return report};
 const saveCheck=(name,value)=>{report.observations.push({name,at:new Date().toISOString(),...value});checkpoint(report)};
 let phase='configuration';
 try{
  assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&env.GITHUB_REF==='refs/heads/'+branch&&env.GITHUB_REF_PROTECTED==='true'&&env.GITHUB_EVENT_NAME==='push');
  assert(Object.hasOwn(project,t));assert.match(origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);assert.match(sha,/^[a-f0-9]{40}$/);
  const secret=env.VERCEL_AUTOMATION_BYPASS_SECRET;assert(secret);
  const read=async(p,token)=>fetcher(origin+p,{method:'GET',headers:{'x-vercel-protection-bypass':secret,...(token?{'x-ea-factory-workload-token':token}:{})},redirect:'manual',signal:AbortSignal.timeout(20000)});
  async function response(p,token,status){
   const res=await read(p,token);
   if(res.status!==status){report.failureHttp={phase,expected:status,actual:res.status};checkpoint(report);}
   assert.equal(res.status,status);
   assert.match(res.headers.get('content-type')??'',/^application\/json\b/);
   return {body:await res.json(),status:res.status};
  }
  phase='build';
  const {body:b}=await response('/api/ops/build-info',null,200);
  assert.equal(b.commitSha,sha);assert.equal(b.branch,branch);assert.equal(b.environment,'preview');
  saveCheck('exact-build',{status:200,commit:sha});
  phase='anonymous-denial';
  const anon=await response(path(t),null,401);assert.equal(anon.body.error,'Preview MFA sign-in required.');
  saveCheck('anonymous-denial',{status:401});
  phase='workload-identity';
  const issuer=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  assert.equal(issuer.protocol,'https:');assert(!issuer.username&&!issuer.password);
  issuer.searchParams.set('audience',origin+'/factory-preview/readback/'+sha);
  assert(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
  const issued=await fetcher(issuer.href,{method:'GET',headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(issued.status,200);const {value:token}=await issued.json();assert(typeof token==='string'&&token.length>0&&token.length<=8192);
  phase='published-readback';
  const own=await response(path(t),token,200);
  saveCheck('published-readback',{status:200,...verifyPublished(own.body,t)});
  phase='opposite-tenant-denial';
  const other=t==='alpha'?'beta':'alpha';
  const denied=await response(path(other),token,404);assert.equal(denied.body.error,'Delivery not found.');
  saveCheck('opposite-tenant-denial',{status:404});
  phase='foreign-project-denial';
  const foreign=await response(path(t,project[other]),token,404);assert.equal(foreign.body.error,'Delivery not found.');
  saveCheck('foreign-project-denial',{status:404});
  report.status='OBSERVED';report.humanClientSessionVerified=false;report.browserRenderingVerified=false;
 }catch{report.reason=phase+'-unavailable-or-failed'}
 return finish();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const tenant=process.env.TENANT;
 if(!Object.hasOwn(project,tenant))throw Error('Unexpected tenant');
 const out='artifacts/ea-workload-readback/'+tenant+'.json';
 const report=await runReadback({checkpoint:r=>save(out,r)});
 console.log(JSON.stringify({tenant,status:report.status,reason:report.reason??null,failureHttp:report.failureHttp??null,observations:report.observations.map(x=>({name:x.name,status:x.status})),certificationCredit:0}));
 if(report.status!=='OBSERVED')process.exitCode=2;
}
