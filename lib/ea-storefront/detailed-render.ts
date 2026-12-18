import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import JSZip from 'jszip';
import { cleanFields, makeVcard } from '@/src/bricks/ea-connect-digital-cards/core.mjs';
import { createQrArtwork } from '@/lib/bricks/ea-branded-qr';
import { intakeRequirements, missingIntake, type IntakeAsset } from './intake-requirements';

export type DetailedDraft = {slug:string;answers:string[];assets:IntakeAsset[];permission:boolean;reviewed:boolean};
export type DetailedSource = {meta:IntakeAsset;bytes:Buffer};
export const supportedDetailedProofs = ['memory-book','headshots','websites','digital-card'] as const;
const MAX_OUTPUT=32*1024*1024;
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const imageMime=(m:string)=>m==='image/jpeg'||m==='image/png';
export class DetailedProofError extends Error {}
const fail=(message:string):never=>{throw new DetailedProofError(message)};
export function validateDetailedSources(draft:DetailedDraft,sources:DetailedSource[]){
 const spec=intakeRequirements(draft.slug);
 if(!spec||!draft.reviewed||draft.answers.length!==spec.questions.length||missingIntake(draft.slug,draft.answers,draft.assets,draft.permission).length)fail('Confirm all required details and file permissions first.');
 if(sources.length!==draft.assets.length||sources.length>10||new Set(sources.map(x=>x.meta.slot)).size!==sources.length)fail('Source manifest incomplete.');
 for(const a of draft.assets){
  const source=sources.find(x=>x.meta.slot===a.slot);
  if(!source||source.meta.sha256!==a.sha256||source.meta.name!==a.name||source.meta.mime!==a.mime||source.meta.category!==a.category||source.bytes.length!==a.size||source.meta.size!==a.size||hash(source.bytes)!==a.sha256)fail('Source manifest mismatch.');
 }
}
async function photo(source:DetailedSource){
 if(!imageMime(source.meta.mime))fail('Only photographs are supported by this proof. Other documents remain unprocessed.');
 const original=sharp(source.bytes,{limitInputPixels:24000000,failOn:'error'});
 const m=await original.metadata();
 if(!m.width||!m.height||(m.pages??1)!==1||(source.meta.mime==='image/jpeg'?m.format!=='jpeg':m.format!=='png'))fail('Invalid or unsupported photograph.');
 return original;
}
const navy=rgb(.08,.16,.25),ink=rgb(.15,.22,.29),muted=rgb(.33,.39,.45),paper=rgb(.98,.97,.94);
function lines(text:string,font:PDFFont,size:number,width:number){
 const output:string[]=[];
 for(const p of text.replace(/\r/g,'').split('\n')){
  let row='';
  for(const word of p.split(/\s+/)){
   const trial=row?row+' '+word:word;
   if(font.widthOfTextAtSize(trial,size)<=width){row=trial;continue}
   if(row)output.push(row);
   row='';
   for(const char of word){
    if(row&&font.widthOfTextAtSize(row+char,size)>width){output.push(row);row=''}
    row+=char;
   }
  }
  output.push(row);
 }
 return output;
}
function drawBlock(page:PDFPage,text:string,font:PDFFont,size:number,x:number,y:number,width:number,minY:number,color=ink){
 for(const row of lines(text,font,size,width)){
  if(y<minY)fail('Text exceeds the selected page layout. Shorten the copy before preparing a proof.');
  if(row)page.drawText(row,{x,y,size,font,color});y-=size*1.4;
 }
 return y;
}
function orderedPhotos(d:DetailedDraft,sources:DetailedSource[]){
 if(sources.some(a=>!imageMime(a.meta.mime)||a.meta.category!=='photo'))fail('This memory-book proof currently accepts photographs only. Documents require a separate ingestion review.');
 if(new Set(sources.map(a=>a.meta.name)).size!==sources.length)fail('Use unique filenames for each photograph.');
 const byName=new Map(sources.map(s=>[s.meta.name,s]));
 const order=d.answers[2].split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(order.length!==sources.length||new Set(order).size!==sources.length||order.some(x=>!byName.has(x)))fail('List every uploaded photograph filename once, in the desired page order.');
 const captions=new Map<string,string>();
 for(const row of d.answers[1].split(/\r?\n/).filter(x=>x.trim())){
  const divider=row.indexOf('|');
  if(divider<1)fail('Enter one filename | caption per line.');
  const name=row.slice(0,divider).trim(),caption=row.slice(divider+1).trim();
  if(!byName.has(name)||!caption||captions.has(name))fail('Each photograph needs one matching caption.');
  captions.set(name,caption);
 }
 if(captions.size!==sources.length)fail('Each photograph needs one matching caption.');
 return order.map(name=>({source:byName.get(name)!,caption:captions.get(name)!}));
}
async function memoryBook(d:DetailedDraft,sources:DetailedSource[]){
 const selected=orderedPhotos(d,sources);
 const doc=await PDFDocument.create({updateMetadata:false});
 const titleFont=await doc.embedFont(StandardFonts.TimesRomanBold),body=await doc.embedFont(StandardFonts.Helvetica);
 const titleLines=d.answers[0].split(/\r?\n/),title=titleLines.shift()!.trim(),intro=titleLines.join('\n').trim();
 const dedication=d.answers[3].trim();
 const size:[number,number]=[612,792];
 function page(){
  const p=doc.addPage(size);
  p.drawRectangle({x:0,y:0,width:612,height:792,color:paper});
  p.drawRectangle({x:44,y:748,width:524,height:2,color:navy});
  p.drawText('PRIVATE PROOF  /  '+String(doc.getPageCount()).padStart(2,'0'),{x:44,y:27,size:9,font:body,color:muted});
  return p;
 }
 const cover=page();
 let y=drawBlock(cover,title,titleFont,36,52,670,508,300,navy);
 if(intro)y=drawBlock(cover,intro,body,15,52,y-35,508,170);
 drawBlock(cover,dedication,body,14,52,y-35,508,75,muted);
 for(const {source,caption} of selected){
  const p=page(),orig=await photo(source);
  const clean=await orig.rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
  const image=await doc.embedJpg(clean),dim=image.scaleToFit(508,460);
  p.drawImage(image,{x:(612-dim.width)/2,y:714-dim.height,...dim});
  drawBlock(p,caption,body,15,52,714-dim.height-34,508,70);
 }
 doc.setTitle(title);
 const output=Buffer.from(await doc.save());
 if(output.length>MAX_OUTPUT)fail('Proof exceeds the maximum size.');
 return {name:'memory-book-proof.pdf',mime:'application/pdf',bytes:output,sourceCount:selected.length,pageCount:doc.getPageCount(),reviewRequired:true as const};
}
async function headshots(d:DetailedDraft,sources:DetailedSource[]){
 if(sources.some(s=>s.meta.category!=='portrait'||!imageMime(s.meta.mime)))fail('Select authorized portrait photographs only.');
 const size=d.answers[0].match(/\b(\d{3,4})\s*[x×]\s*(\d{3,4})\b/i);
 if(!size)return fail('Enter exact output dimensions such as 600 x 800 in the first answer.');
 const width=Number(size[1]),height=Number(size[2]);
 if(width<320||height<320||width>2400||height>2400)fail('Choose dimensions from 320 to 2400 pixels.');
 if(d.answers[1].trim().toLowerCase()!=='keep original wardrobe and background')fail('This proof preserves original wardrobe and background. Enter that preference exactly; other styling is not supported yet.');
 if(d.answers[2].trim().toLowerCase()!=='crop and light correction only')fail('This proof permits crop and light correction only. Enter that restriction exactly.');
 const zip=new JSZip();
 for(const s of [...sources].sort((a,b)=>a.meta.slot-b.meta.slot)){
  const orig=await photo(s);
  const result=await orig.rotate().resize(width,height,{fit:'cover',position:'centre',withoutEnlargement:true}).normalise().jpeg({quality:92}).toBuffer({resolveWithObject:true});
  if(result.info.width!==width||result.info.height!==height)fail('Source resolution is too low for the requested dimensions.');
  zip.file('portrait-'+String(s.meta.slot+1).padStart(2,'0')+'.jpg',result.data);
 }
 zip.file('review.txt','Private proof. Original wardrobe and background preserved; crop and light correction only. Compare each portrait against the original and confirm identity and framing before use. Requested use: '+d.answers[0]);
 const output=await zip.generateAsync({type:'nodebuffer',compression:'STORE'});
 if(output.length>MAX_OUTPUT)fail('Proof exceeds the maximum size.');
 return {name:'headshots-proof.zip',mime:'application/zip',bytes:output,sourceCount:sources.length,reviewRequired:true as const};
}

const escapeHtml=(v:string)=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const nonblank=(s:string)=>s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
function https(value:string){
 let u:URL;try{u=new URL(value)}catch{return fail('Use an approved HTTPS destination.')}
 if(u.protocol!=='https:'||!u.hostname.includes('.')||u.username||u.password||u.href.length>512)return fail('Use an approved HTTPS destination without credentials.');
 return u.href;
}
async function approvedImages(sources:DetailedSource[],kinds:readonly string[]){
 if(sources.some(s=>!kinds.includes(s.meta.category)||!imageMime(s.meta.mime)))fail('This proof accepts only the specified photo and logo files. Other source materials need their own ingestion review.');
 if(sources.filter(s=>s.meta.category==='logo').length>1)fail('Choose one approved logo.');
 if(new Set(sources.map(s=>s.meta.name)).size!==sources.length)fail('Use unique image filenames.');
 const results=[];
 for(const s of sources){
  const p=await photo(s),isLogo=s.meta.category==='logo';
  const resized=p.rotate().resize(isLogo?320:1200,isLogo?320:1200,{fit:'inside',withoutEnlargement:true});
  const bytes=await (isLogo?resized.png():resized.jpeg({quality:82})).toBuffer();
  results.push({name:s.meta.name,category:s.meta.category,uri:'data:image/'+(isLogo?'png':'jpeg')+';base64,'+bytes.toString('base64')});
 }
 return results;
}
function htmlDocument(title:string,css:string,body:string){
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\';base-uri \'none\';form-action \'none\'"><title>'+escapeHtml(title)+'</title><style>*{box-sizing:border-box}body{margin:0;font:16px/1.65 system-ui,sans-serif;color:#152638;background:#f5f6f8;overflow-wrap:anywhere}a:focus-visible{outline:3px solid #d4a14b;outline-offset:4px}img{max-width:100%;height:auto}'+css+'</style></head><body>'+body+'</body></html>';
}
async function zipProof(name:string,zip:JSZip,sources:DetailedSource[]){
 const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
 if(bytes.length>3800000)fail('Proof exceeds the preview download size. Reduce the number or size of source photos.');
 return {name,mime:'application/zip',bytes,sourceCount:sources.length,reviewRequired:true as const};
}
async function website(d:DetailedDraft,sources:DetailedSource[]){
 const identity=nonblank(d.answers[0]);
 if(identity.length<3)fail('Enter the business name, approved headline and short approved introduction on separate lines.');
 const [name,headline,...intro]=identity;
 const chapters=d.answers[1].trim().split(/\n\s*\n/).map(p=>{const rows=nonblank(p);return {heading:rows.shift()||'',body:rows.join('\n')}});
 if(chapters.length<1||chapters.length>12||chapters.some(p=>!p.heading||!p.body)||new Set(chapters.map(p=>p.heading)).size!==chapters.length)fail('Enter unique section headings with approved copy, separating sections by a blank line.');
 const navigation=nonblank(d.answers[2]),action=navigation.pop()?.split('|').map(x=>x.trim())||[];
 if(action.length!==2||!action[0]||navigation.length!==chapters.length||new Set(navigation).size!==chapters.length||navigation.some(n=>!chapters.some(c=>c.heading===n)))fail('List each approved section heading once, followed by the call-to-action label | HTTPS link.');
 const url=https(action[1]);
 const preferences=nonblank(d.answers[4]);
 if(preferences.shift()?.toLowerCase()!=='static proof only')fail('For this preview, enter Static proof only on the first line. Forms and external integrations require additional implementation and verification.');
 const media=await approvedImages(sources,['logo','photo']);
 const photos=media.filter(x=>x.category==='photo'),logo=media.find(x=>x.category==='logo');
 const alt=new Map<string,string>();
 for(const line of preferences){const i=line.indexOf('|');if(i<1)fail('Enter one photo filename | descriptive alternative text per line.');const filename=line.slice(0,i).trim(),description=line.slice(i+1).trim();if(!description||alt.has(filename)||!photos.some(p=>p.name===filename))fail('Alternative text must match a photo filename exactly.');alt.set(filename,description);}
 if(photos.some(p=>!alt.has(p.name)))fail('Supply descriptive alternative text for every photograph.');
 const e=escapeHtml;
 const ordered=navigation.map(n=>chapters.find(p=>p.heading===n)!);
 const body='<header><div class="brand">'+(logo?'<img class="logo" alt="'+e(name)+' logo" src="'+logo.uri+'">':'')+'<strong>'+e(name)+'</strong></div><nav aria-label="Main navigation">'+ordered.map((p,i)=>'<a href="#section-'+(i+1)+'">'+e(p.heading)+'</a>').join('')+'</nav></header><main><section class="hero"><div><p class="eyebrow">'+e(name)+'</p><h1>'+e(headline)+'</h1><p>'+e(intro.join(' '))+'</p><a class="cta" href="'+e(url)+'" rel="noreferrer">'+e(action[0])+'</a></div>'+(photos[0]?'<img class="hero-image" alt="'+e(alt.get(photos[0].name)!)+'" src="'+photos[0].uri+'">':'')+'</section>'+ordered.map((p,i)=>'<section class="chapter" id="section-'+(i+1)+'"><h2>'+e(p.heading)+'</h2><p>'+e(p.body)+'</p></section>').join('')+(photos.length>1?'<section class="gallery" aria-label="Photographs">'+photos.slice(1).map(p=>'<figure><img alt="'+e(alt.get(p.name)!)+'" src="'+p.uri+'"></figure>').join('')+'</section>':'')+'<section class="close"><a class="cta" href="'+e(url)+'" rel="noreferrer">'+e(action[0])+'</a></section></main><footer>'+e(name)+' · private website proof</footer>';
 const css='header{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:20px clamp(16px,5vw,60px);background:white;flex-wrap:wrap}.brand{display:flex;gap:12px;align-items:center}.logo{max-width:80px;max-height:64px;object-fit:contain}nav{display:flex;gap:16px;flex-wrap:wrap}a{color:#184d78}main{max-width:1200px;margin:auto;background:white}.hero{padding:clamp(28px,6vw,86px);background:#122940;color:white;display:grid;grid-template-columns:1fr 1fr;gap:36px;align-items:center}.hero:has(div:only-child){grid-template-columns:1fr}.hero h1{font:500 clamp(36px,5vw,68px)/1.06 Georgia,serif;margin:12px 0 20px}.hero p{max-width:60ch}.eyebrow{letter-spacing:.08em;text-transform:uppercase;color:#e6c67f}.hero-image{border-radius:16px;max-height:480px;width:100%;object-fit:cover}.cta{display:inline-block;background:#f1d18d;color:#142b42;padding:12px 22px;border-radius:8px;font-weight:700;text-decoration:none}.chapter,.close{padding:clamp(24px,5vw,60px);border-bottom:1px solid #d5e0e8}.chapter h2{font:500 32px Georgia,serif;margin:0 0 12px}.chapter p{white-space:pre-wrap;max-width:75ch}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));padding:24px;gap:20px}.gallery figure{margin:0}.gallery img{width:100%;border-radius:10px}footer{text-align:center;padding:20px;color:#4f6377}@media(max-width:720px){.hero{grid-template-columns:1fr}nav{font-size:14px}}';
 const zip=new JSZip();zip.file('index.html',htmlDocument(name,css,body));
 zip.file('review.txt','Private static website proof. No domain configured, hosting, forms, payments or integrations have been activated. Confirm copy, photo usage, links, accessibility, and publishing scope before a real release.\nRequested domain and publishing preferences:\n'+d.answers[3]);
 return zipProof('website-proof.zip',zip,sources);
}
function visibilityRows(value:string,permitted:readonly string[]){
 const result=new Map<string,{value:string;public:boolean}>();
 for(const line of nonblank(value)){
  const parts=line.split('|').map(x=>x.trim()),key=parts[0]?.toLowerCase();
  if(parts.length!==3||!key||!permitted.includes(key)||result.has(key)||!['public','private'].includes(parts[2]?.toLowerCase()))fail('Use Field | value | public or private, with each field listed once.');
  result.set(key,{value:parts[1],public:parts[2].toLowerCase()==='public'});
 }
 return result;
}
async function digitalCard(d:DetailedDraft,sources:DetailedSource[]){
 const identity=nonblank(d.answers[0]);
 if(identity.length!==3)fail('Enter display name, role and company on separate lines.');
 const fields=visibilityRows(d.answers[1],['phone','email']);
 const links=visibilityRows(d.answers[2],['website','linkedin','instagram','facebook','other']);
 for(const link of links.values())if(link.value)https(link.value);
 const prefs=nonblank(d.answers[3]);
 if(prefs[0]?.toLowerCase()!=='private proof only'||prefs.length!==2||!/^#[0-9a-f]{6}$/i.test(prefs[1]))fail('Enter Private proof only and a six-digit brand color, such as #163b59, on separate lines.');
 const [name,title,organization]=identity;
 let contact;
 try{contact=cleanFields({name,title,organization,phone:fields.get('phone')?.value||'',email:fields.get('email')?.value||'',website:links.get('website')?.value||'',showPhone:fields.get('phone')?.public===true,showEmail:fields.get('email')?.public===true,showWebsite:links.get('website')?.public===true})}catch{return fail('Check your contact fields and website address.')}
 const publicContact={name:contact.name,title:contact.title,organization:contact.organization,phone:contact.showPhone?contact.phone:'',email:contact.showEmail?contact.email:'',website:contact.showWebsite?contact.website:''};
 const media=await approvedImages(sources,['logo','portrait']);
 const e=escapeHtml,accent=prefs[1],publicLinks=Array.from(links.entries()).filter(([k,v])=>v.public&&v.value);
 const zip=new JSZip();
 zip.file('contact.vcf',makeVcard(publicContact));
 let qr='';
 if(publicContact.website){
  const art=await createQrArtwork(publicContact.website);
  zip.file('website-qr.svg',art.svg);qr='<figure><img width="164" alt="QR code for '+e(publicContact.website)+'" src="'+art.png+'"><figcaption>Scan to visit the approved website.</figcaption></figure>';
 }
 const body='<main><div class="band"></div><section class="profile">'+media.map(x=>'<img class="'+(x.category==='portrait'?'portrait':'logo')+'" alt="'+e(x.category==='portrait'?name+' portrait':organization+' logo')+'" src="'+x.uri+'">').join('')+'<h1>'+e(name)+'</h1><p class="role">'+e(title)+' · '+e(organization)+'</p><div class="links">'+(publicContact.phone?'<a href="tel:'+e(publicContact.phone.replace(/[ ()-]/g,''))+'">'+e(publicContact.phone)+'</a>':'')+(publicContact.email?'<a href="mailto:'+e(publicContact.email)+'">'+e(publicContact.email)+'</a>':'')+publicLinks.map(([label,v])=>'<a href="'+e(https(v.value))+'" rel="noreferrer">'+e(label)+'</a>').join('')+'<a href="contact.vcf" download>Save contact</a></div>'+qr+'<p class="note">Private digital card proof. No public card URL has been published.</p></section></main>';
 const css='main{max-width:470px;margin:24px auto;background:#fff;border-radius:24px;box-shadow:0 10px 32px #192c4215;overflow:hidden}.band{height:12px;background:'+accent+'}.profile{padding:30px;text-align:center}.portrait{width:116px;height:116px;object-fit:cover;border-radius:50%;display:block;margin:0 auto 15px}.logo{width:84px;height:58px;object-fit:contain;margin:0 auto 8px}h1{font:600 34px Georgia,serif;margin:12px 0 4px}.role{color:#536879;margin:0 0 22px}.links{display:grid;gap:10px}.links a{display:block;padding:12px;border:1px solid #bdcddd;border-radius:10px;text-decoration:none;color:#173957;font-weight:650}.links a:last-child{background:#142b42;color:white}.note,figcaption{color:#536879;font-size:13px}figure{margin:22px 0}@media(max-width:500px){main{margin:12px}}';
 zip.file('card.html',htmlDocument(name,css,body));
 zip.file('review.txt','Only fields explicitly marked public appear in the card and vCard. Review appearance, privacy and contact accuracy. The website QR points to the approved website, not an unpublished card URL. Public card hosting, sharing and publication require the existing Connect approval flow.');
 return zipProof('digital-card-proof.zip',zip,sources);
}

export async function renderDetailedProof(draft:DetailedDraft,sources:DetailedSource[]){
 validateDetailedSources(draft,sources);
 try{
  if(draft.slug==='memory-book')return await memoryBook(draft,sources);
  if(draft.slug==='headshots')return await headshots(draft,sources);
  if(draft.slug==='websites')return await website(draft,sources);
  if(draft.slug==='digital-card')return await digitalCard(draft,sources);
  return fail('A detailed manufacturing renderer is not certified for this offering.');
 }catch(error){
  if(error instanceof DetailedProofError)throw error;
  return fail('This proof could not be rendered. Check the photographs, dimensions and supported text characters.');
 }
}
