// Read-only visual acceptance audit: invoke the unchanged launch renderer, not mockups.
// Synthetic fixtures only; no hosted services, customer records, payment or publication.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { getStorefrontProducts } from '../lib/ea-storefront/catalog';
import { renderOrder } from '../lib/ea-storefront/render';
import { proofCopies } from '../lib/ea-storefront/proof';
import { samples } from '../lib/ea-storefront/synthetic';
const root=resolve('artifacts/ea-visual-output-review');
await mkdir(root,{recursive:true});
const esc=(s:unknown)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const logoSvg='<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600"><rect width="480" height="600" fill="#f7ead7"/><circle cx="240" cy="250" r="100" fill="#326456"/><path d="M170 250h140l-20 70h-100z" fill="#dcad86"/><text x="240" y="410" text-anchor="middle" fill="#326456" font-size="35" font-family="sans-serif">CEDAR</text></svg>';
const swatch=await sharp({create:{width:480,height:600,channels:3,background:'#cb542e'}}).png().toBuffer();
const logo=await sharp(Buffer.from(logoSvg)).jpeg({quality:65}).toBuffer();
const photo=(b:Buffer)=>'data:image/'+(b===swatch?'png':'jpeg')+';base64,'+b.toString('base64');
const observations:Record<string,string> = {
'business-launch-kit':'Check whether wordmark, business card and launch graphics are usable; no editable source or live digital card from this renderer.',
'brand-identity':'One wordmark graphic and guide; multiple concepts and real logo variation need review.',
'marketing-design':'Square and story graphics; no general flyer or customer-selectable dimensions in renderer.',
'presentations':'HTML and PDF; no native PowerPoint file. Source content currently pasted as text, not uploaded documents.',
'career-kit':'Resume PDF/HTML and text files; no DOCX or source resume upload. Inspect tailoring and cover letter specificity.',
'headshots':'Only crop, normalize and sharpen one image. Synthetic swatch cannot establish face identity, styling or background quality.',
'portfolio':'HTML and PDF; one image maximum; no work-sample attachments.',
'media-kit':'HTML and PDF; check whether all achievements and metrics are faithfully represented.',
'websites':'Static preview plus site-copy data; published site is a separate activation path. This is not a hosted customer website.',
'automation':'Checklist and text handoff; separate private workspace exists. External system integration not demonstrated here.',
'portals':'HTML task checklist; separate authenticated Workspace exists. This audit does not certify live roles or account permissions.',
'customer-acquisition':'Campaign text, plan and HTML; actual posting, lead capture and reporting not demonstrated by renderer.',
'qr':'Server renderer sample; customer instant PNG/SVG flow is a separate path. Verify actual destination by scanning.',
'digital-card':'Private HTML, contact data and VCF; no public link or sharing enabled by this renderer.',
'invitations':'SVG invitation and event QR; confirm style, date, wording and link.',
'celebration-kit':'Invitation, welcome sign and QR; catalog also promises menu and thank-you designs, absent from renderer.',
'memory-book':'HTML and PDF; only one image, not a photo-led multi-image book.',
'vision-board':'HTML text and checklist; no generated aspiration imagery in renderer.',
'greeting-cards':'Single SVG; inspect whether design matches occasion and style.',
'digital-art':'Deterministic ellipse composition; check intended-use dimensions and style variation.',
'planners':'HTML and PDF weekly layout; check whether personalized goals and preferred layout are honored.',
'resources':'Only Weekly planner supported; broader resource catalog not implemented here.'
};
const requiredImage=new Set(['presentations','invitations','celebration-kit','headshots','media-kit','memory-book']);
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
const products=getStorefrontProducts();
assert.equal(products.length,22);
const rows:any[]=[];
try{
for(const p of products){
 const dir=join(root,p.slug);await mkdir(dir,{recursive:true});
 const row:any={slug:p.slug,title:p.title,categories:p.cats,inputs:p.inputs,delivery:p.delivery,promised:p.includes,requiredImage:requiredImage.has(p.slug),upload:p.slug==='qr'?'Optional single PNG/JPEG logo; instant client route':'Single PNG/JPEG only; one image max, heavily resized; no general document or multi-file upload',observation:observations[p.slug],files:[],visuals:[],errors:[]};
 rows.push(row);
 try{
  const id=randomUUID(), values=samples[p.slug];
  assert.equal(values.length,p.inputs.length);
  const useImage=p.slug==='headshots'?swatch:logo;
  const inputs=[...p.inputs.map((label,i)=>({label,value:values[i]})),{label:'Authorized image',authorized:true,kind:['invitations','celebration-kit','presentations'].includes(p.slug)?'logo':'photo',value:photo(useImage),...(['invitations','celebration-kit'].includes(p.slug)?{eventUrl:'https://example.invalid/cedar'}:{})}];
  const result=await renderOrder('recVisualAudit','proj-syn-'+id,{id,offering:p.slug,inputs});
  assert.equal(result.bundle.published,false);
  assert.equal(result.bundle.fulfillmentComplete,false);
  row.sampleInputs=values;
  row.digest=createHash('sha256').update(JSON.stringify(result.files)).digest('hex');
  const proof=await proofCopies(result.files);
  row.customerProofFiles=proof.map(f=>f.name);
  for(const f of result.files){
   assert.match(f.name,/^[a-z0-9][a-z0-9.-]*$/i);
   const path=join(dir,f.name);
   const bytes=Buffer.from(f.data,/\.(pdf|jpg)$/.test(f.name)?'base64':'utf8');
   await writeFile(path,bytes);
   row.files.push({name:f.name,bytes:bytes.length});
   if(f.name.endsWith('.html')){
    for(const width of [390,1280]){
     await page.setViewportSize({width,height:844});
     await page.setContent(f.data,{waitUntil:'load'});
     const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
     if(overflow)row.errors.push(f.name+' overflows '+width);
     const img=f.name+'-'+width+'.png';
     await page.screenshot({path:join(dir,img),fullPage:true,animations:'disabled'});
     row.visuals.push({name:img,label:f.name+' · '+width+'px'});
    }
   }else if(/\.(svg|jpg)$/.test(f.name)){
    const img=f.name+'.png';
    await sharp(bytes).resize({width:1000,height:1500,fit:'inside',withoutEnlargement:true}).png().toFile(join(dir,img));
    row.visuals.push({name:img,label:f.name});
   }else if(f.name.endsWith('.pdf')){
    const stem=f.name+'-page';
    execFileSync('pdftoppm',['-png','-scale-to','1200',path,join(dir,stem)],{timeout:30000});
    const names=(await readdir(dir)).filter(n=>n.startsWith(stem+'-')&&n.endsWith('.png')).sort();
    assert.ok(names.length);
    for(const img of names)row.visuals.push({name:img,label:f.name+' · '+img.replace(stem+'-','').replace('.png','')});
   }
  }
  row.status=row.errors.length?'RENDERED_WITH_ISSUES':'RENDERED_NOT_APPROVED';
 }catch(e){row.status='BLOCKED';row.errors.push(e instanceof Error?e.message:String(e))}
 console.log(JSON.stringify({slug:row.slug,status:row.status,files:row.files.map((f:any)=>f.name),visuals:row.visuals.length,errors:row.errors}));
}
}finally{await browser.close()}
await writeFile(join(root,'manifest.json'),JSON.stringify({sourceCommit:process.env.GITHUB_SHA,baseline:'e78f3bd6153eb9183a4bcc3e32aa83e9a9f99ade',scope:'synthetic renderer outputs only; no production or visual approval',rows},null,2));
const cards=rows.map(r=>'<section id="'+esc(r.slug)+'"><h2>'+esc(r.title)+'</h2><p class="status">'+esc(r.status)+'</p><h3>Catalog promise</h3><p>'+r.promised.map(esc).join(' · ')+'</p><h3>Customer inputs</h3><ul>'+r.inputs.map((v:string,i:number)=>'<li>'+esc(v)+': '+esc(r.sampleInputs?.[i])+'</li>').join('')+'</ul><p>'+esc(r.upload)+'; image '+(r.requiredImage?'required':'not required by API')+'.</p><h3>Actual renderer files</h3><p>'+r.files.map((f:any)=>'<a href="'+esc(r.slug+'/'+f.name)+'">'+esc(f.name)+'</a>').join(' · ')+'</p><p><strong>Review finding:</strong> '+esc(r.observation)+'</p><p>'+esc(r.errors.join('; '))+'</p><div class="images">'+r.visuals.map((v:any)=>'<figure><a href="'+esc(r.slug+'/'+v.name)+'"><img loading="lazy" src="'+esc(r.slug+'/'+v.name)+'" alt="'+esc(v.label)+'"></a><figcaption>'+esc(v.label)+'</figcaption></figure>').join('')+'</div></section>').join('');
await writeFile(join(root,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>EA Visual Product Acceptance Review</title><style>body{margin:0;background:#edf1f4;color:#182e45;font:16px/1.55 system-ui}main{max-width:1100px;margin:auto;padding:24px}section{background:white;border:1px solid #d8e1e8;border-radius:14px;padding:18px;margin:24px 0}h2{font-size:1.5rem}h3{font-size:1rem;margin-bottom:5px}a{color:#165a9d;overflow-wrap:anywhere}img{display:block;width:100%;height:auto;border:1px solid #d8e1e8}figure{margin:0}.images{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:16px}.status{font-weight:600;color:#8b4d16}nav{columns:2}figcaption{font-size:.85rem}@media(max-width:520px){main{padding:12px}nav{columns:1}}</style><main><h1>EA Visual Product Acceptance Review</h1><p>Actual synthetic outputs from the unchanged candidate renderer. These are not marketing mockups. Human visual acceptance and live hosted delivery remain pending. Headshot swatch is not a portrait.</p><nav>'+rows.map(r=>'<div><a href="#'+esc(r.slug)+'">'+esc(r.title)+'</a></div>').join('')+'</nav>'+cards+'</main></html>');
console.log('Visual matrix:',rows.length,'offerings;',rows.filter(r=>r.status.startsWith('RENDERED')).length,'rendered;',rows.reduce((s,r)=>s+r.visuals.length,0),'visuals');
if(rows.some(r=>r.status==='BLOCKED'))process.exitCode=1;
