// Preview-only preparation boundary. Reuses catalog and workflow, not a new customer store.
import {resolveOfferingWorkflow} from './workflow';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export type AuthorizedArtwork = {id:string;organizationId:string;projectId:string;approved:boolean;bytes:Buffer;sha256:string};
export function bindStorefrontText(offering:string,inputs:unknown):string[]{
 const w=resolveOfferingWorkflow(offering);
 if(!w||!Array.isArray(inputs)||inputs.length!==w.requiredInputs.length)throw Error('Invalid template brief');
 return w.requiredInputs.map((label,i)=>{
  const item=inputs[i];
  if(item?.label!==label||typeof item.value!=='string'||!item.value.trim()||item.value.length>4000)throw Error('Invalid template field');
  return item.value.trim();
 });
}
// Scope is derived from authorized caller in a future hosted adapter, not supplied by a browser.
export async function inspectAuthorizedArtwork(asset:AuthorizedArtwork,scope:{organizationId:string;projectId:string}){
 if(!asset.approved||asset.organizationId!==scope.organizationId||asset.projectId!==scope.projectId)throw Error('Unauthorized asset');
 if(!/^[a-z0-9-]{1,80}$/i.test(asset.id)||!Buffer.isBuffer(asset.bytes)||asset.bytes.length>10*1024*1024||!asset.bytes.length)throw Error('Invalid asset');
 const sha256=createHash('sha256').update(asset.bytes).digest('hex');
 if(sha256!==asset.sha256)throw Error('Asset integrity mismatch');
 const image=sharp(asset.bytes,{limitInputPixels:25000000,failOn:'warning'});
 const meta=await image.metadata();
 if(!['jpeg','png'].includes(meta.format??'')||!meta.width||!meta.height||meta.width<480||meta.height<480||(meta.pages??1)>1)throw Error('Invalid image');
 // Keep original bytes unchanged. Derivative strips EXIF for customer render.
 const derivative=await image.rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).jpeg({quality:92}).toBuffer();
 const dimensions=await sharp(derivative).metadata();
 return {id:asset.id,sha256,originalBytes:asset.bytes.length,originalWidth:meta.width,originalHeight:meta.height,derivative,width:dimensions.width!,height:dimensions.height!};
}
export function memorySpreadFields(inputs:unknown){
 const [album,story,style]=bindStorefrontText('memory-book',inputs);
 const lines=story.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(lines.length!==6)throw Error('Provide date, three captions, a reflection and a closing note');
 const [date,c1,c2,c3,reflection,closing]=lines;
 return {'SUMMER\nROLL 03':album,'June to August':date,'rooftop, last night':c1,'the boat was late':c2,'cardamom':c3,'keep\nthis one':reflection,'34 photos\n3 sunburns\n1 lost hat':closing};
}
