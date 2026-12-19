import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {select,execute,loadJson} from '../../lib/ea-principal/closure.mjs';
import {tasks,close} from './closure-scope.mjs';
import {verifyBundle,expectedCells} from './verify-operational-evidence.mjs';
const contract=loadJson('config/closure/ea-646.json');
const mock=[{id:'one',inputs:['x'],safeRetry:true},{id:'two',needs:['one'],inputs:['y']},{id:'three',inputs:['z']}];
const pick=(prev={},delta='',context='a')=>select(mock,{previous:prev,fingerprint:k=>k===delta?'new':'old',context});
const pass=()=>({status:'PASS',source:'test'});
const previous=await execute(pick(),{run:pass});
assert(pick(previous).every(x=>x.reuse));
assert.deepEqual(pick(previous,'x').map(x=>x.reuse),[false,false,true]);
assert.deepEqual(pick(previous,'y').map(x=>x.reuse),[true,false,true]);
assert(pick(previous,'','b').every(x=>!x.reuse));
assert.throws(()=>select([{id:'loop',inputs:['x'],needs:['loop']}],{}),/cycle/);
assert.throws(()=>select([{id:'broken',inputs:['y'],needs:['absent']}],{}),/unknown/);
let tries=0;
const failed=await execute(pick(),{run:t=>t.id==='one'?(tries++,{status:'TRANSIENT'}):pass()});
assert.equal(tries,2);assert.equal(failed.two.status,'BLOCKED');assert.equal(failed.three.status,'PASS');
const run=[];
await execute(pick(failed),{run:t=>{run.push(t.id);return pass()}});
assert.deepEqual(run,['one','two']);
const checks=Object.fromEntries(tasks.map(t=>[t.id,pass()]));
const pending=close(contract,checks);
assert.deepEqual(pending.checks,{total:522,verified:0,remaining:522});
assert.equal(pending.cells.remaining,55);assert.equal(pending.decision,'HOLD');
assert.equal(pending.backlog['alpha/module/connect'].routeRole,'staff');
assert.equal(Object.keys(pending.backlog).filter(k=>k.includes('/module/')).length,46);
const root=mkdtempSync(join(tmpdir(),'closure-fixtures-'));
try{
 const r=contract.release;
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pub=publicKey.export({type:'spki',format:'pem'});
 const key=root+'.pem';writeFileSync(key,pub);
 const completedAt=new Date().toISOString(),manifest={version:1,scope:'protected-preview-operational-evidence',synthetic:true,
  commit:r.commit,tree:r.tree,origin:r.origin,deployment:r.deployment,projects:r.projects,branch:'ea/final-release-preview-20261205',completedAt,cells:{}};
 const seal=()=>{const raw=Buffer.from(JSON.stringify(manifest));writeFileSync(join(root,'manifest.json'),raw);writeFileSync(join(root,'manifest.sig'),sign(null,raw,privateKey))};
 const pins={directory:root,publicKey:pub,expectedCommit:r.commit,expectedTree:r.tree,expectedOrigin:r.origin,expectedDeployment:r.deployment,expectedProjects:r.projects,expectedDeliveryHashes:r.hashes};
 let n=0;
 for(const [cell,names] of Object.entries(expectedCells())){
  const tenant=cell.split('/')[0];
  const row=manifest.cells[cell]={cell,tenant,projectId:r.projects[tenant]??null,scope:'hosted',status:'PASS',trace:'fixture:'+cell.replaceAll('/',':'),completedAt,checks:{}};
  if(cell.endsWith('/client'))row.deliverySha256=r.hashes[tenant];
  for(const name of names){
   const path=String(++n)+'.txt',raw='SIMULATION ONLY '+cell+name;
   writeFileSync(join(root,path),raw);
   row.checks[name]={path,status:'PASS',sha256:createHash('sha256').update(raw).digest('hex')};
   if(n===1){
    seal();const partial=close(contract,checks,root,key);
    assert.equal(partial.checks.verified,1);assert.equal(partial.decision,'HOLD');
    assert.equal(partial.backlog[cell].missing.length,names.length-1);
    assert.throws(()=>verifyBundle(pins));
    assert.equal(close({...contract,release:{...r,deployment:'dpl_other'}},checks,root,key).checks.verified,0);
    assert.equal(close(contract,checks,root).checks.verified,0);
   }
  }
 }
 seal();
 const full=close(contract,checks,root,key);
 assert.equal(full.decision,'READY_FOR_INDEPENDENT_RELEASE_REVIEW');assert.equal(full.productionAuthorized,false);
 assert.equal(close(contract,{...checks,connect:{status:'FAIL'}},root,key).decision,'HOLD');
 writeFileSync(join(root,'1.txt'),'altered');assert.equal(close(contract,checks,root,key).checks.verified,0);
}finally{rmSync(root,{recursive:true,force:true});rmSync(root+'.pem',{force:true})}
console.log('PASS selection, failure isolation, retry limits, resume, 55-cell contract, partial signature, deployment drift, tampering and release hold');
