import { createHash } from 'node:crypto';
export function readPrincipalImage(bytes, mimeType) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24 || bytes.length > 1500000) throw new Error('Invalid image size');
  let width, height;
  if (mimeType === 'image/png' && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.toString('ascii',12,16)==='IHDR' && bytes.readUInt32BE(8)===13) {
    width=bytes.readUInt32BE(16); height=bytes.readUInt32BE(20);
  } else if (mimeType==='image/jpeg' && bytes[0]===255 && bytes[1]===216 && bytes[bytes.length-2]===255 && bytes[bytes.length-1]===217) {
    for(let i=2;i+9<bytes.length;) {
      if(bytes[i++]!==255) break;
      while(bytes[i]===255) i++;
      const marker=bytes[i++];
      if(marker===218||marker===217||i+2>bytes.length) break;
      const size=bytes.readUInt16BE(i);
      if(size<2||i+size>bytes.length) break;
      if([192,193,194].includes(marker)&&size>=8){height=bytes.readUInt16BE(i+3);width=bytes.readUInt16BE(i+5);break;}
      i+=size;
    }
  }
  if(!width||!height||width>4096||height>4096||width*height>12000000) throw new Error('Unsupported image or dimensions');
  return {sha256:createHash('sha256').update(bytes).digest('hex'),width,height,mimeType};
}
const lensValues=['cinematic','editorial','intimate'];
function cleanText(value,max) {return typeof value==='string' && value.trim().length>0 && value.length<=max && !/[<>\u0000-\u001f]/.test(value) ? value.trim():null;}
export function interpretPrincipalVision(raw, catalog, requirementCount) {
  if(typeof raw!=='string'||raw.length>12000) throw new Error('Vision output unavailable');
  let value;try{value=JSON.parse(raw);}catch{throw new Error('Vision output invalid');}
  if(!value||typeof value!=='object'||Array.isArray(value)) throw new Error('Vision output invalid');
  const description=cleanText(value.description,500);
  const headline=cleanText(value.headline,150);
  const primaryColor=/^#[0-9a-fA-F]{6}$/.test(value.primaryColor??'')?value.primaryColor:null;
  const accentColor=/^#[0-9a-fA-F]{6}$/.test(value.accentColor??'')?value.accentColor:null;
  if(!description||!headline||!primaryColor||!accentColor||!lensValues.includes(value.lens)||!Array.isArray(value.mappings)||value.mappings.length>requirementCount) throw new Error('Vision output incomplete');
  const seen=new Set();
  const mappings=value.mappings.map(row=>{
    if(!row||!Number.isInteger(row.index)||row.index<0||row.index>=requirementCount||seen.has(row.index)||!Array.isArray(row.modules)||row.modules.length>catalog.length||row.modules.some(id=>!catalog.includes(id))||!cleanText(row.reason,240)) throw new Error('Invalid requirement mapping');
    seen.add(row.index);
    return {index:row.index,modules:[...new Set(row.modules)],reason:cleanText(row.reason,240)};
  });
  return {description,headline,primaryColor,accentColor,lens:value.lens,mappings};
}
export function mergePrincipalMappings(website,portal,count,standard) {
  const coverage=Array.from({length:count},(_,index)=>{
    const matches=[...website.mappings,...portal.mappings].filter(r=>r.index===index);
    return {index,modules:[...new Set(matches.flatMap(r=>r.modules))].sort(),reasons:matches.map(r=>r.reason)};
  });
  const missing=coverage.filter(r=>!r.modules.length).map(r=>r.index);
  const modules=[...new Set([...standard,...coverage.flatMap(r=>r.modules)])].sort();
  return {coverage,missing,modules,unsupportedInPreview:modules.filter(id=>!standard.includes(id)),status:missing.length?'requirements-unmapped':'review-required'};
}

// Explicit requirement-to-capability routing is owned by the Factory planner,
// not by the image critic. Only exact known capability intents are automatic.
// Compound or unfamiliar requirements remain subject to constrained model mapping.
const explicitIntents=new Map([
 ['member dashboard','dashboard'],['dashboard','dashboard'],
 ['marketing draft review','amplifi'],['amplifi','amplifi'],
 ['project updates','update-hub'],['update hub','update-hub'],
 ['simplifi','simplifi'],['magnifi opportunity analysis','simplifi'],
 ['application form','applications'],['document hub','documents'],
 ['messaging','messaging'],['training hub','training'],
 ['calendar','calendar'],['ea connect','connect']
]);
export function partitionPrincipalRequirements(requirements,catalog){
 const known=[],unresolved=[];
 requirements.forEach((requirement,index)=>{
  const normalized=requirement.trim().toLowerCase().replace(/\s+/g,' ');
  const module=explicitIntents.get(normalized);
  if(module&&catalog.includes(module))known.push({index,modules:[module],reason:'Explicit requirement matched canonical capability'});
  else unresolved.push({index,requirement});
 });
 return {known,unresolved};
}
export function interpretPrincipalSurface(raw,catalog,partition){
 if(typeof raw!=='string'||raw.length>12000)throw Error('Vision output unavailable');
 const parsed=JSON.parse(raw);
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Vision output invalid');
 // Discard any unsolicited mapping when all requirements were resolved by the
 // planner. The model cannot add capabilities to an explicit-only plan.
 const normalized={...parsed,...(partition.unresolved.length===0?{mappings:[]}:{})};
 const result=interpretPrincipalVision(JSON.stringify(normalized),catalog,partition.unresolved.length);
 return {...result,mappings:[...partition.known,...result.mappings.map(r=>({...r,index:partition.unresolved[r.index].index}))]};
}
