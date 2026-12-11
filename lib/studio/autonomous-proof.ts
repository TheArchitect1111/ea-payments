import { createHash } from 'node:crypto';
import { z } from 'zod';
import { renderStudioPdf, type StudioPdfDocument } from './native-pdf';

const rgb=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1),z.number().min(0).max(1)]);
const id=z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/);
const base64=z.string().min(4).max(2_800_000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const copy=z.object({id,text:z.string().min(1).max(1500)}).strict();
export const proofRequestSchema=z.object({
 title:z.string().min(1).max(180), audience:z.string().min(1).max(500),
 direction:z.string().min(1).max(2000),
 reference:z.object({mime:z.enum(['image/jpeg','image/png']),base64}).strict(),
 pages:z.array(z.object({purpose:z.string().min(1).max(500),copy:z.array(copy).min(1).max(20)}).strict()).length(3),
 assets:z.array(z.object({id,label:z.string().min(1).max(200),jpeg:base64}).strict()).max(8)
}).strict().superRefine((v,ctx)=>{
 const ids=v.pages.flatMap(p=>p.copy.map(c=>c.id));
 if(new Set(ids).size!==ids.length)ctx.addIssue({code:'custom',message:'Duplicate copy IDs'});
 if(new Set(v.assets.map(a=>a.id)).size!==v.assets.length)ctx.addIssue({code:'custom',message:'Duplicate asset IDs'});
 if(v.assets.reduce((n,a)=>n+a.jpeg.length,0)>3_200_000)ctx.addIssue({code:'custom',message:'Asset budget exceeded'});
});
export type ProofRequest=z.infer<typeof proofRequestSchema>;
const coords={x:z.number().finite().min(0),y:z.number().finite().min(0)};
const text=z.object({kind:z.literal('text'),copyId:id,...coords,width:z.number().min(30).max(612),size:z.number().min(10).max(72),font:z.enum(['regular','bold','serif']),color:rgb,lineHeight:z.number().min(10).max(110)}).strict();
const rect=z.object({kind:z.literal('rect'),...coords,width:z.number().min(1).max(612),height:z.number().min(1).max(792),color:rgb}).strict();
const image=z.object({kind:z.literal('image'),assetId:id,...coords,width:z.number().min(1).max(612),height:z.number().min(1).max(792)}).strict();
const layoutSchema=z.object({name:z.string().min(1).max(100),rationale:z.string().min(1).max(800),pages:z.array(z.object({elements:z.array(z.discriminatedUnion('kind',[text,rect,image])).min(1).max(60)}).strict()).length(3)}).strict();
const score=z.number().finite().min(0).max(10);
const reviewSchema=z.object({composition:score,typography:score,readability:score,referenceFit:score,audienceFit:score,brandFit:score,defects:z.array(z.string().min(1).max(400)).max(20),revisions:z.array(z.string().min(1).max(400)).max(20)}).strict();
type Review=z.infer<typeof reviewSchema>;
type ModelReply={text:string;provider:string;model:string};
export type ProofDependencies={
 analyzeReference:(reference:ProofRequest['reference'])=>Promise<ModelReply>;
 design:(input:{request:Omit<ProofRequest,'reference'|'assets'>&{assets:{id:string;label:string}[]};referenceAnalysis:string;attempt:number;feedback:string[]})=>Promise<ModelReply>;
 rasterize:(pdf:Buffer)=>Promise<{page:number;png:Buffer}[]>;
 critique:(input:{page:number;png:Buffer;referenceAnalysis:string;purpose:string;direction:string;audience:string})=>Promise<ModelReply>;
};
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
function wrap(s:string,capacity:number):string{
 if(capacity<4)throw Error('Text column too narrow');
 const lines:string[]=[];
 for(const paragraph of s.split(/\r?\n/)){
  let line='';
  for(const word of paragraph.trim().split(/\s+/)){
   if(Array.from(word).length>capacity)throw Error('Word exceeds text column width');
   if(line&&Array.from(line+' '+word).length>capacity){lines.push(line);line=word;}else line+=(line?' ':'')+word;
  }
  lines.push(line);
 }
 return lines.join('\n');
}
function buildDocument(request:ProofRequest,layout:z.infer<typeof layoutSchema>):StudioPdfDocument{
 const usedAssets=new Set<string>();
 return {title:request.title,pages:layout.pages.map((page,i)=>{
  const locked=new Map(request.pages[i].copy.map(c=>[c.id,c.text]));
  const seen=new Set<string>();
  const occupied:{x:number;y:number;width:number;height:number}[]=[];
  const occupy=(b:{x:number;y:number;width:number;height:number})=>{
   if(occupied.some(a=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y))throw Error('Text or image boxes overlap');
   occupied.push(b);
  };
  const elements=page.elements.map(e=>{
   if(e.x+e.width>612)throw Error('Element outside page width');
   if(e.kind==='text'){
    const value=locked.get(e.copyId);
    if(value===undefined||seen.has(e.copyId))throw Error('Missing or duplicate locked copy: '+e.copyId);
    seen.add(e.copyId);
    const lines=wrap(value,Math.floor(e.width/(e.size*1.05)));
    const height=e.size+(lines.split('\n').length-1)*e.lineHeight;
    if(e.y+height>790||e.lineHeight<e.size)throw Error('Text extends beyond page or overlaps lines');
    occupy({x:e.x,y:e.y,width:e.width,height});
    return {kind:'text' as const,x:e.x,y:e.y,text:lines,size:e.size,color:e.color,font:e.font,lineHeight:e.lineHeight};
   }
   if(e.y+e.height>792)throw Error('Element outside page height');
   if(e.kind==='image'){
    const asset=request.assets.find(a=>a.id===e.assetId);
    if(!asset)throw Error('Unapproved or unknown asset');
    usedAssets.add(asset.id);occupy(e);
    return {kind:'image' as const,x:e.x,y:e.y,width:e.width,height:e.height,jpeg:asset.jpeg};
   }
   return e;
  });
  if(seen.size!==locked.size)throw Error('Omitted locked copy on page '+(i+1));
  if(i===2&&request.assets.some(a=>!usedAssets.has(a.id)))throw Error('Supplied approved asset omitted');
  return {width:612,height:792,elements};
 })};
}
function validReply(reply:ModelReply){
 if(!reply.text?.trim()||!reply.provider?.trim()||!reply.model?.trim())throw Error('Model response or provenance unavailable');
 return reply;
}
export async function runAutonomousProof(raw:unknown,deps:ProofDependencies){
 const request=proofRequestSchema.parse(raw);
 const reference=validReply(await deps.analyzeReference(request.reference));
 const referenceAnalysis=reference.text.slice(0,6000);
 const {reference:_reference,assets,...rest}=request;
 const modelInput={...rest,assets:assets.map(({id,label})=>({id,label}))};
 const attempts:{attempt:number;design?:{provider:string;model:string};pdfSha256?:string;reviews?:{page:number;sha256:string;provider:string;model:string;review:Review}[];failures:string[]}[]=[];
 let feedback:string[]=[];
 // Bounded three candidates; failed renders are never presented as completed.
 for(let attempt=1;attempt<=3;attempt++){
  const evidence:typeof attempts[number]={attempt,failures:[]};
  attempts.push(evidence);
  try{
   const proposed=validReply(await deps.design({request:modelInput,referenceAnalysis,attempt,feedback}));
   evidence.design={provider:proposed.provider,model:proposed.model};
   const layout=layoutSchema.parse(JSON.parse(proposed.text));
   const document=buildDocument(request,layout);
   const pdf=renderStudioPdf(document);
   evidence.pdfSha256=hash(pdf);
   const shots=await deps.rasterize(pdf);
   if(shots.length!==3||shots.some((s,i)=>s.page!==i+1||!Buffer.isBuffer(s.png)||s.png.length<16||s.png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'))throw Error('Actual PNG raster evidence for all three pages required');
   evidence.reviews=[];
   for(const shot of shots){
    const result=validReply(await deps.critique({page:shot.page,png:shot.png,referenceAnalysis,purpose:request.pages[shot.page-1].purpose,direction:request.direction,audience:request.audience}));
    const review=reviewSchema.parse(JSON.parse(result.text));
    evidence.reviews.push({page:shot.page,sha256:hash(shot.png),provider:result.provider,model:result.model,review});
    const scores=[review.composition,review.typography,review.readability,review.referenceFit,review.audienceFit,review.brandFit];
    if(scores.some(v=>v<9)||review.defects.length){
     evidence.failures.push('Page '+shot.page+' did not meet the 9/10 gate',...review.defects,...review.revisions);
    }
   }
   if(!evidence.failures.length){
    return {status:'AWAITING_FOUNDER_APPROVAL' as const,productionAllowed:false as const,reference:{provider:reference.provider,model:reference.model,sha256:hash(Buffer.from(request.reference.base64,'base64'))},attempts,layout,document,pdf};
   }
  }catch(e){evidence.failures.push(e instanceof Error?e.message.slice(0,600):'Candidate failed');}
  feedback=evidence.failures.slice(0,20);
 }
 return {status:'BLOCKED_QUALITY' as const,productionAllowed:false as const,attempts,reference:{provider:reference.provider,model:reference.model,sha256:hash(Buffer.from(request.reference.base64,'base64'))}};
}
