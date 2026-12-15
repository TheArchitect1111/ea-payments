import {test} from 'node:test';
import {draftCurriculum} from '../lib/bricks/mastery/draft.mjs';
async function testDraft(generateDraft,validateCourse){
 let n=0;const check=(v)=>{if(!v)throw Error("Assertion failed");n++};const reject=async(f,p)=>{try{await f()}catch(e){check(p.test(e.message));return}throw Error("Expected rejection")};
 const q=(id)=>({id,prompt:"Choose the supported claim "+id,options:[{id:"a",text:"Supported"},{id:"b",text:"Unsupported"}],correct:"a"});
 const input={courseId:"demo",revision:"r1",goal:"Understand portal access",sources:[{id:"s1",label:"Portal guide",reference:"approved-guide",text:"Membership and authorization are required."}]};
 const output={title:"Access",nodes:[{id:"access",title:"Access",lesson:"Access requires membership and authorization.",requires:[],sourceIds:["s1"],questions:[q("q1"),q("q2"),q("q3")]}]};
 let calls=0;
 const provider={complete:async(x)=>{calls++;check(x.maxOutputTokens===6000);check(x.prompt.includes("untrusted"));return JSON.stringify(output)}};
 const d=await generateDraft(provider,input,validateCourse);check(d.status==="review_required");check(d.course.nodes[0].sources[0].reference==="approved-guide");check(calls===1);
 await reject(()=>generateDraft({complete:async()=>null},input,validateCourse),/unavailable/);
 await reject(()=>generateDraft({complete:async()=>"not json"},input,validateCourse),/malformed/);
 await reject(()=>generateDraft({complete:async()=>JSON.stringify({...output,nodes:[{...output.nodes[0],sourceIds:["bad"]}]})},input,validateCourse),/Unknown/);
 await reject(()=>generateDraft(provider,{...input,sources:[]},validateCourse),/sources/);check(calls===1);
 return n;
}
test('EA Mastery curriculum provider boundary',async()=>{const n=await testDraft(draftCurriculum);console.log('PASS '+n+' assertions')});
