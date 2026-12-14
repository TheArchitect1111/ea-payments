// Import the exact protected-branch workflow's two successful readback artifacts.
// No credentials, synthetic human sessions, writes or operational signatures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {save} from '../../lib/ea-principal/closure.mjs';
export const runId=49338500119;
const branch='ea/final-release-preview-20261205';
const workflow='.github/workflows/ea-factory-preview-readback.yml';
const artifactIds={alpha:16781199010,beta:16781364058};
const artifactDigests={alpha:'sha256:b003c2306bf7164ccb24313447c26e3ecccab7ffd6b66e78f6e5e50e2ed8d2fc',beta:'sha256:72525ade19672d55d1c23bb6d3f8e2125a1b09808f239e3ba7a3d3dadda316f8'};
export function validateRun(run,r){
 assert.equal(run.id,runId);assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');
 assert.equal(run.head_sha,r.commit);assert.equal(run.head_branch,branch);assert.equal(run.event,'push');assert.equal(run.path,workflow);assert.equal(run.run_attempt,1);
}
export function validateArtifactList(rows,r){
 for(const t of ['alpha','beta']){
  const artifact=rows.find(a=>a.id===artifactIds[t]);
  assert.equal(artifact?.expired,false);assert.equal(artifact.name,'ea-workload-readback-'+r.commit+'-'+t);assert.equal(artifact.digest,artifactDigests[t]);
 }
}
export function validateReadback(report,t,r){
 assert.equal(report?.version,1);assert.equal(report.scope,'machine-readback-not-human-client-acceptance');assert.equal(report.status,'OBSERVED');
 assert.equal(report.tenant,t);assert.equal(report.projectId,r.projects[t]);assert.equal(report.commit,r.commit);assert.equal(report.origin,r.origin);
 assert.equal(report.certificationCredit,0);assert.equal(report.humanClientSessionVerified,false);assert.equal(report.browserRenderingVerified,false);
 assert.match(report.trace,/^[a-f0-9-]{36}$/);assert(Number.isFinite(Date.parse(report.startedAt)));assert(Number.isFinite(Date.parse(report.finishedAt)));
 assert.equal(report.observations.length,5);
 const names=['exact-build','anonymous-denial','published-readback','opposite-tenant-denial','foreign-project-denial'];
 assert.deepEqual(report.observations.map(o=>o.name),names);
 assert.deepEqual(report.observations.map(o=>o.status),[200,401,200,404,404]);
 assert(report.observations.every(o=>Number.isFinite(Date.parse(o.at))&&Date.parse(o.at)>=Date.parse(report.startedAt)&&Date.parse(o.at)<=Date.parse(report.finishedAt)));
 const [build,anon,read]=report.observations;assert.equal(build.commit,r.commit);
 assert.equal(read.projectId,r.projects[t]);assert.equal(read.sha256,r.hashes[t]);assert(Number.isSafeInteger(read.documentCount)&&read.documentCount>0);assert.equal(read.maintenanceStatus,'verified');
 return {tenant:t,trace:report.trace,runId,artifactId:artifactIds[t],artifactDigest:artifactDigests[t],startedAt:report.startedAt,finishedAt:report.finishedAt,
  observations:report.observations.map(({name,status,at,commit,projectId,sha256,documentCount,maintenanceStatus})=>({name,status,at,...(commit?{commit}:{}),...(projectId?{projectId,sha256,documentCount,maintenanceStatus}:{})}))};
}
export function retainReadback(checkpoint,r){
 assert.equal(checkpoint.scope,'authenticated-ci-machine-observations');assert.deepEqual(checkpoint.release,r);assert.equal(checkpoint.runId,runId);
 assert.equal(checkpoint.certificationCredit,0);
 const rows=checkpoint.tenants;assert.equal(rows.length,2);assert.deepEqual(rows.map(x=>x.tenant),['alpha','beta']);assert.notEqual(rows[0].trace,rows[1].trace);
 for(const t of ['alpha','beta']){
  const row=rows.find(x=>x.tenant===t);
  assert.equal(row.artifactId,artifactIds[t]);assert.equal(row.artifactDigest,artifactDigests[t]);assert.equal(row.runId,runId);
  validateReadback({version:1,scope:'machine-readback-not-human-client-acceptance',status:'OBSERVED',tenant:t,projectId:r.projects[t],commit:r.commit,origin:r.origin,certificationCredit:0,humanClientSessionVerified:false,browserRenderingVerified:false,trace:row.trace,startedAt:row.startedAt,finishedAt:row.finishedAt,observations:row.observations},t,r);
 }
 const from=(row,o)=>({at:o.at,status:o.status,outcome:'OBSERVED_PASS',retained:true,sourceRun:runId,sourceTrace:row.trace,sourceArtifactId:row.artifactId});
 return {
  build:{...from(rows[0],rows[0].observations[0]),identityMatched:true},
  denials:Object.fromEntries(rows.map(row=>[row.tenant,{...from(row,row.observations[1]),applicationDenied:true}]))
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const dir=process.argv[2];assert(dir);
 const r=JSON.parse(readFileSync('config/closure/ea-646.json','utf8')).release;
 const read=path=>JSON.parse(readFileSync(resolve(dir,path),'utf8'));
 validateRun(read('run.json'),r);validateArtifactList(read('artifacts.json').artifacts,r);
 const checkpoint={version:1,scope:'authenticated-ci-machine-observations',release:r,runId,certificationCredit:0,productionAuthorized:false,
  tenants:['alpha','beta'].map(t=>validateReadback(read(t+'/'+t+'.json'),t,r))};
 retainReadback(checkpoint,r);
 save('artifacts/ea-646/readback-checkpoint.json',checkpoint);
 console.log('Retained 10 exact-deployment machine observations from successful protected CI run '+runId+'; no signed certification credit.');
}
