import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {buildStudioPlan} from '../lib/studio/production';
import {renderStudioVector} from '../lib/studio/private-vector-production.mjs';
const root=path.resolve(process.argv[2]);await fs.mkdir(root,{recursive:true});
const fixtures=JSON.parse(await fs.readFile('config/ea-studio-vector-pilot.json','utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const rows=[];const visuals=new Set();
for(const offering of ['brand-identity','business-launch-kit','marketing-design']){
 for(const f of fixtures){
  const brief={...f,offering,synthetic:true,publicationAuthorized:false};
  // Existing Studio planner actually executes. Original vector mark is an internal synthetic asset.
  const plan=buildStudioPlan({title:f.name,projectType:'presentation',requestedDirection:f.style==='modern'?'corporate-modern':'luxury-editorial',facts:[f.name,f.tagline,f.headline,f.cta],assets:[{id:'synthetic-original-mark',kind:'logo',approved:true,label:'Original fictional vector mark for private review'}],audience:'Fictional small business',referenceSignals:[f.style],outputs:['SVG','PNG']});
  assert.equal(plan.status,'READY_TO_RENDER');
  const result=renderStudioVector(brief);assert.equal(result.manifest.approvalRequired,true);assert.equal(result.manifest.published,false);assert.equal(result.manifest.fulfillmentComplete,false);
  const dir=path.join(root,offering+'-'+f.style);await fs.mkdir(dir,{recursive:true});
  const files=[];
  for(const [name,source] of Object.entries(result.files)){
   assert.ok(!/<script|<foreignObject|href\s*=\s*["']https?:/i.test(source));
   const bytes=await sharp(Buffer.from(source)).png().toBuffer();const meta=await sharp(bytes).metadata();
   assert.ok(meta.width>=1000&&meta.height>=260);
   await fs.writeFile(path.join(dir,name),source);await fs.writeFile(path.join(dir,name+'.png'),bytes);
   files.push({name,sha256:hash(bytes),width:meta.width,height:meta.height});
  }
  const focus=files.find(x=>x.name===(offering==='brand-identity'?'brand-system.svg':offering==='business-launch-kit'?'launch-sheet.svg':'social-square.svg'));
  assert.ok(focus);assert.ok(!visuals.has(focus.sha256),'duplicate primary visual');visuals.add(focus.sha256);
  rows.push({brief,plan,manifest:result.manifest,files,primary:focus.name+'.png'});
 }
}
assert.equal(rows.length,9);assert.equal(visuals.size,9);
assert.throws(()=>renderStudioVector({...fixtures[0],offering:'websites',synthetic:true,publicationAuthorized:false}));
assert.throws(()=>renderStudioVector({...fixtures[0],offering:'brand-identity',synthetic:false,publicationAuthorized:false}));
assert.throws(()=>renderStudioVector({...fixtures[0],offering:'brand-identity',synthetic:true,publicationAuthorized:true}));
assert.throws(()=>renderStudioVector({...fixtures[0],offering:'brand-identity',synthetic:true,publicationAuthorized:false,headline:'x'.repeat(90)}));
await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify({status:'PRIVATE_RENDERED_REVIEW_REQUIRED',premiumAccepted:0,publicationAuthorized:false,rows},null,2));
console.log('EA_STUDIO_PILOT_PASS '+JSON.stringify({candidateSets:rows.length,uniquePrimaryRenders:visuals.size,files:rows.reduce((n,r)=>n+r.files.length,0),premiumAccepted:0}));
