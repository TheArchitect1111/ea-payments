// One approved pending cell at a time. No implicit certification restart.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {parseArgs} from 'node:util';
import {approval,runBrowser} from './run6-browser.mjs';
import {digest} from '../../lib/ea-principal/closure.mjs';
const {values:v}=parseArgs({options:{scope:{type:'string'},signature:{type:'string'},key:{type:'string'},out:{type:'string'},execute:{type:'boolean'}}});
assert(v.scope&&v.signature&&v.key&&v.out,'scope, detached signature, independent public key and output root required');
const bytes=readFileSync(v.scope),signature=readFileSync(v.signature),publicKey=readFileSync(v.key);
const f=approval(bytes,signature,publicKey);
assert.equal(f.mode,'browser');
const out=resolve(v.out,f.tenant,f.module);
const lock=join(out,digest(bytes)+'.json');
assert(!existsSync(lock),'scope already attempted; reconcile checkpoint and cleanup before any retry');
if(v.execute){
 const roots=['EA_OPERATOR_ROOT','EA_READBACK_ROOT','EA_FOREIGN_ROOT'].map(k=>process.env[k]);
 assert(roots.every(Boolean));
 mkdirSync(out,{recursive:true});
 writeFileSync(lock,JSON.stringify({scopeDigest:digest(bytes),startedAt:new Date().toISOString(),certificationCredit:0}),{flag:'wx',mode:0o600});
 try{
  const trace=await runBrowser({bytes,signature,publicKey,roots,out});
  writeFileSync(lock+'.observed',JSON.stringify({trace,certificationCredit:0}),{flag:'wx',mode:0o600});
  console.log('Unsigned observation',trace);
 }catch{console.error('Incomplete. Reconcile the phase journal and disposable fixture before retry.');process.exitCode=2}
}else console.log('Scope signature and pins checked. No profile opened.');
