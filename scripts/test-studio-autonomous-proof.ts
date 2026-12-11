import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { runAutonomousProof, type ProofDependencies } from '../lib/studio/autonomous-proof';

async function main(){
 const request={title:'Fictional institutional proof',audience:'Training directors',direction:'Editorial reference',reference:{mime:'image/png',base64:'iVBORw0KGgo='},pages:[1,2,3].map(i=>({purpose:'Page '+i,copy:[{id:'p'+i,text:'Locked copy '+i}]})),assets:[]};
 const model=(data:unknown)=>({text:JSON.stringify(data),provider:'fixture-only',model:'fixture-only'});
 let calls=0,critiques=0;
 const layout=()=>({name:'Fixture',rationale:'Test only',pages:[1,2,3].map(i=>({elements:[{kind:'text',copyId:'p'+i,x:48,y:48,width:500,size:20,font:'serif',color:[0,0,0],lineHeight:25}]}))});
 const deps:ProofDependencies={
  analyzeReference:async()=>model({reference:'Fixture only'}),
  design:async({attempt,feedback})=>{calls++;if(attempt===2)assert.ok(feedback.some(s=>s.includes('Page 1')));return model(layout());},
  rasterize:async pdf=>{const parser=new PDFParse({data:new Uint8Array(pdf)});try{const text=await parser.getText();assert.equal(text.total,3);assert.ok(text.text.includes('Locked copy 1'));const result=await parser.getScreenshot({desiredWidth:350,imageBuffer:true,imageDataUrl:false});return result.pages.map(p=>({page:p.pageNumber,png:Buffer.from(p.data)}));}finally{await parser.destroy();}},
  critique:async({png})=>{assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');critiques++;return model({composition:calls===1?7:9,typography:9,readability:9,referenceFit:9,audienceFit:9,brandFit:9,defects:[],revisions:[]});},
 };
 const r=await runAutonomousProof(request,deps);
 assert.equal(r.status,'AWAITING_FOUNDER_APPROVAL');assert.equal(r.productionAllowed,false);assert.equal(calls,2);assert.equal(critiques,6);
 assert.equal(r.attempts[0].reviews?.length,3);assert.ok(r.attempts[0].failures.length);
 const missing=await runAutonomousProof(request,{...deps,design:async()=>model({name:'Missing',rationale:'Test',pages:[1,2,3].map(()=>({elements:[{kind:'rect',x:0,y:0,width:10,height:10,color:[0,0,0]}]}))})});
 assert.equal(missing.status,'BLOCKED_QUALITY');assert.equal(missing.productionAllowed,false);
 const noShots=await runAutonomousProof(request,{...deps,design:async()=>model(layout()),rasterize:async()=>[]});
 assert.equal(noShots.status,'BLOCKED_QUALITY');
 const badScores=await runAutonomousProof(request,{...deps,design:async()=>model(layout()),critique:async()=>model({composition:10})});
 assert.equal(badScores.status,'BLOCKED_QUALITY');
 await assert.rejects(runAutonomousProof(request,{...deps,analyzeReference:async()=>({text:'',provider:'',model:''})}));
 console.log('FIXTURE ONLY: real PDF and raster roundtrip, rejected design revision, locked copy, missing evidence, invalid scores, unavailable provider, no production promotion PASS');
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
