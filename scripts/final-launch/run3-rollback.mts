import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,renameSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {runRecoveryOrchestrator} from '../../lib/recovery/orchestrator';
import type {RecoveryAuthority} from '../../lib/recovery/types';
assert(process.env.GITHUB_ACTIONS==='true'&&!process.env.VERCEL_ENV);
const dir=mkdtempSync(join(tmpdir(),'ea-run3-rollback-'));
const approved=JSON.stringify({tenant:'run3-synthetic',release:'known-good',state:'ready'});
const broken=JSON.stringify({tenant:'run3-synthetic',release:'candidate',state:'broken'});
const path=join(dir,'active.json'),backup=join(dir,'approved.json');
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const fingerprint=digest(approved);
writeFileSync(path,approved);writeFileSync(backup,approved);
const authority:RecoveryAuthority={target:'Run 3 disposable tenant',infrastructureState:'Resolved',approvalState:'Verified',changeAuthorization:'Approved',approvedBaseline:'Verified',rollbackTarget:'Known',clientIsolation:'Dedicated Client',monitoringGate:'Verified',releaseReadiness:'Ready',automationPermission:'Auto Repair Allowed'};
const old=process.env.EA_RECOVERY_EXECUTION_ENABLED;process.env.EA_RECOVERY_EXECUTION_ENABLED='true';
const actions:string[]=[];
const receipt:any={scope:'actual local file rollback through existing orchestrator',productionMutated:false};
try{
 const result=await runRecoveryOrchestrator({signal:{target:authority.target,failureClass:'configuration_drift',source:'synthetic',summary:'Forced bad repair in disposable local fixture'},mode:'execute',authorityOverride:authority,
 adapter:async({action})=>{assert.equal(action,'restore_approved_configuration');actions.push(action);writeFileSync(path+'.tmp',broken);renameSync(path+'.tmp',path);return {mutated:true,detail:'Disposable candidate applied'}},
 rollbackAdapter:async({action})=>{assert.equal(action,'restore_known_rollback');actions.push(action);const bytes=readFileSync(backup,'utf8');assert.equal(digest(bytes),fingerprint);writeFileSync(path+'.tmp',bytes);renameSync(path+'.tmp',path);return {mutated:true,detail:'Known local bytes restored'}},
 verifier:async()=>({ok:digest(readFileSync(path,'utf8'))===fingerprint,detail:'Readback of actual active fixture'}),
 evidenceRecorder:async(outcome)=>{receipt.recorded=outcome.runId;return true}
 });
 assert.equal(result.repairVerification?.ok,false);assert.equal(result.rollback?.mutated,true);assert.equal(result.rollbackVerification?.ok,true);assert.equal(result.verification.ok,true);assert.equal(digest(readFileSync(path,'utf8')),fingerprint);assert.deepEqual(actions,['restore_approved_configuration','restore_known_rollback']);
 receipt.status='PASS';receipt.restoredSha256=fingerprint;receipt.repairRejected=true;receipt.rollbackVerified=true;receipt.actions=actions;
 mkdirSync('artifacts/run3-recovery',{recursive:true});writeFileSync('artifacts/run3-recovery/rollback-proof.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{if(old===undefined)delete process.env.EA_RECOVERY_EXECUTION_ENABLED;else process.env.EA_RECOVERY_EXECUTION_ENABLED=old;rmSync(dir,{recursive:true,force:true})}
