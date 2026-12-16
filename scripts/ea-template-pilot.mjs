// Synthetic-only template adapter rehearsal. No customer records, network APIs or production writes.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const source=resolve(process.env.EA_OPENTEMPL_SOURCE||'');
assert.ok(process.env.EA_OPENTEMPL_SOURCE && source.includes('ea-opentempl-pilot'));
const out=resolve('artifacts/ea-template-pilot');
await mkdir(out,{recursive:true});
const origin='http://127.0.0.1:5181';
import {bindTemplate,templateSpecs as specs} from '../experiments/ea-template-pilot/bindings.mjs';
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1600,height:2000},deviceScaleFactor:1});
const blocked=new Set();
const fontRoot=resolve(process.env.EA_PILOT_FONT_SOURCE||'');
assert.ok(process.env.EA_PILOT_FONT_SOURCE && fontRoot.includes('ea-pilot-fonts'));
const fonts={'Jost':'jost','Italiana':'italiana','Cormorant Garamond':'cormorantgaramond','Fraunces':'fraunces','DM Sans':'dmsans','DM Serif Display':'dmserifdisplay','Space Grotesk':'spacegrotesk','Inter Tight':'intertight'};
const styles=new Map();
for(const [name,slug] of Object.entries(fonts)){
 const dir=join(fontRoot,'ofl',slug);
 await readFile(join(dir,'OFL.txt'));
 const files=(await readdir(dir)).filter(n=>n.endsWith('.ttf')&&!/italic/i.test(n));
 assert.ok(files.length,'Missing font '+name);
 let css='';
 for(const file of files){
  const weight=file.includes('[')&&file.includes('wght')?'100 900':/bold/i.test(file)?'700':'400';
  css+='@font-face{font-family:"'+name+'";font-weight:'+weight+';font-style:normal;src:url(data:font/ttf;base64,'+(await readFile(join(dir,file))).toString('base64')+') format("truetype");}';
 }
 styles.set(name,css);
}
const localFonts=new Set();
await context.route('**/*',route=>{
 const url=new URL(route.request().url());
 if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();
 if(url.hostname==='fonts.googleapis.com'){
  const name=(url.searchParams.get('family')||'').split(':')[0];
  if(styles.has(name)){localFonts.add(name);return route.fulfill({status:200,contentType:'text/css',body:styles.get(name)});}
 }
 blocked.add(url.hostname);return route.abort();
});
const page=await context.newPage();
const rows=[];
const errors=[];
const compact=s=>s.normalize('NFKC').toUpperCase().replace(/\s+/g,'');
try{
 for(const s of specs){
  const dir=join(out,s.offering);await mkdir(dir,{recursive:true});
  try{
  const file=join(source,'apps/editor/public/templates',s.vibe+'.json');
  const pack=JSON.parse(await readFile(file,'utf8'));
  const original=pack.find(t=>t.id===s.id);
  assert.ok(original);
  const personalized=bindTemplate(original,s);
  await writeFile(file,JSON.stringify([...pack,personalized]));
  await writeFile(join(dir,'design.json'),JSON.stringify(personalized,null,2));
  for(const [name,id] of [['upstream',s.id],['personalized',personalized.id]]){
   await page.goto('about:blank');
   await page.goto(origin+'/#/render?vibe='+s.vibe+'&id='+id+'&scale='+Math.min(1,1200/Math.max(original.width,original.height)),{waitUntil:'load'});
   await page.waitForSelector('body[data-ready]',{timeout:60000});
   await page.evaluate(()=>document.fonts.ready);
   const stage=page.locator('.render-page');assert.equal(await stage.count(),original.pages.length);
   for(let i=0;i<original.pages.length;i++){
    const part=stage.nth(i),box=await part.boundingBox();
    assert.ok(box&&box.width>100&&box.height>100);
    const filename=name+(i?'-'+(i+1):'')+'.png';
    await part.screenshot({path:join(dir,filename),animations:'disabled'});
    if(name==='personalized'){
     const markup=await part.evaluate(el=>el.outerHTML);
     assert.ok(!markup.includes('Elise')&&!markup.includes('Marchetti')&&!markup.includes('Saturday 9 November'));
     const visible=compact(await part.textContent()||'');
     const expected=personalized.pages[i].elements.filter(e=>e.type==='text');
     for(const e of expected){
      const value=compact(e.text);
      assert.ok(visible.includes(value),'Rendered text not verified: '+s.offering+' page '+(i+1)+' / '+e.text);
     }
    }
   }
  }
  const digest=createHash('sha256').update(await readFile(join(dir,'personalized.png'))).digest('hex');
  rows.push({offering:s.offering,template:s.id,vibe:s.vibe,sourceRevision:'015064f1005e63563f73ebe0dfbeb84d90439bcc',digest,scope:'synthetic personalization via upstream renderer; human acceptance pending'});
  console.log('PASS template personalization and render',s.offering,digest);
  }catch(e){errors.push({offering:s.offering,error:String(e)});console.error('FAIL',s.offering,String(e));}
 }
}finally{await browser.close();await writeFile(join(out,'manifest.json'),JSON.stringify({rows,errors,blockedExternalHosts:[...blocked],localFonts:[...localFonts],productionAuthorized:false},null,2))}
assert.equal(errors.length,0,JSON.stringify(errors));
assert.equal(rows.length,specs.length);
assert.ok(localFonts.size>=6,'Local font loading not established');
