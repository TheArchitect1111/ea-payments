import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import sharp from 'sharp';
import JSZip from 'jszip';
import { intakeRequirements, missingIntake, type IntakeAsset } from './intake-requirements';

export type DetailedDraft = {slug:string;answers:string[];assets:IntakeAsset[];permission:boolean;reviewed:boolean};
export type DetailedSource = {meta:IntakeAsset;bytes:Buffer};
export const supportedDetailedProofs = ['memory-book','headshots'] as const;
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
 if(!size)fail('Enter exact output dimensions such as 600 x 800 in the first answer.');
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
export async function renderDetailedProof(draft:DetailedDraft,sources:DetailedSource[]){
 validateDetailedSources(draft,sources);
 try{
  if(draft.slug==='memory-book')return await memoryBook(draft,sources);
  if(draft.slug==='headshots')return await headshots(draft,sources);
  return fail('A detailed manufacturing renderer is not certified for this offering.');
 }catch(error){
  if(error instanceof DetailedProofError)throw error;
  return fail('This proof could not be rendered. Check the photographs, dimensions and supported text characters.');
 }
}
