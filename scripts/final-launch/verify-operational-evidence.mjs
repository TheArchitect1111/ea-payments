#!/usr/bin/env node
import {releaseBranch} from './release-target.mjs';
// Offline acceptance verifier. A report is not a production authorization.
// A trusted, independently provisioned Ed25519 key signs the exact manifest bytes.
// Never accept a signing key, target commit or origin supplied by the evidence bundle.
import assert from 'node:assert/strict';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

export const MODULES = ['dashboard','pulse','simplifi','amplifi','connect','update-hub','training','landing','discovery','documents','messaging','calendar','events','resources','ask','billing','settings','ctp','member','people','intake','applications','reports'];
export const MODULE_CHECKS = ['route-render','responsive-ui','authorization-tenant-isolation','durable-persistence','dependency-integration-readiness','success-empty-failure-states','observability','rollback-disable','business-lifecycle','immutable-version-fingerprint'];
export const CLIENT_CHECKS = ['client-session','build-pin','published-hash-and-maintenance','cross-tenant-and-foreign-project-denied','delivery-viewport-390','delivery-viewport-1440'];
export const GATES = {
 'commercial-acquisition':['landing','connect','intake-consent','contact-readback','lead-attribution','tenant-isolation','cleanup'],
 'commercial-fulfillment':['sandbox-payment','signed-webhook','replay-once','entitlement','failed-payment-denial','refund-revocation','cleanup'],
 'commercial-delivery':['approved-assets','private-draft','personalization','welcome-kit','client-readback','delivery-integrity','interruption-recovery','cost-and-intervention-accounting'],
 'recovery':['restore','rollback','alert-delivery','scheduler','maintenance','production-test-route-denial']
};
const SHA=/^[a-f0-9]{64}$/, COMMIT=/^[a-f0-9]{40}$/, HOST=/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/;
const hash=b=>createHash('sha256').update(b).digest('hex');
const check=(ok,message)=>{if(!ok)throw new Error(message)};
function exactKeys(actual,expected,where){
 check(actual&&typeof actual==='object'&&!Array.isArray(actual),where+': object required');
 assert.deepEqual(Object.keys(actual).sort(),[...expected].sort(),where+': missing or unexpected checks');
}
function strictFile(root,name){
 check(typeof name==='string'&&/^[a-zA-Z0-9._/-]+$/.test(name)&&!isAbsolute(name)&&!name.split('/').includes('..'),'unsafe evidence path');
 const full=realpathSync(resolve(root,name)), rel=relative(root,full);
 check(rel&&!rel.startsWith('..')&&!isAbsolute(rel),'evidence path outside bundle');
 const s=statSync(full);check(s.isFile()&&s.size>0&&s.size<=20*1024*1024,'invalid evidence file');
 return readFileSync(full);
}
export function expectedCells(){
 return Object.fromEntries([
  ...['alpha','beta'].flatMap(t=>MODULES.map(m=>[t+'/module/'+m,MODULE_CHECKS])),
  ...['alpha','beta'].map(t=>[t+'/client',CLIENT_CHECKS]),
  ...['alpha','beta'].flatMap(t=>Object.entries(GATES).filter(([g])=>g!=='recovery').map(([g,checks])=>[t+'/'+g,checks])),
  ['shared/recovery',GATES.recovery]
 ]);
}
export function verifyBundle(options){return verifyManifest(false,options)}
export function verifyCheckpoint(options){return verifyManifest(true,options)}
function verifyManifest(partial,{directory,publicKey,expectedCommit,expectedOrigin,expectedDeployment,expectedTree,expectedProjects,expectedDeliveryHashes}){
 check(COMMIT.test(expectedCommit)&&COMMIT.test(expectedTree)&&HOST.test(expectedOrigin)&&/^dpl_[A-Za-z0-9]+$/.test(expectedDeployment),'invalid independently provided release pin');
 exactKeys(expectedProjects,['alpha','beta'],'trusted project map');
 exactKeys(expectedDeliveryHashes,['alpha','beta'],'trusted delivery hash map');
 for(const t of ['alpha','beta']){
  check(/^proj-syn-[a-z0-9][a-z0-9-]{2,62}$/.test(expectedProjects[t]),'invalid trusted synthetic project');
  check(SHA.test(expectedDeliveryHashes[t]),'invalid trusted delivery hash');
 }
 check(expectedProjects.alpha!==expectedProjects.beta,'projects must be distinct');
 const root=realpathSync(directory);
 const manifest=strictFile(root,'manifest.json'), sig=strictFile(root,'manifest.sig');
 check(/^-----BEGIN PUBLIC KEY-----/.test(String(publicKey)),'expected public verification key');
 const key=createPublicKey(publicKey);
 check(key.asymmetricKeyType==='ed25519'&&sig.length===64&&verify(null,manifest,key,sig),'untrusted or altered manifest signature');
 const m=JSON.parse(manifest.toString('utf8'));
 check(m.version===1&&m.scope==='protected-preview-operational-evidence'&&m.synthetic===true,'wrong evidence scope');
 check(m.commit===expectedCommit&&m.tree===expectedTree&&m.origin===expectedOrigin&&m.deployment===expectedDeployment,'release pin mismatch');
 check(m.branch===releaseBranch({commit:expectedCommit,tree:expectedTree,origin:expectedOrigin,deployment:expectedDeployment,projects:expectedProjects,hashes:expectedDeliveryHashes}),'wrong branch');
 check(m.projects.alpha===expectedProjects.alpha&&m.projects.beta===expectedProjects.beta,'project pin mismatch');
 const completed=Date.parse(m.completedAt);check(Number.isFinite(completed)&&completed<=Date.now()+60000,'invalid completion time');
 const cells=expectedCells();
 if(partial){
  check(m.cells&&typeof m.cells==='object'&&!Array.isArray(m.cells)&&Object.keys(m.cells).length>0,'empty checkpoint');
  for(const id of Object.keys(m.cells))check(Object.hasOwn(cells,id),'unknown cell');
 }else exactKeys(m.cells,Object.keys(cells),'acceptance cells');
 const traces=new Set(),files=new Set(),digests=new Set();
 for(const [id,checks] of Object.entries(cells)){
  if(partial&&!Object.hasOwn(m.cells,id))continue;
  const row=m.cells[id];
  check(row?.status==='PASS'&&row.scope==='hosted'&&row.cell===id,'not a hosted PASS: '+id);
  const tenant=id.split('/')[0];
  check(row.tenant===tenant&&row.projectId===(tenant==='shared'?null:expectedProjects[tenant]),'tenant/project mismatch: '+id);
  check(typeof row.trace==='string'&&/^[A-Za-z0-9._:-]{8,128}$/.test(row.trace)&&!traces.has(row.trace),'missing or reused trace: '+id);traces.add(row.trace);
  const at=Date.parse(row.completedAt);check(Number.isFinite(at)&&at<=completed,'invalid cell completion: '+id);
  if(id.endsWith('/client'))check(row.deliverySha256===expectedDeliveryHashes[tenant],'delivery hash mismatch: '+id);
  const names=partial?Object.keys(row.checks??{}):checks;
  check(names.length>0&&names.every(name=>checks.includes(name)),'unknown or empty checks');
  exactKeys(row.checks,names,id);
  for(const name of names){
   const ev=row.checks[name];
   check(ev?.status==='PASS'&&SHA.test(ev.sha256)&&typeof ev.path==='string'&&!files.has(ev.path)&&!digests.has(ev.sha256),'missing or reused evidence: '+id+'/'+name);
   const content=strictFile(root,ev.path);check(hash(content)===ev.sha256,'evidence digest mismatch: '+id+'/'+name);
   // The independent reviewer signs the per-check result and raw evidence digest;
   // raw evidence format is intentionally opaque. A signature attests reviewer
   // judgment; it does not independently prove that a browser or provider ran.
   files.add(ev.path);digests.add(ev.sha256);
  }
 }
 if(partial)return {status:'VERIFIED_CHECKPOINT_ONLY',productionAuthorized:false,manifestSha256:hash(manifest),
  checks:Object.entries(m.cells).flatMap(([id,row])=>Object.keys(row.checks).map(name=>id+'/'+name))};
 return {status:'VERIFIED_SIGNED_PREVIEW_EVIDENCE',sourceCommit:m.commit,tree:m.tree,deployment:m.deployment,origin:m.origin,hostedModuleCells:46,clientCells:2,commercialCells:6,recoveryCells:1,verifiedEvidenceFiles:files.size,manifestSha256:hash(manifest),reviewerKeySha256:hash(key.export({type:'spki',format:'der'})),productionAuthorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const {values:v}=parseArgs({options:{bundle:{type:'string'},'trusted-key':{type:'string'},commit:{type:'string'},tree:{type:'string'},origin:{type:'string'},deployment:{type:'string'},'alpha-project':{type:'string'},'beta-project':{type:'string'},'alpha-delivery-sha':{type:'string'},'beta-delivery-sha':{type:'string'}}});
  check(v.bundle&&v['trusted-key'],'bundle and independently provisioned trusted key are required');
  const bundleRoot=realpathSync(v.bundle), keyPath=realpathSync(v['trusted-key']), rel=relative(bundleRoot,keyPath);
  check(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel),'trusted key must be outside evidence bundle');
  console.log(JSON.stringify(verifyBundle({directory:bundleRoot,publicKey:readFileSync(keyPath),expectedCommit:v.commit,expectedTree:v.tree,expectedOrigin:v.origin,expectedDeployment:v.deployment,expectedProjects:{alpha:v['alpha-project'],beta:v['beta-project']},expectedDeliveryHashes:{alpha:v['alpha-delivery-sha'],beta:v['beta-delivery-sha']}}),null,2));
 }catch(e){console.error('RELEASE EVIDENCE BLOCKED: '+e.message);process.exitCode=1;}
}
