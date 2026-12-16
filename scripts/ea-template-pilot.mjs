// Synthetic-only template adapter rehearsal. No customer records, network APIs or production writes.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const source=resolve(process.env.EA_OPENTEMPL_SOURCE||'');
assert.ok(process.env.EA_OPENTEMPL_SOURCE && source.includes('ea-opentempl-pilot'));
const out=resolve('artifacts/ea-template-pilot');
await mkdir(out,{recursive:true});
const origin='http://127.0.0.1:5181';
const specs=[
 {offering:'invitations',vibe:'quiet-luxury',id:'lux-private-viewing-invite',fields:{
  'You are invited':'You are invited',
  'Elise\nMarchetti':'Cedar\nStudio',
  'Opening of the new atelier':'Grand opening of our pottery studio',
  'Thursday the twelfth of March\nSeven in the evening':'May 10, 2027\nTwo in the afternoon',
  '14 Rue des Arches, Paris':'Cedar Studio, Charlotte',
  'Reply by the first of March':'Reply by May 3'
 }},
 {offering:'marketing-design',vibe:'earthy-organic',id:'earthy-giant-letters',fields:{
  'CL':'CL','AY':'AY','Open studio':'Cedar Studio',
  'Saturday 9 November, 11 to 17\nMeet the potters, try the wheel,\nbuy seconds at half price.':'May 10, 2 to 5 PM\nMeet the potters, try the wheel,\nmake your first cup.'
 }}
];
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1600,height:2000},deviceScaleFactor:1});
const blocked=new Set();
await context.route('**/*',route=>{
 const url=new URL(route.request().url());
 if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
 blocked.add(url.hostname);return route.abort();
});
const page=await context.newPage();
const rows=[];
try{
 for(const s of specs){
  const dir=join(out,s.offering);await mkdir(dir,{recursive:true});
  const file=join(source,'apps/editor/public/templates',s.vibe+'.json');
  const pack=JSON.parse(await readFile(file,'utf8'));
  const original=pack.find(t=>t.id===s.id);
  assert.ok(original && original.pages.length===1);
  const personalized=structuredClone(original);personalized.id='ea-pilot-'+s.offering;
  personalized.name='EA synthetic '+s.offering;
  const seen=new Set();
  for(const e of personalized.pages.flatMap(p=>p.elements)){
   if(e.type==='text'){
    assert.ok(Object.hasOwn(s.fields,e.text),'Unmapped sample text');
    seen.add(e.text);e.text=s.fields[e.text];
    assert.ok(e.text.length<=150 && !/[<>]/.test(e.text));
    e.h=Math.ceil(e.fontSize*e.lineHeight*e.text.split('\n').length);
   }
   if(e.type==='image')assert.match(e.assetId,/^lib:(tex|art)\/[a-zA-Z0-9_.-]+$/);
  }
  assert.equal(seen.size,Object.keys(s.fields).length);
  await writeFile(file,JSON.stringify([...pack,personalized]));
  await writeFile(join(dir,'design.json'),JSON.stringify(personalized,null,2));
  for(const [name,id] of [['upstream',s.id],['personalized',personalized.id]]){
   await page.goto(origin+'/#/render?vibe='+s.vibe+'&id='+id+'&scale='+Math.min(1,1200/Math.max(original.width,original.height)),{waitUntil:'load'});
   await page.waitForSelector('body[data-ready]',{timeout:60000});
   await page.evaluate(()=>document.fonts.ready);
   const stage=page.locator('.render-page');assert.equal(await stage.count(),1);
   const box=await stage.boundingBox();assert.ok(box&&box.width>100&&box.height>100);
   await stage.screenshot({path:join(dir,name+'.png'),animations:'disabled'});
   if(name==='personalized'){
    const markup=await stage.evaluate(el=>el.outerHTML);
    assert.ok(!markup.includes('Elise')&&!markup.includes('Marchetti')&&!markup.includes('Saturday 9 November'));
    // Verify primary text reaches the rendered stage (not just the data model).
    assert.ok(markup.includes('Cedar')||markup.includes('CEDAR'),'personalized text not rendered');
   }
  }
  const digest=createHash('sha256').update(await readFile(join(dir,'personalized.png'))).digest('hex');
  rows.push({offering:s.offering,template:s.id,vibe:s.vibe,sourceRevision:'015064f1005e63563f73ebe0dfbeb84d90439bcc',digest,scope:'synthetic personalization via upstream renderer; human acceptance pending'});
  console.log('PASS template personalization and render',s.offering,digest);
 }
}finally{await browser.close();await writeFile(join(out,'manifest.json'),JSON.stringify({rows,blockedExternalHosts:[...blocked],productionAuthorized:false},null,2))}
assert.equal(rows.length,specs.length);
