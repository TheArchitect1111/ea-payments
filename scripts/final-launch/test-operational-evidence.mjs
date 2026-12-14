import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyBundle,expectedCells} from './verify-operational-evidence.mjs';

const root=mkdtempSync(join(tmpdir(),'ea-evidence-fixture-'));
try {
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const args={directory:root,publicKey:publicKey.export({type:'spki',format:'pem'}),expectedCommit:'a'.repeat(40),expectedTree:'b'.repeat(40),expectedOrigin:'https://ea-payments-fixture-the-architects-projects-cc813778.vercel.app',expectedDeployment:'dpl_fixture',expectedProjects:{alpha:'proj-syn-alpha-fixture',beta:'proj-syn-beta-fixture'},expectedDeliveryHashes:{alpha:'c'.repeat(64),beta:'d'.repeat(64)}};
 const completedAt=new Date().toISOString();
 const manifest={version:1,scope:'protected-preview-operational-evidence',synthetic:true,commit:args.expectedCommit,tree:args.expectedTree,origin:args.expectedOrigin,deployment:args.expectedDeployment,branch:'ea/final-release-preview-20261205',projects:args.expectedProjects,completedAt,cells:{}};
 mkdirSync(join(root,'proof'));
 let index=0;
 for(const [id,checks] of Object.entries(expectedCells())){
  const tenant=id.split('/')[0], row={cell:id,tenant,projectId:args.expectedProjects[tenant]??null,status:'PASS',scope:'hosted',trace:'fixture-trace-'+(++index),completedAt,checks:{}};
  if(id.endsWith('/client'))row.deliverySha256=args.expectedDeliveryHashes[tenant];
  for(const name of checks){
   const path='proof/'+(++index)+'.txt', raw='TEST FIXTURE ONLY '+id+' '+name;
   writeFileSync(join(root,path),raw);
   row.checks[name]={status:'PASS',path,sha256:createHash('sha256').update(raw).digest('hex')};
  }
  manifest.cells[id]=row;
 }
 function seal(m){const bytes=Buffer.from(JSON.stringify(m));writeFileSync(join(root,'manifest.json'),bytes);writeFileSync(join(root,'manifest.sig'),sign(null,bytes,privateKey));}
 let count=0;
 function good(){seal(manifest);const r=verifyBundle(args);assert.equal(r.hostedModuleCells,46);assert.equal(r.clientCells,2);assert.equal(r.commercialCells,6);assert.equal(r.productionAuthorized,false);count++;}
 function reject(change,expected){const m=structuredClone(manifest);change(m);seal(m);assert.throws(()=>verifyBundle(args),expected);count++;}
 good();
 reject(m=>delete m.cells['beta/module/reports'],/acceptance cells/);
 reject(m=>m.cells['alpha/module/connect'].scope='local',/not a hosted PASS/);
 reject(m=>m.cells['alpha/module/connect'].status='PENDING',/not a hosted PASS/);
 reject(m=>m.commit='f'.repeat(40),/release pin mismatch/);
 reject(m=>m.tree='f'.repeat(40),/release pin mismatch/);
 reject(m=>m.origin='https://example.invalid',/release pin mismatch/);
 reject(m=>m.cells['alpha/client'].deliverySha256='f'.repeat(64),/delivery hash mismatch/);
 reject(m=>m.cells['alpha/module/connect'].projectId=args.expectedProjects.beta,/tenant\/project mismatch/);
 reject(m=>m.cells['alpha/module/connect'].trace=m.cells['alpha/module/dashboard'].trace,/reused trace/);
 reject(m=>delete m.cells['alpha/module/connect'].checks['business-lifecycle'],/missing or unexpected checks/);
 reject(m=>m.cells['alpha/module/connect'].checks['business-lifecycle'].sha256='f'.repeat(64),/evidence digest mismatch/);
 reject(m=>m.cells['alpha/module/connect'].checks['business-lifecycle'].path='../outside',/unsafe evidence path/);
 reject(m=>m.cells['alpha/module/connect'].checks['business-lifecycle']={...m.cells['alpha/module/dashboard'].checks['business-lifecycle']},/reused evidence/);
 reject(m=>m.completedAt='invalid',/invalid completion time/);
 reject(m=>m.synthetic=false,/wrong evidence scope/);
 seal(manifest);writeFileSync(join(root,'manifest.sig'),Buffer.alloc(64));assert.throws(()=>verifyBundle(args),/untrusted or altered/);count++;
 seal(manifest);const foreign=generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});assert.throws(()=>verifyBundle({...args,publicKey:foreign}),/untrusted or altered/);count++;
 seal(manifest);const path=manifest.cells['alpha/module/dashboard'].checks['route-render'].path;writeFileSync(join(root,path),'tampered');assert.throws(()=>verifyBundle(args),/evidence digest mismatch/);count++;
 seal(manifest);
 assert.throws(()=>verifyBundle({...args,publicKey:privateKey.export({format:'pem',type:'pkcs8'})}),/expected public/);count++;
 const nested=join(root,'..review.pem');
 writeFileSync(nested,args.publicKey);
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('./verify-operational-evidence.mjs',import.meta.url)),'--bundle',root,'--trusted-key',nested],{encoding:'utf8'});
 assert.equal(result.status,1);assert.match(result.stderr,/outside evidence bundle/);count++;
 console.log('PASS '+count+' verifier fixture tests. No hosted acceptance or production authorization claimed.');
}finally{rmSync(root,{recursive:true,force:true});}
