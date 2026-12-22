import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCloseMandate} from '../lib/close-routine.mjs';
const g={mandateDigest:'mandate',commitment:'descriptor',batch:'batch-a',deployment:'dpl_a'};
function root(){return {mandateV1:{mandateDigest:g.mandateDigest,commitment:g.commitment,batch:null,deployment:null,revoked:false}};}
test('missing enrollment and legacy unresolved batches cannot acquire a mandate',()=>{
 assert.throws(()=>checkCloseMandate({},g,'bind'));
 const s=root();s['batch-old']={revoked:false};
 assert.throws(()=>checkCloseMandate(s,g,'bind'));
 assert.equal(s.mandateV1.batch,null);
});
test('one canonical mandate CAS pins one signed batch and deployment; revocation is durable',()=>{
 const s=root();
 assert.throws(()=>checkCloseMandate(s,g));
 checkCloseMandate(s,g,'bind');
 assert.equal(checkCloseMandate(s,g).batch,g.batch);
 for(const x of [{batch:'batch-b'},{deployment:'dpl_b'},{commitment:'changed'},{mandateDigest:'other'}]){
   assert.throws(()=>checkCloseMandate(s,{...g,...x},'bind'));
 }
 checkCloseMandate(s,g,'revoke');
 assert.equal(checkCloseMandate(s,g,'revoke').revoked,true);
 assert.throws(()=>checkCloseMandate(s,g,'bind'));
 assert.throws(()=>checkCloseMandate(s,g));
 assert.throws(()=>checkCloseMandate(s,{...g,deployment:'dpl_b'},'revoke'));
});
