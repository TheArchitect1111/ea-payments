// HTTP-independent request boundary. A host must inject trusted authentication and a signed repository.
import {randomUUID} from 'node:crypto';
import {makeVcard,publicCard} from './core.mjs';
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,value)=>Response.json(value,{status,headers:noStore});
export function makeCardHandlers({authenticate,repository,enabled,readPublished,canonicalOrigin,qrRender,qrSvgRender}){
 if(typeof authenticate!=='function'||!repository||typeof enabled!=='function')throw Error('Missing trusted card services');
 async function owned(request,slug){
  if(!enabled(slug))return reply(404,{error:'Unavailable'});
  const actor=await authenticate(request,slug);
  if(!actor)return reply(403,{error:'Access denied'});
  if(request.method==='GET'){try{return reply(200,{card:await repository.current(actor)})}catch{return reply(503,{error:'Card storage unavailable'})}}
  if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
  if(request.headers.get('origin')!==canonicalOrigin)return reply(403,{error:'Access denied'});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply(415,{error:'JSON required'});
  let data;try{const raw=await request.text();if(raw.length>16000)return reply(413,{error:'Request too large'});data=JSON.parse(raw)}catch{return reply(400,{error:'Invalid input'})}
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!['action','revision','id','fields'].includes(k)))return reply(400,{error:'Invalid input'});
  if(!['create','save','publish','unpublish'].includes(data.action)||!Number.isSafeInteger(data.revision)||data.revision<0)return reply(400,{error:'Invalid action'});
  try{
   const id=data.action==='create'?randomUUID():data.id;
   const card=await repository.mutate(actor,id,data.revision,data.action,data.fields);
   return reply(200,{card});
  }catch(error){return reply(/revision conflict/i.test(String(error))?409:400,{error:'Card change not saved. Reload and check your details.'})}
 }
 async function published(id,format,destination='card'){
  if(!enabled()||typeof readPublished!=='function'||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return reply(404,{error:'Card unavailable'});
  let card;try{const raw=await readPublished(id);card=publicCard(raw);if(card?.id!==id.toLowerCase())card=null;}catch{return reply(503,{error:'Card unavailable'})}
  if(!card)return reply(404,{error:'Card unavailable'});
  if(format==='vcf')return new Response(makeVcard(card),{headers:{...noStore,'Content-Type':'text/vcard; charset=utf-8','Content-Disposition':'attachment; filename="contact.vcf"'}});
  if(format==='qr'||format==='svg'){
   if(destination!=='card'&&destination!=='contact')return reply(400,{error:'Invalid QR destination'});
   const target=canonicalOrigin+'/connect/card/'+card.id+(destination==='contact'?'/contact.vcf':'');
   if(format==='qr'&&typeof qrRender==='function'){try{return new Response(await qrRender(target),{headers:{...noStore,'Content-Type':'image/png'}})}catch{return reply(503,{error:'QR unavailable'})}}
   if(format==='svg'&&typeof qrSvgRender==='function'){try{return new Response(await qrSvgRender(target),{headers:{...noStore,'Content-Type':'image/svg+xml; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}})}catch{return reply(503,{error:'QR unavailable'})}}
  }
  if(format==='json')return reply(200,{card});
  return reply(404,{error:'Unavailable'});
 }
 return {owned,published};
}
