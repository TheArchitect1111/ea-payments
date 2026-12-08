import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newState,advanceAssignment,validateAssignment,validateState} from '../lib/agent-manager-execution.mjs';
const sha='a'.repeat(40);
const input={version:1,id:'baseline-check',scope:'preview-repository',objective:'Verify the integrated agent execution baseline',tasks:[{id:'framework',worker:'framework-audit',dependsOn:[],maxAttempts:2},{id:'execution',worker:'principal-regression',dependsOn:[],maxAttempts:2},{id:'review',worker:'independent-qa',dependsOn:['framework','execution'],maxAttempts:1}]};
const evidence=(t,passed=true)=>({worker:t.worker,sourceCommit:sha,digest:'b'.repeat(64),passed});
test('dispatches dependency-ordered work and resumes serialized checkpoint without repeating completed work',async()=>{
 let state=newState(input,sha),checkpoint;
 const calls=[];
 const run=async limit=>advanceAssignment({assignment:input,state,sourceCommit:sha,limit,save:s=>{checkpoint=JSON.stringify(s)},execute:t=>{calls.push(t.id);return evidence(t)}});
 await run(1);state=JSON.parse(checkpoint);
 await run(12);assert.deepEqual(calls,['framework','execution','review']);assert.equal(state.status,'verified');assert.equal(state.releaseAuthorized,false);
 await run(12);assert.equal(calls.length,3);
});
test('retry transient failure once and preserve independent work when another task fails',async()=>{
 const state=newState(input,sha),calls=[];
 await advanceAssignment({assignment:input,state,sourceCommit:sha,save:()=>{},execute:t=>{calls.push(t.id);return evidence(t,t.id==='execution')}});
 assert.deepEqual(calls,['framework','framework','execution']);assert.equal(state.status,'blocked');assert.equal(state.tasks.review.status,'queued');
});
test('recover interrupted task within attempt budget',async()=>{
 const state=newState(input,sha);state.tasks.framework.status='running';state.tasks.framework.attempts=1;
 await advanceAssignment({assignment:input,state,sourceCommit:sha,save:()=>{},execute:t=>evidence(t)});
 assert.equal(state.tasks.framework.attempts,2);assert.equal(state.status,'verified');
});
test('reject unregistered workers, injected commands, cycles, QA bypass and different source commit',()=>{
 for(const change of [x=>x.tasks[0].worker='shell',x=>x.tasks[0].command='echo unsafe',x=>x.tasks[0].dependsOn=['review'],x=>x.tasks[2].dependsOn=[],x=>x.tasks[0].maxAttempts=999]){
 const x=structuredClone(input);change(x);assert.throws(()=>validateAssignment(x));
 }
 assert.throws(()=>validateState(input,newState(input,sha),'c'.repeat(40)));
});
test('does not accept failed or mismatched evidence as completion',async()=>{
 const state=newState(input,sha);
 await advanceAssignment({assignment:input,state,sourceCommit:sha,save:()=>{},execute:t=>({...evidence(t),sourceCommit:'d'.repeat(40)})});
 assert.equal(state.status,'blocked');assert.equal(state.tasks.review.status,'queued');
});
