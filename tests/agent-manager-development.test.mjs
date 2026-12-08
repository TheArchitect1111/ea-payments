import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,symlinkSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {validateDevelopment,applyDevelopment,verifyDevelopment} from '../lib/agent-manager-development.mjs';
const path='lib/agent-manager-generated/example.mjs';
const content='export const result=42;\n';
const order={changes:[{path,before:null,content}]};
const digest=v=>createHash('sha256').update(v).digest('hex');
test('creates and verifies a real scoped source file, replays idempotently and enforces edit preconditions',()=>{
 const root=mkdtempSync(join(tmpdir(),'ea-development-'));
 try{
  assert.deepEqual(applyDevelopment(order,root),[{path,sha256:digest(content)}]);
  assert.deepEqual(verifyDevelopment(order,root),applyDevelopment(order,root));
  assert.equal(readFileSync(join(root,path),'utf8'),content);
  assert.throws(()=>applyDevelopment({changes:[{path,before:null,content:'export const result=43;'}]},root),/precondition/);
  const next={changes:[{path,before:digest(content),content:'export const result=43;'}]};
  const changed=applyDevelopment(next,root);assert.deepEqual(verifyDevelopment(next,root),changed);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('denies unexpected paths, traversal, duplicate targets and oversized inputs',()=>{
 for(const p of ['package.json','.github/workflows/test.yml','lib/agent-manager-generated/../secret.mjs','/tmp/example.mjs']){
  assert.throws(()=>validateDevelopment({changes:[{path:p,before:null,content}]}));
 }
 assert.throws(()=>validateDevelopment({changes:[order.changes[0],order.changes[0]]}));
 assert.throws(()=>validateDevelopment({changes:[{path,before:null,content:'x'.repeat(12001)}]}));
});
test('rejects a symlink destination and rejects incorrect output',()=>{
 const root=mkdtempSync(join(tmpdir(),'ea-development-'));
 try{
  mkdirSync(join(root,'lib'));
  symlinkSync(root,join(root,'lib/agent-manager-generated'),'dir');
  assert.throws(()=>applyDevelopment(order,root));
  assert.throws(()=>verifyDevelopment(order,root));
 }finally{rmSync(root,{recursive:true,force:true});}
});
