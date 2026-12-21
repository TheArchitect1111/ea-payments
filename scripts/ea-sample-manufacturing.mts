// Executes the existing pinned Stack renderer; does not create orders or call providers.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import sharp from 'sharp';
import jsQR from 'jsqr';
import {PDFDocument} from 'pdf-lib';
import {renderOrder} from '../lib/ea-storefront/render';
import {getStorefrontProducts} from '../lib/ea-storefront/catalog';
const root=path.resolve(process.argv[2]);
const fixture=JSON.parse(await fs.readFile(process.argv[3],'utf8'));
const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const products=getStorefrontProducts();
if(products.length!==22||Object.keys(fixture).length!==22)throw Error('22 offering coverage required');
const browser=await chromium.launch();
const manifest:any={sourceCommit:'317d74d7795001bf8541f641017fbdf857854437',status:'PRIVATE_CANDIDATES_ONLY',premiumAccepted:false,publicationAuthorized:false,records:[]};
await fs.mkdir(root,{recursive:true});
const photoSources=['public/home/he-business-dinner.jpg','public/home/he-coach-athletes.jpg','public/home/scene-pastor.jpg'];
const photo=async(i:number)=>{let b=await sharp(photoSources[i]).resize(640,640,{fit:'inside'}).jpeg({quality:42}).toBuffer();if(b.length>21000)b=await sharp(b).resize(440,440,{fit:'inside'}).jpeg({quality:35}).toBuffer();return 'data:image/jpeg;base64,'+b.toString('base64');};
const seen=new Map<string,string>();
try{
 for(const p of products){
  const rows=fixture[p.slug];if(!Array.isArray(rows)||rows.length!==3)throw Error('Three independent briefs required: '+p.slug);
  for(let i=0;i<3;i++){
   const [label,...values]=rows[i];const id=p.slug+'-'+(i+1);
   const r:any={id,offering:p.slug,label,brief:values,files:[],review:'PENDING',premiumAccepted:false};
   manifest.records.push(r);
   try{
    if(p.slug==='headshots'||p.slug==='media-kit'||p.slug==='memory-book'){
     // No cleared three-portrait / memory-photo sets are established for promotional reuse.
     // Do not substitute unrelated lifestyle photos or use real client/owner imagery.
     r.status='BLOCKED_SOURCE_ASSETS';r.reason='Three appropriate authorized source sets not established';continue;
    }
    if(values.length!==p.inputs.length)throw Error('Input contract count mismatch '+values.length+'/'+p.inputs.length);
    const inputs:any[]=p.inputs.map((label:string,j:number)=>({label,value:values[j]}));
    // Use original renderer's actual logo integration for QR. Monograms are original fictional test marks,
    // rendered by the same Stack Sharp/SVG tooling, not an external image source.
    if(p.slug==='qr'){
      const mark=['JC','JA','NC'][i],color=['#284d36','#253d62','#3f4d92'][i];
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="16" fill="'+color+'"/><text x="64" y="82" font-family="sans-serif" font-size="48" font-weight="bold" text-anchor="middle" fill="#fff">'+mark+'</text></svg>';
      inputs.push({label:'Authorized image',authorized:true,value:'data:image/png;base64,'+(await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64')});
    }
    const result=await renderOrder('recSyntheticPreview',id,{id:'sample-'+id,offering:p.slug,inputs});
    if(result.bundle.published!==false||result.bundle.fulfillmentComplete!==false||result.bundle.approvalRequired!==true)throw Error('Delivery boundary changed');
    const dir=path.join(root,id);await fs.mkdir(dir,{recursive:true});
    for(const f of result.files){
     if(!/^[\w.-]+$/.test(f.name)||!f.data)throw Error('Invalid output file');
     const bytes=/\.(pdf|png|jpg)$/i.test(f.name)?Buffer.from(f.data.split(',').at(-1)!,'base64'):Buffer.from(f.data);
     if(!bytes.length)throw Error('Empty output');
     await fs.writeFile(path.join(dir,f.name),bytes);
     const item:any={name:f.name,sha256:sha(bytes),bytes:bytes.length};r.files.push(item);
     if(f.name.endsWith('.html')){
      for(const width of [390,1440]){
       const page=await browser.newPage({viewport:{width,height:900}});
       await page.route('**/*',route=>route.abort());await page.setContent(f.data);
       const metrics=await page.evaluate(()=>({text:document.body.innerText.trim().length,overflow:document.documentElement.scrollWidth>innerWidth,broken:[...document.images].filter(i=>!i.complete||!i.naturalWidth).length}));
       if(!metrics.text||metrics.overflow||metrics.broken)throw Error('Rendered HTML integrity failure '+JSON.stringify(metrics));
       const screenshot=f.name+'.'+width+'.png';await page.screenshot({path:path.join(dir,screenshot),fullPage:true});await page.close();
       (item.renders??=[]).push({name:screenshot,sha256:sha(await fs.readFile(path.join(dir,screenshot))),width});
      }
     }else if(f.name.endsWith('.svg')||f.name.endsWith('.jpg')){
      const img=sharp(bytes,{limitInputPixels:4000000});
      const image=await img.resize({width:900,withoutEnlargement:f.name.endsWith('.jpg')}).png().toBuffer();
      const filename=f.name+'.png';await fs.writeFile(path.join(dir,filename),image);item.render={name:filename,sha256:sha(image)};
      if(p.slug==='qr'&&f.name==='code.svg'){
       const raw=await sharp(image).ensureAlpha().raw().toBuffer({resolveWithObject:true});
       const decoded=jsQR(new Uint8ClampedArray(raw.data),raw.info.width,raw.info.height);
       if(decoded?.data!==values[0])throw Error('Branded QR decode mismatch');item.decoded=decoded.data;
      }
     }else if(f.name.endsWith('.pdf')){const pdf=await PDFDocument.load(bytes);if(!pdf.getPageCount())throw Error('Blank PDF');item.pages=pdf.getPageCount();}
    }
    const visual=r.files.flatMap((x:any)=>x.renders?.map((y:any)=>y.sha256)||[x.render?.sha256].filter(Boolean)).sort();
    if(!visual.length)throw Error('No actual rendered visual');
    const fingerprint=sha(visual.join('|'));const previous=seen.get(p.slug+':'+fingerprint);
    if(previous){r.status='BLOCKED_DUPLICATE';r.duplicateOf=previous;}else{seen.set(p.slug+':'+fingerprint,id);r.status='RENDERED_REVIEW_REQUIRED';}
   }catch(e){r.status='BLOCKED_RENDER';r.reason=String(e).slice(0,240);}
   console.log(id,r.status,r.reason||'');
  }
 }
}finally{await browser.close();}
await fs.writeFile(path.join(root,'manifest.json'),JSON.stringify(manifest,null,2));
const counts=manifest.records.reduce((a:any,r:any)=>(a[r.status]=(a[r.status]||0)+1,a),{});
console.log('EA_SAMPLE_AUDIT '+JSON.stringify({planned:manifest.records.length,counts,premiumAccepted:0,publicationAuthorized:false}));
if(manifest.records.length!==66)throw Error('Incomplete audit');
