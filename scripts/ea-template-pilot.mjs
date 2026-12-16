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
import {bindTemplate,templateSpecs as baseSpecs} from '../experiments/ea-template-pilot/bindings.mjs';
import {professionalSpecs} from '../experiments/ea-template-pilot/professional-bindings.mjs';
import JSZip from 'jszip';
import {PDFDocument} from 'pdf-lib';
import {resolveOfferingWorkflow} from '../lib/ea-storefront/workflow.ts';
import {inspectAuthorizedArtwork,memorySpreadFields} from '../lib/ea-storefront/template-brief.ts';
const scope={organizationId:'org_preview_cedar-fixture',projectId:'proj-syn-template-memory'};
// Six structured lines from the same catalog fields accepted by the existing storefront.
const orderInput=resolveOfferingWorkflow('memory-book').requiredInputs.map((label,i)=>({label,value:[
 'STUDIO MEMORIES',
 'May 2027\nOur first workshop\nFresh bread\nCoffee together\nKeep this moment\nOur first season',
 'Warm scrapbook'
][i]}));
const fields=memorySpreadFields(orderInput);
const assetSlots=[['friends.jpg','studio.jpg'],['archipelago.jpg','bread.jpg'],['coffee.jpg','coffee-pour.jpg']];
const replacements=new Map();
const assetEvidence=[];
for(const [slot,name] of assetSlots){
 const bytes=await readFile(join(source,'apps/editor/public/library/photos',name));
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const asset={...scope,id:'photo-'+assetEvidence.length,approved:true,bytes,sha256};
 const checked=await inspectAuthorizedArtwork(asset,scope);
 await assert.rejects(inspectAuthorizedArtwork({...asset,organizationId:'foreign'},scope),/Unauthorized/);
 await assert.rejects(inspectAuthorizedArtwork({...asset,approved:false},scope),/Unauthorized/);
 await assert.rejects(inspectAuthorizedArtwork({...asset,sha256:'0'.repeat(64)},scope),/integrity/);
 const filename='ea-pilot-memory-'+checked.id+'.jpg';
 await writeFile(join(source,'apps/editor/public/library/photos',filename),checked.derivative);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256);
 replacements.set('lib:photos/'+slot,{id:'lib:photos/'+filename,width:checked.width,height:checked.height});
 assetEvidence.push({id:checked.id,sha256,originalBytes:checked.originalBytes,originalWidth:checked.originalWidth,originalHeight:checked.originalHeight,derivativeWidth:checked.width,derivativeHeight:checked.height,derivativeSha256:createHash('sha256').update(checked.derivative).digest('hex'),slot:filename});
}
const specs=process.env.EA_PROFESSIONAL_ONLY==='1'?professionalSpecs:[...baseSpecs,{offering:'memory-spread',vibe:'collage-scrapbook',id:'collage-polaroid-spread',fields}];
await writeFile(join(out,'memory-asset-evidence.json'),JSON.stringify({scope,orderInput,assets:assetEvidence,scopeDenialsVerified:true},null,2));
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1600,height:2000},deviceScaleFactor:1});
const blocked=new Set();
const fontRoot=resolve(process.env.EA_PILOT_FONT_SOURCE||'');
assert.ok(process.env.EA_PILOT_FONT_SOURCE && fontRoot.includes('ea-pilot-fonts'));
const fonts={'Jost':'jost','Italiana':'italiana','Cormorant Garamond':'cormorantgaramond','Fraunces':'fraunces','DM Sans':'dmsans','DM Serif Display':'dmserifdisplay','Space Grotesk':'spacegrotesk','Inter Tight':'intertight','Bricolage Grotesque':'bricolagegrotesque','Caveat':'caveat','Space Mono':'spacemono','Young Serif':'youngserif','Schibsted Grotesk':'schibstedgrotesk','IBM Plex Mono':'ibmplexmono','Archivo':'archivo','Permanent Marker':'permanentmarker','Hanken Grotesk':'hankengrotesk'};
const styles=new Map();
for(const [name,slug] of Object.entries(fonts)){
 const apache=slug==='permanentmarker';
 const dir=join(fontRoot,apache?'apache':'ofl',slug);
 await readFile(join(dir,apache?'LICENSE.txt':'OFL.txt'));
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
const loadedAssets=new Set();
page.on('response',res=>{if(res.ok()&&res.url().includes('/library/photos/ea-pilot-memory-'))loadedAssets.add(new URL(res.url()).pathname.split('/').at(-1));});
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
  if(s.offering==='memory-spread'){
   const bound=new Set();
   for(const e of personalized.pages.flatMap(p=>p.elements)){
    if(e.type==='image'&&replacements.has(e.assetId)){
     const replacement=replacements.get(e.assetId);
     bound.add(e.assetId);
     e.assetId=replacement.id;
     const ir=replacement.width/replacement.height,br=e.w/e.h;
     e.crop=ir>br?{x:(1-br/ir)/2,y:0,w:br/ir,h:1}:{x:0,y:(1-ir/br)/2,w:1,h:ir/br};
    }
   }
   assert.equal(bound.size,3,'All three customer photo slots must bind');
  }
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
  if(s.offering==='memory-spread')assert.equal(loadedAssets.size,3,'All three scoped replacement photos must load in renderer');
  if(process.env.EA_PROFESSIONAL_ONLY==='1'){
   for(const format of ['pdf',...(['presentations','portfolio'].includes(s.offering)?['pptx']:[])]){
    const pending=page.waitForEvent('download',{timeout:120000});
    await page.evaluate(async({personalized,format})=>{
     const [{makeTemplate},{DesignDoc},{ensureFont},{exportDesign}]=await Promise.all([
      import('/src/templates/index.ts'),import('/src/doc/design.ts'),import('/src/fonts/fonts.ts'),import('/src/export/exporters.ts')]);
     const built=await makeTemplate(personalized).build();
     const expected=new Set(personalized.pages.flatMap(p=>p.elements.filter(e=>e.type==='image'&&e.assetId).map(e=>e.assetId)));
     for(const id of expected)if(!built.assets.some(a=>a.id===id))throw Error('Export missing asset '+id);
     for(const e of Object.values(built.snapshot.elements))if(e.type==='text')await ensureFont(e.fontFamily,e.fontWeight,e.italic);
     await document.fonts.ready;
     const doc=new DesignDoc();
     try{doc.load(built.snapshot,built.assets);await exportDesign(doc,{format,pageIds:built.snapshot.pageOrder,scale:1,transparent:false,quality:.92,pdfQuality:'standard'});}
     finally{doc.destroy();}
    },{personalized,format});
    const download=await pending;
    const path=join(dir,s.offering+'.'+format);await download.saveAs(path);
    const bytes=await readFile(path);
    if(format==='pdf'){
     const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),personalized.pages.length);
    }else{
     const zip=await JSZip.loadAsync(bytes);
     const slides=Object.keys(zip.files).filter(p=>/^ppt\/slides\/slide\d+\.xml$/.test(p));
     assert.equal(slides.length,personalized.pages.length);
     const first=await zip.file('ppt/slides/slide1.xml').async('string');
     assert.ok(/<a:t>[^<]+<\/a:t>/.test(first),'No editable text found');
    }
    console.log('PASS native export',s.offering,format,bytes.length);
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
assert.ok(localFonts.size>=(process.env.EA_PROFESSIONAL_ONLY==='1'?6:9),'Local font loading not established');
