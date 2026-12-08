import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { compileJavaScriptExpression } from './agent-manager-ai-development.mjs';
const report=JSON.parse(readFileSync('evidence/ai-development.json','utf8'));
assert.equal(report.releaseAuthorized,false);
assert.equal(report.model,'Qwen2.5-Coder-7B-Instruct Q4_K_M');
assert.equal(report.results.length,2);
for(const [id,oracle] of [['remaining-work',(a,b)=>Math.max(0,a-b)],['capacity-limit',(a,b)=>Math.min(2,a+b)]]){
 const record=report.results.find(r=>r.id===id);
 assert.ok(record&&record.status==='passed'&&record.checks===6&&record.attempt>=1&&record.attempt<=3);
 const path=resolve('evidence/ai-generated',id+'.mjs');
 const code=readFileSync(path,'utf8');
 assert.equal(code,'export function solve(a,b){return '+compileJavaScriptExpression(record.modelOutput)+';}\n');
 assert.equal(createHash('sha256').update(code).digest('hex'),record.sha256);
 const {solve}=await import(pathToFileURL(path).href);
 for(let a=0;a<=25;a++)for(let b=0;b<=25;b++)assert.equal(solve(a,b),oracle(a,b),id+' input '+a+','+b);
}
console.log('INDEPENDENT AI SOURCE QA: PASS (1352 additional cases; verified source hashes)');
