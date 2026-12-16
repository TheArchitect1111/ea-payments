import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import jsQR from 'jsqr';
import {createBrandedQrSvg} from '../bricks/ea-branded-qr.ts';
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function artwork(destination,logo){
 const svg=await createBrandedQrSvg(destination,logo?'data:image/png;base64,'+logo.toString('base64'):'');
 const image=sharp(Buffer.from(svg),{density:144,limitInputPixels:16000000}).resize(900,900,{kernel:'nearest'}).flatten({background:'white'}).ensureAlpha();
 const {data,info}=await image.raw().toBuffer({resolveWithObject:true});
 const decoded=jsQR(new Uint8ClampedArray(data),info.width,info.height);
 assert.equal(decoded?.data,destination);
 return {svg,decoded:decoded.data,logoHash:logo?digest(logo):null};
}
export async function connectLogo(query,actor,scope,body){
 const {action}=body;
 const dest=new URL(scope.destination);
 assert.equal(dest.origin,scope.release.origin);assert.equal(dest.username+dest.password,'');
 assert(dest.pathname.startsWith('/portal/ea-factory-preview-'+scope.tenant+'/'));
 const args=[actor.organizationId,actor.subject,scope.marker,scope.release.deployment];
 const where='org=$1 and subject=$2 and marker=$3 and deployment=$4';
 if(action==='cleanup'){
  const out=await query(actor,'delete from ea_run6.logos where '+where+' returning marker',args);
  return Response.json({removed:out.rows.length});
 }
 if(action==='attach'){
  assert(typeof body.png==='string'&&body.png.length<100000);
  const bytes=Buffer.from(body.png,'base64');
  assert.equal(digest(bytes),scope.logoHash);
  const img=sharp(bytes,{limitInputPixels:4000000});assert.equal((await img.metadata()).format,'png');
  const logo=await img.resize(96,96,{fit:'contain'}).png().toBuffer();
  await artwork(dest.href,logo);
  await query(actor,'insert into ea_run6.logos(org,subject,marker,deployment,destination,logo) values($1,$2,$3,$4,$5,$6) on conflict(org,subject,marker,deployment) do update set logo=excluded.logo where ea_run6.logos.destination=excluded.destination',[...args,dest.href,logo]);
 }else if(action==='remove'){
  await query(actor,'update ea_run6.logos set logo=null where '+where,args);
 }else assert.equal(action,'read');
 const row=(await query(actor,'select destination,logo from ea_run6.logos where '+where,args)).rows[0];
 if(!row)return Response.json({error:'Missing'},{status:404});
 assert.equal(row.destination,dest.href);
 return Response.json(await artwork(row.destination,row.logo),{headers:{'Cache-Control':'no-store'}});
}
