import {test} from 'node:test';
import * as api from '../lib/bricks/mastery/core.mjs';
import {eaFoundations} from '../lib/bricks/mastery/ea-foundations.mjs';
async function runTests(api,course){
 const {enroll,nextStep,applyAnswer,persistAnswer,validateCourse}=api;
 const a={organizationId:"recONE",portalSlug:"alpha",learnerId:"learner-one"},b={...a,learnerId:"learner-two"};
 let s=enroll(course,a,"session-one"); let count=0;
 function equal(x,y){if(JSON.stringify(x)!==JSON.stringify(y))throw Error("Expected "+JSON.stringify(y)+" got "+JSON.stringify(x));count++}
 function throws(f,pattern){let e;try{f()}catch(err){e=err}if(!e||!pattern.test(e.message))throw Error("Expected rejection "+pattern);count++}
 async function rejects(f,pattern){let e;try{await f()}catch(err){e=err}if(!e||!pattern.test(e.message))throw Error("Expected rejection "+pattern);count++}
 const command=(state,eventId,choiceId,confidence="high")=>{const step=nextStep(course,state,a);const q=course.nodes.find(n=>n.id===step.node.id).questions.find(q=>q.id===step.question.id);return {eventId,questionId:q.id,choiceId:choiceId??q.correct,confidence,expectedVersion:state.version};};
 equal(nextStep(course,s,a).node.id,"modules"); equal(Object.hasOwn(nextStep(course,s,a).question,"correct"),false);
 throws(()=>nextStep(course,s,b),/scope/);throws(()=>nextStep(course,s,{...a,organizationId:"recTWO"}),/scope/);
 const first=command(s,"first","a","low"); const wrong=applyAnswer(course,s,a,first);s=wrong.state;
 equal(wrong.receipt.correct,false);equal(nextStep(course,s,a).phase,"practice");equal(typeof nextStep(course,s,a).node.lesson,"string");
 equal(applyAnswer(course,s,a,first).replayed,true);
 throws(()=>applyAnswer(course,s,a,{...first,choiceId:"b"}),/replay/);
 throws(()=>applyAnswer(course,s,a,{...command(s,"stale"),expectedVersion:0}),/Version/);
 throws(()=>applyAnswer(course,s,a,{...command(s,"bad"),choiceId:"z"}),/Choice/);
 const p=nextStep(course,s,a).question.id;s=applyAnswer(course,s,a,command(s,"failed-practice","a")).state;
 equal(nextStep(course,s,a).question.id!==p,true);
 s=applyAnswer(course,s,a,command(s,"correct-practice")).state;equal(nextStep(course,s,a).node.id,"access");
 for(let i=0;i<4;i++){s=applyAnswer(course,s,a,command(s,"later-"+i)).state}
 equal(nextStep(course,s,a).status,"completed");equal(nextStep(course,s,a).completed,3);
 throws(()=>applyAnswer(course,s,a,{eventId:"after",questionId:"none",choiceId:"b",confidence:"high",expectedVersion:s.version}),/not active/);
 const cycle=JSON.parse(JSON.stringify(course));cycle.nodes[0].requires=["durability"];throws(()=>validateCourse(cycle),/cycle/);
 const bad=JSON.parse(JSON.stringify(course));bad.nodes[0].sources=[];throws(()=>validateCourse(bad),/Source/);
 throws(()=>nextStep({...course,revision:"new"},s,a),/revision/);
 let row=enroll(course,a,"persist");const store={read:async()=>row,compareAndSwap:async(_scope,_id,version,next)=>{if(row.version!==version)return false;row=next;return true}};
 const cmd=command(row,"persist-first");const receipt=await persistAnswer(store,course,a,"persist",cmd);equal(receipt.version,1);equal(row.version,1);
 equal(await persistAnswer(store,course,a,"persist",cmd),receipt);equal(row.version,1);
 await rejects(()=>persistAnswer(store,course,b,"persist",command(row,"foreign")),/scope/);
 await rejects(()=>persistAnswer({...store,compareAndSwap:async()=>false},course,a,"persist",command(row,"failed-write")),/durable/);
 await rejects(()=>persistAnswer({...store,compareAndSwap:async()=>true},course,a,"persist",command(row,"false-success")),/read-back/);
 return count;
}
test('EA Mastery domain, tenant scope, replay, progression and CAS port',async()=>{const n=await runTests(api,eaFoundations);console.log('PASS '+n+' assertions')});
